import { Icon } from './Icons'
import { fits, jobDate, placeName, range, sharedStart, windows, type Place, type Plan } from './model'
import type { useWeather } from './useWeather'

export function Comparison({plan,sites,weather,choose,add,remove,select}:{
  plan:Plan; sites:Place[]; weather:ReturnType<typeof useWeather>; choose:(place:Place)=>void
  add:()=>void; remove:(id:number)=>void; select:(time:number)=>void
}) {
  const rows = [plan.place,...sites].map(place=>{
    const {data,failed,busy} = weather.read(place)
    const slots = data && !busy?windows(data,plan,weather.now):[]
    const earliest = slots.find(fits)
    return {place,slots,earliest,failed}
  })
  const shared = sharedStart(rows.map(r=>r.slots))
  const ready = rows.every(r=>r.slots.length>0)
  const label = (start:number) => jobDate(start,plan.duration)+' · '+range(start,plan.duration)+' IST'
  return <section className="fw-comparison">
    <div className="fw-timeline-head">
      <div><h2>Compare locations</h2>
        <p>Find a time that works for teams in up to four cities under the same limits.</p></div>
      {sites.length<3 && <button onClick={add}><Icon name="plus"/>Add city</button>}
    </div>
    {sites.length>0 && <>
      <div className="fw-compare-grid">
        {rows.map(({place,slots,earliest,failed},i)=><div key={place.id}>
          <strong>{placeName(place)}</strong>
          <small>{earliest?'First fit':!slots.length?failed?'Weather unavailable':'Checking…':'No matching start'}</small>
          {earliest && <b>{label(earliest.start)}</b>}
          {i===0?<small>Selected for planning</small>:<div className="fw-actions">
            <button onClick={()=>choose(place)}>Plan here</button>
            <button onClick={()=>remove(place.id)} aria-label={'Remove '+place.name}>Remove</button>
          </div>}
        </div>)}
      </div>
      <div className="fw-readout" role="status">
        <b>{shared?'Earliest shared start · '+label(shared):ready?'No shared start in the next 24 hours.':'A forecast is needed for every location.'}</b>
        {shared && <button onClick={()=>select(shared)}>Use time for {plan.place.name}</button>}
      </div>
      <small>Each job is scheduled and rechecked for its own city.</small>
    </>}
  </section>
}
