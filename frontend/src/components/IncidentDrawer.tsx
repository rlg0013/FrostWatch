import { useEffect, useRef, type RefObject } from 'react'
import { Drawer } from './Drawer'
import {
  formatIST,
  formatTemperature,
  formatVisibility,
  formatWind,
  severityClass,
  shortId,
  sourceLabel,
  timeLabel,
} from '../format'
import type { Evaluation, Incident, IncidentStatus, Zone } from '../types'

interface IncidentDrawerProps {
  incident: Incident | null
  zone: Zone | null
  loading: boolean
  error: string | null
  pendingAction: string | null
  token: string
  tokenInputRef: RefObject<HTMLInputElement | null>
  onTokenChange: (value: string) => void
  onClose: () => void
  onRetry: () => void
  readOnly: boolean
  onAction: (status: 'ACKNOWLEDGED' | 'RESOLVED') => void
}

function EvidenceBlock({
  title,
  evaluation,
  emptyText,
}: {
  title: string
  evaluation: Evaluation | null
  emptyText: string
}) {
  return (
    <article className="evidence-card">
      <h4>{title}</h4>
      {evaluation ? (
        <>
          <div className="evidence-top">
            <span className={`severity-badge ${severityClass(evaluation.severity)}`}>
              {evaluation.severity}
            </span>
            <span className="tabular evidence-score">{evaluation.riskScore} / 100</span>
          </div>
          <p className="time-line small">
            <span>{timeLabel(evaluation.source)}:</span> {formatIST(evaluation.observedAt)}
          </p>
          <p className="muted small">{sourceLabel(evaluation.source)}</p>
          <dl className="fact-grid compact">
            <div>
              <dt>Visibility</dt>
              <dd className="tabular">{formatVisibility(evaluation.visibilityMeters)}</dd>
            </div>
            <div>
              <dt>Temperature</dt>
              <dd className="tabular">{formatTemperature(evaluation.temperatureCelsius)}</dd>
            </div>
            <div>
              <dt>Wind</dt>
              <dd className="tabular">{formatWind(evaluation.windSpeedKmh)}</dd>
            </div>
          </dl>
          {evaluation.factors.length > 0 ? (
            <ul className="factor-list compact">
              {evaluation.factors.map((factor) => (
                <li key={factor}>{factor}</li>
              ))}
            </ul>
          ) : (
            <p className="muted small">No threshold factors triggered.</p>
          )}
        </>
      ) : (
        <p className="empty-note">{emptyText}</p>
      )}
    </article>
  )
}

export function IncidentDrawer({
  incident,
  zone,
  loading,
  error,
  pendingAction,
  token,
  tokenInputRef,
  onTokenChange,
  onClose,
  onRetry,
  readOnly,
  onAction,
}: IncidentDrawerProps) {
  const resolvedRef = useRef<HTMLParagraphElement>(null)
  const previousStatus = useRef<IncidentStatus | null>(incident?.status ?? null)

  useEffect(() => {
    const current = incident?.status ?? null
    if (
      previousStatus.current !== null &&
      previousStatus.current !== 'RESOLVED' &&
      current === 'RESOLVED'
    ) {
      resolvedRef.current?.focus()
    }
    previousStatus.current = current
  }, [incident?.status])

  const zoneName = zone && incident && zone.zoneId === incident.zoneId ? zone.name : incident?.zoneId ?? 'Case'
  const current = zone && incident && zone.zoneId === incident.zoneId ? zone.latest : null
  const isOpen = incident?.status === 'OPEN'
  const isAcknowledged = incident?.status === 'ACKNOWLEDGED'
  const isResolved = incident?.status === 'RESOLVED'
  const actionPending = pendingAction !== null

  return (
    <Drawer
      titleId="incident-drawer-title"
      closeLabel="Close incident case"
      onClose={onClose}
      className="drawer-wide"
    >
      <div className="drawer-body">
        <header className="drawer-heading">
          <p className="eyebrow">Incident case · {zoneName}</p>
          <h2 id="incident-drawer-title">{incident ? `Case ${shortId(incident.incidentId, 12)}` : 'Incident case'}</h2>
        </header>

        {loading && (
          <p className="inline-status" role="status" aria-live="polite">
            Loading incident case…
          </p>
        )}
        {error && (
          <div className="inline-error" role="alert">
            <p>{error}</p>
            <button type="button" className="button button-quiet" onClick={onRetry}>
              Retry case
            </button>
          </div>
        )}

        {incident && (
          <>
            <section className="case-summary" aria-label="Case summary">
              <div className="case-status-row">
                <span className={`status-badge status-${incident.status.toLowerCase()}`}>
                  {incident.status}
                </span>
                <span className="muted small tabular">Revision {incident.revision}</span>
              </div>
              <dl className="case-meta">
                <div>
                  <dt>Case ID</dt>
                  <dd className="mono wrap">{incident.incidentId}</dd>
                </div>
                <div>
                  <dt>Opened (recorded)</dt>
                  <dd>{formatIST(incident.createdAt)}</dd>
                </div>
                <div>
                  <dt>Last updated (recorded)</dt>
                  <dd>{formatIST(incident.updatedAt)}</dd>
                </div>
              </dl>
            </section>

            <section className="drawer-section" aria-labelledby="briefing-heading">
              <h3 id="briefing-heading">Operational briefing</h3><p className="muted small">Generated from recorded evidence by deterministic rules. AI is not enabled.</p>
              <p className="briefing-text">{incident.briefing}</p>
            </section>

            <section className="drawer-section" aria-labelledby="compare-heading">
              <h3 id="compare-heading">Triggering evidence and current conditions</h3>
              <div className="evidence-grid">
                <EvidenceBlock
                  title="Triggering evidence"
                  evaluation={incident.evidence}
                  emptyText="No triggering evidence recorded."
                />
                <EvidenceBlock
                  title="Current stop conditions"
                  evaluation={current}
                  emptyText="No current reading recorded for this stop."
                />
              </div>
              {current && (
                <p className="muted small compare-note">
                  {current.eventId === incident.evidence.eventId
                    ? 'Current conditions match the last triggering evidence.'
                    : 'Current conditions differ from the last triggering evidence. The case keeps the evidence that last triggered an update.'}
                </p>
              )}
            </section>

            <section className="drawer-section" aria-labelledby="timeline-heading">
              <h3 id="timeline-heading">Timeline</h3>
              {incident.evidence.source === 'simulation' && (
                <p className="muted small">
                  Scenario observations keep their fixed scenario time; timeline records when the API
                  processed each change (IST).
                </p>
              )}
              <ol className="timeline-list">
                {incident.timeline.map((entry, index) => (
                  <li key={`${entry.at}-${entry.kind}-${index}`} className="timeline-item">
                    <span className="timeline-dot" aria-hidden="true" />
                    <div>
                      <p className="timeline-kind">{entry.kind}</p>
                      <p className="small">{formatIST(entry.at)}</p>
                      <p className="muted small">
                        Event <span title={entry.eventId}>{shortId(entry.eventId)}</span>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <section className="drawer-section action-section" aria-labelledby="case-action-heading">
              <h3 id="case-action-heading">Operator action</h3>
              {readOnly ? <p>Recorded demonstration. Start a separate run in Scenario lab to manage an incident.</p> : isResolved ? (
                <p ref={resolvedRef} tabIndex={-1} className="resolved-notice">
                  Case resolved. No further actions are available.
                </p>
              ) : (
                <>
                  <p className="muted small">
                    Protected action. No automated recommendations are made; confirm the state change
                    explicitly.
                  </p>
                  <div className="token-field drawer-token-field">
                    <label htmlFor="drawer-token">Operator token (memory only)</label>
                    <input
                      id="drawer-token"
                      ref={tokenInputRef}
                      type="password"
                      value={token}
                      onChange={(event) => onTokenChange(event.target.value)}
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      placeholder="Enter token to act"
                      aria-describedby="drawer-token-hint"
                    />
                    <p id="drawer-token-hint" className="muted small">
                      Used only for this page session and never stored or logged.
                    </p>
                  </div>
                  <div className="action-row">
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={() => onAction(isOpen ? 'ACKNOWLEDGED' : 'RESOLVED')}
                      disabled={actionPending}
                    >
                      {isOpen
                        ? pendingAction === 'acknowledge'
                          ? 'Acknowledging…'
                          : 'Acknowledge case'
                        : isAcknowledged
                          ? pendingAction === 'resolve'
                            ? 'Resolving…'
                            : 'Resolve case'
                          : 'Case resolved'}
                    </button>
                    <span className="muted small">
                      {isOpen
                        ? 'OPEN → ACKNOWLEDGED'
                        : isAcknowledged
                          ? 'ACKNOWLEDGED → RESOLVED'
                          : ''}
                    </span>
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </Drawer>
  )
}
