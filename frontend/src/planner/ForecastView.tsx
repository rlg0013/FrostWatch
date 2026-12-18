import { useState } from 'react'
import { Icon, Sky } from './Icons'
import { conditions, date, jobDate, distance, range, time, fits, type Slot, type Current, type Hour, type Plan } from './model'

const status = (s:Slot) => !s.inShift?'Outside hours':!s.check?'Missing data':fits(s)?'Fits limits':'Over limit'

export function Now({reading}:{reading:Current|null}) {
  return <section className="fw-now">
    <div className="fw-kicker">Current weather {reading && <span>· {time(reading.time)} IST</span>}</div>
    {reading ? <>
      <div className="fw-temp"><Sky code={reading.code} day={reading.day}/>
        <div><strong>{Math.round(reading.temp)}°C</strong><div>{conditions(reading.code)} · Feels like {Math.round(reading.feels)}°</div></div>
      </div>
      <div className="fw-current-stats">
        <span>Precip. / 15 min<b>{reading.wet} mm</b></span>
        <span>Gusts<b>{reading.gust} km/h</b></span>
        <span>Visibility<b>{distance(reading.view)}</b></span>
      </div>
    </> : <p>Current conditions are incomplete. Hourly forecasts are available below.</p>}
    <small>Open-Meteo model estimate at the selected location</small>
  </section>
}

export function Metrics({values:v}:{values:Hour}) {
  return <div className="fw-metrics">
    <span><Icon name="rain"/>Rain / snow<b>{v.rain}%</b></span>
    <span><Icon name="temp"/>Feels like<b>{v.cold===v.hot?v.hot:v.cold+' to '+v.hot}°C</b></span>
    <span><Icon name="wind"/>Gusts<b>{v.gust} km/h</b></span>
    <span><Icon name="eye"/>Visibility<b>{distance(v.view)}</b></span>
  </div>
}
export function WindowCard({slots,slot,plan,add,select,disabled,editing}:{
  slots:Slot[];slot:Slot;plan:Plan;add:()=>void;select:(start:number|null)=>void;disabled:boolean;editing:boolean
}) {
  const first = slots.find(fits)
  const eligible = slots.filter(s=>s.inShift)
  const reasons = slot.check?.issues.join(' · ')
  const message = !slot.inShift?'This job would fall outside your working hours.':
    !slot.check?'Some hourly readings are missing.':reasons || (plan.duration===1?'This hour fits your limits.':'All '+plan.duration+' hours fit your limits.')
  const day = jobDate(slot.start,plan.duration)
  const noMatch = !first
  return <section className={'fw-window'+(fits(slot)?'':' fw-blocked')}>
    <div aria-live="polite">
      <div className="fw-kicker">{noMatch?'Next 24 hours':slot===first?'Earliest matching window':'Selected window'} · {plan.duration}h</div>
      {noMatch ? <>
        <h2>No matching window</h2>
        <b>At {range(slot.start,plan.duration)} · {day} IST</b>
      </> : <h2>{range(slot.start,plan.duration)} <span>{day} IST</span></h2>}
      <p>{!eligible.length?'Change the duration or working hours.':message}</p>
    </div>
    {slot.check && <Metrics values={slot.check.worst}/>}
    <div className="fw-actions">
      {fits(slot) && <button className="fw-primary" disabled={disabled} onClick={add}><Icon name={editing?'check':'plus'}/>{editing?'Update job':'Add to schedule'}</button>}
      {first && first!==slot && <button onClick={()=>select(null)}>Earliest fit · {time(first.start)}</button>}
      {noMatch && <small>Check another start below or adjust your settings.</small>}
    </div>
  </section>
}

const metrics = {rain:'Rain / snow chance',hot:'Feels like, high',cold:'Feels like, low',gust:'Gusts, km/h',view:'Visibility, km'}
type Metric = keyof typeof metrics
function format(key:Metric,v:number) {
  if (key==='rain') return v+'%'
  if (key==='hot' || key==='cold') return v+'°'
  if (key==='view') return Number((v/1000).toFixed(2))
  return v
}
export function Timeline({slots,plan,selected,select,add,disabled,editing}:{
  slots:Slot[];plan:Plan;selected:Slot;select:(start:number)=>void;add:()=>void;disabled:boolean;editing:boolean
}) {
  const [metric,setMetric] = useState<Metric>('gust')
  const threshold = plan.limits[metric]
  const available = slots.map(s=>s.check?.worst[metric]??0)
  const min = Math.min(...available,0), max = Math.max(...available,threshold,1)
  const fitCount = slots.filter(fits).length
  return <section className="fw-timeline">
    <div className="fw-timeline-head">
      <div><h2>Compare start times</h2>
        <p>{fitCount} of 24 starts fit. Pick a time to check the full {plan.duration}-hour job.</p>
      </div>
      <select aria-label="Forecast chart metric" value={metric} onChange={e=>setMetric(e.target.value as Metric)}>
        {Object.entries(metrics).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
    </div>
    <div className="fw-legend">
      {['Fits limits','Over limit','Outside hours','Missing data'].map(label=>
        <span key={label} data-status={label}>{label}</span>)}
    </div>
    <div className="fw-hours">{slots.map((s,i)=>{
      const val = s.check?.worst[metric]
      const tag = status(s)
      return <button key={s.start} aria-pressed={s===selected} data-status={tag}
        aria-label={date(s.start)+' '+time(s.start)+' IST, '+tag+(val!=null?', '+metrics[metric]+' '+format(metric,val):'')}
        onClick={()=>select(s.start)}>
        <small>{i%6===0||time(s.start)==='00:00'?date(s.start):' '}</small>
        <b>{time(s.start)}</b>
        <span className="fw-bar"><i style={{height: val==null?'0':(8+92*(val-min)/(max-min))+'%'}}/></span>
        <span>{val!=null?format(metric,val):'—'}</span>
      </button>
    })}</div>
    <div className="fw-readout" aria-live="polite">
      <b>{jobDate(selected.start,plan.duration)} · {range(selected.start,plan.duration)} IST</b>
      <span>{status(selected)}{selected.check?.issues.length?' · '+selected.check.issues.join(' · '):''}</span>
      {fits(selected) && <button className="fw-primary" disabled={disabled} onClick={add}>{editing?'Update job':'Add to schedule'}</button>}
    </div>
    <small>Each bar shows the {metric==='view'||metric==='cold'?'lowest':'highest'} hourly value during the job. Colours check all limits, including thunderstorms. Chances refer to individual hours.</small>
  </section>
}
