import { date, hour, nextHour, time, type Place } from '../planner/model.ts'

// Lower ends of the night growing ranges for post-emergence transplants.
// RLBCAU, Hi-tech Nursery and Quality Transplant Production, table 4.3.
// These are review points, never thresholds for predicting plant injury.
export const targets = { Capsicum:12, Cucumber:12, Tomato:10, Brinjal:10 } as const
export type Crop = keyof typeof targets
export const crops = Object.keys(targets) as Crop[]
export type Batch = { id:string; label:string; crop:Crop; trays:number; target:number }
export type Site = { place:Place; capacity:number|null; lead:number; batches:Batch[] }
export type Entry = {
  batch:Batch; place:Place; start:number; at:number; outsideLow:number|null
  covered:number; measured:number|null; held:number|null
}
export type Point = { at:number; temp:number }
export type Weather = { fetched:number; current:Point; hourly:Point[] }
export type Night = { start:number; end:number; points:Point[]; low:Point; now:number }

export const minute = 60000
const day = 24*hour
const offset = 5.5*hour
export function nightStart(now:number) {
  // At 08:00 IST switch from the night in progress to the coming evening.
  return Math.floor((now+offset-8*hour)/day)*day-offset+18*hour
}
export const nightLabel = (start:number) => date(start)+' – '+date(start+14*hour)
export const stamp = (ms:number) => date(ms)+' · '+time(ms)
export const nightKey = (start:number,id:string) => String(start)+'-'+id
export const nightAt = (now:number,index:number) => nightStart(now)+index*day

export function outlook(weather:Weather|undefined,now:number,start:number):Night|null {
  const end = start+14*hour
  if (!weather || now>=end || now-weather.current.at>30*minute || now-weather.fetched>30*minute) return null
  const points:Point[]=[]
  if (now>=start) points.push(weather.current)
  const begin=now>=start?nextHour(now):start
  for (let at=begin;at<=end;at+=hour) {
    const samples=weather.hourly.filter(p=>p.at===at)
    if (samples.length!==1) return null
    points.push(samples[0])
  }
  const low=points.reduce((a,b)=>b.temp<a.temp?b:a)
  return {start,end,points,low,now}
}

export function reviewTime(night:Night|null, target:number, lead:number) {
  const first=night?.points.find(p=>p.temp<target)
  if (!first || !night) return null
  const by=first.at-lead*minute
  const urgent=by<=night.now
  return {first,by,urgent,label:urgent?'Check now':'Check by '+time(by)}
}

export function allocate(site:Site, night:Night|null, entries:Entry[], start:number) {
  const records=entries.filter(e=>e.start===start && e.place.id===site.place.id)
  const rows=site.batches.map(batch=>{
    const entry=records.find(e=>e.batch.id===batch.id)
    const review=reviewTime(night,batch.target,site.lead)
    const loggedCold=entry?.measured!=null && entry.measured<batch.target
    const needsCheck=!!review || loggedCold
    const order=loggedCold?-1:review?.first.at??Infinity
    return {batch,entry,review,needsCheck,loggedCold,order}
  }).sort((a,b)=>a.order-b.order || b.batch.target-a.batch.target ||
    a.batch.label.localeCompare(b.batch.label,'en-IN',{numeric:true}))
  const covered=rows.reduce((s,r)=>s+(r.entry?.covered??0),0)
  let available=site.capacity==null?null:Math.max(0,site.capacity-covered)
  let pending=0
  const queue=rows.map(row=>{
    const remaining=row.needsCheck?row.batch.trays-(row.entry?.covered??0):0
    pending+=remaining
    const suggested=available==null || !night?null:Math.min(remaining,available)
    if (available!=null && suggested!=null) available-=suggested
    return {...row,remaining,suggested}
  })
  const shortage=site.capacity==null || !night?null:Math.max(0,pending-Math.max(0,site.capacity-covered))
  return {queue,covered,pending,shortage}
}
export type Work = ReturnType<typeof allocate>

export function summarizeChecks(entries:Entry[]) {
  const finished=entries.filter(r=>r.held!=null)
  return {completed:finished.length, held:finished.reduce((n,r)=>n+(r.held??0),0),
    total:finished.reduce((n,r)=>n+r.batch.trays,0)}
}
