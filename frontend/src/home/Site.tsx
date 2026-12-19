import type { MouseEvent } from 'react'
import { Icon } from '../planner/Icons'
import { placeName, type Place } from '../planner/model'

import { destination, routeClick, pages, type Navigate, type Page } from './navigation'

export function Mark() {
  return <span className="site-brand"><img width="35" height="35" alt="" src="/favicon.svg"/>FrostWatch</span>
}

export function SiteHeader({page,go,place,changePlace,due}:{
  page:Page;go:Navigate;place:Place;changePlace:()=>void;due:number
}) {
  function link(p:Page) {
    return {href:destination(p),onClick:(e:MouseEvent<HTMLAnchorElement>)=>{
      routeClick(e,p,go)
    }}
  }
  return <header className="site-header">
    <a className="site-skip" href="#content">Skip to content</a>
    <div className="site-container site-bar">
      <a {...link('home')} aria-label="FrostWatch home"><Mark/></a>
      <nav id="site-nav" aria-label="Main">
        {(Object.keys(pages) as Page[]).map(p=><a key={p} {...link(p)} aria-current={p===page?'page':undefined}>{pages[p]}
          {p==='log' && due>0 && <span className="site-count" aria-label={due+' awaiting inspection'}>{due}</span>}
        </a>)}
      </nav>
      <button className="site-town" onClick={changePlace} aria-label={'Change location, '+placeName(place)}>
        <Icon name="pin" size={18}/>
        <span>{place.name}{place.state!==place.name && <span className="site-state">, {place.state}</span>}</span>
        <Icon name="arrow" size={15}/>
      </button>
    </div>
  </header>
}

export function SiteFooter({go,method}:{go:Navigate;method:()=>void}) {
  return <footer className="site-footer">
    <div className="site-container">
      <div className="site-foot-nav">
        <a href="/?view=agri" aria-label="FrostWatch overview" onClick={e=>routeClick(e,'home',go)}><Mark/></a>
        <nav aria-label="More tools">
          <a href="/?view=nursery" onClick={e=>routeClick(e,'nursery',go)}>Nursery watch</a>
          <a href="/?view=transport" onClick={e=>routeClick(e,'transport',go)}>Transport desk</a>
          <a href="/">Operations ↗</a><a href="/?view=planner">Work planner ↗</a>
          <button onClick={method}>Sources & assumptions</button>
        </nav>
      </div>
      <div className="site-foot-info">
        <span>Weather by <a href="https://open-meteo.com/" rel="noreferrer">Open-Meteo</a> · Places adapted from <a href="https://www.geonames.org/" rel="noreferrer">GeoNames</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></span>
        <span>Records stay in this browser · Times in IST</span>
      </div>
    </div>
  </footer>
}
