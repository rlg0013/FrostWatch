import { hour, time, type Job } from './model.ts'

export const outcomes = ['On time','Weather delay','Weather cancellation','Other disruption'] as const
export type Outcome = { result: typeof outcomes[number]; minutes:number }
export function validOutcome(value:Outcome) {
  return !!value && outcomes.includes(value.result) && Number.isSafeInteger(value.minutes) &&
    (value.result==='Weather delay'?value.minutes>0:value.minutes===0)
}
export function totals(jobs:Job[]) {
  const logged = jobs.flatMap(j=>j.outcome?[j.outcome]:[])
  return {
    count:logged.length, minutes:logged.reduce((sum,j)=>sum+j.minutes,0),
    cancelled:logged.filter(j=>j.result==='Weather cancellation').length,
    delayed:logged.filter(j=>j.result==='Weather delay').length,
  }
}

function quote(value:string|number) {
  const text = String(value).replace(/[\t\r\n]/g,' ')
  const prefix = typeof value==='string' && /^\s*[=+\-@]/.test(text) ? "'" : ''
  return '"'+prefix+text.replace(/"/g,'""')+'"'
}
export function jobsCsv(jobs:Job[]) {
  const ist = (ms:number) => new Date(ms+5.5*hour).toISOString().slice(0,10)+' '+time(ms)
  const header = ['Job','City','State','Activity','Start IST','End IST','Outcome','Weather delay (minutes)',
    'Booked peak rain or snow probability (%)','Booked peak gust (km/h)','Booked minimum visibility (m)',
    'Booked feels-like low (C)','Booked feels-like high (C)']
  const rows = jobs.map(({name,place,task,start,duration,outcome,booked})=>[
    name,place.name,place.state,task,ist(start),ist(start+duration*hour),outcome?.result??'',
    outcome?.result==='Weather delay'?outcome.minutes:'',booked?.rain??'',booked?.gust??'',
    booked?.view??'',booked?.cold??'',booked?.hot??'',
  ])
  return '\uFEFF'+[header,...rows].map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n'
}
