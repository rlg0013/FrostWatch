import test from 'node:test'
import assert from 'node:assert/strict'
import { hour } from '../src/planner/model.ts'
import { allocate, nightAt, nightStart, outlook, reviewTime, summarizeChecks } from '../src/nursery/model.ts'
import { readAir } from '../src/nursery/weather.ts'
import { reminders, shiftCalendar } from '../src/nursery/reminders.ts'
import { exportChecks, handoff } from '../src/nursery/report.ts'
import { newSite, switchSite } from '../src/nursery/store.ts'

const start=Date.parse('2026-12-18T18:00:00+05:30')
const now=start-hour
const p={id:1,name:'Ludhiana',state:'Punjab',lat:30.912,lon:75.8538}
const tray=(id,trays,crop,target)=>({id,label:id,trays,crop,target})
const a=tray('A',60,'Capsicum',12)
const b=tray('B',50,'Tomato',10)
const site={...newSite(p),capacity:75,batches:[b,a]}
const payload=()=>{
  const units={time:'unixtime',temperature_2m:'°C'}
  return {
    current:{time:now/1000,temperature_2m:16},current_units:units,
    hourly_units:units,utc_offset_seconds:19800,
    hourly:{time:Array.from({length:15},(_,i)=>(start+i*hour)/1000),
      temperature_2m:[15,14,13,12,11.9,11,10,9,8,8,7,7,8,9,10]},
  }
}
test('overview visibility uses metres and preserves the night forecast when visibility is missing or invalid',()=>{
  const raw=payload()
  raw.current_units.visibility='m'
  for(const metres of [0,750,9000]){
    raw.current.visibility=metres
    assert.equal(readAir(raw,now).visibility,metres)
  }
  for(const bad of [undefined,null,-1,Infinity,'1900']){
    raw.current.visibility=bad
    assert.equal(readAir(raw,now).visibility,undefined)
  }
  raw.current_units.visibility='km'
  raw.current.visibility=6
  const air=readAir(raw,now)
  assert.equal(air.visibility,undefined)
  assert.equal(outlook(air,now,start).low.temp,7)
})
const forecast=()=>readAir(payload(),now)
const night=outlook(forecast(),now,start)
const record={place:p,batch:b,at:now,start,covered:30,measured:8.1,outsideLow:7,held:null}

test('Indian overnight shifts survive midnight and roll forward at 08:00 IST',()=>{
  assert.equal(nightStart(start-10*hour),start)
  assert.equal(nightStart(start+6*hour),start)
  assert.equal(nightStart(start+14*hour-1),start)
  assert.equal(nightStart(start+14*hour),start+24*hour)
  assert.equal(nightAt(start+11*hour,2),start+48*hour)
})
test('raw 2m air, strict lower limits and staff preparation time control the first check',()=>{
  assert.equal(reviewTime(night,12,60).first.temp,11.9)
  assert.equal(reviewTime(night,12,60).by,start+3*hour)
  assert.equal(reviewTime(night,10,90).by,start+5.5*hour)
  assert.equal(reviewTime(night,7,0),null)
  assert.equal(night.low.at,start+10*hour)
  assert.equal(reviewTime(night,16,60).urgent,true)
})
test('during a shift only the current point and the future count, even at 07:59 IST',()=>{
  const at=start+14*hour-60000
  const data={...forecast(),current:{at:at-14*60000,temp:12},fetched:at}
  const current=outlook(data,at,start)
  assert.equal(current.low.temp,10)
  assert.equal(current.points.length,2)
  assert.equal(reviewTime(current,12,60).urgent,true)
  assert.equal(outlook(data,at+60000,start),null)
})
test('missing, repeated, misaligned, stale or wrong-unit data never results in an all clear',()=>{
  const raw=payload()
  raw.hourly.temperature_2m[5]=null
  assert.equal(outlook(readAir(raw,now),now,start),null)
  const data=forecast()
  data.hourly.push(data.hourly[0])
  assert.equal(outlook(data,now,start),null)
  assert.equal(outlook(forecast(),now+hour,start),null)
  const bad=payload()
  bad.hourly.time[5]+=60
  assert.equal(outlook(readAir(bad,now),now,start),null)
  assert.throws(()=>readAir(raw,now+hour))
  raw.hourly_units.temperature_2m='°F'
  assert.throws(()=>readAir(raw,now))
  const zero=payload()
  zero.hourly.temperature_2m[4]=0
  assert.equal(outlook(readAir(zero,now),now,start).low.temp,0)
})
test('a 75-tray shelter leaves 35 outstanding, zero is different from unknown capacity',()=>{
  const work=allocate(site,night,[],start)
  assert.deepEqual(work.queue.map(r=>[r.batch.id,r.suggested]),[['A',60],['B',15]])
  assert.equal(work.shortage,35)
  assert.equal(allocate({...site,capacity:null},night,[],start).shortage,null)
  assert.equal(allocate({...site,capacity:0},night,[],start).shortage,110)
  assert.equal(allocate(site,null,[record],start).shortage,null)
})
test('actual sheltered trays count once, even when the forecast warms or the reported count exceeds capacity',()=>{
  const work=allocate(site,night,[record],start)
  assert.deepEqual(work.queue.map(r=>[r.batch.id,r.suggested]),[['B',20],['A',25]])
  assert.equal(work.shortage,35)
  assert.equal(work.covered,30)
  const warm={...night,points:[{at:start,temp:18}]}
  assert.equal(allocate(site,warm,[record],start).pending,20)
  assert.equal(allocate(site,warm,[{...record,measured:14}],start).pending,0)
  assert.equal(allocate({...site,capacity:20},night,[record],start).shortage,80)
  assert.equal(allocate(site,night,[{...record,start:start-24*hour}],start).covered,0)
})
test('location switching retains each nursery and isolates night records',()=>{
  const original={sites:[site],entries:[record]}
  const changed=switchSite(original,{...p,id:2,name:'Other'})
  assert.equal(changed.sites[0].batches.length,0)
  assert.equal(allocate({...site,place:changed.sites[0].place},night,[record],start).covered,0)
  const restored=switchSite(changed,p)
  assert.deepEqual(restored.sites[0],site)
  assert.equal(restored.sites.length,2)
  assert.deepEqual(restored.entries,original.entries)
})
test('handoff includes the actual shortfall and a time in each crew language',()=>{
  const work=allocate(site,night,[record],start)
  for (const lang of ['en','hi','pa']) {
    const msg=handoff(site,night,work,lang)
    assert.match(msg,/35/)
    assert.match(msg,/21:00/)
    assert.match(msg,/30\/50/)
  }
})
test('CSV guards spreadsheet formulas, and unreported outcomes never count as zero holds',()=>{
  const item={...record,batch:{...b,label:' =1,2'},held:0}
  const csv=exportChecks([item])
  assert.ok(csv.includes('"\' =1,2"'))
  assert.ok(csv.includes('2026-12-18 18:00'))
  assert.deepEqual(summarizeChecks([record,item]),{completed:1,held:0,total:50})
})

test('shift calendar groups concurrent checks, folds UTF-8 and excludes past alarms',()=>{
  const extra={...a,id:'C',label:'नर्सरी, 1\nBEGIN:VEVENT'}
  const same={...site,batches:[a,b,extra]}
  const work=allocate(same,night,[],start)
  const times=reminders(night,work).map(r=>r.at)
  assert.deepEqual(times,[start+3*hour,start+6*hour,start+14*hour])
  const ics=shiftCalendar(same,night,work)
  assert.equal(ics.split('\r\nBEGIN:VEVENT').length,4)
  assert.match(ics,/DTSTART:20261218T153000Z/)
  assert.ok(ics.split('\r\n').every(line=>Buffer.byteLength(line)<=75))
  const urgent={...night,now:start+5*hour}
  const after=reminders(urgent,allocate(site,urgent,[],start))
  assert.deepEqual(after.map(r=>r.at),times.slice(1))
})
