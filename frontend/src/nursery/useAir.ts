import { useEffect, useState } from 'react'
import type { Place } from '../planner/model'
import { getAir } from './weather'
import { minute, type Weather } from './model'

export function useAir(place:Place,enabled=true) {
  const [now,tick]=useState(Date.now)
  const [version,reload]=useState(0)
  const [result,save]=useState<{place:Place;version:number;data?:Weather}>()
  useEffect(()=>{
    const sync=()=>tick(Date.now())
    const timer=setInterval(sync,15000)
    document.addEventListener('visibilitychange',sync)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',sync)}
  },[])
  useEffect(()=>{
    if (!enabled) return
    const abort=new AbortController()
    let timer:number
    async function load() {
      if (document.hidden) return
      let data:Weather|undefined
      try { data=await getAir(place,abort.signal) }
      catch { /* Hide unverified forecasts until the next successful check. */ }
      if (abort.signal.aborted) return
      save({place,data,version})
      tick(Date.now())
      timer=window.setTimeout(load,(data?15:2)*minute)
    }
    function onVisible() {
      if (document.hidden) return
      clearTimeout(timer)
      reload(v=>v+1)
    }
    timer=window.setTimeout(load,80)
    document.addEventListener('visibilitychange',onVisible)
    return ()=>{ abort.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',onVisible) }
  },[place,version,enabled])
  const busy=!result || result.place!==place || result.version!==version
  return {now,busy,weather:busy?undefined:result.data,refresh:()=>reload(v=>v+1)}
}
