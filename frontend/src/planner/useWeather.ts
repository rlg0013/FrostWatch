import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { getForecast } from './data.ts'
import { checkWindow, hour, type Job, type Forecast, type Place } from './model.ts'

type Entry = { data?:Forecast; failed?:boolean; tried:number }
export function useWeather(place:Place, jobs: Job[], sites:Place[]) {
  const [now,update] = useState(Date.now)
  const [entries,save] = useState<Record<number,Entry>>({})
  const [refresh,request] = useState(0)
  const pending = useRef(new Map<number, AbortController>())
  // Fetch at most once per city on a refresh, even when several jobs share it.
  const places = [place, ...sites, ...jobs.filter(j=>j.start+hour*j.duration>now).map(j=>j.place)]
  const getEntry = useEffectEvent((id:number)=>entries[id])
  const key = JSON.stringify(Array.from(new Map(places.map(p=>[p.id,p])).values()))
  useEffect(()=>{
    const tick = () => update(Date.now())
    const rollover = window.setTimeout(tick,hour - (now+hour/2)%hour + 10)
    const timer = window.setInterval(tick,30000)
    document.addEventListener('visibilitychange',tick)
    return ()=>{ clearTimeout(rollover); clearInterval(timer); document.removeEventListener('visibilitychange',tick) }
  },[now])
  useEffect(()=>{
    const requests = pending.current
    return ()=>{
      for (const controller of requests.values()) controller.abort()
      requests.clear()
    }
  },[])
  useEffect(()=>{
    const selected:Place[] = JSON.parse(key)
    const requests = pending.current
    for (const [id,controller] of requests) {
      if (!selected.some(p=>p.id===id) || document.hidden) {
        controller.abort()
        requests.delete(id)
      }
    }
    if (document.hidden) return
    const timer = window.setTimeout(()=>{
      for (const p of selected) {
        if (requests.has(p.id)) continue
        const last = getEntry(p.id)
        if (last && last.tried>=refresh && now-last.tried<(last.failed?2:15)*60000) continue
        const tried = Date.now()
        const controller = new AbortController()
        requests.set(p.id,controller)
        getForecast(p,controller.signal).then(data=>{
          if (!controller.signal.aborted) save(old=>({...old,[p.id]:{data,tried}}))
        }).catch(()=>{
          if (!controller.signal.aborted) save(old=>({...old,[p.id]:{failed:true,tried}}))
        }).finally(()=>{
          if (requests.get(p.id)===controller) requests.delete(p.id)
        })
      }
    },100)
    return ()=>clearTimeout(timer)
  },[key,refresh,now]) // entries are read at each tick, never restart sibling requests as they resolve
  function read(p:Place) {
    const entry = entries[p.id]
    const busy = !entry || entry.tried<refresh || now-entry.tried>=(entry.failed?2:15)*60000
    const failed = !!entry?.failed || (!!entry?.data && now-(entry.data.current?.time??entry.data.fetched)>hour/2)
    return {busy,failed,data: failed?undefined:entry?.data}
  }
  function refreshAll() {
    if (pending.current.size) return
    const t = Date.now()
    update(t)
    request(t)
  }
  return {now,read,refresh:refreshAll,refreshing:places.some(p=>read(p).busy)}
}

export function review(job:Job, weather:ReturnType<typeof useWeather>) {
  const {data,failed} = weather.read(job.place)
  const complete = job.start+hour*job.duration<=weather.now
  const check = data && checkWindow(data,job.start,job.duration,job.limits)
  const status = complete?'Ended':!data && !failed?'Checking…':!check?'Forecast unavailable':
    check.issues.length?'Needs review':'Fits limits'
  return {status,complete,check,updated:data?.fetched,attention:status==='Needs review'||status==='Forecast unavailable'}
}


