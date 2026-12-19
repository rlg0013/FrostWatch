import { useState } from 'react'
import { Icon } from '../planner/Icons'
import { date, hour, placeName, time } from '../planner/model'
import { Panel } from '../nursery/Forms'
import type { Entry, Night, Site, Weather } from '../nursery/model'
import { nurseryLoads, pickupMorning, visibility } from '../transport/model'
import { destination, routeClick, type Navigate, type Page } from './navigation'
import { StepsArt } from './StepsArt'
import { Glyph } from './Icons'

const steps = [
  {when:'Overnight',title:'Protect the trays',copy:'Use the overnight forecast to see which crops need a cold check first and when to get covers ready.',page:'nursery',link:'Open nursery'},
  {when:'Morning inspection',title:'Confirm the count',copy:'Log the trays held back at inspection. If 5 of 55 stay behind, the pickup plan shows 50.',page:'log',link:'Open check log'},
  {when:'Pickup',title:'Check the route',copy:'Match the ready trays to a truck and check for fog at each stop before sharing the pickup sheet.',page:'transport',link:'Plan transport'},
] as const

function Process({go}:{go:Navigate}) {
  return <section className="home-process" id="how-it-works" aria-labelledby="process-title">
    <div className="site-container">
      <h2 id="process-title">From nursery to road</h2>
      <ol>
        {steps.map(({when,title,copy,page,link},i)=><li key={page}>
          <StepsArt index={i}/>
          <div className="step-body">
            <span className="step-when"><span>0{i+1}</span>{when}</span>
            <h3>{title}</h3>
            <p>{copy}</p>
            <a href={destination(page)} onClick={e=>routeClick(e,page,go)}>{link} <Glyph name="next" size={17}/></a>
          </div>
          {i<2 && <svg className="step-path" viewBox="0 0 180 36" fill="none" aria-hidden="true">
            <path d="M4 25Q88-9 174 25" stroke="currentColor" strokeWidth="1.7" strokeDasharray="4 6" strokeLinecap="round"/>
            <path d="m166 15 9 10-13 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>}
        </li>)}
      </ol>
    </div>
  </section>
}

function ShiftSummary({site,entries,now,go}:{site:Site;entries:Entry[];now:number;go:Navigate}) {
  if (!site.batches.length) return null
  const morning=pickupMorning(now)
  const loads=nurseryLoads(site,entries,morning,now)
  const ready=loads.reduce((n,row)=>n+row.load.ready,0)
  const held=loads.reduce((n,row)=>n+(row.load.held??0),0)
  const pending=loads.filter(row=>row.entry && !row.load.inspected).length
  const unchecked=loads.filter(row=>!row.entry).length
  const inspected=loads.length-pending-unchecked
  const counts=[
    inspected && (ready+' '+(ready===1?'tray':'trays')+' available'),
    inspected && held+' held',
    pending && (pending+' '+(pending===1?'batch':'batches')+' awaiting inspection'),
    unchecked && (unchecked+' '+(unchecked===1?'batch':'batches')+' without a night check'),
  ].filter(Boolean)
  const next=now>=morning && pending?'log':inspected?'transport':'nursery'
  return <aside className="site-container home-resume">
    <div><span>Your nursery · {site.place.name}</span><strong>{date(morning)} pickup</strong></div>
    <p>{counts.join(' · ')}</p>
    <a href={destination(next)} onClick={e=>routeClick(e,next,go)}>{next==='nursery'?'Review batches':next==='log'?'Record outcomes':'Review pickup'} <Glyph name="next" size={17}/></a>
  </aside>
}

type Props={site:Site;entries:Entry[];night:Night|null;now:number;weather?:Weather;busy:boolean;go:Navigate;refresh:()=>void}
export function Home({site,entries,night,now,weather,busy,go,refresh}:Props) {
  const [info,inspect]=useState<'cold'|'fog'|null>(null)
  const fresh=weather && now-weather.current.at<=hour/2 && now-weather.fetched<=hour/2
  const metres=fresh?weather.visibility:undefined
  const low=night?.low
  const place=placeName(site.place)
  const target:Page=info==='cold'?'nursery':'transport'
  const select=(p:Page)=>{inspect(null);go(p)}
  const absent=busy?'Loading…':'Unavailable'
  return <>
    <div className="home-scenery">
      <img src="/nursery-dawn.webp" width="1939" height="811" alt="" fetchPriority="high" className="home-photo"/>
      <div className="site-container home-banner">
        <div className="home-copy">
          <div className="home-eyebrow">Winter planning for India</div>
          <h1>Protect seedlings.<br/><em>Plan pickups.</em></h1>
          <p>After a cold night, nurseries confirm how many seedling trays are ready. FrostWatch turns that count and the fog forecast into a pickup plan for transport teams.</p>
          <div className="home-actions">
            <a href="/?view=nursery" onClick={e=>routeClick(e,'nursery',go)}><Glyph name="sprout"/>Nursery watch</a>
            <a href="/?view=transport" onClick={e=>routeClick(e,'transport',go)}><Glyph name="truck" size={22}/>Transport desk</a>
          </div>
        </div>
        <div className="home-weather" role="group" aria-label={'Weather estimates for '+place}>
          <button className="home-marker is-cold" onClick={()=>inspect('cold')} aria-haspopup="dialog">
            <span className="marker-symbol"><Glyph name="night" size={23}/></span>
            <span><small>{night && now>=night.start?'Remaining low':'Overnight low'}</small>
              <strong className={low?'':'marker-missing'}>{low?low.temp+'°C':absent}</strong></span>
          </button>
          <button className="home-marker is-fog" onClick={()=>inspect('fog')} aria-haspopup="dialog">
            <span className="marker-symbol"><Glyph name="mist" size={23}/></span>
            <span><small>Visibility now</small>
              <strong className={metres!=null?'':'marker-missing'}>{metres!=null?visibility(metres):absent}</strong></span>
          </button>
        </div>
      </div>
    </div>
    <ShiftSummary site={site} entries={entries} now={now} go={go}/>
    <Process go={go}/>
    <section className="home-guide" aria-labelledby="home-faq">
      <div className="site-container guide-grid">
        <div><div className="home-eyebrow">Field guide</div><h2 id="home-faq">Before you start</h2></div>
        <div className="home-faqs">
          <details><summary>Can I use FrostWatch in my town?</summary><p>Choose your nearest Indian town in the location menu. The directory covers all 36 states and union territories. Both teams use the same pickup location. Weather estimates describe that area and can differ from conditions at a specific bed or stretch of road.</p></details>
          <details><summary>How does the nursery share a pickup count?</summary><p>Add a seedling batch and log a night check. From 08:00 IST, enter the trays held back after inspection, including zero if all are ready. Select Plan pickup to open that batch in Transport. Records stay in this browser. Copy the pickup sheet to share it with a driver.</p></details>
          <details><summary>What if the driver reports fog?</summary><p>Use Log local fog on the affected checkpoint. This pauses pickup sheets through that town for the collection day, even if the forecast looks clear. Confirm a local recheck with the driver before clearing the hold.</p></details>
          <details><summary>Where do the weather readings come from?</summary><p><a href="https://open-meteo.com/en/docs" target="_blank" rel="noreferrer">Open-Meteo</a> provides model estimates that refresh about every 15 minutes while the page is visible. Check temperatures at tray height, road conditions and <a href="https://mausam.imd.gov.in/" target="_blank" rel="noreferrer">IMD warnings</a> before acting.</p></details>
        </div>
      </div>
    </section>
    {info && <Panel title={info==='cold'?'Overnight temperature':'Current visibility'} close={()=>inspect(null)}>
      <strong>{place}</strong>
      {info==='cold'?low?<p>The lowest outdoor temperature expected {now>=night!.start?'during the rest of this night':'overnight'} is <b>{low.temp}°C at {time(low.at)} IST on {date(low.at)}</b>. Verify at tray height before deciding which batches need attention.</p>:
        <p role="status">{busy?'Checking the hourly forecast…':'A complete night forecast is unavailable. Check temperatures locally.'}</p>:
        metres!=null?<p>Estimated visibility is <b>{visibility(metres)} at {time(weather!.current.at)} IST on {date(weather!.current.at)}</b>. Visibility may change along the route. Compare your pickup and arrival times in Transport.</p>:
        <p role="status">{busy?'Checking visibility…':'No fresh visibility estimate is available. Check local reports.'}</p>}
      <small>Open-Meteo · Model estimates{fresh?' · Updated '+time(weather.fetched)+' IST':''}</small>
      <button className="nw-primary" onClick={()=>select(target)}>{info==='cold'?'Open nursery watch':'Open transport desk'}<Glyph name="next"/></button>
      <button onClick={refresh} disabled={busy}><Icon name="refresh" size={16}/>Refresh estimate</button>
    </Panel>}
  </>
}
