import { useEffect, useState } from 'react'
import type { isAuthorized } from '@cedar-policy/cedar-wasm/web'
import { Panel } from '../nursery/Forms'
import { checkPolicy } from './policy'
import { pickupSheet, type Load, type Slot } from './model'

export function Release({load,slot,quantity,capacity,checked,busy}:{
  load:Load;slot:Slot;quantity:number;capacity:number;checked:number;busy:boolean
}) {
  const [engine,set]=useState<typeof isAuthorized|null>()
  const [attempt,retry]=useState(0)
  const [sheet,show]=useState('')
  const [copied,copy]=useState('')
  useEffect(()=>{
    let active=true
    import('./cedar').then(m=>m.loadCedar()).then(authorize=>{if (active) set(()=>authorize)})
      .catch(()=>{if (active) set(null)})
    return ()=>{active=false}
  },[attempt])
  function decision() {
    if (!engine) return null
    try {return checkPolicy(engine,load,slot,quantity,capacity)}
    catch {return null}
  }
  const result=decision()
  const reasons=result?.reasons??[]
  const allowed=!!result?.allowed && !busy
  const text=allowed?pickupSheet(slot,load,quantity,capacity,checked):''
  const messages:string[]=[]
  if (engine===undefined) messages.push('Loading the local pickup rules…')
  else if (!result) messages.push('Pickup rules unavailable. Retry before creating a sheet.')
  if (reasons.includes('inspection')) messages.push('Confirm the supplier’s release count.')
  if (reasons.includes('quantity') && load.inspected) messages.push(load.ready===0?'Every tray is on hold.':'Choose a load between 1 and '+load.ready+' trays.')
  if (reasons.includes('vehicle')) messages.push(capacity?'Reduce the load to fit the vehicle.':'Enter the vehicle’s tray capacity.')
  if (reasons.includes('route')) messages.push('Select a drop-off town.')
  else if (busy) messages.push('Checking visibility…')
  else if (reasons.includes('forecast')) messages.push('A checkpoint forecast is missing or stale.')
  if (reasons.includes('localFog')) messages.push('Local fog hold. Recheck with the driver before clearing it.')
  if (reasons.includes('visibility')) messages.push('Fog or low visibility flagged. Review another time.')
  return <div className="ft-release">
    <div>
      <strong>{allowed?'Pickup sheet ready':'Before creating a pickup sheet'}</strong>
      <p role="status">{allowed?'Confirm the plan with the driver and nursery before travel.':messages.join(' ')}</p>
      <details><summary>AWS Cedar · {engine===undefined?'Loading':!result?'Unavailable':result.allowed?'Allow':'Deny'} · View checks</summary>
        <p>The <a href="https://www.cedarpolicy.com/" target="_blank" rel="noreferrer">Cedar engine</a> runs locally. These rules control only this draft. They do not authorize travel. <a href="/cedar-license.txt" target="_blank" rel="noreferrer">License</a></p>
        <ul>
          <li>Inspection count · {load.inspected?load.ready+' available':'pending'}</li>
          <li>Requested / vehicle limit · {quantity||'—'} / {capacity||'—'} trays</li>
          <li>Forecast points · {slot.points.filter(p=>p.sample).length} of {slot.points.length} available</li>
          <li>Policy rules matched · {reasons.join(', ')||'none'}</li>
        </ul>
      </details>
    </div>
    {!result && engine!==undefined?<button onClick={()=>{set(undefined);retry(x=>x+1)}}>Retry rules</button>:
      <button className="nw-primary" disabled={!allowed} onClick={()=>{copy('');show(text)}}>Create pickup sheet</button>}
    {sheet && <Panel title="Pickup sheet" close={()=>show('')}>
      {sheet===text?<><textarea aria-label="Pickup sheet text" readOnly rows={14} value={text} onFocus={e=>e.target.select()}/>
        <button className="nw-primary" onClick={async()=>{
          try { await navigator.clipboard.writeText(text);copy('Copied. Nothing has been sent.') }
          catch {copy('Select the text and copy manually.')}
        }}>Copy for driver</button>
        <small role="status">{copied||'This is a snapshot. Recheck before sending.'}</small></>:
        <p role="alert">The plan or forecast changed. Close this sheet and review the latest checks.</p>}
    </Panel>}
  </div>
}
