import { request } from '../planner/data.ts'
import { hour, nextHour, type Place } from '../planner/model.ts'
import { minute, type Point, type Weather } from './model.ts'

type Payload = {
  utc_offset_seconds:number; current_units:Record<string,string>; hourly_units:Record<string,string>
  current:{time:number; temperature_2m:number; visibility?:number}; hourly:{time:number[]; temperature_2m:number[]}
}
const validTemp=(n:number)=>Number.isFinite(n) && n>=-90 && n<=65
export function readAir(raw:Payload,now:number):Weather {
  const {current,hourly,current_units:cu,hourly_units:hu}=raw
  if (raw.utc_offset_seconds!==19800 || cu?.temperature_2m!=='°C' || hu?.temperature_2m!=='°C' ||
    cu.time!=='unixtime' || hu.time!=='unixtime' || !Number.isSafeInteger(current?.time) ||
    now-current.time*1000>30*minute || current.time*1000-now>minute || !validTemp(current.temperature_2m) ||
    !Array.isArray(hourly?.time) || !Array.isArray(hourly.temperature_2m) ||
    hourly.time.length!==hourly.temperature_2m.length) throw Error('Missing or outdated forecast')
  const points:Point[]=[]
  hourly.time.forEach((stamp,i)=>{
    const at=stamp*1000, temp=hourly.temperature_2m[i]
    if (Number.isSafeInteger(stamp) && nextHour(at-hour)===at && validTemp(temp)) points.push({at,temp})
  })
  const v=current.visibility
  const visibility=cu.visibility==='m' && typeof v==='number' && Number.isFinite(v) && v>=0 && v<=500000?v:undefined
  return {current:{at:current.time*1000,temp:current.temperature_2m},visibility,hourly:points,fetched:now}
}
export async function getAir(place:Place,signal:AbortSignal) {
  const query=new URLSearchParams({latitude:String(place.lat),longitude:String(place.lon),
    current:'temperature_2m,visibility',hourly:'temperature_2m',timeformat:'unixtime',timezone:'Asia/Kolkata',forecast_days:'4'})
  return readAir(await request('https://api.open-meteo.com/v1/forecast?'+query,signal),Date.now())
}
