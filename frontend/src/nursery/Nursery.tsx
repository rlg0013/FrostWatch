import { useEffect, useState } from 'react'
import { Home } from '../home/Home'
import { SiteHeader, SiteFooter } from '../home/Site'
import { Icon } from '../planner/Icons'
import { destination, readPage, type Page } from '../home/navigation'
import { CityPicker } from '../planner/Settings'
import { hour, time } from '../planner/model'
import { allocate, nightAt, nightLabel, nightStart, outlook, type Batch, type Crop, type Entry, type Site } from './model'
import { loadBook, saveBook, switchSite, type Book } from './store'
import { useAir } from './useAir'
import { BatchForm, CapacityForm, CheckForm, Handoff, Method, OutcomeForm, Panel, ReminderForm } from './Forms'
import { Board, Log } from './Board'
import { References, Watch } from './Watch'
import './nursery.css'
import { Transport } from '../transport/Transport'
import { pickupMorning } from '../transport/model'
import '../home/site.css'

type Modal='reminders'|'location'|'settings'|'handoff'|'method'|
  {kind:'batch';crop:Crop;batch?:Batch} | {kind:'archive';batch:Batch} | {kind:'check';batch:Batch;start:number} | {kind:'outcome';entry:Entry}

export function Nursery() {
  const [state,set]=useState(loadBook)
  const [failed,warn]=useState(false)
  const [page,setPage]=useState(readPage)
  const transport=page==='transport'
  const log=page==='log'
  const home=page==='home'
  const [loadId,focusLoad]=useState<string>()
  const [selected,select]=useState<number>()
  const [modal,open]=useState<Modal|null>(null)
  const {book,blocked}=state
  const {sites,entries}=book
  const site=sites[0], place=site.place
  const {now,weather,busy,refresh}=useAir(place,!transport)
  const due=entries.filter(e=>e.held==null && e.start+14*hour<=now).length
  const nights=[0,1,2].map(i=>nightAt(now,i))
  const start=!home && selected && nights.includes(selected)?selected:nights[0]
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
  useEffect(()=>{
    function back() {
      setPage(readPage())
      open(null)
    }
    window.addEventListener('popstate',back)
    return ()=>window.removeEventListener('popstate',back)
  },[])
  useEffect(()=>{
    const titles={home:'Seedling protection and pickup planning',nursery:'Nursery watch',log:'Check log',transport:'Transport desk'}
    document.title='FrostWatch · '+titles[page]
  },[page])
  function navigate(next:Page) {
    const to=destination(next)
    if (next!==page) history.pushState(null,'',to)
    setPage(next)
    open(null)
    if (next==='home') select(undefined)
    window.scrollTo({top:0,behavior:'instant'})
    document.getElementById('content')?.focus({preventScroll:true})
  }
  const tabs=(on:boolean)=>navigate(on?'log':'nursery')
  function pickup(batch:Batch,entry?:Entry) {
    if (entry && entry.place.id!==place.id) save(switchSite(book,entry.place))
    focusLoad(batch.id)
    navigate('transport')
  }
  return <div className={'planner nursery frost-site'+(home?' is-home':'')}>
    <SiteHeader page={page} go={navigate} place={place} changePlace={()=>open('location')} due={due}/>
    <main id="content" className={home?'home-main':'site-container'} tabIndex={-1}>
      {(failed||blocked) && <p className="nw-warning" role="alert">Browser storage unavailable or unreadable. Changes here will be lost when you leave. Export checks before closing.</p>}
      {home?<Home key={place.id} add={add} pickup={pickup}
        check={batch=>open({kind:'check',batch,start:nights[0]})}
        outcome={entry=>open({kind:'outcome',entry})} site={site} entries={entries} night={outlook(weather,now,nights[0])} now={now}
        weather={weather} busy={busy} refresh={refresh} go={navigate}/>:
      transport?<Transport key={place.id+'-'+pickupMorning(now)} site={site} entries={entries} now={now}
        batchId={loadId} select={focusLoad}
        log={()=>tabs(true)} watch={()=>tabs(false)}/>:
      log?<Log pickup={e=>pickup(e.batch,e)} eligible={e=>e.start+14*hour===pickupMorning(now) &&
        !!sites.find(s=>s.place.id===e.place.id)?.batches.some(b=>b.id===e.batch.id)} entries={entries} now={now} back={()=>tabs(false)} outcome={entry=>open({kind:'outcome',entry})}/>:<>
        <div className="nw-split nw-intro">
          <div><h1>Nursery night watch</h1>
            <p>Plan cold checks and shelter for vegetable seedlings.</p></div>
          <button className="nw-primary" onClick={()=>add('Capsicum')}><Icon name="plus"/>Add batch</button>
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
            Open-Meteo · {weather?.scheduled?'Scheduled':'Outdoor estimate'} · {site.lead} min preparation · Verify at tray height</small>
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
        </div>
      </>}
    </main>
    <SiteFooter method={()=>open('method')}/>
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
