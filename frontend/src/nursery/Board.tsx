import { useState } from 'react'
import { Icon } from '../planner/Icons'
import { hour, time } from '../planner/model'
import { nightLabel, stamp, summarizeChecks, type Batch, type Entry, type Site, type Work } from './model'
import { exportChecks } from './report'
import { Plant } from './Watch'

export function Board({pickup,reminders,site,work,ready,current,settings,handoff,add,edit,remove,check}:{
  pickup:(batch:Batch)=>void;reminders:()=>void;site:Site;work:Work;ready:boolean;current:boolean;settings:()=>void;handoff:()=>void;add:()=>void
  edit:(batch:Batch)=>void;remove:(batch:Batch)=>void;check:(batch:Batch)=>void
}) {
  const {queue,covered,shortage,pending}=work
  const {capacity}=site
  const trays=site.batches.reduce((sum,b)=>sum+b.trays,0)
  return <section className="nw-card">
    <div className="nw-split">
      <div><h2>My nursery</h2><p>{site.place.name} · {queue.length} active {queue.length===1?'batch':'batches'} · {trays} trays</p></div>
      <div className="nw-actions">
        <button onClick={settings}><Icon name="tune"/>Shelter & timing</button>
        <button onClick={add} className="nw-primary"><Icon name="plus"/>Add batch</button>
      </div>
    </div>
    {!queue.length?<div className="nw-empty"><strong>Which trays need cover first?</strong>
      <p>Add the batches you’re growing here and the number of trays you can shelter. FrostWatch will show where space may run short.</p></div>:<>
      <div className="nw-stats">
        <div>Covered space<b>{capacity??'Unknown'}</b></div>
        <div>Logged sheltered<b>{covered} trays</b></div>
        <div>Flagged & unsheltered<b>{ready?pending+' trays':'Unknown'}</b></div>
        <div>Space shortfall<b className={shortage?'nw-attn':''}>{shortage==null?'Unknown':shortage+' trays'}</b></div>
      </div>
      {ready && capacity==null && <p className="nw-warning">Enter covered space in Shelter & timing to calculate the shortfall.</p>}
      {capacity!=null && covered>capacity && <p className="nw-warning">Logged trays exceed capacity. Verify the count and available space.</p>}
      {shortage!=null && shortage>0 && <p className="nw-warning">Confirm backup space for {shortage} more trays with the nursery supervisor.</p>}
      <div>{queue.map(({batch,entry,review,loggedCold,remaining,suggested})=><div className="nw-row" key={batch.id}>
        <div className="nw-crop-title"><Plant crop={batch.crop}/><span><b>{batch.label}</b><small>{batch.crop} · {batch.trays} trays · below {batch.target}°C</small></span></div>
        <div><b className={loggedCold||review?'nw-attn':''}>{loggedCold?'Recheck at tray height':entry && review?'Checked · monitor':!ready?'Forecast unavailable':review?.label??'No dip forecast'}</b>
          <small>{entry?'Logged '+time(entry.at)+' · '+entry.covered+' sheltered'+(entry.measured!=null?' · '+entry.measured+'°C':''):
            review?'Below limit at '+time(review.first.at):'No check logged'}</small></div>
        <div><b>{!ready?'Check locally':remaining===0?(entry?.covered===batch.trays?'All sheltered':'Monitor'):
          suggested==null?'Verify space':suggested===0?'No space left':'Reserve '+suggested+' more'}</b>
          <small>{remaining>0 && ready?remaining+' to shelter':entry?'Check recorded':'No allocation'}</small></div>
        <div className="nw-actions">
          {current && <button onClick={()=>check(batch)}>{entry?'Update check':'Log check'}</button>}
          {current && !entry && <button onClick={()=>edit(batch)} className="nw-link">Edit</button>}
          {current && <button className="nw-link" onClick={()=>pickup(batch)}>Plan pickup</button>}
          {current && <button className="nw-link" onClick={()=>remove(batch)}>Archive</button>}
        </div>
      </div>)}</div>
      <div className="nw-split nw-board-foot">
        <small>{current?'Check the actual tray temperature before acting.':'Planning ahead. Check logging opens on the day of this night shift.'} Suggested spaces are provisional.</small>
        <div className="nw-actions">
          <button disabled={!ready} onClick={reminders}><Icon name="calendar"/>Shift reminders</button>
          <button disabled={!ready} className="nw-primary" onClick={handoff}>Crew handoff</button>
        </div>
      </div>
    </>}
  </section>
}

export function Log({entries,now,outcome,back,pickup,eligible}:{
  pickup:(entry:Entry)=>void;eligible:(entry:Entry)=>boolean;entries:Entry[];now:number;outcome:(e:Entry)=>void;back:()=>void}) {
  const [filter,setFilter]=useState(false)
  const summary=summarizeChecks(entries)
  function download() {
    const href=URL.createObjectURL(new Blob([exportChecks(entries)],{type:'text/csv;charset=utf-8'}))
    const a=document.createElement('a')
    a.href=href
    a.download='nursery-checks.csv'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(href),5000)
  }
  const open=(e:Entry)=>e.start+14*hour<=now
  const pending=entries.filter(e=>open(e)&&e.held==null)
  return <section className="nw-card">
    <div className="nw-split"><div><h1>Nursery check log</h1><p>All locations · One record per batch per night in this browser</p></div>
      <button disabled={!entries.length} onClick={download}>Export all CSV</button></div>
    <div className="nw-stats">
      <div>Night checks<b>{entries.length}</b></div><div>Awaiting outcome<b>{pending.length}</b></div>
      <div>Trays with outcomes<b>{summary.total}</b></div><div>Held from dispatch<b>{summary.held} trays</b></div>
    </div>
    {entries.length===0?<div className="nw-empty"><p>Log a batch check during your shift. From 08:00 IST, record how many trays were held back after inspection.</p>
      <button onClick={back}>Open night watch</button></div>:<>
      <button aria-pressed={filter} onClick={()=>setFilter(!filter)}>{filter?'Show all checks':'Awaiting outcome only'}</button>
      {filter && !pending.length && <p>No outstanding morning inspections.</p>}
      {(filter?pending:entries).map(entry=><div key={entry.batch.id+'-'+entry.start} className="nw-row">
        <div><b>{entry.batch.label} · {entry.batch.crop}</b><small>{entry.place.name} · {nightLabel(entry.start)}</small></div>
        <div><b>{entry.covered}/{entry.batch.trays} sheltered</b><small>{stamp(entry.at)} IST</small></div>
        <div><b>{entry.measured==null?'No tray reading':entry.measured+'°C at tray height'}</b>
          <small>{entry.outsideLow==null?'Forecast unavailable':'Forecast low at check '+entry.outsideLow+'°C'}</small></div>
        <div className="nw-actions">{open(entry)?<button onClick={()=>outcome(entry)}>{entry.held==null?'Record outcome':entry.held+' held · Edit'}</button>
          :<small>Outcome after 08:00 IST</small>}
          {eligible(entry) && <button className="nw-link" onClick={()=>pickup(entry)}>Plan pickup →</button>}</div>
      </div>)}
    </>}
  </section>
}
