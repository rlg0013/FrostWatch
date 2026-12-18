import { useEffect, useState } from 'react'
import {
  changeText, cities, exampleFrames, fetchForecast, flags, headline, mainMeasure, measures, scenarios, valueText,
  type City, type Frame, type Measure, type Scenario,
} from '../outlook'
import { formatIST } from '../format'
import { RoadView } from './RoadView'
import './WeatherGuide.css'

const timeLabel = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

function SymbolIcon({ name }: {name: Measure | 'pin' | 'snow'}) {
  return <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === 'visibilityMeters' && <><path d="M2 12Q12-3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></>}
    {name === 'windSpeedKmh' && <path d="M2 8H12A3 3 0 1 0 9 5M3 12H19A3 3 0 1 0 16 9M2 16H13A3 3 0 1 1 10 19"/>}
    {name === 'temperatureCelsius' && <><path d="M9 13V5a3 3 0 0 1 6 0v8a5 5 0 1 1-6 0ZM12 9v8"/><circle cx="12" cy="17" r="1" /></>}
    {name === 'pin' && <><path d="M12 22C7 16 4 12 4 9a8 8 0 1 1 16 0q0 5-8 13"/><circle cx="12" cy="9" r="2.6"/></>}
    {name === 'snow' && [0,60,120].map(angle => <path key={angle} transform={`rotate(${angle} 12 12)`} d="M12 1V23M9 3l3 3 3-3M9 21l3-3 3 3"/>)}
  </svg>
}

function Forecast({ city }: {city: City}) {
  const [frames, setFrames] = useState<Frame[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      fetchForecast(city, controller.signal)
        .then(data => { if (!controller.signal.aborted) setFrames(data) })
        .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [city, attempt])

  function reload() {
    setFailed(false)
    setFrames(undefined)
    setAttempt(attempt + 1)
  }
  if (!frames) return <div className="guide-message" role="status">
    {failed ? <><h2>Forecast unavailable for {city.name}</h2>
      <p>No weather data is being shown. Retry or switch to an example above.</p>
      <button type="button" onClick={reload}>Retry forecast</button></> : <p>Getting hourly estimates for {city.name}…</p>}
  </div>
  return <Story city={city} frames={frames} onRefresh={reload} />
}

function storyText(frame: Frame, prior: Frame | undefined, scenario?: Scenario) {
  if (frame.visibilityMeters < 500) {
    const cause = scenario === 'Fog' ? 'Fog limits the view' : 'Visibility is limited'
    return cause + ' to ' + valueText('visibilityMeters',frame.visibilityMeters) + '. ' +
      (prior && prior.visibilityMeters > frame.visibilityMeters
        ? 'That’s ' + valueText('visibilityMeters', prior.visibilityMeters - frame.visibilityMeters) + ' less than at ' + timeLabel.format(prior.time) + '.'
        : 'That’s below the 500 m mark used to flag poor visibility.')
  }
  if (frame.windSpeedKmh > 40) return 'Winds reach ' + valueText('windSpeedKmh',frame.windSpeedKmh) + '. Exposed parts of the route stand out even when the view is clear.'
  if (frame.temperatureCelsius < 3) return 'It’s ' + valueText('temperatureCelsius',frame.temperatureCelsius) + ' outside. Cold is the main concern for passengers waiting at open stops.'
  if (frame.visibilityMeters < 1000) return 'The view extends about ' + valueText('visibilityMeters',frame.visibilityMeters) + '. FrostWatch flags anything under 1 km as reduced visibility.'
  if (prior && prior.visibilityMeters < 1000) return 'The view now extends ' + valueText('visibilityMeters',frame.visibilityMeters) + ', up from ' + valueText('visibilityMeters',prior.visibilityMeters) + '. All three readings are outside the watch ranges.'
  return 'Visibility extends about ' + valueText('visibilityMeters', frame.visibilityMeters) + '. The air temperature is ' + valueText('temperatureCelsius', frame.temperatureCelsius) + ' and wind speed is ' + valueText('windSpeedKmh', frame.windSpeedKmh) + '.'
}

function nextSummary(current: Frame, next: Frame) {
  const before = flags(current)
  const after = flags(next)
  if (before.visibilityMeters !== after.visibilityMeters) {
    return next.visibilityMeters > current.visibilityMeters ? 'Visibility improves' : 'Visibility drops'
  }
  if (before.windSpeedKmh !== after.windSpeedKmh) return after.windSpeedKmh ? 'Wind picks up' : 'Wind eases'
  return after.temperatureCelsius ? 'Temperature drops below 3 °C' : 'Temperature rises to at least 3 °C'
}

function Story({city, frames, scenario, onRefresh}: {city: City; frames: Frame[]; scenario?: Scenario; onRefresh?: () => void}) {
  const start = scenario ? 3 : 0
  const [index, setIndex] = useState(start)
  const [metric, setMetric] = useState<Measure>(() => mainMeasure(frames[start]))
  const [playing, setPlaying] = useState(false)
  const [hasPlayed, setHasPlayed] = useState(false)
  const frame = frames[index]
  const prior = frames[index-1]
  const watch = flags(frame)
  const nextChange = frames.slice(index+1).find(f => {
    const next = flags(f)
    return next.visibilityMeters !== watch.visibilityMeters || next.temperatureCelsius !== watch.temperatureCelsius ||
      next.windSpeedKmh !== watch.windSpeedKmh
  })
  const concern = Object.values(watch).some(Boolean)
  const outlook = nextChange
    ? 'Next at ' + timeLabel.format(nextChange.time) + ' · ' + nextSummary(frame, nextChange)
    : index === frames.length - 1 ? 'End of this timeline' : 'Similar conditions through ' + timeLabel.format(frames[frames.length-1].time)
  const last = frames.length - 1
  const peak = metric === 'visibilityMeters' || metric === 'temperatureCelsius' ? Math.min : Math.max
  const extreme = peak(...frames.map(f => f[metric]))
  const at = frames.find(f => f[metric] === extreme)!
  const heading = metric === 'visibilityMeters' ? 'Shortest view' : metric === 'temperatureCelsius' ? 'Coldest' : 'Strongest wind'
  const distance = scenario === 'Fog' && frame.visibilityMeters < 500
  useEffect(() => {
    if (!playing) return
    const id = window.setTimeout(() => {
      setIndex(index+1)
      if (index+1 >= last) setPlaying(false)
    }, 2200)
    return () => window.clearTimeout(id)
  }, [playing,index,last])
  function select(i: number) {
    setHasPlayed(true)
    setPlaying(false)
    setIndex(i)
  }
  return <>
    <section className="guide-story">
      <div className="guide-summary" aria-live="polite">
        <div className="guide-kicker">
          <span>{scenario ? 'Simulation' : 'Open-Meteo estimate'}</span>
          {scenario ? timeLabel.format(frame.time) + ' IST' : formatIST(new Date(frame.time).toISOString())}
        </div>
        <h1>{distance ? 'Dense fog in ' + city.name : headline(frame, prior)}</h1>
        <p>{storyText(frame,prior,scenario)}</p>
        <div className={'guide-count' + (concern ? ' flagged' : '')}>
          {outlook}
        </div>
      </div>
      <div className="guide-scene">
        <RoadView frame={frame} hills={city.hills}/>
        <span>{city.name} · {scenario ? city.route + ' example' : 'City estimate'} · Illustration</span>
      </div>
    </section>

    <section className="guide-chart-panel" aria-label="Weather over time">
      <div className="guide-line">
        <h2>{scenario ? 'How the weather changes' : 'Six-hour outlook'}</h2>
        <span>Choose a reading to see its trend</span>
      </div>
      <div className="guide-metrics">
        {(Object.keys(measures) as Measure[]).map(m => <button key={m} type="button" onClick={() => setMetric(m)}
          aria-pressed={m===metric} aria-label={'Show ' + measures[m].label.toLowerCase() + ' trend'}>
          <span className="guide-label"><SymbolIcon name={m}/>{measures[m].label}</span>
          <span className="guide-value">{valueText(m,frame[m])}</span>
          <span className="guide-delta">{changeText(m,frame,prior)}</span>
          {watch[m] && <span className="guide-flag">{watch[m]}</span>}
        </button>)}
      </div>
      <div className="guide-line chart-heading">
        <div>
          <h3>{measures[metric].description}</h3>
          <span>{heading} · {valueText(metric,extreme)} at {timeLabel.format(at.time)} IST</span>
        </div>
        <button type="button" className="play-story" onClick={() => {
          if (!playing && (index === last || !hasPlayed)) setIndex(0)
          setHasPlayed(true)
          setPlaying(!playing)
        }}>{playing ? 'Ⅱ  Pause' : '▶  Play timeline'}</button>
      </div>
      <Plot frames={frames} index={index} metric={metric} select={select} />
      <div className="guide-line guide-bottom">
        <span>Choose a time to see the conditions then. All times in IST.</span>
        {onRefresh && <button type="button" onClick={onRefresh}>Refresh forecast</button>}
      </div>
    </section>
  </>
}

function Plot({frames, index, metric, select}: {frames: Frame[]; index: number; metric: Measure; select: (index: number) => void}) {
  const { limit } = measures[metric]
  const values = frames.map(f => f[metric])
  const min = Math.min(limit, ...values)
  const max = Math.max(limit, ...values)
  const y = (v: number) => 92 - 72 * (v - min) / (max - min || 1)
  const x = (i: number) => (i+0.5)*100
  const d = values.map((v,i) => (i===0?'M':'L') + x(i) + ' ' + y(v)).join(' ')
  return <>
    <div className="guide-plot" role="group" aria-label={measures[metric].label + ' by time'}>
      <svg viewBox="0 0 700 104" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="trend-fill" x2="0" y2="1">
          <stop stopColor="#2b9991" stopOpacity=".2"/><stop offset="1" stopColor="#2b9991" stopOpacity=".01"/>
        </linearGradient></defs>
        <path d={d+' L650 104 H50 Z'} fill="url(#trend-fill)"/>
        <path d={d} stroke="#168179" strokeWidth="2.7" vectorEffect="non-scaling-stroke" fill="none"/>
        <path d={`M0 ${y(limit)}H700`} stroke="#bd692c" strokeWidth="1.2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke"/>
      </svg>
      {frames.map((f,i) => <button type="button" key={f.time} aria-pressed={index===i}
        aria-label={timeLabel.format(f.time) + ' IST, ' + valueText(metric, f[metric])} onClick={() => select(i)}>
        <span className="plot-point" style={{top:y(f[metric])+'px'}}>
          <span>{valueText(metric,f[metric])}</span>
        </span>
        <span className="plot-time">{timeLabel.format(f.time)}</span>
      </button>)}
    </div>
    <span className="guide-limit">{metric==='visibilityMeters' ? 'Very limited visibility below ' : metric==='temperatureCelsius' ? 'Cold below ' : 'Strong wind above '}{valueText(metric,limit)}</span>
  </>
}

export function WeatherGuide({openDesk}: {openDesk: () => void}) {
  const [city, setCity] = useState<City>(cities[0])
  const [scenario, setScenario] = useState<Scenario>('Fog')
  const [forecast, setForecast] = useState(false)
  return <div className="weather-guide">
    <header>
      <div className="guide-wrap guide-line">
        <div className="guide-logo"><SymbolIcon name="snow"/>FrostWatch <span>Winter weather for your trip</span></div>
        <button type="button" className="guide-desk" onClick={openDesk}>Shuttle desk <span aria-hidden="true">→</span></button>
      </div>
    </header>
    <main className="guide-wrap">
      <div className="guide-line guide-controls">
        <label className="guide-location"><SymbolIcon name="pin"/>
          <select aria-label="Choose city" value={city.name} onChange={e => {
            const next = cities.find(c => c.name === e.target.value)!
            setCity(next)
            setScenario(next.example)
          }}>
            {cities.map(c => <option key={c.name}>{c.name}</option>)}
          </select>
        </label>
        <div className="guide-toggle">
          <button type="button" aria-pressed={!forecast} onClick={() => setForecast(false)}>Try a scenario</button>
          <button type="button" aria-pressed={forecast} onClick={() => setForecast(true)}>City forecast</button>
        </div>
      </div>
      {!forecast && <div className="guide-scenarios">
        <div role="group" aria-label="Weather scenario">{scenarios.map(s => <button type="button" key={s} aria-pressed={scenario===s} onClick={() => setScenario(s)}>{s}</button>)}</div>
        <span>Illustrative trip · no live data</span>
      </div>}
      {forecast ? <Forecast key={city.name} city={city}/> :
        <Story key={city.name+scenario} city={city} frames={exampleFrames(scenario)} scenario={scenario}/>}
      <div className="guide-next">
        <div><h2>Follow the Delhi shuttle route</h2>
          <p>See which stop is most affected and how a coordinator tracks a weather problem until it clears.</p></div>
        <button type="button" onClick={openDesk}>View Delhi shuttle desk →</button>
      </div>
      <footer>
        <p>{forecast ? <>City forecasts are hourly model estimates from <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (CC BY 4.0). Refresh to get newer estimates. </> :
          'Scenarios use fictional trips. Each city starts with an example and you can try the same weather patterns anywhere. '}
          Illustrations and thresholds explain the demo. They cannot establish road safety.</p>
      </footer>
    </main>
  </div>
}
