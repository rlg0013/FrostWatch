import { useState } from 'react'
import { time } from '../planner/model'
import { crops, reviewTime, stamp, targets, type Crop, type Night, type Site, type Work } from './model'

// Small crop illustrations keep the four nursery choices recognisable on mobile.
export function Plant({crop}:{crop:Crop}) {
  return <svg width="41" height="41" viewBox="0 0 52 52" aria-hidden="true">
    {crop==='Tomato'?<>
      <path fill="#df533c" d="M26 13C-1 4 0 47 25 46c26 1 29-43 1-33"/>
      <path fill="#ff8261" d="M25 15C8 7 4 30 16 39q-5-16 9-24"/>
      <path fill="#39844c" d="m25 11-1-8h4l1 8 13-3-10 8 2 7-9-6-11 6 5-8-10-4Z"/>
    </>:crop==='Brinjal'?<>
      <path fill="#794f99" d="M27 12c10-7 21 3 14 15Q23 57 9 42C-3 27 21 23 27 12Z"/>
      <path fill="#b089c6" d="M29 17Q24 27 11 36q-4-6 18-19Z"/>
      <path fill="#407644" d="m35 11 5-9 4 2-5 9q6 4 4 13l-6-7-7 4-1-7-8 1q4-9 14-6"/>
    </>:crop==='Cucumber'?<>
      <rect x="16" y="1" width="20" height="50" rx="10" fill="#398253" transform="rotate(39 26 26)"/>
      <path d="M36 9 13 38" stroke="#80bf68" strokeWidth="5" strokeLinecap="round"/>
      <path d="M38 15 17 41" stroke="#cdf5a3" strokeWidth="2.6" strokeDasharray="2 4"/>
    </>:<>
      <path fill="#e7941b" d="M10 14q6-5 16-1Q50 6 44 30q-3 22-17 14-14 8-18-10-5-13 1-20Z"/>
      <path fill="#ffbf42" d="M17 17q10-7 15 0l-3 22q-2 10-9 1Z"/>
      <path fill="#397643" d="M20 4q11-5 10 8l8 3-10 2-5 4-2-5-8-2 11-3q1-5-4-3Z"/>
    </>}
  </svg>
}

export function Curve({night,threshold}:{night:Night;threshold:number}) {
  const [cursor,choose]=useState<number>()
  const {points,low}=night
  const focus=points.find(p=>p.at===cursor)??low
  const max=Math.max(threshold,...points.map(p=>p.temp))+1
  const min=Math.min(threshold,low.temp)-1
  const y=(value:number)=>9+110*(max-value)/(max-min)
  const x=(i:number)=>20+460*(points[i].at-points[0].at)/(night.end-points[0].at)
  const line=points.map((p,i)=>x(i)+','+y(p.temp)).join(' ')
  return <div className="nw-curve">
    <div><strong>Outdoor temperature</strong><span className={focus===low?'curve-low':''}>{focus===low?'Low · ':''}{time(focus.at)}　{focus.temp}°C</span></div>
    <div className="nw-plot">
      <svg viewBox="0 0 500 130" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="air-fill" x1="0" x2="0" y1="0" y2="100%">
          <stop stopColor="var(--area,#61e5d2)" stopOpacity=".34"/><stop offset="1" stopColor="var(--area,#61e5d2)" stopOpacity="0"/>
        </linearGradient></defs>
        {[20,62,104].map(level=><path key={level} d={'M0 '+level+'h500'} stroke="var(--grid,#ffffff18)"/>)}
        <polygon points={'20,130 '+line+' 480,130'} fill="url(#air-fill)"/>
        <path d={'M0 '+y(threshold)+'h500'} stroke="var(--limit,#ffcb78)" strokeDasharray="5 5" strokeWidth="1.5"/>
        <polyline points={line} stroke="var(--trace,#85eedb)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
      </svg>
      {points.map((p,i)=><button key={p.at} style={{left:x(i)/5+'%',top:y(p.temp)/1.3+'%'}}
        aria-label={stamp(p.at)+' IST, '+p.temp+' degrees Celsius'} aria-pressed={p===focus}
        onFocus={()=>choose(p.at)} onMouseEnter={()=>choose(p.at)} onClick={()=>choose(p.at)}/>)}
    </div>
    <div className="nw-axis">{points.map((p,i)=>
      (i===points.length-1 || (i%Math.ceil(points.length/5)===0 && i<points.length-1.2)) &&
      <span style={{left:x(i)/5+'%'}} key={p.at}>{time(p.at)}</span>)}</div>
    <small><i/> {threshold}°C review point · Select a dot for the reading</small>
  </div>
}

export function Watch({site,night,work}:{
  site:Site;night:Night;work:Work
}) {
  const first=work.queue.find(r=>r.needsCheck && (r.loggedCold || !r.entry))??work.queue[0]
  const logged=!!first?.entry && !first.loggedCold && !!first.review
  const target=first?.batch.target??targets.Capsicum
  const review=first?first.review:reviewTime(night,target,site.lead)
  const current=night.now>=night.start
  const title=logged?'Checks recorded':first?.loggedCold?'Recheck '+first.batch.label:review?
    (review.urgent?'Check now':'Check by '+time(review.by)):'No dip below '+target+'°C'
  const focus=first?(first.batch.label+' · '+first.batch.crop):'Capsicum & cucumber'
  return <section className="nw-hero">
      <div className="nw-call" aria-live="polite">
        <span className="nw-tag">{night.low.temp<=0?'Freezing air forecast':first?.loggedCold?'Low tray reading':logged?'Keep monitoring':review?'First tray check':'Temperature watch'}</span>
        <h2>{title}</h2>
        <p>{logged?'Watch '+focus+'. Outdoor readings below '+target+'°C still call for local verification.':first?.loggedCold?'Logged at '+first.entry?.measured+'°C, below the '+target+'°C review point.':
          review?focus+' · '+review.first.temp+'°C '+(current && review.first===night.points[0]?'outdoors now':'at '+time(review.first.at))+' is below '+target+'°C.':
          'The forecast stays at or above the highest review point. Verify conditions at tray height.'}</p>
        {review && !review.urgent && !first?.loggedCold && !logged && <small>Prepare by {stamp(review.by)} IST · {site.lead} min lead</small>}
        <div className="nw-low"><b>{night.low.temp}°C</b><span>{current?'Remaining low':'Night low'}<strong>{stamp(night.low.at)} IST</strong></span></div>
      </div>
      <Curve night={night} threshold={target}/>
    </section>
}

export function References({site,night,add,method}:{
  site:Site;night:Night;add:(crop:Crop)=>void;method:()=>void
}) {
  const refs=crops.map(crop=>({crop,review:reviewTime(night,targets[crop],site.lead)}))
  return <section className="nw-ref">
      <div className="nw-split"><h2>{site.batches.length?'Reference ranges for new batches':'Seedling checks'}</h2><button className="nw-link" onClick={method}>How this works</button></div>
      <p>For young plants after emergence. Select a crop to add a batch.</p>
      <div className="nw-crops">{refs.map(({crop,review})=><button key={crop} onClick={()=>add(crop)} aria-label={'Add '+crop+' batch'}>
        <Plant crop={crop}/><span><b>{crop}</b><small>Below {targets[crop]}°C</small>
          <strong className={review?'nw-attn':''}>{review?.label??'No dip forecast'}</strong></span><i>+</i>
      </button>)}</div>
    </section>
}
