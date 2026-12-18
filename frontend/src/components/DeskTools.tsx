import { useEffect, useState } from 'react'
import type { ApiAdapter } from '../api'
import { handover, readingsCsv } from '../desk'
import { describeError, formatAmount, formatIST, formatShortIST, severityClass } from '../format'
import { previewRisk, type Conditions } from '../risk'
import type { Evaluation, Incident, Zone } from '../types'
import { Drawer } from './Drawer'
import './DeskTools.css'

const tools = {
  trends: 'Stop trends',
  lab: 'What-if lab',
  report: 'Shift handover',
}

type Tool = keyof typeof tools
interface Props {
  zones: Zone[]
  incidents: Incident[]
  adapter: ApiAdapter
  scope: string
  disabled: boolean
  onOpen: () => void
}

function download(filename: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const metrics = {
  riskScore: ['Risk', 'points'],
  visibilityMeters: ['Visibility', 'm'],
  temperatureCelsius: ['Temperature', '°C'],
  windSpeedKmh: ['Wind', 'km/h'],
} as const
type Metric = keyof typeof metrics

function delta(value: number) {
  return (value > 0 ? '+' : '') + formatAmount(value)
}

interface MetricControl {
  metric: Metric
  setMetric: (metric: Metric) => void
}

function TrendChart({ history, metric, setMetric }: { history: Evaluation[] } & MetricControl) {
  const [index, setIndex] = useState(0)
  const current = history[index]
  const previous = history[index + 1]
  const unit = metrics[metric][1]
  const values = history.map(e => e[metric])
  const low = Math.min(0, ...values)
  const high = metric === 'riskScore' ? 100 : Math.max(1, ...values)
  const y = (v: number) => 136 - 116 * (v - low) / (high - low)
  const points = history.map((e, i) => ({
    x: history.length === 1 ? 180 : 342 - i * 324 / (history.length - 1),
    y: y(e[metric]),
  }))
  return (
    <section className="tool-stack">
      <div className="tool-row">
        {Object.entries(metrics).map(([key, [label]]) => (
          <button key={key} type="button" aria-pressed={key === metric} className="button button-quiet"
            onClick={() => setMetric(key as Metric)}>{label}</button>
        ))}
      </div>
      <div className="tool-card">
        <div aria-live="polite">
          <p className="eyebrow">{formatIST(current.observedAt)}</p>
          <strong className="tool-number tabular">{formatAmount(current[metric])} {unit}</strong>
          <p className="muted small">{previous
            ? delta(current[metric] - previous[metric]) + ' ' + unit + ' since previous reading'
            : 'First reading in this window'}</p>
        </div>
        <svg className="trend-plot" viewBox="0 0 360 156" role="img"
          aria-label={metrics[metric][0] + ' in order of observation, ' + history.length + ' readings. Use the buttons below to inspect each.'}>
          {[20, 78, 136].map(v => <line key={v} x1="8" x2="352" y1={v} y2={v} stroke="#cedae5" />)}
          {metric === 'riskScore' && <line x1="8" x2="352" y1={y(50)} y2={y(50)} stroke="#bd590f" strokeDasharray="5 4" />}
          <polyline points={points.map(p => p.x + ',' + p.y).join(' ')} fill="none" stroke="#116968" strokeWidth="3" strokeLinejoin="round" />
          {points.map((p, i) => (
            <g key={history[i].eventId} onClick={() => setIndex(i)} className="trend-point">
              <circle cx={p.x} cy={p.y} r={i === index ? 7 : 4} fill={i === index ? '#10233d' : '#116968'} stroke="white" strokeWidth="2" />
              {points.length <= 5 && (
                <text x={p.x} y={p.y - 10} fontSize="12" fontWeight="600" fill="#10233d"
                  textAnchor={p.x < 40 ? 'start' : p.x > 320 ? 'end' : 'middle'}>
                  {formatAmount(values[i])}
                </text>
              )}
              <circle cx={p.x} cy={p.y} r="12" fill="transparent" />
              <title>{formatIST(history[i].observedAt)} · {formatAmount(values[i])} {unit}</title>
            </g>
          ))}
        </svg>
        <div className="tool-split muted small">
          <span>{formatShortIST(history.at(-1)?.observedAt)}</span>
          {history.length > 1 && <span>{formatShortIST(history[0].observedAt)}</span>}
        </div>
        <p className="small">{metric === 'riskScore' && 'Dashed line at 50 points. '}Each point is one reading.</p>
        <div className="tool-split">
          <button type="button" className="button button-quiet" disabled={!previous} onClick={() => setIndex(index + 1)}>Earlier</button>
          <span className="small">{history.length - index} of {history.length}</span>
          <button type="button" className="button button-quiet" disabled={!index} onClick={() => setIndex(index - 1)}>Later</button>
        </div>
      </div>
      <p className="small">Range {formatAmount(Math.min(...values))} – {formatAmount(Math.max(...values))} {unit} · newest 20 readings</p>
      <button type="button" className="button button-secondary"
        onClick={() => download('frostwatch-' + current.zoneId + '-' + current.scope + '.csv', readingsCsv(history), 'text/csv')}>
        Download readings (.csv)
      </button>
    </section>
  )
}

function Trends({ adapter, scope, zone, metric, setMetric }: { adapter: ApiAdapter; scope: string; zone: Zone } & MetricControl) {
  const [history, setHistory] = useState<Evaluation[] | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    adapter.getObservations(scope, zone.zoneId, controller.signal).then(items => {
      if (!controller.signal.aborted) setHistory(items)
    }).catch(err => {
      if (!controller.signal.aborted) setError(describeError(err))
    })
    return () => controller.abort()
  }, [adapter, scope, zone.zoneId, attempt])
  if (error) return <div role="alert">{error} <button type="button" className="button button-quiet"
    onClick={() => { setError(''); setAttempt(attempt + 1) }}>Retry</button></div>
  if (!history) return <p role="status">Loading readings…</p>
  if (!history.length) return <p className="empty-note">No readings for this stop. Refresh provider readings or start a replay.</p>
  return <TrendChart history={history} metric={metric} setMetric={setMetric} />
}

const presets: Record<string, Conditions> = {
  'Clear': { visibilityMeters: 1400, temperatureCelsius: 6, windSpeedKmh: 10 },
  'Dense fog': { visibilityMeters: 420, temperatureCelsius: 5, windSpeedKmh: 12 },
  'Cold & windy': { visibilityMeters: 180, temperatureCelsius: 1, windSpeedKmh: 45 },
}
const bounds: Record<keyof Conditions, [number, number]> = {
  visibilityMeters: [0, 2000], temperatureCelsius: [-15, 45], windSpeedKmh: [0, 100],
}

function RiskLab({ zone }: { zone: Zone }) {
  const baseline = zone.latest ?? presets.Clear
  const [reading, setReading] = useState<Conditions>(baseline)
  const result = previewRisk(reading, zone.thresholds)
  return (
    <section className="tool-stack">
      <p className="muted small">Local preview · {zone.thresholds.version}. {zone.latest ? 'Starts from the current reading.' : 'No reading yet. Starts from a clear example.'} Testing values never opens a case.</p>
      <div className="tool-card" aria-live="polite">
        <div className="tool-split">
          <strong className="tool-number tabular">{result.riskScore} / 100</strong>
          <span className={'severity-badge ' + severityClass(result.severity)}>{result.severity}</span>
        </div>
        <p>{result.riskScore >= 50 ? 'Meets' : 'Below'} the 50-point incident threshold.</p>
        {zone.latest && <p className="small muted">{delta(result.riskScore - zone.latest.riskScore)} points vs current score of {zone.latest.riskScore}</p>}
      </div>
      <div className="tool-row">
        {Object.keys(presets).map(name => <button key={name} type="button" className="button button-quiet" onClick={() => setReading(presets[name])}>{name}</button>)}
      </div>
      {(Object.keys(bounds) as Array<keyof Conditions>).map(key => {
        const [min, max] = bounds[key]
        const [label, unit] = metrics[key]
        return <label className="tool-range" key={key}>
          <span className="tool-split">{label}<strong>{formatAmount(reading[key])} {unit}</strong></span>
          <input type="range" min={Math.min(min, baseline[key])} max={Math.max(max, baseline[key])}
            step={key === 'visibilityMeters' ? 1 : 0.1} value={reading[key]}
            aria-label={label} aria-valuetext={formatAmount(reading[key]) + ' ' + unit}
            onChange={e => setReading({ ...reading, [key]: e.target.valueAsNumber })} />
        </label>
      })}
      <div><h3>What contributes</h3>
        {result.factors.length ? <ul>{result.factors.map(f => <li key={f}>{f}</li>)}</ul> : <p>No thresholds crossed.</p>}
      </div>
      <button type="button" className="button button-secondary" onClick={() => setReading(baseline)}>
        {zone.latest ? 'Reset to current reading' : 'Reset to clear example'}
      </button>
    </section>
  )
}

function Report({ scope, zones, incidents }: Pick<Props, 'scope' | 'zones' | 'incidents'>) {
  const [created] = useState(() => new Date())
  const [notes, setNotes] = useState('')
  const [message, setMessage] = useState('')
  const text = handover(scope, zones, incidents, created, notes)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setMessage('Handover copied.')
    } catch {
      setMessage('Clipboard unavailable. Select the text below or download the file.')
    }
  }
  return (
    <section className="tool-stack">
      <label>Notes for the next shift
        <textarea rows={3} maxLength={1500} placeholder="Optional. Notes clear when you close this panel."
          value={notes} onChange={e => { setNotes(e.target.value); setMessage('') }} />
      </label>
      <div className="tool-row">
        <button className="button button-primary" type="button" onClick={() => void copy()}>Copy handover</button>
        <button className="button button-secondary" type="button" onClick={() => download('handover-' + scope + '.txt', text, 'text/plain')}>Download (.txt)</button>
      </div>
      {message && <p role="status">{message}</p>}
      <pre className="tool-card report-text">{text}</pre>
    </section>
  )
}

export function DeskTools(props: Props) {
  const [tool, setTool] = useState<Tool | null>(null)
  const [stop, setStop] = useState('north')
  const [metric, setMetric] = useState<Metric>('riskScore')
  const zone = props.zones.find(z => z.zoneId === stop) ?? props.zones[0]
  return (
    <section className="desk-tools" aria-label="Desk tools">
      <span className="eyebrow">Desk tools</span>
      {(Object.keys(tools) as Tool[]).map(key => (
        <button className="button button-quiet" type="button" key={key} disabled={props.disabled}
          onClick={() => { props.onOpen(); setTool(key) }}>{tools[key]}</button>
      ))}
      {tool && <Drawer titleId="tool-title" closeLabel="Close tools" onClose={() => setTool(null)}>
        <div className="drawer-body">
          <header className="drawer-heading">
            <p className="eyebrow">{props.scope === 'provider' ? 'Provider estimates' : 'Simulation · scenario time'}</p>
            <h2 id="tool-title">{tools[tool]}</h2>
          </header>
          {tool !== 'report' && <div className="tool-row" role="group" aria-label="Stop">
            {props.zones.map(z => <button key={z.zoneId} type="button" className="button button-quiet"
              aria-pressed={zone.zoneId === z.zoneId} onClick={() => setStop(z.zoneId)}>{z.name}</button>)}
          </div>}
          {tool === 'trends' && <Trends key={zone.zoneId} zone={zone} metric={metric} setMetric={setMetric} adapter={props.adapter} scope={props.scope} />}
          {tool === 'lab' && <RiskLab key={zone.zoneId} zone={zone} />}
          {tool === 'report' && <Report scope={props.scope} zones={props.zones} incidents={props.incidents} />}
        </div>
      </Drawer>}
    </section>
  )
}
