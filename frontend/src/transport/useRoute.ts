import { useEffect, useState } from 'react'
import { validPlace } from '../planner/data'
import type { Place } from '../planner/model'
import type { Route, Forecast } from './model'
import { getVisibility } from './weather'

type Settings = Route & { pickupAt?:number; capacity:string; holds?:Record<number,number> }
function loadSettings(key:string):Settings {
  const empty={hours:2,viaHours:1,capacity:''}
  try {
    const settings:Settings=JSON.parse(localStorage.getItem(key)??'null')
    if (!settings || !Number.isInteger(settings.hours) || settings.hours<1 || settings.hours>6 ||
        typeof settings.capacity!=='string') return empty
    const {destination,via,viaHours}=settings
    if (destination && (!validPlace(destination) || key===storageKey(destination))) return empty
    if (via && (!destination || !validPlace(via) || key===storageKey(via) || via.id===destination.id ||
      !Number.isInteger(viaHours) || viaHours<1 || viaHours>=settings.hours)) return empty
    return settings
  } catch {return empty}
}
const storageKey=(p:Place)=>'frostwatch.transport.v1.'+p.id
export function useRoute(origin:Place) {
  const key=storageKey(origin)
  const [route,set]=useState(()=>loadSettings(key))
  const [failed,warn]=useState(false)
  function update(patch:Partial<Settings>) {
    const value={...route,...patch}
    if ('destination' in patch || 'via' in patch || 'hours' in patch || 'viaHours' in patch) delete value.pickupAt
    if (value.hours<=1) value.via=undefined
    value.viaHours=Math.max(1,Math.min(value.viaHours,value.hours-1))
    set(value)
    try {localStorage.setItem(key,JSON.stringify(value));warn(false)}
    catch {warn(true)}
  }
  return {route,update,failed}
}

type Snapshot={key:string;data:Record<number,Forecast>}
export function useVisibility(origin:Place,route:Route) {
  const [snapshot,save]=useState<Snapshot>()
  const [version,bump]=useState(0)
  const cities=JSON.stringify([origin,route.via,route.destination].filter(Boolean))
  const key=cities+version
  useEffect(()=>{
    const controller=new AbortController()
    const places:Place[]=JSON.parse(cities)
    let timer:number
    async function load() {
      if (document.hidden) return
      const results=await Promise.allSettled(places.map(p=>getVisibility(p,controller.signal)))
      if (controller.signal.aborted) return
      const data:Record<number,Forecast>={}
      results.forEach((r,i)=>{if(r.status==='fulfilled') data[places[i].id]=r.value})
      save({key,data})
      timer=window.setTimeout(load,(results.some(r=>r.status==='rejected')?2:15)*60000)
    }
    const resume=()=>{if (!document.hidden) bump(x=>x+1)}
    document.addEventListener('visibilitychange',resume)
    timer=window.setTimeout(load,100)
    return ()=>{clearTimeout(timer);controller.abort();document.removeEventListener('visibilitychange',resume)}
  },[key,cities])
  return {data:snapshot?.key===key?snapshot.data:{},busy:snapshot?.key!==key,refresh:()=>bump(x=>x+1)}
}
