import { request } from '../planner/data.ts'
import type { Place } from '../planner/model.ts'

// Only these GeoNames points are updated in the background. Other towns go directly to Open-Meteo.
const hubs = new Set([1264728,1278710,1274746,1268782,1259827])
export async function forecastFor<P,T extends {fetched:number}>(place:Place,signal:AbortSignal,parse:(raw:P,now:number)=>T) {
  const api=import.meta.env?.VITE_API_BASE_URL
  if (api && hubs.has(place.id)) {
    try {
      const payload:{data:{placeId:string;checked:number;forecast:P}}=await request(api+'/nursery/weather/'+place.id,AbortSignal.any([signal,AbortSignal.timeout(4000)]))
      const {placeId,checked,forecast}=payload.data
      const now=Date.now()
      if (String(place.id)===placeId && Number.isSafeInteger(checked) && checked<=now+60000 && now-checked<=1800000) {
        return {...parse(forecast,now),fetched:checked,scheduled:true}
      }
    } catch {
      signal.throwIfAborted()
    }
  }
  const query=new URLSearchParams({latitude:String(place.lat),longitude:String(place.lon),
    current:'temperature_2m,visibility',hourly:'temperature_2m,visibility,weather_code',forecast_days:'4',
    timezone:'Asia/Kolkata',timeformat:'unixtime'})
  const raw:P=await request('https://api.open-meteo.com/v1/forecast?'+query,signal)
  return {...parse(raw,Date.now()),scheduled:false}
}
