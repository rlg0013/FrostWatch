import { Panel } from '../nursery/Forms'
import { shiftBrief } from './brief'
import { useState } from 'react'
import { date, time, type Place } from '../planner/model'
import { Icon } from '../planner/Icons'
import { CityPicker } from '../planner/Settings'
import { allocate, crops, targets, reviewTime, nightStart, type Batch, type Crop, type Entry, type Site, type Night, type Weather } from '../nursery/model'
import { Plant, Curve } from '../nursery/Watch'
import { checkpoints, compare, pickupMorning, nurseryLoads, visibility } from '../transport/model'
import { nearby } from '../transport/hubs'
import { useRoute, useVisibility } from '../transport/useRoute'
import { Glyph } from './Icons'
import type { Navigate } from './navigation'

type Props={
  site:Site;entries:Entry[];night:Night|null;now:number;weather?:Weather;busy:boolean
  go:Navigate;refresh:()=>void;add:(crop:Crop)=>void;check:(batch:Batch)=>void
  outcome:(entry:Entry)=>void;pickup:(batch:Batch)=>void
}
function Dispatch({site,now,go,night,entries}:Props) {
  const [brief,open]=useState(false)
  const [copied,copy]=useState('')

  const [picker,show]=useState(false)
  const {route,update,failed}=useRoute(site.place)
  const {data,busy}=useVisibility(site.place,route)
  const slots=compare(checkpoints(site.place,route),data,now,route.holds)
  const first=slots.find(s=>s.match)
  const current=slots.find(s=>s.at===route.pickupAt)??first??slots[0]
  const report=shiftBrief(site,entries,night,now,current)
  const stop=current.points.find(p=>p.report)??current.points.find(p=>p.flag)
  const distance=current.min??(!route.destination?current.points[0].sample?.metres:null)
  const destination=route.destination
  const choose=(place:Place)=>{
    update({destination:place,via:route.via?.id===place.id?undefined:route.via})
  }
  return <section className="sheet run">
    <div className="sheet-heading"><h2><Glyph name="truck" size={24}/>Pickup visibility</h2>
      <span>{date(pickupMorning(now))}</span></div>
    <div className="itinerary"><strong>{site.place.name}</strong><Glyph name="next" size={17}/>
      <button onClick={()=>show(true)}>{destination?.name??'Set drop-off'} <Icon name="arrow" size={15}/></button>
      {destination&&<small>{route.hours} h trip</small>}</div>
    {failed&&<p role="alert">Route only saved for this view.</p>}
    <div className="run-summary"><b>{time(current.at)}</b><span>{stop?.report?'Local fog hold':busy?'Checking route…':stop?.flag??(destination?'Visibility match':'Pickup only')}</span>
      <strong>{distance!=null?visibility(distance):'—'}</strong></div>
    <div className="run-hours" aria-label="Pickup hour, IST">{slots.map(s=>{
      const issue=s.points.some(p=>p.report)
      const state=issue?'Review':s.points.some(p=>!p.sample)?'Missing':s.flagged?'Review':'Clear'
      const metres=s.min??(!destination?s.points[0].sample?.metres:null)
      return <button key={s.at} data-state={state} aria-pressed={current.at===s.at}
        title={time(s.at)+' · '+state+(metres!=null?' · '+visibility(metres):'')}
        aria-label={time(s.at)+' '+state} onClick={()=>update({pickupAt:s.at})}>{time(s.at).slice(0,2)}</button>
    })}</div>
    <p>{stop?.report?'Confirm a local recheck with the driver before clearing this hold.':busy?'Loading hourly visibility…':stop?stop.place.name+' at '+time(stop.due)+' · '+stop.flag+'. Verify locally before dispatch.':
      destination?'Lowest forecast visibility across '+current.points.length+' stops. Arrival at '+time(current.points.at(-1)!.due)+' IST. Recheck before departure.':
      'Forecast at the nursery only. Add a drop-off to check for fog at arrival.'}</p>
    <div className="sheet-links">
      <button className="sheet-action" onClick={()=>go('transport')}>Plan transport <Glyph name="next" size={17}/></button>
      <button className="nw-link" onClick={()=>{copy('');open(true)}}>Shift brief ↗</button>
    </div>
    {brief&&<Panel title="Shift brief" close={()=>open(false)}>
      <p>Compiled from your nursery records and forecast rules. Share a copy with the grower and driver.</p>
      <textarea aria-label="Shift brief text" readOnly rows={16} value={report} onFocus={e=>e.target.select()}/>
      <button disabled={busy} className="nw-primary" onClick={async()=>{
        try{await navigator.clipboard.writeText(report);copy(report)}
        catch{copy('error')}
      }}>Copy shift brief</button>
      <small role="status">{copied===report?'Copied. Nothing sent automatically.':copied==='error'?'Select the brief and copy manually.':'Times in IST · Open-Meteo model estimates'}</small>
    </Panel>}
    {picker&&<CityPicker title="Choose a drop-off town" close={()=>show(false)} choose={p=>{choose(p);show(false)}} recent={site.place.id===1264728?nearby:[]} exclude={[site.place]}/>}
  </section>
}

function Ledger({site,entries,now,check,outcome,add,pickup,go}:Props) {
  const morning=pickupMorning(now)
  const rows=nurseryLoads(site,entries,morning,now)
  const total=rows.reduce((n,r)=>n+r.load.total,0)
  const ready=rows.reduce((n,r)=>n+r.load.ready,0)
  const held=rows.reduce((n,r)=>n+(r.load.held??0),0)
  return <section className="sheet ledger">
    <div className="sheet-heading"><h2>Seedling batches</h2>
      <button className="nw-primary" onClick={()=>add('Capsicum')}><Icon name="plus"/>Add batch</button></div>
    {rows.length?<><p>{date(morning)} pickup · {total} trays · {ready} ready · {held} held · {total-held-ready} unconfirmed</p>
    {rows.map(({id,load,entry},i)=>{
      const b=site.batches[i]
      return <div className="batch" key={id}>
        <span><Plant crop={b.crop}/><strong>{b.label}<small>{b.crop} · {b.trays} trays</small></strong></span>
        <span>{entry?entry.covered+' sheltered':'No night check'}</span>
        <span>{load.inspected?load.ready+' ready · '+load.held+' held':entry?'Awaiting inspection':'Unconfirmed'}</span>
        {load.inspected?<button onClick={()=>pickup(b)}>Plan pickup →</button>:now<morning?
          <button onClick={()=>check(b)}>{entry?'Update check':'Log check'}</button>:
          entry?<button onClick={()=>outcome(entry)}>Inspect trays</button>:<button onClick={()=>go('nursery')}>Plan tonight →</button>}
      </div>
    })}</>:<><p>Add a batch, log its night check and inspect it after 08:00 IST. Only the trays you release enter the pickup plan.</p>
    <div className="crop-add">{crops.map(c=><button key={c} onClick={()=>add(c)}><Plant crop={c}/>{c}<Icon name="plus" size={16}/></button>)}</div></>}
  </section>
}

export function Home(props:Props) {
  const {site,weather,night,now,busy,refresh,go,entries}=props
  const [version,bump]=useState(0)
  const {queue,shortage}=allocate(site,night,entries,nightStart(now))
  const first=queue.find(r=>r.loggedCold||(!r.entry && r.review))
  const fallback=queue.length===0?reviewTime(night,targets.Capsicum,site.lead):null
  const review=first?.review??fallback
  const [crop,pick]=useState<Crop>()
  const active=crop??first?.batch.crop??queue[0]?.batch.crop??'Capsicum'
  const target=crop?targets[active]:first?.batch.target??queue[0]?.batch.target??targets[active]
  const label=first?.batch.label??'capsicum and cucumber'
  const ready=now>=pickupMorning(now)&&nurseryLoads(site,entries,pickupMorning(now),now).some(r=>r.entry&&!r.load.inspected)
  const heading=ready?'Inspect trays for pickup':first?.loggedCold?'Recheck tray temperature':!night?'Nursery & transport':
    review?(review.urgent?'Check seedlings now':'Check seedlings by '+time(review.by)):'Plan the next pickup'
  const copy=ready?'Record how many trays need another day at the nursery. The rest go straight into the transport plan.':
    first?.loggedCold?'The last tray reading for '+label+' was below its review point. Check it again before release.':
    !night?(busy?'Loading local temperatures and pickup visibility…':'Night forecast unavailable. Check tray temperatures locally before planning shelter.'):
    review?'At '+time(review.first.at)+', '+review.first.temp+'°C is below the '+(first?.batch.target??12)+'°C review point for '+label+'. Check at tray height before the morning pickup.':
    queue.length?'No outstanding forecast checks. Confirm tray counts at the morning inspection before loading.':
    'Track overnight cold at your nursery and check for fog before sending seedlings to a grower.'
  const today=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',weekday:'long',day:'numeric',month:'long'}).format(now)
  return <div className="site-container daily">
    <div className="plan-date"><span>{today}</span>
      <button className="nw-link" onClick={()=>{refresh();bump(v=>v+1)}} disabled={busy}><Icon name="refresh" size={15}/>{busy?'Updating…':weather?(weather.scheduled?'Scheduled weather':'Weather')+' · '+time(weather.fetched)+' IST':'Retry weather'}</button></div>
    <div className="field">
      <img src="/nursery-dawn.webp" alt="" fetchPriority="high" width="1939" height="811"/>
      <div className="field-copy">
        <div className="field-label">Nursery & transport · {site.place.name}</div>
        <h1>{heading}</h1>
        <p>{copy}{!!shortage&&' Short of shelter for '+shortage+' trays.'}</p>
        <div className="field-actions">
          <button onClick={()=>go(ready?'log':'nursery')}>{ready?'Review inspections':'Open nursery'} <Glyph name="next" size={18}/></button>
          <button onClick={()=>go('transport')}>Plan pickup <Glyph name="truck" size={18}/></button>
        </div>
      </div>
    </div>
    <div className="day-grid">
      <section className="sheet cold">
        <div className="sheet-heading"><h2><Glyph name="night" size={24}/>Overnight cold</h2>
          <select aria-label="Crop review point" value={active} onChange={e=>pick(e.target.value as Crop)}>
            {crops.map(c=><option key={c}>{c}</option>)}</select>
        </div>
        {night?<><div className="low-label"><b>{night.low.temp}°C</b> {now>=night.start?'remaining low':'overnight low'} at {time(night.low.at)}</div>
        <Curve key={night.start} night={night} threshold={target}/></>:<p className="no-data">{busy?'Loading the night forecast…':'No complete forecast. Check temperatures locally.'}</p>}
        <button className="sheet-action" onClick={()=>go('nursery')}>Compare three nights <Glyph name="next" size={17}/></button>
      </section>
      <Dispatch key={version} {...props}/>
    </div>
    <Ledger {...props}/>
  </div>
}
