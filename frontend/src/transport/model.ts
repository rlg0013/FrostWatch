import { date, hour, placeName, time, type Place } from '../planner/model.ts'
import type { Entry, Site } from '../nursery/model.ts'

export const visibilityLimit = 1000
export type Reading = { at:number; metres:number; fog:boolean }
export type Forecast = { scheduled?:boolean; fetched:number; updated:number; readings:Reading[] }
export type Stop = { place:Place; offset:number }
export type Route = { destination?:Place; hours:number; via?:Place; viaHours:number }
export type Load = { label:string; total:number; held:number|null; ready:number; inspected:boolean }

// All possible starts are whole IST hours. Use the next pickup day once the last start passes.
export function pickupMorning(now:number) {
  const midnight = Math.floor((now+5.5*hour)/(24*hour))*24*hour-5.5*hour
  return midnight+(now>=midnight+16*hour?32:8)*hour
}

export function nurseryLoads(site:Site,entries:Entry[],morning:number,now:number) {
  return site.batches.map(batch=>{
    const entry=entries.find(r=>r.batch.id===batch.id && r.place.id===site.place.id &&
      r.start+14*hour===morning && r.batch.trays===batch.trays && r.batch.crop===batch.crop)
    const held=now>=morning && entry?.held!=null && Number.isSafeInteger(entry.held) &&
      entry.held>=0 && entry.held<=batch.trays?entry.held:null
    const load:Load={label:batch.label+' · '+batch.crop,total:batch.trays,held,
      ready:held==null?0:batch.trays-held,inspected:held!=null}
    return {id:batch.id,load,entry}
  })
}
export function trayCount(input:string) {
  const n=Number(input)
  return Number.isSafeInteger(n) && n>0 && n<=1000000?n:0
}
export function checkpoints(origin:Place,route:Route):Stop[] {
  const stops:Stop[]=[{place:origin,offset:0}]
  if (route.via && route.destination) stops.push({place:route.via,offset:route.viaHours})
  if (route.destination) stops.push({place:route.destination,offset:route.hours})
  return stops
}

export function usable(forecast:Forecast|undefined,now:number) {
  return !!forecast && now-forecast.updated<=hour/2 && now-forecast.fetched<=hour/2 && forecast.updated-now<=60000
}
export function compare(stops:Stop[],forecasts:Record<number,Forecast>,now:number,holds:Record<number,number>={}) {
  const morning=pickupMorning(now)
  return Array.from({length:9},(_,i)=>morning+i*hour).filter(at=>at>now).map(at=>{
    const points=stops.map(({place,offset})=>{
      const due=at+hour*offset
      const data=forecasts[place.id]
      const samples=usable(data,now)?data.readings.filter(r=>r.at===due):[]
      const sample=samples.length===1?samples[0]:null
      const logged=holds[place.id]
      const report=Number.isSafeInteger(logged) && pickupMorning(logged)===morning?logged:null
      const flag=report?'Local fog hold':!sample?'Missing':sample.fog?'Fog forecast':sample.metres<visibilityLimit?'Low visibility':null
      return {place,due,sample,flag,report}
    })
    const complete=points.length>=2 && points.every(p=>p.sample)
    const flagged=points.some(p=>p.report || (p.sample && p.flag))
    const min=Math.min(...points.map(p=>p.sample?.metres??Infinity))
    return {at,points,complete,flagged,min:complete?min:null,match:complete && !flagged}
  })
}
export type Slot=ReturnType<typeof compare>[number]
export const visibility=(m:number)=>m>=1000?(Math.floor(m/100)/10)+' km':Math.floor(m)+' m'

export function pickupSheet(slot:Slot,load:Load,quantity:number,capacity:number,checked:number) {
  const lines=['FrostWatch · Seedling pickup plan · '+date(slot.at)+' IST',
    load.label,quantity+' trays planned · vehicle capacity '+capacity,
    load.held==null?'External nursery confirmed '+load.ready+' trays':
      load.total+' checked · '+load.held+' held · '+load.ready+' available',
    load.ready-quantity+' available trays outside this load','',
    ...slot.points.map((p,i)=>(i===0?'Collect':i===slot.points.length-1?'Deliver':'Checkpoint')+
      ' · '+time(p.due)+' · '+placeName(p.place)+' · forecast visibility '+visibility(p.sample!.metres)),
    '','Forecast checked '+date(checked)+' '+time(checked)+' IST · Open-Meteo',
    'Recheck tray counts, local visibility and official warnings before departure.',
    'Planning only. This sheet does not authorize travel or reserve stock.']
  return lines.join('\n')
}
