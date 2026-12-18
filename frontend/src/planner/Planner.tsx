import { useState } from 'react'
import { CityPicker, LimitEditor } from './Settings'
import { Comparison } from './Comparison'
import { Now, Timeline, WindowCard } from './ForecastView'
import { Icon } from './Icons'
import { Schedule, SaveJob } from './Schedule'
import { fits, distance, hour, placeName, profiles, shifts, time, windows, type Job, type Plan, type Shift } from './model'
import { load, persist } from './storage'
import { review, useWeather } from './useWeather'
import './planner.css'

export function Planner({openDesk}:{openDesk:()=>void}) {
  const [state,setState] = useState(load)
  const {plan,jobs,recent,sites} = state
  const {place,task,shift,duration,limits} = plan
  const [saved,setSaved] = useState(true)
  const [board,showBoard] = useState(false)
  const [dialog,show] = useState<'city'|'compare'|'limits'|number|null>(null)
  const [editing,edit] = useState<Job>()
  const [start,select] = useState<number|null>(null)
  const weather = useWeather(place,jobs,sites)
  const active = jobs.filter(job=>job.start+job.duration*hour>weather.now)
  const {busy,failed,data} = weather.read(place)
  const reviewCount = active.filter(job=>review(job,weather).attention).length
  const slots = data?windows(data,plan,weather.now):[]
  const slot = slots.find(s=>s.start===start) ?? slots.find(fits) ?? slots.find(s=>s.inShift) ?? slots[0]
  const draft = slots.find(s=>s.start===dialog)
  function update(patch:Partial<typeof state>) {
    const next = {...state,...patch}
    setState(next)
    setSaved(persist(next))
  }
  function configure(next:Plan) {
    const swapped = sites.map(p=>p.id===next.place.id ? place : p)
    update({plan:next,sites:swapped,recent:[next.place,...recent.filter(p=>p.id!==next.place.id)].slice(0,5)})
    select(null)
    show(null)
  }
  function navigate(toBoard:boolean) {
    showBoard(toBoard)
    if (toBoard) edit(undefined)
    window.scrollTo({top:0,behavior:'instant'})
  }
  function save(name:string) {
    if (!draft || !fits(draft) || draft.start<=Date.now() || busy) return
    const job = {...plan,start:draft.start,name,booked:draft.check?.worst,id:editing?.id??crypto.randomUUID()}
    update({jobs:[...jobs.filter(j=>j.id!==job.id),job]})
    show(null)
    navigate(true)
  }

  return <div className="planner">
    <header><div className="fw-wrap fw-header">
      <div className="fw-brand"><Icon name="brand" size={29}/>FrostWatch</div>
      <nav aria-label="Workspace">
        <a href="/" className="nw-back">Night watch</a>
        <button aria-pressed={!board} onClick={()=>navigate(false)}>Planner</button>
        <button aria-pressed={board} onClick={()=>navigate(true)}><Icon name="calendar"/>Schedule <b>{jobs.length}</b></button>
      </nav>
    </div></header>
    <main className="fw-wrap">
      {!saved && <p role="alert">Storage unavailable. Changes will be lost when you leave this page.</p>}
      {reviewCount>0 && <div className="fw-alert" role="status">{reviewCount} scheduled {reviewCount===1?'job needs':'jobs need'} a forecast review.
        {!board && <button onClick={()=>navigate(true)}>View schedule</button>}</div>}
      {board?<Schedule jobs={jobs} weather={weather} remove={id=>update({jobs:jobs.filter(j=>j.id!==id)})}
        record={(id,outcome)=>update({jobs:jobs.map(j=>j.id===id?{...j,outcome}:j)})}
        create={()=>navigate(false)} edit={job=>{
          configure({place:job.place,duration:job.duration,limits:job.limits,task:job.task,shift:job.shift})
          if (job.start+hour*job.duration>weather.now) edit(job)
          navigate(false)
        }}/>:
      <>
        {editing && <div className="fw-alert">Rescheduling {editing.name}<button onClick={()=>navigate(true)}>Cancel edit</button></div>}
        <div className="fw-intro">
          <div><h1>When can you work outdoors?</h1>
            <p>Find a forecast window for deliveries, field work or events across India.</p>
          </div>
          <button className="fw-place" onClick={()=>show('city')} aria-label={'Change location, '+placeName(place)}>
            <Icon name="pin" size={22}/><span>{placeName(place)}<small>Search cities & towns in India</small></span><Icon name="arrow"/>
          </button>
        </div>
        <section className="fw-settings" aria-label="Work plan">
          <label>Activity<select value={task} onChange={e=>configure({...plan,task:e.target.value,limits:profiles[e.target.value]})}>
            {Object.keys(profiles).map(p=><option key={p}>{p}</option>)}
          </select></label>
          <label>Duration<select value={duration} onChange={e=>configure({...plan,duration:Number(e.target.value)})}>
            {[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n} hour{n>1?'s':''}</option>)}
          </select></label>
          <label>Working hours · IST<select value={shift} onChange={e=>configure({...plan,shift:e.target.value as Shift})}>
            {Object.entries(shifts).map(([key,[a,b]])=><option key={key} value={key}>{key}{key==='Any time'?'':' · '+a+':00–'+b+':00'}</option>)}
          </select></label>
          <button onClick={()=>show('limits')}><Icon name="tune"/>Edit limits</button>
          <small>Rain / snow ≤ {limits.rain}% · Feels like {limits.cold} to {limits.hot}°C · Gusts ≤ {limits.gust} km/h · Visibility ≥ {distance(limits.view)} · No thunderstorms</small>
        </section>
        {data && slot?<div className="fw-results">
          <Now reading={data.current}/>
          <WindowCard slots={slots} slot={slot} plan={plan} add={()=>show(slot.start)} select={select} disabled={busy} editing={!!editing}/>
        </div>:<section className="fw-loading" role="status">
          <h2>{failed?'Weather unavailable for ':'Checking the forecast for '}{place.name}</h2>
          <p>{failed?'We couldn’t verify a fresh forecast. Check your connection or try another city.':'Loading current conditions and hourly forecasts from Open-Meteo…'}</p>
        </section>}
        <div className="fw-source">
          <small>{place.name} · {place.lat.toFixed(3)}° N, {place.lon.toFixed(3)}° E{data?' · Checked '+time(data.fetched)+' IST':''}</small>
          <button onClick={weather.refresh} disabled={weather.refreshing}><Icon name="refresh" size={15}/>{weather.refreshing?'Checking…':'Refresh'}</button>
        </div>
        <Comparison plan={plan} weather={weather} sites={sites} add={()=>show('compare')}
          remove={id=>update({sites:sites.filter(p=>p.id!==id)})}
          choose={p=>configure({...plan,place:p})} select={select}/>
        {!!slot && <Timeline slots={slots} plan={plan} selected={slot} select={select}
          add={()=>show(slot.start)} disabled={busy} editing={!!editing}/>}
      </>}
      <p className="fw-disclaimer">Use your own operating limits. These estimates cover one location, not a route. Check local conditions and <a href="https://mausam.imd.gov.in/" target="_blank" rel="noreferrer">IMD warnings</a> before departure.</p>
    </main>
    <footer className="fw-wrap">
      <span>Forecasts by <a href="https://open-meteo.com/" rel="noreferrer">Open-Meteo</a> · India directory adapted from <a href="https://www.geonames.org/" rel="noreferrer">GeoNames</a> · <a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer">CC BY 4.0</a></span>
      <span><button onClick={openDesk}>Delhi shuttle desk</button> · <a href="?view=examples">Winter examples</a></span>
    </footer>
    {dialog==='compare' && <CityPicker recent={recent} close={()=>show(null)} exclude={[place,...sites]}
      choose={p=>{update({sites:[...sites,p]});show(null)}}/>}
    {dialog==='city' && <CityPicker recent={recent} close={()=>show(null)} choose={p=>configure({...plan,place:p})}/>}
    {dialog==='limits' && <LimitEditor plan={plan} close={()=>show(null)} apply={configure}/>}
    {typeof dialog==='number' && <SaveJob plan={plan} start={dialog} initial={editing} values={draft && fits(draft) && !busy?draft.check?.worst:undefined}
      save={save} close={()=>show(null)}/>}
  </div>
}
