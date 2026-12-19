import './index.css'
import App from './App.tsx'
import { Planner } from './planner/Planner'
import { Nursery } from './nursery/Nursery'
import { WeatherGuide } from './components/WeatherGuide'

export function Workspace() {
  const route = new URLSearchParams(location.search).get('view')
  const openDesk = () => location.assign('/')
  if (!route || route === 'desk') return <App onOverview={() => location.assign('/?view=planner')} />
  if (route === 'planner') return <Planner openDesk={openDesk} />
  if (route === 'examples') return <WeatherGuide openDesk={openDesk} />
  return <Nursery/>
}
