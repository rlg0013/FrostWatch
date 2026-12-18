import { useState } from 'react'
import { Drawer } from '../components/Drawer'
import { Metrics } from './ForecastView'
import { hour, calendar, dispatchText, jobDate, placeName, range, time, type Hour, type Job, type Plan } from './model'
import { jobsCsv, outcomes, totals, type Outcome } from './outcomes'
import { review, type useWeather } from './useWeather'

export function SaveJob({plan,start,values,initial,save,close}:{
  plan:Plan;start:number;values?:Hour;initial?:Job;save:(name:string)=>void;close:()=>void
}) {
  const [name,rename] = useState(initial?.name ?? plan.place.name+' · '+plan.task)
  return <Drawer titleId="job-title" closeLabel="Cancel" onClose={close}>
    <form className="drawer-body" onSubmit={e=>{e.preventDefault();if(name.trim() && values) save(name.trim())}}>
      <h2 id="job-title">{initial?'Update job':'Schedule a job'}</h2>
      <label>Job name<input value={name} maxLength={70} onChange={e=>rename(e.target.value)} required/></label>
      <b>{placeName(plan.place)} · {plan.task}</b>
      <strong>{jobDate(start,plan.duration)} · {range(start,plan.duration)} IST</strong>
      {values?<Metrics values={values}/>:<p role="alert">This start is no longer available. Cancel to review the new forecast.</p>}
      <p>Saved on this browser. FrostWatch will recheck this job against your chosen limits while the planner is open. No messages are sent.</p>
      <button className="fw-primary" type="submit" disabled={!name.trim()||!values}>{initial?'Save changes':'Save job'}</button>
    </form>
  </Drawer>
}

function download(file:string, text:string, type:string) {
  const url = URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}))
  const link = document.createElement('a')
  link.href=url
  link.download=file
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),5000)
}

function OutcomeForm({job,record,close}:{job:Job;record:(result:Outcome)=>void;close:()=>void}) {
  const [value,set] = useState<Outcome['result']>(job.outcome?.result??'On time')
  const [minutes,change] = useState(job.outcome?.minutes?String(job.outcome.minutes):'')
  return <Drawer titleId="outcome-title" closeLabel="Cancel" onClose={close}>
    <form className="drawer-body" onSubmit={e=>{
      e.preventDefault()
      record({result:value,minutes:value==='Weather delay'?Number(minutes):0})
    }}>
      <h2 id="outcome-title">What happened on site?</h2>
      <p>{job.name} · {job.place.name}</p>
      <label>Actual outcome<select value={value} onChange={e=>set(e.target.value as Outcome['result'])}>
        {outcomes.map(option=><option key={option}>{option}</option>)}
      </select></label>
      {value==='Weather delay' && <label>Minutes lost to weather
        <input type="number" value={minutes} onChange={e=>change(e.target.value)} min="1" step="1" required/>
      </label>}
      <button type="submit" className="fw-primary">Save outcome</button>
    </form>
  </Drawer>
}

export function Schedule({jobs,weather,edit,remove,create,record}:{
  record:(id:string,value:Outcome)=>void
  jobs:Job[];weather:ReturnType<typeof useWeather>;edit:(job:Job)=>void;remove:(id:string)=>void;create:()=>void
}) {
  const [logging,log] = useState<Job>()
  const report = totals(jobs)
  const [copied,copy] = useState('')
  const [confirm,setConfirm] = useState('')
  return <div className="fw-board">
    <div className="fw-timeline-head">
      <h1>Schedule</h1>
      <div className="fw-actions"><button onClick={weather.refresh} disabled={weather.refreshing}>Refresh forecasts</button>
        <button className="fw-primary" onClick={create}>Plan a job</button></div>
    </div>
    <p>Jobs stay on this browser. Forecasts recheck every 15 minutes while this page is visible. Calendar exports are snapshots.</p>
    {jobs.length>0 && <section>
      <div className="fw-timeline-head"><h2>Weather delays</h2>
        <button onClick={()=>download('frostwatch-jobs.csv',jobsCsv(jobs),'text/csv')}>Export jobs CSV</button>
      </div>
      {report.count?<p>{report.count} outcomes recorded · {report.delayed} weather delays · {report.minutes} minutes lost · {report.cancelled} weather cancellations</p>
        :<p>After a job ends, record what happened to compare actual delays with the forecast at booking.</p>}
    </section>}
    {logging && <OutcomeForm job={logging} close={()=>log(undefined)} record={value=>{record(logging.id,value);log(undefined)}}/>}
    {jobs.length===0 && <section><h2>No jobs planned yet</h2><p>Pick a city and a time in the planner to start tracking a job here.</p></section>}
    {[...jobs].sort((a,b)=>Number(a.start+a.duration*hour<=weather.now)-Number(b.start+b.duration*hour<=weather.now)||a.start-b.start).map(job=>{
      const {status,complete,check,updated,attention} = review(job,weather)
      return <section key={job.id} className={attention?'fw-blocked':''}>
        <div className="fw-timeline-head"><h2>{job.name}</h2><strong className="fw-status">{status}</strong></div>
        <p>{placeName(job.place)} · {job.task}</p>
        <b>{jobDate(job.start,job.duration)} · {range(job.start,job.duration)} IST</b>
        {complete && job.outcome && <p>{job.outcome.result}{job.outcome.minutes?' · '+job.outcome.minutes+' minutes':''}</p>}
        {!complete && <>
          {!!check?.issues.length && <p role="alert">{check.issues.join(' · ')}</p>}
          {check && <Metrics values={check.worst}/>}
          {updated && <small>Last checked {time(updated)} IST</small>}
        </>}
        <div className="fw-actions">
          {complete && <button onClick={()=>log(job)}>{job.outcome?'Edit outcome':'Record outcome'}</button>}
          <button onClick={()=>edit(job)}>{complete?'Plan again':'Reschedule'}</button>
          {!complete && check && updated && <button onClick={async()=>{
            try {
              await navigator.clipboard.writeText(dispatchText(job,status,check.issues,updated))
              copy(job.id)
            } catch { copy('error-'+job.id) }
          }}>Copy dispatch update</button>}
          {!complete && <button onClick={()=>download('frostwatch-'+job.id+'.ics',calendar(job,Date.now()),'text/calendar')}>Export calendar</button>}
          {confirm===job.id?<><button onClick={()=>remove(job.id)}>Confirm removal</button>
            <button onClick={()=>setConfirm('')}>Keep</button></>:<button onClick={()=>setConfirm(job.id)}>Remove</button>}
        </div>
        {copied===job.id && <small role="status">Dispatch update copied</small>}
        {copied==='error-'+job.id && updated && check && <label>Copy this update manually
          <textarea readOnly rows={5} value={dispatchText(job,status,check.issues,updated)}/></label>}
      </section>
    })}
  </div>
}
