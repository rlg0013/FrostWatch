import { useState, type ReactNode } from 'react'
import { Drawer } from '../components/Drawer'
import { hour, time } from '../planner/model'
import { crops, targets, nightLabel, stamp, type Batch, type Site, type Night, type Entry, type Work, type Crop } from './model'
import { reminders, shiftCalendar } from './reminders'
import { handoff, type Language } from './report'

type Close={close:()=>void}
export function Panel({title,children,close}:Close & {title:string;children:ReactNode}) {
  return <Drawer titleId="nw-title" closeLabel="Close" onClose={close}>
    <div className="drawer-body">
      <h2 id="nw-title">{title}</h2>{children}
    </div>
  </Drawer>
}

export function BatchForm({site,initial,crop,save,close}:Close & {
  site:Site;initial?:Batch;crop:Crop;save:(batch:Batch)=>void
}) {
  const [variety,choose]=useState(crop)
  const [target,setTarget]=useState(String(initial?.target??targets[crop]))
  const [label,name]=useState(initial?.label??'')
  const [trays,count]=useState(String(initial?.trays??''))
  const duplicate=site.batches.some(b=>b.id!==initial?.id && b.label.toLowerCase()===label.trim().toLowerCase())
  return <Panel title={initial?'Edit batch':'Add a seedling batch'} close={close}>
    <p>{site.place.name} · For young plants after emergence, before transplanting. Keep germinating seeds separate.</p>
    <form onSubmit={e=>{
      e.preventDefault()
      if (!duplicate && label.trim()) save({id:initial?.id??crypto.randomUUID(),crop:variety,label:label.trim(),trays:Number(trays),target:Number(target)})
    }}>
      <label>Crop<select value={variety} onChange={e=>{
        const next=e.target.value as Crop
        choose(next);setTarget(String(targets[next]))
      }}>{crops.map(c=><option key={c}>{c}</option>)}</select></label>
      <label>Batch or bed name<input required value={label} placeholder="Enter a name from your nursery" maxLength={45} onChange={e=>name(e.target.value)}/></label>
      {duplicate && <p role="alert">A batch here already has that name.</p>}
      <label>Number of trays<input type="number" required min="1" max="1000000" value={trays} onChange={e=>count(e.target.value)}/></label>
      <label>Check below (°C)<input type="number" min="0" max="25" step="0.1" required value={target} onChange={e=>setTarget(e.target.value)}/></label>
      <small>The suggested {targets[variety]}°C comes from the lower end of the night growing range. Use your nursery’s own review point if different.</small>
      <button type="submit" className="nw-primary" disabled={!label.trim()||duplicate}>{initial?'Save changes':'Save batch'}</button>
    </form>
  </Panel>
}

export function CapacityForm({site,save,close}:Close & {site:Site;save:(data:Site)=>void}) {
  const [qty,set]=useState(String(site.capacity??''))
  const [lead,change]=useState(String(site.lead))
  return <Panel title="Shelter & preparation" close={close}>
    <p>Set the working limits for {site.place.name}. Use trays of the same size as your unit.</p>
    <form onSubmit={e=>{e.preventDefault();save({...site,capacity:qty===''?null:Number(qty),lead:Number(lead)})}}>
      <label>Covered space (trays)<input type="number" min="0" max="1000000" value={qty} placeholder="Unknown" onChange={e=>set(e.target.value)}/></label>
      <small>Include spaces already in use by these batches. Leave blank if unknown. Zero means no space.</small>
      <label>Time to prepare (minutes)<input type="number" required min="0" max="240" value={lead} onChange={e=>change(e.target.value)}/></label>
      <small>We subtract this time from the first forecast reading below each batch’s limit. This is your staffing allowance.</small>
      <button type="submit" className="nw-primary">Save settings</button>
    </form>
  </Panel>
}

export function CheckForm({site,start,night,entry,batch,save,close}:Close & {
  site:Site;start:number;night:Night|null;entry?:Entry;batch:Batch;save:(entry:Entry)=>void
}) {
  const [covered,set]=useState(String(entry?.covered??''))
  const [actual,measure]=useState('')
  return <Panel title={'Check '+batch.label} close={close}>
    <p>{site.place.name} · {nightLabel(start)} IST · {batch.crop} · {batch.trays} trays</p>
    {entry && <small>Last check at {time(entry.at)} IST{entry.measured!=null?' · '+entry.measured+'°C':''}. Saving replaces this batch’s check for the night.</small>}
    <form onSubmit={e=>{
      e.preventDefault()
      save({batch,place:site.place,start,at:Date.now(),outsideLow:night?.low.temp??null,
        covered:Number(covered),measured:actual===''?null:Number(actual),held:null})
    }}>
      <label>Trays actually sheltered<input type="number" required min="0" max={batch.trays} value={covered} onChange={e=>set(e.target.value)}/></label>
      <label>Tray-height reading now (°C, optional)<input type="number" step="0.1" min="-50" max="65" value={actual} onChange={e=>measure(e.target.value)}/></label>
      {actual!=='' && Number(actual)<batch.target && <p role="alert">Below the batch review point of {batch.target}°C. Follow your local nursery protocol.</p>}
      <small>Record what you observed. A cover count alone cannot confirm the temperature at the plants. Enter a fresh reading for each check.</small>
      <button type="submit" className="nw-primary">Save check</button>
    </form>
  </Panel>
}

export function OutcomeForm({entry,save,close}:Close & {entry:Entry;save:(entry:Entry)=>void}) {
  const [held,change]=useState(String(entry.held??''))
  return <Panel title="Morning dispatch" close={close}>
    <p>{entry.batch.label} · {entry.batch.trays} trays · {nightLabel(entry.start)}</p>
    <form onSubmit={e=>{
      e.preventDefault()
      if (Date.now()>=entry.start+14*hour) save({...entry,held:Number(held)})
    }}>
      <label>Trays held back after inspection<input required type="number" min="0" max={entry.batch.trays} value={held} onChange={e=>change(e.target.value)}/></label>
      <small>Count observed holds only. Enter 0 if none. This record does not attribute the cause to weather.</small>
      <button type="submit" className="nw-primary">Save outcome</button>
    </form>
  </Panel>
}

export function Handoff({site,night,work,close}:Close & {site:Site;night:Night;work:Work}) {
  const [lang,switchTo]=useState<Language>('en')
  const [copied,setCopied]=useState('')
  const text=handoff(site,night,work,lang)
  return <Panel title="Crew handoff" close={close}>
    <label>Language<select value={lang} onChange={e=>{switchTo(e.target.value as Language);setCopied('')}}>
      <option value="en">English</option><option value="hi">हिन्दी</option><option value="pa">ਪੰਜਾਬੀ</option>
    </select></label>
    <textarea lang={lang} aria-label="Crew message" readOnly rows={13} value={text} onFocus={e=>e.target.select()}/>
    <button className="nw-primary" onClick={async()=>{
      try {await navigator.clipboard.writeText(text);setCopied(text)}
      catch {setCopied('error')}
    }}>Copy message</button>
    <small role="status">{copied===text?'Copied. Review before sharing.':copied==='error'?'Select the message and copy it manually.':'Copy into your team chat. Nothing is sent automatically.'}</small>
  </Panel>
}

export function Method({close}:Close) {
  return <Panel title="How FrostWatch works" close={close}>
    <h3>What the temperature means</h3>
    <p>For emerged vegetable transplants, the night growing ranges in <a href="https://rlbcau.ac.in/pdf/compendium.pdf#page=93" target="_blank" rel="noreferrer">RLB Central Agricultural University’s nursery manual, table 4.3</a> start at 10°C for tomato and brinjal, 12°C for sweet pepper and cucurbits. Cucumber uses the cucurbit range. These are prompts to inspect the plants. Duration of exposure matters.</p>
    <p>Open-Meteo estimates air temperature two metres above ground near the selected town. Trays, sheltered beds and low areas can differ. A cold reading alone cannot confirm frost, damage or the effectiveness of covers.</p>
    <h3>How time and space are assigned</h3>
    <p>Each night runs from 18:00 through 08:00 IST. During the night we check the current estimate and remaining hourly points. The suggested check time is the first point below the review temperature minus your preparation time.</p>
    <p>A low thermometer reading entered for the night goes first. Next come the earliest forecast dips, then higher thresholds and batch names. Recorded sheltered trays use space first. Suggested spaces are provisional. Verify availability with staff.</p>
    <p>Consult <a href="https://agromet.imd.gov.in/" target="_blank" rel="noreferrer">IMD agricultural advice</a> and your local horticulturist before taking action. See <a href="https://epubs.icar.org.in/index.php/IndHort/article/view/142819" target="_blank" rel="noreferrer">ICAR’s nursery research</a>.</p>
    <h3>How pickup planning works</h3>
    <p>The transport desk subtracts trays held back at the morning inspection. It checks the remaining load against vehicle capacity and compares <a href="https://open-meteo.com/en/docs" target="_blank" rel="noreferrer">Open-Meteo</a> fog and visibility forecasts at the expected time of each stop. The overview shows estimated visibility now at the pickup town.</p>
    <p>A local fog report pauses pickup sheets for that town. A forecast cannot confirm road safety. Check with the driver before dispatch.</p>
    <small>Your batches and checks stay in this browser. Forecasts refresh about every 15 minutes while visible. No alerts are sent when the page is closed.</small>
  </Panel>
}

export function ReminderForm({site,night,work,close}:Close & {site:Site;night:Night;work:Work}) {
  const list=reminders(night,work)
  function download() {
    const text=shiftCalendar(site,night,work)
    const href=URL.createObjectURL(new Blob([text],{type:'text/calendar;charset=utf-8'}))
    const link=document.createElement('a')
    link.download='nursery-'+site.place.id+'-'+night.start+'.ics'
    link.href=href
    link.click()
    setTimeout(()=>URL.revokeObjectURL(href),5000)
  }
  return <Panel title="Shift reminders" close={close}>
    <p>{site.place.name} · {nightLabel(night.start)} IST</p>
    {!list.length && <p>No future reminders for this night.</p>}
    {list.map(r=><div key={r.at+r.title}>
      <strong>{stamp(r.at)} · {r.title}</strong>
      <p style={{whiteSpace:'pre-line'}}>{r.details}</p>
    </div>)}
    <small>Checks due now are excluded. Open the file in your calendar and confirm alerts are enabled. Imported times will not follow forecast changes.</small>
    <button disabled={!list.length} className="nw-primary" onClick={download}>Download calendar</button>
  </Panel>
}
