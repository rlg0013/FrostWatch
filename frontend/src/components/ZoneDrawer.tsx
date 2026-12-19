import { Drawer } from './Drawer'
import {
  formatIST,
  formatRelative,
  formatTemperature,
  formatVisibility,
  formatWind,
  isStaleProvider,
  severityClass,
  shortId,
  sourceLabel,
  timeLabel,
} from '../format'
import { Trends } from '../Operations'
import type { Evaluation, Zone, Incident } from '../types'

interface ZoneDrawerProps {
  related: Incident[]
  inspect:(id:string)=>void
  zone: Zone
  detail: Zone | null
  history: Evaluation[] | null
  loading: boolean
  error: string | null
  nowMs: number
  onClose: () => void
  onRetry: () => void
}

function ReadingFacts({ evaluation }: { evaluation: Evaluation }) {
  return (
    <dl className="fact-grid">
      <div>
        <dt>Measured visibility</dt>
        <dd className="tabular">{formatVisibility(evaluation.visibilityMeters)}</dd>
      </div>
      <div>
        <dt>Temperature</dt>
        <dd className="tabular">{formatTemperature(evaluation.temperatureCelsius)}</dd>
      </div>
      <div>
        <dt>Wind speed</dt>
        <dd className="tabular">{formatWind(evaluation.windSpeedKmh)}</dd>
      </div>
    </dl>
  )
}

export function ZoneDrawer({
  related,inspect,
  zone,
  detail,
  history,
  loading,
  error,
  nowMs,
  onClose,
  onRetry,
}: ZoneDrawerProps) {
  const display = detail ?? zone
  const latest = display.latest
  const stale = latest ? latest.source === 'provider' && isStaleProvider(latest.observedAt, nowMs) : false

  return (
    <Drawer titleId="zone-drawer-title" closeLabel="Close stop detail" onClose={onClose}>
      <div className="drawer-body">
        <header className="drawer-heading">
          <p className="eyebrow">Zone detail · {display.zoneId}</p>
          <h2 id="zone-drawer-title">{display.name}</h2>
          <p className="muted small">
            Illustrative campus point · {display.latitude.toFixed(4)}, {display.longitude.toFixed(4)}
          </p>
        </header>

        {loading && (
          <p className="inline-status" role="status" aria-live="polite">
            Loading stop detail and history…
          </p>
        )}
        {error && (
          <div className="inline-error" role="alert">
            <p>{error}</p>
            <button type="button" className="button button-quiet" onClick={onRetry}>
              Retry detail
            </button>
          </div>
        )}

        <section className="drawer-section" aria-labelledby="zone-current-heading">
          <h3 id="zone-current-heading">Current conditions</h3>
          {latest ? (
            <>
              <div className="reading-hero">
                <div>
                  <span className={`severity-badge ${severityClass(latest.severity)}`}>
                    {latest.severity}
                  </span>
                  <p className="reading-score tabular">
                    {latest.riskScore} <span>/ 100 risk score</span>
                  </p>
                </div>
                <div className="reading-meta">
                  <span className={`source-pill ${stale ? 'source-stale' : ''}`}>
                    {sourceLabel(latest.source)}
                    {stale ? ' · stale' : ''}
                  </span>
                  <span className="muted small">
                    {formatRelative(latest.observedAt, nowMs)}
                  </span>
                </div>
              </div>
              <p className="time-line">
                <span>{timeLabel(latest.source)}:</span> {formatIST(latest.observedAt)}
                {latest.source === 'simulation' && (
                  <span className="muted"> · fixed replay timestamp {latest.observedAt}</span>
                )}
              </p>
              <ReadingFacts evaluation={latest} />
              <div className="factor-block">
                <h4>Threshold factors</h4>
                {latest.factors.length > 0 ? (
                  <ul className="factor-list">
                    {latest.factors.map((factor) => (
                      <li key={factor}>{factor}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">No threshold factors triggered.</p>
                )}
                <p className="muted small">Rules {latest.rulesVersion}</p>
              </div>
            </>
          ) : (
            <p className="empty-note">
              No observation has been recorded for this stop in this scope yet.
            </p>
          )}
        </section>

        <section className="drawer-section" aria-labelledby="zone-thresholds-heading">
          <h3 id="zone-thresholds-heading">Configured thresholds</h3>
          <dl className="threshold-list">
            <div>
              <dt>Severe visibility</dt>
              <dd className="tabular">Below {formatVisibility(display.thresholds.severeVisibilityM)} · +50</dd>
            </div>
            <div>
              <dt>Reduced visibility</dt>
              <dd className="tabular">
                Below {formatVisibility(display.thresholds.reducedVisibilityM)} · +30
              </dd>
            </div>
            <div>
              <dt>Cold temperature</dt>
              <dd className="tabular">Below {formatTemperature(display.thresholds.coldC)} · +20</dd>
            </div>
            <div>
              <dt>Strong wind</dt>
              <dd className="tabular">Above {formatWind(display.thresholds.strongWindKmh)} · +15</dd>
            </div>
          </dl>
          <p className="muted small">
            Rules version {display.thresholds.version}. Demo heuristic thresholds are illustrative.
          </p>
        </section>

        <section className="drawer-section"><h3>Associated incidents</h3>
          {related.length===0?'No incidents in this view.':related.map(i=><button key={i.incidentId} className="button button-quiet" onClick={()=>inspect(i.incidentId)}>{shortId(i.incidentId)} · {i.status} ↗</button>)}</section>
        <section className="drawer-section" aria-labelledby="zone-history-heading">
          <h3 id="zone-history-heading">Observation history · newest 20</h3>
          {history && <Trends history={history}/>}
          {history === null && loading && <p className="muted">Loading history…</p>}
          {history !== null && history.length === 0 && (
            <p className="empty-note">No observations recorded for {display.name} yet.</p>
          )}
          {history !== null && history.length > 0 && (
            <ol className="history-list">
              {history.map((item) => (
                <li key={item.eventId} className="history-item">
                  <div className="history-top">
                    <span className={`severity-badge ${severityClass(item.severity)}`}>
                      {item.severity}
                    </span>
                    <span className="tabular history-score">{item.riskScore} / 100</span>
                  </div>
                  <p className="history-time">
                    {timeLabel(item.source)}: {formatIST(item.observedAt)}
                  </p>
                  <p className="history-values tabular">
                    {formatVisibility(item.visibilityMeters)} · {formatTemperature(item.temperatureCelsius)} ·{' '}
                    {formatWind(item.windSpeedKmh)}
                  </p>
                  <p className="muted small">
                    {sourceLabel(item.source)} · event <span title={item.eventId}>{shortId(item.eventId)}</span>
                  </p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </Drawer>
  )
}
