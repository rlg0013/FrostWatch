import type { Outcome } from './outcomes.ts'

export type Place = { id: number; name: string; state: string; lat: number; lon: number }
export type Limits = { rain: number; gust: number; hot: number; cold: number; view: number }
export type Hour = { start: number; rain: number; gust: number; hot: number; cold: number; view: number; storm: boolean }
export type Current = { time: number; temp: number; feels: number; view: number; gust: number; code: number; wet: number; day: boolean }
export type Forecast = { current: Current | null; hours: Hour[]; fetched: number }
export type Plan = { place: Place; task: string; duration: number; limits: Limits; shift: Shift }
export type Job = Plan & { outcome?:Outcome; booked?:Hour; id: string; name: string; start: number }
export const shifts = { 'Any time': [0,24], 'Morning': [6,12], 'Business hours': [9,18], 'Evening': [16,22] } as const
export type Shift = keyof typeof shifts
export const profiles: Record<string, Limits> = {
  'Deliveries': { rain: 40, gust: 40, hot: 38, cold: 5, view: 1000 },
  'Field work': { rain: 30, gust: 35, hot: 35, cold: 7, view: 500 },
  'Outdoor events': { rain: 20, gust: 30, hot: 34, cold: 10, view: 500 },
}
export const defaultPlan: Plan = {
  place: { id: 1275339, name: 'Mumbai', state: 'Maharashtra', lat: 19.0728, lon: 72.8826 },
  task: 'Deliveries', duration: 2, limits: profiles.Deliveries, shift: 'Any time',
}
export const hour = 3600000
const indiaOffset = 5.5 * hour
const clock = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hourCycle:'h23',hour:'2-digit',minute:'2-digit'})
const day = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'numeric',month:'short'})
export const time = (ms:number) => clock.format(ms)
export const date = (ms:number) => day.format(ms)
export const range = (ms:number,duration:number) => time(ms) + ' – ' + time(ms + duration*hour)
export const jobDate = (ms:number,duration:number) => date(ms)+(date(ms+duration*hour)!==date(ms)?' → '+date(ms+duration*hour):'')
export const distance = (m:number) => m >= 1000 ? Number((m/1000).toFixed(2)) + ' km' : m + ' m'
export const nextHour = (ms:number) => (Math.floor((ms+indiaOffset)/hour)+1)*hour-indiaOffset
export const placeName = (place:Place) => place.name === place.state ? place.name : place.name+', '+place.state
export function breaches(reading:Hour, limits:Limits):string[] {
  const issues:string[] = []
  if (reading.storm) issues.push('Thunderstorm forecast')
  if (reading.rain > limits.rain) issues.push('Precipitation chance ' + reading.rain + '%')
  if (reading.view < limits.view) issues.push('Visibility ' + distance(reading.view))
  if (reading.gust > limits.gust) issues.push('Gusts ' + reading.gust + ' km/h')
  if (reading.hot > limits.hot) issues.push('Feels as hot as ' + reading.hot + '°C')
  if (reading.cold < limits.cold) issues.push('Feels as cold as ' + reading.cold + '°C')
  return issues
}

export function summarize(hours:Hour[]): Hour {
  return {
    start: hours[0].start,
    rain: Math.max(...hours.map(h=>h.rain)), gust: Math.max(...hours.map(h=>h.gust)),
    view: Math.min(...hours.map(h=>h.view)), hot: Math.max(...hours.map(h=>h.hot)),
    cold: Math.min(...hours.map(h=>h.cold)), storm: hours.some(h=>h.storm),
  }
}

export function checkWindow(data: Forecast, start:number, duration:number, limits:Limits) {
  const rows = data.hours.filter(h=>h.start>=start && h.start<start+duration*hour)
  if (rows.length!==duration || rows.some((r,i)=>r.start!==start+i*hour)) return null
  const worst = summarize(rows)
  return { worst, issues: breaches(worst,limits) }
}

export function windows(data:Forecast, plan:Plan, now:number) {
  const [open, close] = shifts[plan.shift]
  return Array.from({length:24},(_,i)=>{
    const start = nextHour(now)+i*hour
    const localHour = new Date(start+indiaOffset).getUTCHours()
    const inShift = plan.shift==='Any time' || (localHour>=open && localHour+plan.duration<=close)
    return {start, inShift, check: checkWindow(data,start,plan.duration,plan.limits)}
  })
}

export function conditions(code:number) {
  if (code>=95) return 'Thunderstorms'
  if (code===85 || code===86 || (code>=71 && code<=77)) return 'Snow'
  if (code>=80) return 'Showers'
  if (code>=61) return 'Rain'
  if (code>=51) return 'Drizzle'
  if (code>=45) return 'Fog'
  return ['Clear sky','Mainly clear','Partly cloudy','Overcast'][code] ?? 'Weather estimate'
}

export function calendar(job:Job, now:number) {
  const utc = (ms:number) => new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')
  const escape = (s:string) => s.replace(/\\/g,'\\\\').replace(/[\r\n]+/g,' ').replace(/[;,]/g,'\\$&')
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//FrostWatch//Planner//EN','BEGIN:VEVENT',
    'UID:'+job.id+'@frostwatch.local','DTSTAMP:'+utc(now),'DTSTART:'+utc(job.start),
    'DTEND:'+utc(job.start+job.duration*hour),'SUMMARY:'+escape(job.name),
    'LOCATION:'+escape(placeName(job.place)),'DESCRIPTION:Check the latest local conditions before starting.',
    'END:VEVENT','END:VCALENDAR',''].join('\r\n')
}

export type Slot = ReturnType<typeof windows>[number]
export const fits = (slot:Slot) => slot.inShift && slot.check?.issues.length===0


export function sharedStart(cities:Slot[][]) {
  return cities[0]?.find(s=>fits(s) && cities.every(city=>city.some(other=>other.start===s.start && fits(other))))?.start
}

export function dispatchText(job:Job, status:string, issues:string[], checked:number) {
  return [job.name+' · '+placeName(job.place),jobDate(job.start,job.duration)+' · '+range(job.start,job.duration)+' IST',
    'Forecast at '+time(checked)+' IST · '+status, ...issues,'Check conditions on site before starting.'].join('\n')
}
