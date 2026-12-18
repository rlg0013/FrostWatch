import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { jobsCsv, totals, validOutcome } from '../src/planner/outcomes.ts'
import { directory, parseWeather, search } from '../src/planner/data.ts'
import {
  breaches, calendar, checkWindow, date, defaultPlan, dispatchText, fits, hour,
  jobDate, nextHour, sharedStart, time, windows,
} from '../src/planner/model.ts'

const now = Date.parse('2026-12-18T17:55:00Z') // 23:25 IST
const first = nextHour(now)
const row = {rain:20, gust:25, hot:29, cold:23, view:12000, storm:false}
const plan = {...defaultPlan,duration:3}
const mock = () => ({fetched:now,current:null,hours:Array.from({length:30},(_,i)=>({...row,start:first+i*hour}))})

test('India directory spans every state and UT with distinct IDs, aliases and local scripts',()=>{
  const items = directory(JSON.parse(readFileSync(new URL('../public/india-places.json',import.meta.url))))
  assert.ok(items.length>=7400)
  assert.equal(new Set(items.map(p=>p.id)).size,items.length)
  assert.equal(new Set(items.map(p=>p.state)).size,36)
  for (const [query, name] of [['Bangalore','Bengaluru'],['Kochi, Kerala','Kochi'],['Gurgaon','Gurugram'],
    ['मुंबई','Mumbai'],['কলকাতা','Kolkata'],['ಬೆಂಗಳೂರು','Bengaluru'],['vizag','Visakhapatnam']]) {
    assert.equal(search(items,query)[0].name,name)
  }
})

test('start times and cross-midnight job dates use IST even on UTC clients',()=>{
  assert.equal(time(first),'00:00')
  assert.equal(date(first),'19 Dec')
  assert.equal(jobDate(first-hour,3),'18 Dec → 19 Dec')
  assert.equal(nextHour(first),first+hour)
  assert.equal(windows(mock(),plan,now).length,24)
})

test('the entire job must fit inside both the chosen shift and the weather limits',()=>{
  const data=mock()
  data.hours[10].rain=80
  data.hours[14].storm=true
  const slots=windows(data,{...plan,shift:'Business hours'},now)
  assert.deepEqual(slots.filter(fits).map(s=>time(s.start)),['11:00','15:00'])
  assert.match(slots[9].check.issues[0],/80%/)
  assert.match(slots[12].check.issues[0],/Thunderstorm/)
  assert.equal(slots[16].inShift,false)
})

test('thresholds include equality, detect all breaches, and never accept a missing, duplicate or malformed hour',()=>{
  assert.deepEqual(breaches({...plan.limits,storm:false},plan.limits),[])
  assert.equal(breaches({rain:50,gust:80,cold:0,hot:45,view:1,storm:true},plan.limits).length,6)
  const data=mock()
  data.hours[1].start=data.hours[0].start
  assert.equal(checkWindow(data,first,3,plan.limits),null)
  data.hours.splice(1,1)
  assert.equal(checkWindow(data,first,3,plan.limits),null)
})

test('shared start checks every location and loose starts do not slip past missing cities',()=>{
  const a=mock(), b=mock()
  a.hours[1].storm=true
  b.hours[3].view=10
  const lists=[a,b].map(d=>windows(d,plan,now))
  assert.equal(sharedStart(lists),first+4*hour)
  assert.equal(sharedStart([...lists,[]]),undefined)
  assert.equal(sharedStart([]),undefined)
})

function payload() {
  const units = {time:'unixtime', visibility:'m', apparent_temperature:'°C', wind_gusts_10m:'km/h', weather_code:'wmo code'}
  return {utc_offset_seconds:19800,
    current_units:{...units,temperature_2m:'°C',precipitation:'mm'},
    hourly_units:{...units,precipitation_probability:'%'},
    current:{time:now/1000,visibility:1500,temperature_2m:0,apparent_temperature:-2,
      precipitation:0,weather_code:0,wind_gusts_10m:0,is_day:0,interval:900},
    hourly:{time:[0,1,2,3].map(i=>(first+i*hour)/1000),
      visibility:[3000,2000,500,8000], precipitation_probability:[99,0,25,10],
      apparent_temperature:[23,27,29,22],wind_gusts_10m:[99,0,20,30],weather_code:[1,0,2,95]},
  }
}

test('aligns preceding-hour probabilities and gusts with both endpoint temperatures and visibility',()=>{
  const data=parseWeather(payload(),now)
  assert.equal(data.current.temp,0)
  assert.deepEqual(data.hours[0],{start:first,view:2000,rain:0,gust:0,hot:27,cold:23,storm:false})
  assert.equal(data.hours[1].view,500)
  assert.equal(data.hours[2].storm,true)
})

test('freshness, units, missing rows and zero readings are distinct',()=>{
  const raw=payload()
  assert.throws(()=>parseWeather(raw,now+hour))
  assert.throws(()=>parseWeather(raw,now-hour))
  raw.current.temperature_2m=null
  raw.hourly.precipitation_probability[1]=null
  const data=parseWeather(raw,now)
  assert.equal(data.current,null)
  assert.equal(checkWindow(data,first,2,plan.limits),null)
  raw.hourly_units.visibility='km'
  assert.throws(()=>parseWeather(raw,now))
})

test('calendar writes UTC, escapes job names and exports an actionable dispatch message',()=>{
  const job={...plan,name:'Crew, A;\nLOCATION:other',start:first,id:'job-1'}
  const event=calendar(job,now)
  assert.match(event,/DTSTART:20261218T183000Z/)
  assert.match(event,/DTEND:20261218T213000Z/)
  assert.equal(event.split('\nLOCATION:').length,2)
  assert.ok(event.includes('SUMMARY:Crew\\, A\\; LOCATION:other'))
  assert.match(dispatchText(job,'Needs review',['Low visibility'],now),/Needs review\nLow visibility/)
})

test('reports use actual logged delays and keep the booked weather snapshot separate',()=>{
  const job={...plan,id:'x',name:'=1+1',start:first,booked:{...row,gust:0}}
  const jobs=[job,{...job,outcome:{result:'Weather delay',minutes:23}},{...job,outcome:{result:'Weather cancellation',minutes:0}}]
  assert.deepEqual(totals(jobs),{count:2,minutes:23,delayed:1,cancelled:1})
  const csv=jobsCsv(jobs)
  assert.ok(csv.includes("'=1+1"))
  assert.ok(csv.includes('2026-12-19 00:00'))
  assert.ok(csv.includes('"Weather delay","23","20","0"'))
  assert.equal(validOutcome({result:'Weather delay',minutes:-10}),false)
  assert.equal(validOutcome({result:'On time',minutes:12}),false)
  assert.equal(validOutcome(jobs[1].outcome),true)
})
