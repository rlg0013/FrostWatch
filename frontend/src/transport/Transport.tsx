import { useState } from 'react'
import { Panel } from '../nursery/Forms'
import { CityPicker } from '../planner/Settings'
import { Icon } from '../planner/Icons'
import { date, placeName, time, type Place } from '../planner/model'
import type { Entry, Site } from '../nursery/model'
import { checkpoints, compare, nurseryLoads, pickupMorning, trayCount, visibility, type Load } from './model'
import { useRoute, useVisibility } from './useRoute'
import { Release } from './Release'
import './transport.css'

const nearby:Place[]=[
  {id:1268782,name:'Jalandhar',state:'Punjab',lat:31.3256,lon:75.5792},
  {id:1259827,name:'Phagwara',state:'Punjab',lat:31.2245,lon:75.7739},
  {id:1274746,name:'Chandigarh',state:'Chandigarh',lat:30.7363,lon:76.7884},
  {id:1278710,name:'Amritsar',state:'Punjab',lat:31.6223,lon:74.8753},
]

export function Transport({site,entries,now,changeOrigin,log,watch,batchId,select}:{
  site:Site;entries:Entry[];now:number;changeOrigin:()=>void;log:()=>void;watch:()=>void;batchId?:string;select:(id:string)=>void
}) {
  const origin=site.place
  const {route,update,failed}=useRoute(origin)
  const {data,busy,refresh}=useVisibility(origin,route)
  const {destination,via,hours}=route
  const [picker,pick]=useState<'destination'|'via'>()
  const [reporting,report]=useState<{town:Place;logged:number|null;morning:number}>()
  const [chosen,choose]=useState<number>()
  const [reference,name]=useState('')
  const [external,count]=useState('')
  const [requested,request]=useState('')
  const morning=pickupMorning(now)
  const loads=nurseryLoads(site,entries,morning,now)
  const linked=batchId==='external'?undefined:loads.find(row=>row.id===batchId)??loads[0]
  const load:Load=linked?.load??{label:reference.trim(),total:trayCount(external),held:null,
    ready:trayCount(external),inspected:!!reference.trim() && !!trayCount(external)}
  const capacity=trayCount(route.capacity)
  const auto=Math.min(capacity,load.ready)
  const quantity=requested===''?auto:trayCount(requested)
  const stops=checkpoints(origin,route)
  const slots=compare(stops,data,now,route.holds)
  const first=slots.find(s=>s.match)
  const slot=slots.find(s=>s.at===chosen)??first??slots[0]
  const fetched=Object.values(data).map(v=>v.fetched)
  const checked=fetched.length?Math.min(...fetched):0
  const missing=!busy && slot.points.some(p=>!p.sample)
  const blocked=slot.points.filter(p=>!!p.flag)
  const title=slot.points.some(p=>p.report)?'Pickup on hold for local fog':!destination?'Choose a drop-off town':busy?'Checking visibility…':slot.match?
    (slot===first?'First visibility match at ':'Selected pickup at ')+time(slot.at):missing?'Forecast incomplete':
    first?'Review '+time(slot.at)+' pickup':'No matching pickup time'
  return <>
    <div className="nw-split nw-intro">
      <div><h1>Seedling pickup desk</h1>
        <p>Check what can leave the nursery and where winter fog could delay the truck.</p></div>
      <button className="nw-place" aria-label={'Change pickup town, '+placeName(origin)} onClick={changeOrigin}>
        <Icon name="pin" size={20}/><span>{placeName(origin)}<small>Pickup town · change</small></span><Icon name="arrow"/>
      </button>
    </div>
    {failed && <p role="alert" className="nw-warning">Route changes are temporary. Browser storage is unavailable.</p>}
    {linked && <div className="nw-split nw-due">
      <strong>{load.label} · {load.inspected?load.ready+' available, '+load.held+' held':'Awaiting inspection for '+date(morning)}</strong>
      <button onClick={linked.entry?log:watch}>{linked.entry?'Review nursery check':'View nursery batch'} →</button>
    </div>}
    <section className="nw-card ft-route">
      <div className="nw-split"><h2>Compare pickup times</h2>
        <strong>{date(morning)} · 08:00–16:00 IST</strong></div>
      <div className="ft-inputs">
        <div><label htmlFor="ft-drop">Drop-off town</label>
          <button id="ft-drop" onClick={()=>pick('destination')}><Icon name="pin"/>{destination?placeName(destination):'Search India'}<Icon name="arrow"/></button></div>
        <label>Planned travel time<select value={hours} onChange={e=>{update({hours:Number(e.target.value)});choose(undefined)}}>
          {[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n} hour{n===1?'':'s'}</option>)}
        </select></label>
        {destination && hours>1 && <div><label htmlFor="ft-via">En-route checkpoint</label>
          <button id="ft-via" onClick={()=>pick('via')}>{via?placeName(via):'+ Add a town'}</button></div>}
        {via && <label>Reach checkpoint<select value={route.viaHours} onChange={e=>{update({viaHours:Number(e.target.value)});choose(undefined)}}>
          {Array.from({length:hours-1},(_,i)=><option key={i} value={i+1}>After {i+1} h</option>)}
        </select></label>}
      </div>
      {via && <button className="nw-link" onClick={()=>{update({via:undefined});choose(undefined)}}>Remove checkpoint</button>}
      {!destination && origin.id===1264728 && <div className="ft-nearby"><small>Choose a destination</small>
        {nearby.map(p=><button key={p.id} onClick={()=>{update({destination:p});choose(undefined)}}>{p.name}</button>)}</div>}
      <div className="ft-summary">
        <div className="nw-split"><h2 aria-live="polite">{title}</h2>
          {first && first!==slot && <button onClick={()=>choose(first.at)}>First match · {time(first.at)}</button>}
        </div>
        <p>{slot.points.some(p=>p.report)?'Recheck with the driver. Refreshing the forecast will not remove a local hold.':
          !destination?'Start with pickup-town visibility below. Add the receiver’s town to check arrival.':
          busy?'Loading hourly estimates…':slot.match?'Every checkpoint meets the 1 km visibility rule with no fog code. Verify actual road conditions.':
            blocked.map(p=>p.place.name+' at '+time(p.due)+' · '+p.flag).join(' / ')}</p>
        <div className="ft-stops">
          {slot.points.map(({place,due,sample,flag,report:logged},i)=><div key={place.id}>
            <small>{i===0?'Pickup':i===slot.points.length-1?'Arrival':'Checkpoint'} · {time(due)}</small>
            <strong>{place.name}</strong>
            <span>{sample?visibility(sample.metres)+' visibility':busy?'Checking…':'Unavailable'}</span>
            {logged?<b>Local fog hold · {date(logged)} {time(logged)}</b>:sample && flag && <b>{flag}</b>}
            <button className="ft-report" onClick={()=>report({town:place,logged,morning})}>{logged?'Review hold':'Log local fog'}</button>
          </div>)}
        </div>
      </div>
      <div className="ft-slots" aria-label="Pickup time options">
        {slots.map(s=>{
          const worst=s.min??(!destination?s.points[0].sample?.metres:undefined)
          const tag=s.points.some(p=>p.report)?'On hold':busy?'…':s.points.some(p=>!p.sample)?'Missing':s.flagged?'Review':destination?'Match':'Pickup only'
          return <button key={s.at} onClick={()=>choose(s.at)} aria-pressed={slot===s} data-result={tag}>
            <b>{time(s.at)}</b><span>{worst!=null?visibility(worst):'—'}</span><small>{tag}</small>
          </button>
        })}
      </div>
      <div className="nw-source"><small>Lowest visibility at each trip’s planned checkpoints · {checked?'Updated '+time(checked)+' IST':'Open-Meteo'}</small>
        <button className="nw-link" onClick={refresh} disabled={busy}><Icon name="refresh" size={15}/>Refresh</button>
      </div>
    </section>
    <section className="nw-card ft-load">
      <div className="nw-split"><div><h2>Trays for this vehicle</h2><p>{date(morning)} collection · {origin.name}</p></div>
        <button className="nw-link" onClick={linked?.entry?log:watch}>{linked?.entry?'Open check log':'Open nursery'} →</button>
      </div>
      <div className="ft-inputs">
        <label>Pickup source<select value={linked?.id??'external'} onChange={e=>{select(e.target.value);request('')}}>
          {loads.map(row=><option value={row.id} key={row.id}>{row.load.label}</option>)}
          <option value="external">External nursery</option>
        </select></label>
        {!linked && <>
          <label>External pickup reference<input maxLength={48} value={reference} onChange={e=>name(e.target.value)} placeholder="Supplier or order code"/></label>
          <label>Supplier-confirmed trays<input type="number" min="1" max="1000000" value={external} onChange={e=>count(e.target.value)}/></label>
        </>}
      </div>
      {!linked && <small>For a different supplier, enter only inspected trays they have released. Batches from the local nursery appear in the pickup source list.</small>}
      {linked && <>
        <div className="nw-stats">
          <div>Batch size<b>{load.total} trays</b></div>
          <div>Morning inspection<b>{load.inspected?'Recorded':'Pending'}</b></div>
          <div>Held at nursery<b>{load.held??'—'}</b></div>
          <div>Available for pickup<b>{load.inspected?load.ready+' trays':'Unconfirmed'}</b></div>
        </div>
        {!load.inspected && <p className="nw-warning">{!linked.entry?'Log a check for this batch on the preceding night. ':
          now<morning?'Inspection opens at 08:00 IST on '+date(morning)+'. ':'Record the morning hold count in Check log. '}
          You can compare times while you wait.</p>}
      </>}
      <div className="ft-inputs">
        <label>Vehicle capacity (trays)<input type="number" min="1" max="1000000" placeholder="Enter actual capacity"
          value={route.capacity} onChange={e=>update({capacity:e.target.value})}/></label>
        <label>Trays on this pickup<input type="number" min="1" max="1000000" placeholder={auto?'Auto · '+auto:'Auto when confirmed'}
          value={requested} onChange={e=>request(e.target.value)}/></label>
        <div className="ft-left"><small>Remaining for another load</small><strong>{load.inspected && quantity>0 && quantity<=capacity && quantity<=load.ready?load.ready-quantity:'—'}</strong></div>
      </div>
      <Release slot={slot} load={load} quantity={quantity} capacity={capacity} busy={busy} checked={checked}/>
    </section>
    <details className="ft-help"><summary>How fog checks and nursery releases work</summary>
      <p>Times are hourly pickup options after the current time. At 16:00 the desk switches to the next morning. The nursery’s matching overnight check supplies the available tray count after the supervisor records holds. A sheet plans a single load and does not subtract inventory.</p>
      <p>A local fog hold applies to every pickup time using that town on this desk for the displayed collection day. Only clear it after a local recheck. It stays in this browser, even when forecasts refresh.</p>
      <p>Enter your own travel times. We compare <a href="https://open-meteo.com/en/docs" target="_blank" rel="noreferrer">Open-Meteo</a> visibility and fog codes at the selected towns at their expected times. Fog codes 45 and 48 or visibility below 1 km trigger review. Low visibility can also have other causes. The threshold is a planning rule, not a driving clearance.</p>
      <p>Forecasts miss local patches and do not cover the full road. Confirm conditions with the driver and check <a href="https://mausam.imd.gov.in/" target="_blank" rel="noreferrer">IMD warnings</a> and <a href="https://www.pib.gov.in/PressReleasePage.aspx?PRID=2204143" target="_blank" rel="noreferrer">NHAI fog guidance</a>. This browser saves the route, vehicle capacity and local holds. External references and quantities are temporary.</p>
    </details>
    {reporting && <Panel title={(reporting.logged?'Review fog hold in ':'Log local fog in ')+reporting.town.name} close={()=>report(undefined)}>
      {reporting.morning!==morning?<p>The pickup day changed. Close and check the current plan.</p>:<>
        <p>{reporting.logged?'Confirm a fresh on-site check with the driver before removing this hold.':
          'Use this only for a real fog report from the driver or local team. It blocks pickup sheets for every time through this town on '+date(morning)+'.'}</p>
        <small>This affects the local pickup desk for {origin.name}. No alert is sent.</small>
        <button className="nw-primary" onClick={()=>{
          const holds={...route.holds}
          if (reporting.logged) delete holds[reporting.town.id]
          else holds[reporting.town.id]=Date.now()
          update({holds});report(undefined)
        }}>{reporting.logged?'Local recheck complete · clear hold':'Confirm local fog hold'}</button>
      </>}
    </Panel>}
    {picker && <CityPicker title={picker==='via'?'Choose an en-route checkpoint':'Choose a drop-off town'}
      recent={origin.id===1264728?nearby:[]} exclude={[origin,...(picker==='via' && destination?[destination]:picker==='destination' && via?[via]:[])]}
      choose={p=>{update({[picker]:p});pick(undefined);choose(undefined)}} close={()=>pick(undefined)}/>}
  </>
}
