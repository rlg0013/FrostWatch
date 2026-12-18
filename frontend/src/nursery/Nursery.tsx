import { useState } from 'react'
import { Icon } from '../planner/Icons'
import { CityPicker } from '../planner/Settings'
import { hour, placeName, time } from '../planner/model'
import { allocate, nightAt, nightLabel, nightStart, outlook, type Batch, type Crop, type Entry, type Site } from './model'
import { loadBook, saveBook, switchSite, type Book } from './store'
import { useAir } from './useAir'
import { BatchForm, CapacityForm, CheckForm, Handoff, Method, OutcomeForm, Panel, ReminderForm } from './Forms'
import { Board, Log } from './Board'
import { References, Watch } from './Watch'
import './nursery.css'
import { Transport } from '../transport/Transport'
import { pickupMorning } from '../transport/model'

type Modal='reminders'|'location'|'settings'|'handoff'|'method'|
  {kind:'batch';crop:Crop;batch?:Batch} | {kind:'archive';batch:Batch} | {kind:'check';batch:Batch;start:number} | {kind:'outcome';entry:Entry}

export function Nursery() {
  const [state,set]=useState(loadBook)
  const [failed,warn]=useState(false)
  const [log,showLog]=useState(false)
  const [transport,setTransport]=useState(()=>new URLSearchParams(location.search).get('view')==='transport')
  const [loadId,focusLoad]=useState<string>()
  const [selected,select]=useState<number>()
  const [modal,open]=useState<Modal|null>(null)
  const {book,blocked}=state
  const {sites,entries}=book
  const site=sites[0], place=site.place
  const {now,weather,busy,refresh}=useAir(place,!transport)
  const due=entries.filter(e=>e.held==null && e.start+14*hour<=now).length
  const nights=[0,1,2].map(i=>nightAt(now,i))
  const start=selected && nights.includes(selected)?selected:nights[0]
  const viewingCurrent=start===nights[0]
  const night=outlook(weather,now,start)
  const work=allocate(site,night,entries,start)
  const close=()=>open(null)
  const save=(next:Book)=>{
    set({book:next,blocked})
    warn(blocked || !saveBook(next))
    close()
  }
  const saveSite=(s:Site)=>save({...book,sites:[s,...sites.slice(1)]})
  const saveEntry=(entry:Entry)=>save({...book,entries:[entry,...entries.filter(e=>e.start!==entry.start||e.batch.id!==entry.batch.id)]})
  const add=(crop:Crop)=>open({kind:'batch',crop})
  const references=night && <References site={site} night={night} add={add} method={()=>open('method')}/>
  function navigate(freight:boolean,showChecks=false) {
    const url=new URL(location.href)
    if (freight) url.searchParams.set('view','transport')
    else url.searchParams.delete('view')
    history.replaceState(null,'',url)
    setTransport(freight)
    showLog(showChecks)
    window.scrollTo({top:0,behavior:'instant'})
  }
  const tabs=(on:boolean)=>navigate(false,on)
  function pickup(batch:Batch,entry?:Entry) {
    if (entry && entry.place.id!==place.id) save(switchSite(book,entry.place))
    focusLoad(batch.id)
    navigate(true)
  }
  return <div className="planner nursery">
    <header><div className="nw-wrap nw-header">
      <div className="nw-brand"><Icon name="brand" size={29}/>FrostWatch</div>
      <nav aria-label="Nursery log">
        <button aria-pressed={!log && !transport} onClick={()=>tabs(false)}>Night watch</button>
        <button aria-pressed={log} onClick={()=>tabs(true)}>Check log</button>
      </nav>
      <a href="?view=planner">Work planner ↗</a>
    </div></header>
    <main className="nw-wrap">
      <nav className="industry-switch" aria-label="Industry">
        <button aria-label="Vegetable nursery" aria-pressed={!transport} onClick={()=>tabs(false)}>
          <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M12 21v-8C12 5 7 4 2 4c0 6 2 10 10 10m0 2C12 9 16 8 22 8c0 6-3 9-10 9M6 21h12"/>
          </svg>
          <span>Vegetable nursery<small>Overnight tray checks</small></span>
        </button>
        <span aria-hidden="true">→</span>
        <button aria-label="Agri transport" aria-pressed={transport} onClick={()=>navigate(true)}>
          <svg width="26" height="25" viewBox="0 0 26 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 17H2V5h13v12H9m6-8h5l4 5v3h-2m-4 0h-3"/><circle cx="7" cy="18" r="2.5"/><circle cx="20" cy="18" r="2.5"/>
          </svg>
          <span>Agri transport<small>Morning pickup & fog</small></span>
        </button>
      </nav>
      {(failed||blocked) && <p className="nw-warning" role="alert">Browser storage unavailable or unreadable. Changes here will be lost when you leave. Export checks before closing.</p>}
      {transport?<Transport key={place.id+'-'+pickupMorning(now)} site={site} entries={entries} now={now}
        batchId={loadId} select={focusLoad}
        changeOrigin={()=>open('location')} log={()=>tabs(true)} watch={()=>tabs(false)}/>:
      log?<Log pickup={e=>pickup(e.batch,e)} eligible={e=>e.start+14*hour===pickupMorning(now) &&
        !!sites.find(s=>s.place.id===e.place.id)?.batches.some(b=>b.id===e.batch.id)} entries={entries} now={now} back={()=>tabs(false)} outcome={entry=>open({kind:'outcome',entry})}/>:<>
        <div className="nw-split nw-intro">
          <div><h1>Vegetable nursery night watch</h1>
            <p>Plan cold checks and covered space for seedling trays.</p></div>
          <button className="nw-place" aria-label={'Change location, '+placeName(place)} onClick={()=>open('location')}>
            <Icon name="pin" size={20}/><span>{placeName(place)}<small>Change town or city</small></span><Icon name="arrow"/>
          </button>
        </div>
        {due>0 && <div className="nw-split nw-due">
          <b>{due} {due===1?'batch is':'batches are'} awaiting a morning dispatch record across your locations.</b>
          <button onClick={()=>tabs(true)}>Review outcomes</button>
        </div>}
        <div className="nw-nights" aria-label="Forecast nights">
          {nights.map((n,i)=>{
            const result=outlook(weather,now,n)
            return <button key={n} aria-pressed={start===n} onClick={()=>select(n)}>
              <span>{i===0?(now>=n?'In progress':'Tonight'):'Night '+(i+1)}<small>{nightLabel(n)}</small></span>
              <strong>{result?result.low.temp+'°C':'—'}</strong>
            </button>
          })}
        </div>
        {night && weather?<Watch key={start} site={site} night={night} work={work}/>:
          <section className="nw-card nw-empty" role="status">
            <h2>{busy?'Checking outdoor temperatures…':'No complete forecast for this night'}</h2>
            <p>{busy?'Loading hourly air temperatures near '+place.name+'.':'Verify temperatures at the nursery. You can still record checks. Forecast-based assignments are paused.'}</p>
          </section>}
        <div className="nw-source">
          <small>{weather && now-weather.current.at<=hour/2?'Now '+weather.current.temp+'°C at '+time(weather.current.at)+' IST · ':''}
            Open-Meteo outdoor estimate · {site.lead} min preparation · Verify at tray height</small>
          <button onClick={refresh} disabled={busy} className="nw-link"><Icon name="refresh" size={15}/>Refresh</button>
        </div>
        {!site.batches.length && references}
        <Board pickup={pickup} reminders={()=>open('reminders')} work={work} site={site} current={viewingCurrent} ready={!!night}
          settings={()=>open('settings')} handoff={()=>open('handoff')} add={()=>add('Capsicum')}
          remove={batch=>open({kind:'archive',batch})} check={batch=>open({kind:'check',batch,start})}
          edit={batch=>open({kind:'batch',crop:batch.crop,batch})}/>
        {site.batches.length>0 && references}
        <div className="nw-info">
          <p>Checks use {place.name} outdoor air estimates from 18:00 to 08:00 IST. Tray temperatures can differ. Check <a href="https://agromet.imd.gov.in/" target="_blank" rel="noreferrer">local IMD advice</a> before acting.</p>
          <button className="nw-link" onClick={()=>open('method')}>Sources & assumptions</button>
        </div>
      </>}
    </main>
    <footer className="nw-wrap">
      <span>Forecasts by <a href="https://open-meteo.com/" rel="noreferrer">Open-Meteo</a> · Places adapted from <a href="https://www.geonames.org/" rel="noreferrer">GeoNames</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></span>
      <span>Saved on this browser · Refreshes every 15 min while visible</span>
    </footer>
    {modal==='location' && <CityPicker recent={sites.map(s=>s.place)} close={close}
      choose={p=>{select(undefined);focusLoad(undefined);save(switchSite(book,p))}}/>}
    {modal==='method' && <Method close={close}/>}
    {modal==='settings' && <CapacityForm site={site} close={close} save={saveSite}/>}
    {modal==='reminders' && (night?<ReminderForm night={night} site={site} work={work} close={close}/>:
      <Panel title="Reminders paused" close={close}>A complete forecast is required.</Panel>)}
    {modal==='handoff' && (night?<Handoff night={night} site={site} work={work} close={close}/>:
      <Panel title="Handoff paused" close={close}>Waiting for a complete forecast.</Panel>)}
    {modal && typeof modal==='object' && modal.kind==='batch' &&
      <BatchForm initial={modal.batch} crop={modal.crop} site={site} close={close} save={batch=>
        saveSite({...site,batches:[...site.batches.filter(b=>b.id!==batch.id),batch]})}/>}
    {modal && typeof modal==='object' && modal.kind==='check' &&
      (modal.start!==start?<Panel title="Night ended" close={close}>This check was not saved. Review the new night before logging a reading.</Panel>:
      <CheckForm start={start} site={site} batch={modal.batch} night={night} close={close}
        entry={work.queue.find(r=>r.batch.id===modal.batch.id)?.entry}
        save={entry=>{if(nightStart(entry.at)===entry.start) saveEntry(entry);else refresh()}}/>)}
    {modal && typeof modal==='object' && modal.kind==='outcome' &&
      <OutcomeForm entry={modal.entry} save={saveEntry} close={close}/>}
    {modal && typeof modal==='object' && modal.kind==='archive' &&
      <Panel title={'Archive '+modal.batch.label+'?'} close={close}>
        <p>Remove this batch from future checks and release any space it uses now. Earlier checks stay in the log.</p>
        <button className="nw-primary" onClick={()=>saveSite({...site,batches:site.batches.filter(b=>b.id!==modal.batch.id)})}>Archive batch</button>
      </Panel>}
  </div>
}
