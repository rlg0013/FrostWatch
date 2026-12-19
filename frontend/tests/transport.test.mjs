import {shiftBrief} from '../src/home/brief.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { isAuthorized } from '@cedar-policy/cedar-wasm/nodejs'
import { hour } from '../src/planner/model.ts'
import { checkpoints, compare, nurseryLoads, pickupMorning, pickupSheet, trayCount } from '../src/transport/model.ts'
import { checkPolicy } from '../src/transport/policy.ts'
import { parseVisibility } from '../src/transport/weather.ts'

const am=Date.parse('2026-12-19T08:00:00+05:30')
const now=am+60000
const origin={id:1,name:'Ludhiana',lat:30.912,lon:75.8538,state:'Punjab'}
const via={...origin,id:2,name:'Phagwara'}
const destination={...origin,id:3,name:'Jalandhar'}
const batch={id:'a',crop:'Capsicum',label:'Bay A',trays:110,target:12}
const site={place:origin,batches:[batch]}
const entry={place:origin,batch,held:15,start:am-14*hour}
const current=(entries=[entry],at=now)=>nurseryLoads(site,entries,am,at)[0].load
const stops=checkpoints(origin,{destination,hours:2,via,viaHours:1})
function feed() {
  return {
    current_units:{time:'unixtime'},utc_offset_seconds:19800,current:{time:now/1000},
    hourly_units:{time:'unixtime',weather_code:'wmo code',visibility:'m'},
    hourly:{time:Array.from({length:12},(_,i)=>(am+i*hour)/1000),visibility:Array(12).fill(3000),weather_code:Array(12).fill(0)}
  }
}
function slots(change=()=>{},holds={}) {
  const raw=feed()
  change(raw.hourly)
  const data=parseVisibility(feed(),now)
  return compare(stops,{1:data,2:parseVisibility(raw,now),3:data},now,holds)
}
const permit=(slot,load=current(),qty=90,cap=90)=>checkPolicy(isAuthorized,load,slot,qty,cap)

test('collection dates and time options roll over in IST, including midnight and 16:00',()=>{
  assert.equal(pickupMorning(am-7*hour),am)
  assert.equal(pickupMorning(am+8*hour-1),am)
  assert.equal(pickupMorning(am+8*hour),am+24*hour)
  assert.equal(slots()[0].at,am+hour)
  assert.equal(slots().at(-1).at,am+8*hour)
})
test('only the same place, batch, tray count and previous night can supply a completed inspection',()=>{
  assert.equal(current().ready,95)
  assert.equal(current([{...entry,held:0}]).ready,110)
  assert.equal(current([entry],am-1).inspected,false)
  for (const changed of [{place:via},{start:am-38*hour},{batch:{...batch,id:'b'}},
    {batch:{...batch,trays:115}},{held:null},{held:-1},{held:111}]) {
    const load=current([{...entry,...changed}])
    assert.equal(load.ready,0)
    assert.equal(load.inspected,false)
  }
})
test('visibility requires metres and an aligned, fresh and unambiguous forecast',()=>{
  const raw=feed()
  assert.throws(()=>parseVisibility(raw,now+hour))
  raw.hourly_units.visibility='km'
  assert.throws(()=>parseVisibility(raw,now))
  const duplicate=feed()
  duplicate.hourly.time[2]=duplicate.hourly.time[1]
  assert.throws(()=>parseVisibility(duplicate,now))
  assert.equal(slots(h=>{h.visibility[2]=0})[0].min,0)
})
test('intermediate weather is checked at expected arrival, not departure',()=>{
  const options=slots(h=>{h.visibility[2]=180})
  assert.equal(options[0].points[1].due,am+2*hour)
  assert.equal(options[0].match,false)
  assert.equal(options[1].match,true)
  assert.deepEqual(permit(options[0]).reasons,['visibility'])
  assert.equal(permit(options[1]).allowed,true)
})
test('Cedar blocks fog codes even with good visibility, and missing readings never become a match',()=>{
  for (const code of [45,48]) assert.equal(permit(slots(h=>{h.weather_code[2]=code})[0]).allowed,false)
  for (const bad of [null,NaN,-1]) {
    const slot=slots(h=>{h.visibility[2]=bad})[0]
    assert.equal(slot.complete,false)
    assert.ok(permit(slot).reasons.includes('forecast'))
  }
  assert.equal(permit(slots(h=>{h.visibility[2]=1000})[0]).allowed,true)
  const data=parseVisibility(feed(),now)
  const pickupOnly=compare([stops[0]],{1:data},now)[0]
  assert.ok(permit(pickupOnly).reasons.includes('route'))
  assert.equal(permit(compare(stops,{1:data,2:data,3:data},now+hour)[0]).allowed,false)
})
test('a local fog hold overrides every forecast slot for that pickup day only',()=>{
  for (const slot of slots(undefined,{2:now})) {
    assert.equal(slot.match,false)
    assert.deepEqual(permit(slot).reasons,['localFog'])
  }
  assert.equal(permit(slots(undefined,{2:now-24*hour})[0]).allowed,true)
  assert.equal(permit(slots(undefined,{4:now})[0]).allowed,true)
})
test('the actual Cedar engine blocks pending, fully held, oversized and zero loads',()=>{
  const slot=slots()[0]
  assert.ok(permit(slot,current([])).reasons.includes('inspection'))
  assert.equal(permit(slot,current([{...entry,held:110}])).allowed,false)
  assert.deepEqual(permit(slot,current(),96,105).reasons,['quantity'])
  assert.deepEqual(permit(slot,current(),92,90).reasons,['vehicle'])
  assert.equal(permit(slot,current(),0,90).allowed,false)
  assert.equal(permit(slot,current(),95,95).allowed,true)
  assert.throws(()=>checkPolicy(()=>({type:'failure'}),current(),slot,90,90))
  for (const bad of ['','0','Infinity','1.5','-3','1000001']) assert.equal(trayCount(bad),0)
})
test('pickup sheet shows actual held and leftover quantities with distinct pickup and drop-off times',()=>{
  const sheet=pickupSheet(slots()[0],current(),90,90,now)
  assert.match(sheet,/15 held · 95 available/)
  assert.match(sheet,/5 available trays outside this load/)
  assert.match(sheet,/Collect · 09:00 · Ludhiana/)
  assert.match(sheet,/Checkpoint · 10:00 · Phagwara/)
  assert.match(sheet,/Deliver · 11:00 · Jalandhar/)
})

test('shift brief carries real released tray counts, local holds and missing forecast through to dispatch',()=>{
  const brief=shiftBrief(site,[entry],null,now,slots(undefined,{2:now})[0])
  assert.match(brief,/95 ready, 15 held/)
  assert.match(brief,/Local fog hold/)
  assert.match(brief,/No complete night forecast/)
  const missing=shiftBrief(site,[],null,now,compare(stops,{},now)[0])
  assert.match(missing,/Release unconfirmed/)
  assert.match(missing,/Missing visibility/)
  assert.doesNotMatch(missing,/95 ready/)
})
