import { useState } from 'react'
import './index.css'
import App from './App.tsx'
import { Planner } from './planner/Planner'
import { Nursery } from './nursery/Nursery'
import { WeatherGuide } from './components/WeatherGuide'

export function Workspace() {
  const [view, setView] = useState<'start' | 'guide' | 'desk'>(() =>
    new URLSearchParams(location.search).get('view') === 'desk' ? 'desk' : 'start')
  const route = new URLSearchParams(location.search).get('view')
  const inDesk = view === 'desk'
  function navigate(next: 'guide' | 'desk') {
    const url = new URL(location.href)
    if (next === 'desk') url.searchParams.set('view', 'desk')
    else url.searchParams.delete('view')
    url.hash = ''
    history.replaceState(null, '', url)
    setView(next)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  if (!inDesk && route!=='examples' && route!=='planner') return <Nursery/>
  return <>
    {!inDesk && (route==='examples' ? <WeatherGuide openDesk={() => navigate('desk')} />
      : <Planner openDesk={() => navigate('desk')} />)}
    {view !== 'start' && <div hidden={!inDesk}>
      <App onOverview={() => navigate('guide')} />
    </div>}
  </>
}

