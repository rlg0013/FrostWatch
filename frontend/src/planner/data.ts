import { hour, nextHour, type Forecast, type Hour, type Place } from './model.ts'

const normalized = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f\u200c\u200d]/g, '').normalize('NFC').toLowerCase().trim()
const aliases: Record<string,string> = {
  vishakhapatnam: 'visakhapatnam', vishakapatnam:'visakhapatnam',
  bangalore: 'bengaluru', bombay: 'mumbai', calcutta: 'kolkata', madras: 'chennai',
  gurgaon: 'gurugram', allahabad: 'prayagraj', mysore: 'mysuru', cochin: 'kochi',
  trivandrum: 'thiruvananthapuram', baroda: 'vadodara', poona: 'pune',
  banaras: 'varanasi', pondicherry: 'puducherry', vizag: 'visakhapatnam', mangalore: 'mangaluru',
}
const number = (v:unknown, min:number, max:number):v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
export const validPlace = (p:Place) => !!p && Number.isSafeInteger(p.id) && p.id > 0 &&
  typeof p.name === 'string' && p.name.length > 0 && typeof p.state === 'string' &&
  number(p.lat, 6, 38) && number(p.lon, 68, 98)
export type LocalPlace = Place & { variants?:string[] }
export function directory(rows:[number,string,string,number,number,string[]?][]): LocalPlace[] {
  return rows.map(([id,name,state,lat,lon,variants])=>({id,name,state,lat,lon,variants})).filter(validPlace)
}
export function search(places:LocalPlace[], term:string) {
  const query = normalized(term).replace(/,\s*/g,' ')
  if (!query) return places.slice(0,10)
  const matches = Object.entries(aliases).flatMap(([a,b])=>a.startsWith(query)?[b]:b.startsWith(query)?[a]:[])
  const groups:Place[][] = [[],[],[],[]]
  for (const place of places) {
    const name = normalized(place.name)
    const text = name+' '+normalized(place.state)
    if (name===query || place.variants?.some(v=>normalized(v)===query)) groups[0].push(place)
    else if (text.startsWith(query) || place.variants?.some(v=>normalized(v).startsWith(query))) groups[1].push(place)
    else if (matches.includes(name)) groups[2].push(place)
    else if (text.includes(query)) groups[3].push(place)
  }
  return groups.flat().slice(0,16)
}
export async function request(url:string, signal:AbortSignal) {
  const response = await fetch(url, {signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),
    credentials:'omit', referrerPolicy:'no-referrer', redirect:'error'})
  if (!response.ok) throw Error('Source unavailable')
  return response.json()
}
export async function lookup(term:string, signal:AbortSignal):Promise<Place[]> {
  const params = new URLSearchParams({name:term.trim(), countryCode:'IN', count:'25', language:'en', format:'json'})
  const data = await request('https://geocoding-api.open-meteo.com/v1/search?'+params,signal)
  const results: {id:number; country_code:string; feature_code:string; name:string; admin1:string; latitude:number; longitude:number}[] = data.results ?? []
  return results.filter(row=>row.country_code==='IN' && /^PPL(?!H|Q|W)/.test(row.feature_code))
    .map(row=>({id:row.id,name:row.name,state:row.admin1??'India',lat:row.latitude,lon:row.longitude})).filter(validPlace)
}

const codes = new Set([0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99])
const temp = (n:unknown) => number(n,-100,100)
const validUnits = (units:Record<string,string>) => units?.time==='unixtime' && units.visibility==='m'
  && units.wind_gusts_10m==='km/h' && units.apparent_temperature==='°C' && units.weather_code==='wmo code'
type WeatherPayload = {
  utc_offset_seconds:number
  current_units: Record<string,string>
  hourly_units: Record<string,string>
  current:Record<string,number>
  hourly:Record<string,number[]>
}

export function parseWeather(raw:WeatherPayload, now:number):Forecast {
  const {current:c,hourly:h,current_units:cu,hourly_units:hu} = raw
  if (raw.utc_offset_seconds!==19800 || !validUnits(hu) || hu.precipitation_probability!=='%' ||
    !Array.isArray(h?.time) || !Number.isSafeInteger(c?.time) ||
    now-c.time*1000 > hour/2 || c.time*1000-now>60000) throw Error('Outdated or invalid weather data')
  const current = c.interval===900 && (c.is_day===1 || c.is_day===0) && validUnits(cu) && cu.temperature_2m==='°C' && cu.precipitation==='mm' &&
    temp(c.temperature_2m) && temp(c.apparent_temperature) && number(c.visibility,0,500000) &&
    number(c.wind_gusts_10m,0,500) && codes.has(c.weather_code) && number(c.precipitation,0,2000)
    ? {time:c.time*1000,temp:c.temperature_2m,feels:c.apparent_temperature,view:c.visibility,
      gust:c.wind_gusts_10m,code:c.weather_code,wet:c.precipitation,day:c.is_day===1} : null
  const hours:Hour[] = []
  // Precipitation probability and gust maxima describe the preceding hour.
  // For point estimates check both edges of each interval, including its end.
  for (let i=1;i<h.time.length;i++) {
    const start = h.time[i-1]*1000
    const rain=h.precipitation_probability?.[i], gust=h.wind_gusts_10m?.[i]
    const from=h.apparent_temperature?.[i-1], to=h.apparent_temperature?.[i]
    const v1=h.visibility?.[i-1], v2=h.visibility?.[i]
    const a=h.weather_code?.[i-1], b=h.weather_code?.[i]
    if (!Number.isSafeInteger(h.time[i-1]) || !Number.isSafeInteger(h.time[i]) ||
        start!==nextHour(start-hour) || start+hour!==h.time[i]*1000 ||
        !number(rain,0,100) || !number(gust,0,500) || !temp(from) || !temp(to) ||
        !number(v1,0,500000) || !number(v2,0,500000) || !codes.has(a) || !codes.has(b)) continue
    hours.push({start,rain,gust,hot:Math.max(from,to),cold:Math.min(from,to),
      view:Math.min(v1,v2), storm:a>=95 || b>=95})
  }
  if (!hours.some(row=>row.start>=nextHour(now) && row.start<nextHour(now)+24*hour)) throw Error('Missing forecast')
  return {current,hours,fetched:now}
}
export async function getForecast(place:Place, signal:AbortSignal) {
  const query = new URLSearchParams({
    latitude:String(place.lat),longitude:String(place.lon),
    current:'visibility,temperature_2m,apparent_temperature,precipitation,wind_gusts_10m,weather_code,is_day',
    hourly:'visibility,precipitation_probability,apparent_temperature,wind_gusts_10m,weather_code',
    timeformat:'unixtime',timezone:'Asia/Kolkata',forecast_days:'3',
  })
  return parseWeather(await request('https://api.open-meteo.com/v1/forecast?'+query,signal),Date.now())
}
