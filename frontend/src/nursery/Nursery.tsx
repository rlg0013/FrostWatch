import { useState } from 'react'
import { Icon } from '../planner/Icons'
import { CityPicker } from '../planner/Settings'
import { hour, placeName, time } from '../planner/model'
import { allocate, nightAt, nightLabel, nightStart, outlook, type Batch, type Crop, type Entry, type Site } from './model'
import { loadBook, saveBook, switchSite, type Book } from './store'
import { useAir } from './useAir'
import { BatchForm, CapacityForm, CheckForm, Handoff, Method, OutcomeForm, Panel } from './Forms'
import { Board, Log } from './Board'
import { Watch } from './Watch'
import './nursery.css'

type Modal='location'|'settings'|'handoff'|'method'|
  {kind:'batch';crop:Crop;batch?:Batch} | {kind:'archive'|'check';batch:Batch} | {kind:'outcome';entry:Entry}

export function Nursery() {
  const [state,set]=useState(loadBook)
  const [failed,warn]=useState(false)
  const [log,showLog]=useState(false)
  const [selected,select]=useState<number>()
  const [modal,open]=useState<Modal|null>(null)
  const {book,blocked}=state
  const {sites,entries}=book
  const site=sites[0], place=site.place
  const {now,weather,busy,refresh}=useAir(place)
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
  const tabs=(on:boolean)=>{showLog(on);window.scrollTo({top:0,behavior:'instant'})}
  return <div className="planner nursery">
    <header><div className="nw-wrap nw-header">
      <div className="nw-brand"><Icon name="brand" size={29}/>FrostWatch</div>
      <nav aria-label="Nursery">
        <button aria-pressed={!log} onClick={()=>tabs(false)}>Night watch</button>
        <button aria-pressed={log} onClick={()=>tabs(true)}>Check log</button>
      </nav>
      <a href="?view=planner">Work planner ↗</a>
    </div></header>
    <main className="nw-wrap">
      {(failed||blocked) && <p className="nw-warning" role="alert">Browser storage unavailable or unreadable. Changes here will be lost when you leave. Export checks before closing.</p>}
      {log?<Log entries={entries} now={now} back={()=>tabs(false)} outcome={entry=>open({kind:'outcome',entry})}/>:<>
        <div className="nw-split nw-intro">
          <div><h1>Vegetable nursery night watch</h1>
            <p>Plan cold checks and covered space for seedling trays.</p></div>
          <button className="nw-place" aria-label={'Change location, '+placeName(place)} onClick={()=>open('location')}>
            <Icon name="pin" size={20}/><span>{placeName(place)}<small>Change town or city</small></span><Icon name="arrow"/>
          </button>
        </div>
        <div className="nw-nights" aria-label="Forecast nights">
          {nights.map((n,i)=>{
            const result=outlook(weather,now,n)
            return <button key={n} aria-pressed={start===n} onClick={()=>select(n)}>
              <span>{i===0?(now>=n?'In progress':'Tonight'):'Night '+(i+1)}<small>{nightLabel(n)}</small></span>
              <strong>{result?result.low.temp+'°C':'—'}</strong>
            </button>
          })}
        </div>
        {night && weather?<Watch key={start} site={site} night={night} work={work} add={add} method={()=>open('method')}/>:
          <section className="nw-card nw-empty" role="status">
            <h2>{busy?'Checking outdoor temperatures…':'No complete forecast for this night'}</h2>
            <p>{busy?'Loading hourly air temperatures near '+place.name+'.':'Verify temperatures at the nursery. You can still record checks. Forecast-based assignments are paused.'}</p>
          </section>}
        <div className="nw-source">
          <small>{weather && now-weather.current.at<=hour/2?'Now '+weather.current.temp+'°C at '+time(weather.current.at)+' IST · ':''}
            Open-Meteo outdoor estimate · {site.lead} min preparation · Verify at tray height</small>
          <button onClick={refresh} disabled={busy} className="nw-link"><Icon name="refresh" size={15}/>Refresh</button>
        </div>
        <Board work={work} site={site} current={viewingCurrent} ready={!!night}
          settings={()=>open('settings')} handoff={()=>open('handoff')} add={()=>add('Capsicum')}
          remove={batch=>open({kind:'archive',batch})} check={batch=>open({kind:'check',batch})}
          edit={batch=>open({kind:'batch',crop:batch.crop,batch})}/>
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
      choose={p=>{select(undefined);save(switchSite(book,p))}}/>}
    {modal==='method' && <Method close={close}/>}
    {modal==='settings' && <CapacityForm site={site} close={close} save={saveSite}/>}
    {modal==='handoff' && (night?<Handoff night={night} site={site} work={work} close={close}/>:
      <Panel title="Handoff paused" close={close}>Waiting for a complete forecast.</Panel>)}
    {modal && typeof modal==='object' && modal.kind==='batch' &&
      <BatchForm initial={modal.batch} crop={modal.crop} site={site} close={close} save={batch=>
        saveSite({...site,batches:[...site.batches.filter(b=>b.id!==batch.id),batch]})}/>}
    {modal && typeof modal==='object' && modal.kind==='check' &&
      <CheckForm start={start} site={site} batch={modal.batch} night={night} close={close}
        entry={work.queue.find(r=>r.batch.id===modal.batch.id)?.entry}
        save={entry=>{if(nightStart(entry.at)===entry.start) saveEntry(entry);else close()}}/>}
    {modal && typeof modal==='object' && modal.kind==='outcome' &&
      <OutcomeForm entry={modal.entry} save={saveEntry} close={close}/>}
    {modal && typeof modal==='object' && modal.kind==='archive' &&
      <Panel title={'Archive '+modal.batch.label+'?'} close={close}>
        <p>Remove this batch from future checks and release any space it uses now. Earlier checks stay in the log.</p>
        <button className="nw-primary" onClick={()=>saveSite({...site,batches:site.batches.filter(b=>b.id!==modal.batch.id)})}>Archive batch</button>
      </Panel>}
  </div>
}
