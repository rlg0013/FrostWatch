import { useEffect, useRef, useState } from 'react'
import { Drawer } from '../components/Drawer'
import { directory, lookup, search, type LocalPlace } from './data'
import { distance, placeName, profiles, type Place, type Plan } from './model'

export function CityPicker({choose, close, recent, exclude=[], title}: {
  choose:(place:Place)=>void; close:()=>void; recent:Place[]; exclude?:Place[]; title?:string
}) {
  const [places, setPlaces] = useState<LocalPlace[]>([])
  const [term, setTerm] = useState('')
  const [online, setOnline] = useState<{term:string; rows?:Place[]; error?:boolean}>()
  const [failed, setFailed] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(()=>{
    input.current?.focus()
    const controller = new AbortController()
    fetch('/india-places.json',{signal:controller.signal}).then(r=>r.json()).then(directory)
      .then(setPlaces).catch(()=>{ if (!controller.signal.aborted) setFailed(true) })
    return ()=> controller.abort()
  },[])
  const local = search(places,term).map(({id,name,state,lat,lon})=>({id,name,state,lat,lon}))
  const query = term.trim()
  const remote = query.length>=3 && (local.length<6 || failed)
  useEffect(()=>{
    if (!remote) return
    const controller = new AbortController()
    const timer = setTimeout(()=>{
      lookup(query,controller.signal).then(rows=>{
        if (!controller.signal.aborted) setOnline({term:query,rows})
      }).catch(()=>{
        if (!controller.signal.aborted) setOnline({term:query,error:true})
      })
    },500)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[remote,query])
  const extra = remote && online?.term===query ? online : null
  const list = [...new Map([...(query?[]:recent), ...local, ...extra?.rows??[]].map(p=>[p.id,p])).values()].filter(p=>!exclude.some(other=>other.id===p.id))
  return <Drawer titleId="city-title" closeLabel="Close" onClose={close}>
    <div className="drawer-body">
      <h2 id="city-title">{title??(exclude.length?'Add a different city to compare':'Choose a location in India')}</h2>
      <input type="search" ref={input} placeholder="Search city or town" aria-label="Search city or town"
        value={term} onChange={e=>setTerm(e.target.value)} maxLength={80}
        onKeyDown={e=>{if(e.key==='Enter' && list.length && query) choose(list[0])}}/>
      <small>{failed?'Local list unavailable.':places.length?places.length.toLocaleString('en-IN')+' places in the directory.':'Loading directory…'} Try a local spelling like मुंबई or কলকাতা. Less common searches also go to Open-Meteo after 3 letters.</small>
      <strong aria-live="polite">{!query?'Recent & popular places':remote && !extra?'Searching India…':list.length?'Matching places':'No new matches. Try a nearby town or another spelling.'}</strong>
      {extra?.error && <small>Online search unavailable. Showing local matches only.</small>}
      <div className="fw-places">{list.map(p=><button key={p.id} onClick={()=>choose(p)}>
        <span>{placeName(p)}</span><small>{p.lat.toFixed(3)}° N · {p.lon.toFixed(3)}° E</small>
      </button>)}</div>
    </div>
  </Drawer>
}

export function LimitEditor({plan,apply,close}: {plan:Plan;apply:(plan:Plan)=>void;close:()=>void}) {
  const [limits,set] = useState(plan.limits)
  const fields = [
    ['rain','Maximum chance of rain or snow',0,100,5,'%'],
    ['gust','Maximum wind gust',5,100,5,' km/h'],
    ['view','Minimum visibility',100,10000,100,''],
    ['hot','Maximum feels-like temperature',10,55,1,'°C'],
    ['cold','Minimum feels-like temperature',-20,25,1,'°C'],
  ] as const
  return <Drawer titleId="limit-title" closeLabel="Cancel" onClose={close}>
    <div className="drawer-body">
      <h2 id="limit-title">Weather limits for {plan.task.toLowerCase()}</h2>
      <p>Use your team’s own rules. The presets are examples. A thunderstorm forecast always rules out a start.</p>
      {fields.map(([key,label,min,max,step,unit])=><label className="fw-range" key={key}>
        {label}<b>{key==='view'?distance(limits.view):limits[key]+unit}</b>
        <input type="range" min={min} max={max} step={step} value={limits[key]} onChange={e=>set({...limits,[key]:Number(e.target.value)})}/>
      </label>)}
      {limits.cold>limits.hot && <p role="alert">The minimum must be below or equal to the maximum.</p>}
      <button className="fw-primary" disabled={limits.cold>limits.hot} onClick={()=>apply({...plan,limits})}>Apply limits</button>
      <button onClick={()=>set(profiles[plan.task])}>Restore preset</button>
    </div>
  </Drawer>
}
