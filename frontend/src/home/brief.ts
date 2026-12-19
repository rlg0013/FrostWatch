import {date,time} from '../planner/model.ts'
import {allocate,nightStart,stamp,type Site,type Entry,type Night} from '../nursery/model.ts'
import {nurseryLoads,pickupMorning,visibility,type Slot} from '../transport/model.ts'

export function shiftBrief(site:Site,entries:Entry[],night:Night|null,now:number,slot:Slot){
  const morning=pickupMorning(now)
  const rows=nurseryLoads(site,entries,morning,now)
  const work=allocate(site,night,entries,nightStart(now))
  const first=work.queue.find(row=>row.loggedCold||(!row.entry&&row.review))
  const ready=rows.reduce((sum,r)=>sum+r.load.ready,0)
  const pending=rows.filter(r=>!r.load.inspected).length
  const stops=slot.points.map(p=>p.place.name+' '+time(p.due)+' · '+
    (p.sample?visibility(p.sample.metres):'No estimate')+(p.flag?' · '+p.flag:''))
  const issue=slot.points.some(p=>p.report)?'Local fog hold. Recheck with the driver.':
    slot.points.length===1?'Drop-off not selected. Arrival visibility unknown.':
    !slot.complete?'Missing visibility. Check locally.':
    slot.flagged?'Review fog or low visibility before planning this trip.':
    'Check actual visibility with the driver before departure.'
  return ['FrostWatch · '+site.place.name+' · '+stamp(now)+' IST',
    '', 'NURSERY · '+date(nightStart(now)),
    night?'Outdoor low '+night.low.temp+'°C at '+stamp(night.low.at)+'. Verify at tray height.':'No complete night forecast. Check temperatures locally.',
    ...(first?[first.batch.label+' · '+(first.loggedCold?'Recheck tray temperature':first.review?.label)+' · '+first.batch.target+'°C review point']:[]),
    ...(work.shortage?['Short of shelter for '+work.shortage+' trays.']:[]),
    '', 'PICKUP · '+date(morning),
    rows.length?ready+' trays released · '+pending+' batches unconfirmed':'No nursery batches recorded.',
    ...rows.map(({load})=>load.label+' · '+(load.inspected?load.ready+' ready, '+load.held+' held':'Release unconfirmed')),
    '',...stops,issue,'Planning only. Confirm the load and local conditions before dispatch.'].join('\n')
}
