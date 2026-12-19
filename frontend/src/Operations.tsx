import type {Page} from './pages'
import {useState} from 'react'
import type {Evaluation,Incident,Zone,Severity} from './types'
import {formatIST,formatShortIST,formatTemperature,formatVisibility,formatWind,isStaleProvider,shortId} from './format'

const levels:Severity[]=['LOW','MODERATE','HIGH','CRITICAL']
const bands=['0–24','25–49','50–74','75–100']
type Props={zones:Zone[],incidents:Incident[],openZone:(id:string)=>void,openCase:(id:string)=>void}

export function Rules({zone}:{zone:Zone}) {
 const t=zone.thresholds
 return <details className="rules"><summary>How FrostWatch scores risk · {zone.name} / {t.version}</summary>
 <p>The worker validates each observation, checks the zone’s thresholds and adds the points below. Only one visibility band counts.</p>
 <ul><li>Visibility below {t.severeVisibilityM} m adds 50. Otherwise below {t.reducedVisibilityM} m adds 30.</li>
 <li>Temperature below {t.coldC}°C adds 20. Wind above {t.strongWindKmh} km/h adds 15.</li></ul>
 <div className="bands">{levels.map((l,i)=><span key={l} data-risk={l}>{l} {bands[i]}</span>)}</div>
 <p>At 50 or above the worker opens or updates an incident. Recovery changes the zone score. An operator must acknowledge and resolve the incident. These demo rules are not certified safety limits.</p></details>
}

export function Lab({step}:{step:number}) {
 return <section className="box lab"><h2>Delhi fog replay</h2>
 <p>Three simulated observations per step go through the same queue and rules as provider data. Enter your operator token above. Each new run has separate records.</p>
 <div>{['420 m visibility opens a High incident at North Gate. Inspect and acknowledge it.','180 m visibility, 1°C and 45 km/h wind raise the same incident to Critical (85).','Visibility recovers to 1,400 m. Review the evidence and resolve manually.'].map((s,i)=>
 <article key={s} aria-current={step===i+1?'step':undefined}><b>0{i+1}　{['Fog begins','Escalation','Recovery'][i]}</b><p>{s}</p></article>)}</div>
 <small>Lake Road stays at 800 m and Main Depot at 1,500 m. Repeat a step to check duplicate handling.</small></section>
}

function Register({zones,incidents,openCase,openZone}:Props) {
 const [query,search]=useState(''),[status,filter]=useState(''),[level,choose]=useState(''),[zone,narrow]=useState(''),[sort,order]=useState('Updated')
 const name=(id:string)=>zones.find(z=>z.zoneId===id)?.name??id
 const rows=incidents.filter(i=>(!level||i.evidence.severity===level)&&(!zone||zone===i.zoneId)&&(!status||status===i.status)&&
 (i.incidentId+' '+name(i.zoneId)).toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>sort==='Highest score'?b.evidence.riskScore-a.evidence.riskScore:Date.parse(b.updatedAt)-Date.parse(a.updatedAt))
 return <section className="box register"><div className="cap"><h2>Incident register <small> / {rows.length}</small></h2>
 <div className="filters"><input type="search" placeholder="Search ID or zone" aria-label="Search incidents" value={query} onChange={e=>search(e.target.value)}/>
 <select aria-label="Zone" onChange={e=>narrow(e.target.value)}><option value="">All zones</option>{zones.map(z=><option value={z.zoneId} key={z.zoneId}>{z.name}</option>)}</select>
 <select aria-label="Severity" onChange={e=>choose(e.target.value)}><option value="">All severities</option>{levels.map(l=><option key={l}>{l}</option>)}</select>
 <select aria-label="Status" onChange={e=>filter(e.target.value)}><option value="">All statuses</option>{['OPEN','ACKNOWLEDGED','RESOLVED'].map(l=><option key={l}>{l}</option>)}</select>
 <select aria-label="Sort incidents" onChange={e=>order(e.target.value)}><option>Updated</option><option>Highest score</option></select></div></div>
 {!rows.length?<p className="blank">{incidents.length?'No incidents match these filters.':'No incidents in this view. A score of 50 or more opens one.'}</p>:<>
 <div className="bands">{levels.map(l=><span key={l} data-risk={l}>{l}　{rows.filter(i=>i.evidence.severity===l).length}</span>)}</div>
 {rows.map(i=><div className="record" key={i.incidentId}><button onClick={()=>openZone(i.zoneId)}>{name(i.zoneId)}</button>
 <b data-risk={i.evidence.severity}>{i.evidence.severity} · {i.evidence.riskScore}</b><span>{i.evidence.factors[0]??'See evidence'}</span>
 <span>{i.status}<small>{formatIST(i.updatedAt)}</small></span>
 <button title={i.incidentId} onClick={()=>openCase(i.incidentId)}>Inspect ↗<small>{shortId(i.incidentId)}</small></button></div>)}</>}</section>
}

export function Board({page,now,sim,summary,...props}:Props & {page:Page,now:number,sim:boolean,summary:string}) {
 const {zones,incidents,openZone}=props
 const latest=zones.flatMap(z=>z.latest?[z.latest]:[])
 const last=latest.map(o=>o.evaluatedAt).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]
 const active=incidents.filter(i=>i.status!=='RESOLVED')
 const counts=levels.map(l=>latest.filter(o=>o.severity===l).length)
 if(page==='System')return <section className="box lab"><h2>Processing evidence</h2>
 <p>Latest recorded evaluation · {last?formatIST(last):'Unavailable'}</p>
 <p>{latest.length} of {zones.length} zones have readings. Ingestion time, total event counts and queue failures are not exposed by this API.</p>
 <p>Operator request → Go ingestion or scenario API → queue → Go risk worker → stored evaluations and incident history → dashboard.</p>
 <p>Provider ingestion is manual in this demo. API availability says nothing about conditions on the ground.</p>
 {zones.map(z=><Rules key={z.zoneId} zone={z}/>)}</section>
 if(page==='Incidents')return <Register {...props}/>
 return <>
 {page==='Overview'&&<section className="metrics box">{[['Monitored zones',zones.length],['Active incidents',active.length],['High or critical',latest.length?counts[2]+counts[3]:'—'],['Last evaluated',last?formatIST(last):'Unavailable']].map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</section>}
 <div className="monitor"><section className="box"><div className="cap"><h2>Zone conditions</h2><small>{sim?'Scenario clock':'Observed'} · IST</small></div>
 <div className="zrow colheads"><span>Zone / time</span><span>Risk / 100</span><span>Visibility</span><span>Temp.</span><span>Wind</span><span/></div>
 {zones.map(z=>{
 const o=z.latest
 return <button className="zrow" key={z.zoneId} onClick={()=>openZone(z.zoneId)}>
 <span><b>{z.name}</b><small title={o?formatIST(o.observedAt):''}>{o?(sim?'Sim · ':isStaleProvider(o.observedAt,now)?'Stale · ':'Recent · ')+formatShortIST(o.observedAt).slice(0,5):'No reading'}</small></span>
 <span data-risk={o?.severity}>{o?.severity??'Unknown'}　{o?.riskScore}<i><em style={{width:(o?.riskScore??0)+'%'}}/></i></span>
 <span>{o?formatVisibility(o.visibilityMeters):'—'}</span><span>{o?formatTemperature(o.temperatureCelsius):'—'}</span><span>{o?formatWind(o.windSpeedKmh):'—'}</span><span>›</span></button>})}
 <p className="note">{summary}</p></section>
 <section className="box dist"><h2>Risk distribution</h2><small>{latest.length} classified · {zones.length-latest.length} unavailable</small>
 <div className="stack">{levels.map((l,i)=>counts[i]?<i key={l} data-risk={l} style={{flex:counts[i]}} title={l+' '+counts[i]}/>:null)}</div>
 {levels.map((l,i)=><div key={l} className="keyrow"><b data-risk={l}>●</b> {l.toLowerCase()} <small>{bands[i]}</small> <strong>{counts[i]}</strong></div>)}
 </section></div>
 {page!=='Zones'&&<Register {...props}/>}
 {zones[0]&&<Rules zone={zones[0]}/>}</>
}

export function Trends({history}:{history:Evaluation[]}) {
 const points=[...history].sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt))
 const start=Date.parse(points[0]?.observedAt),end=Date.parse(points.at(-1)?.observedAt??'')
 if(!(end>start))return <p>Trends need at least two observation times.</p>
 return <div className="trends">{([['visibilityMeters','Visibility · m'],['temperatureCelsius','Temperature · °C'],['windSpeedKmh','Wind · km/h'],['riskScore','Risk · points']] as const).map(([key,label])=>{
 const values=points.map(p=>p[key]),lo=Math.min(...values),hi=Math.max(...values)
 const xy=points.map(p=>[50+230*(Date.parse(p.observedAt)-start)/(end-start),hi===lo?42:70-54*(p[key]-lo)/(hi-lo)])
 return <figure key={key}><figcaption>{label}</figcaption><svg viewBox="0 0 300 100">
 <path d="M50 10V77H280" stroke="currentColor" opacity=".35" fill="none"/>
 <text x="0" y={hi===lo?46:20}>{hi}</text>{hi!==lo&&<text x="0" y="74">{lo}</text>}
 <polyline points={xy.map(p=>p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="2"/>
 {xy.map(([x,y],i)=><circle key={points[i].eventId} cx={x} cy={y} r="4" fill="currentColor" tabIndex={0}><title>{formatIST(points[i].observedAt)} · {values[i]} {label}</title></circle>)}
 <text x="49" y="95">{formatIST(points[0].observedAt).slice(0,6)} {formatShortIST(points[0].observedAt).slice(0,5)}</text>
 <text x="280" textAnchor="end" y="95">{formatIST(points.at(-1)?.observedAt).slice(0,6)} {formatShortIST(points.at(-1)?.observedAt).slice(0,5)}</text></svg></figure>
 })}</div>
}
