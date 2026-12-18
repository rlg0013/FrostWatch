import { request } from '../planner/data.ts'
import { hour, nextHour, type Place } from '../planner/model.ts'
import type { Forecast } from './model.ts'

type Payload={
  utc_offset_seconds:number;current:{time:number};current_units:{time:string}
  hourly_units:Record<string,string>; hourly:{time:number[];visibility:number[];weather_code:number[]}
}
const validCodes=new Set([0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99])
export function parseVisibility(raw:Payload,now:number):Forecast {
  const {hourly:h,hourly_units:u,current:c}=raw
  if (raw.utc_offset_seconds!==19800 || raw.current_units?.time!=='unixtime' ||
      !Number.isSafeInteger(c?.time) || now-c.time*1000>hour/2 || c.time*1000-now>60000 ||
      u?.time!=='unixtime' || u.visibility!=='m' || u.weather_code!=='wmo code' ||
      !Array.isArray(h?.time) || !Array.isArray(h.visibility) || !Array.isArray(h.weather_code) ||
      h.time.length!==h.visibility.length || h.time.length!==h.weather_code.length) throw Error('Unverified visibility')
  const readings:Forecast['readings']=[]
  const seen=new Set<number>()
  h.time.forEach((t,i)=>{
    const at=t*1000, metres=h.visibility[i], code=h.weather_code[i]
    if (!Number.isSafeInteger(t) || at!==nextHour(at-hour) || seen.has(at)) throw Error('Misaligned weather data')
    seen.add(at)
    if (Number.isFinite(metres) && metres>=0 && metres<=500000 && validCodes.has(code)) {
      readings.push({at,metres,fog:code===45 || code===48})
    }
  })
  if (!readings.length) throw Error('No usable forecast')
  return {updated:c.time*1000,fetched:now,readings}
}
export async function getVisibility(place:Place,signal:AbortSignal) {
  const params=new URLSearchParams({latitude:String(place.lat),longitude:String(place.lon),
    current:'visibility',hourly:'visibility,weather_code',forecast_days:'3',timezone:'Asia/Kolkata',timeformat:'unixtime'})
  return parseVisibility(await request('https://api.open-meteo.com/v1/forecast?'+params,signal),Date.now())
}
