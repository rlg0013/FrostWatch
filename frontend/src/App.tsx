import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, createApi, type ApiAdapter } from './api'
import { DeskTools } from './components/DeskTools'
import { replayPosition, runPattern } from './desk'
import { IncidentDrawer } from './components/IncidentDrawer'
import { ZoneDrawer } from './components/ZoneDrawer'
import {
  FOG_STEPS,
  PROVIDER_SCOPE,
  describeError,
  formatIST,
  formatRelative,
  formatTemperature,
  formatVisibility,
  formatWind,
  isAbortError,
  isStaleProvider,
  severityClass,
  shortId,
  sourceLabel,
  timeLabel,
} from './format'
import type { Evaluation, Incident, Severity, Zone } from './types'

const POLL_INTERVAL_MS = 2000
const POLL_MAX_MS = 20000
const POLL_ATTEMPTS = 10
const ZONE_ORDER: Record<string, number> = { north: 0, lake: 1, depot: 2 }

interface Feedback {
  kind: 'success' | 'info' | 'error'
  text: string
}

interface PollOptions {
  targetScope: string
  step: number | null
  baseline?: Record<string, string | null>
  accepted: number
  label: string
  successText: string
}

interface LoadResult {
  zones: Zone[]
  incidents: Incident[]
}

interface Priority {
  severity: Severity | null
  headline: string
  detail: string
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      window.clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function allZonesAtStep(zones: Zone[] | null, step: number): boolean {
  const target = FOG_STEPS[step]?.time
  if (!target || !zones || zones.length !== 3) return false
  const targetMs = Date.parse(target)
  return zones.every((zone) => zone.latest !== null && Date.parse(zone.latest.observedAt) >= targetMs)
}

function snapshotFingerprints(zones: Zone[] | null): Record<string, string | null> {
  const result: Record<string, string | null> = {}
  for (const zone of zones ?? []) {
    result[zone.zoneId] = zone.latest
      ? `${zone.latest.eventId}|${zone.latest.evaluatedAt}`
      : null
  }
  return result
}

function zoneName(zones: Zone[] | null, zoneId: string): string {
  return zones?.find((zone) => zone.zoneId === zoneId)?.name ?? zoneId
}

function activeCaseCount(incidents: Incident[] | null, zoneId: string): number {
  return (incidents ?? []).filter(
    (incident) => incident.zoneId === zoneId && incident.status !== 'RESOLVED',
  ).length
}

function StopRow({
  zone,
  rank,
  cases,
  isSimulation,
  scenarioStepTime,
  nowMs,
  onOpen,
}: {
  zone: Zone
  rank: number
  cases: number
  isSimulation: boolean
  scenarioStepTime: string | null
  nowMs: number
  onOpen: (zoneId: string) => void
}) {
  const latest = zone.latest
  const stale = Boolean(
    latest && latest.source === 'provider' && isStaleProvider(latest.observedAt, nowMs),
  )
  let freshness = 'No reading'
  if (latest) {
    if (isSimulation) {
      const onCurrentStep =
        scenarioStepTime !== null && Date.parse(latest.observedAt) >= Date.parse(scenarioStepTime)
      freshness = onCurrentStep ? 'Current scenario step' : 'Earlier scenario step'
    } else {
      freshness = stale ? 'Stale' : formatRelative(latest.observedAt, nowMs)
    }
  }

  return (
    <li className={`stop-row stop-rank-${rank}`}>
      <div className="stop-main">
        <span className="rank-badge" aria-label={`Rank ${rank}`}>
          #{rank}
        </span>
        <div>
          <h3>{zone.name}</h3>
          <p className="stop-id">Stop {zone.zoneId}</p>
        </div>
      </div>

      <div className="stop-risk">
        <span className={`severity-badge ${severityClass(latest?.severity ?? null)}`}>
          {latest ? latest.severity : 'NO READING'}
        </span>
        <span className="score tabular">
          {latest ? latest.riskScore : '—'}
          <span className="score-denom"> / 100</span>
        </span>
        <div className="score-track" aria-hidden="true">
          <span style={{ width: `${latest ? latest.riskScore : 0}%` }} />
        </div>
      </div>

      <dl className="stop-metrics">
        <div>
          <dt>Visibility</dt>
          <dd className="tabular">{latest ? formatVisibility(latest.visibilityMeters) : '—'}</dd>
        </div>
        <div>
          <dt>Temp / wind</dt>
          <dd className="tabular">
            {latest
              ? `${formatTemperature(latest.temperatureCelsius)} · ${formatWind(latest.windSpeedKmh)}`
              : '—'}
          </dd>
        </div>
        <div>
          <dt>Freshness / source</dt>
          <dd>
            <span className="metric-primary">
              {latest ? sourceLabel(latest.source) : 'No source'}
            </span>
            <span className={`metric-sub ${stale ? 'stale-text' : ''}`}>{freshness}</span>
          </dd>
        </div>
        <div>
          <dt>Active cases</dt>
          <dd className="tabular">{cases}</dd>
        </div>
        <div>
          <dt>{latest ? timeLabel(latest.source, 'Last observation') : 'Last observation'}</dt>
          <dd className="tabular">
            {latest ? (
              formatIST(latest.observedAt)
            ) : (
              <span className="muted">No reading yet</span>
            )}
          </dd>
        </div>
      </dl>

      <button
        type="button"
        className="button button-quiet row-detail-button"
        onClick={() => onOpen(zone.zoneId)}
        aria-label={`View ${zone.name} details`}
      >
        Details
      </button>
    </li>
  )
}

const resumeKey = 'frostwatch.lastRun.' + (import.meta.env.VITE_API_BASE_URL || 'loopback')

function lastRun() {
  try {
    const id = sessionStorage.getItem(resumeKey)
    return id && runPattern.test(id) ? id : null
  } catch {
    return null
  }
}

function App({ onOverview }: { onOverview: () => void }) {
  const [savedRun, setSavedRun] = useState(lastRun)
  function rememberRun(id: string | null) {
    if (adapterRef.current?.kind !== 'live') return
    setSavedRun(id)
    try {
      if (id) sessionStorage.setItem(resumeKey, id)
      else sessionStorage.removeItem(resumeKey)
    } catch {
      // A blocked storage policy still allows resume until this page closes.
    }
  }
  const [adapter, setAdapter] = useState<ApiAdapter | null>(null)
  const [adapterError, setAdapterError] = useState<string | null>(null)
  const [scope, setScope] = useState<string>(PROVIDER_SCOPE)
  const [runScope, setRunScope] = useState<string | null>(null)
  const [scenarioStep, setScenarioStep] = useState<number>(0)
  const [zones, setZones] = useState<Zone[] | null>(null)
  const [incidents, setIncidents] = useState<Incident[] | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [polling, setPolling] = useState<{ label: string } | null>(null)
  const [pollNotice, setPollNotice] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [token, setToken] = useState<string>('')
  const [pendingAction, setPendingAction] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState<number>(() => Date.now())

  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null)
  const [zoneDetail, setZoneDetail] = useState<Zone | null>(null)
  const [zoneHistory, setZoneHistory] = useState<Evaluation[] | null>(null)
  const [zoneDetailLoading, setZoneDetailLoading] = useState<boolean>(false)
  const [zoneDetailError, setZoneDetailError] = useState<string | null>(null)

  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null)
  const [incidentDetail, setIncidentDetail] = useState<Incident | null>(null)
  const [incidentDetailLoading, setIncidentDetailLoading] = useState<boolean>(false)
  const [incidentDetailError, setIncidentDetailError] = useState<string | null>(null)

  const adapterRef = useRef<ApiAdapter | null>(null)
  const scopeRef = useRef<string>(PROVIDER_SCOPE)
  const selectedZoneIdRef = useRef<string | null>(null)
  const selectedIncidentIdRef = useRef<string | null>(null)
  const loadSeqRef = useRef<number>(0)
  const loadAbortRef = useRef<AbortController | null>(null)
  const pollSeqRef = useRef<number>(0)
  const pollAbortRef = useRef<AbortController | null>(null)
  const actionInFlightRef = useRef<boolean>(false)
  const zoneDetailSeqRef = useRef<number>(0)
  const zoneDetailAbortRef = useRef<AbortController | null>(null)
  const incidentDetailSeqRef = useRef<number>(0)
  const incidentDetailAbortRef = useRef<AbortController | null>(null)
  const headerTokenRef = useRef<HTMLInputElement>(null)
  const drawerTokenRef = useRef<HTMLInputElement>(null)

  const focusTokenInput = useCallback(() => {
    const target = selectedIncidentIdRef.current ? drawerTokenRef.current : headerTokenRef.current
    target?.focus()
  }, [])

  useEffect(() => {
    scopeRef.current = scope
  }, [scope])

  useEffect(() => {
    selectedZoneIdRef.current = selectedZoneId
  }, [selectedZoneId])

  useEffect(() => {
    selectedIncidentIdRef.current = selectedIncidentId
  }, [selectedIncidentId])

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(
    () => () => {
      loadAbortRef.current?.abort()
      pollSeqRef.current += 1
      pollAbortRef.current?.abort()
      zoneDetailSeqRef.current += 1
      zoneDetailAbortRef.current?.abort()
      incidentDetailSeqRef.current += 1
      incidentDetailAbortRef.current?.abort()
    },
    [],
  )

  const loadLists = useCallback(
    async (
      targetScope: string,
      mode: 'initial' | 'refresh' | 'poll',
      deadline?: number,
    ): Promise<LoadResult | null> => {
      const currentAdapter = adapterRef.current
      if (!currentAdapter) return null
      const seq = ++loadSeqRef.current
      loadAbortRef.current?.abort()
      const controller = new AbortController()
      loadAbortRef.current = controller

      if (mode === 'refresh') {
        setRefreshing(true)
        setLoadError(null)
      }

      try {
        const signal = deadline === undefined ? controller.signal : AbortSignal.any([
          controller.signal, AbortSignal.timeout(Math.max(0, deadline - Date.now())),
        ])
        // Read cases after zones so a completed replay cannot show a pre-commit feed.
        const nextZones = await currentAdapter.getZones(targetScope, signal)
        const nextIncidents = await currentAdapter.getIncidents(targetScope, signal)
        if (seq !== loadSeqRef.current || controller.signal.aborted) return null
        setZones(nextZones)
        setIncidents(nextIncidents)
        setLoading(false)
        setRefreshing(false)
        setLoadError(null)
        return { zones: nextZones, incidents: nextIncidents }
      } catch (error) {
        if (seq !== loadSeqRef.current || controller.signal.aborted || isAbortError(error)) {
          return null
        }
        setLoading(false)
        setRefreshing(false)
        setLoadError(describeError(error))
        return null
      }
    },
    [],
  )

  useEffect(() => {
    let cancelled = false
    createApi()
      .then((created) => {
        if (cancelled) return
        adapterRef.current = created
        setAdapter(created)
        void loadLists(scopeRef.current, 'initial')
      })
      .catch((error: unknown) => {
        if (!cancelled) setAdapterError(describeError(error))
      })
    return () => {
      cancelled = true
    }
  }, [loadLists])

  const stopPolling = useCallback(() => {
    pollSeqRef.current += 1
    pollAbortRef.current?.abort()
    pollAbortRef.current = null
    setPolling(null)
  }, [])

  const loadZoneDetail = useCallback(async (targetScope: string, zoneId: string): Promise<void> => {
    const currentAdapter = adapterRef.current
    if (!currentAdapter) return
    const seq = ++zoneDetailSeqRef.current
    zoneDetailAbortRef.current?.abort()
    const controller = new AbortController()
    zoneDetailAbortRef.current = controller
    setZoneDetailLoading(true)
    setZoneDetailError(null)
    try {
      const [detail, history] = await Promise.all([
        currentAdapter.getZone(targetScope, zoneId, controller.signal),
        currentAdapter.getObservations(targetScope, zoneId, controller.signal),
      ])
      if (seq !== zoneDetailSeqRef.current || controller.signal.aborted) return
      setZoneDetail(detail)
      setZoneHistory(history)
      setZoneDetailLoading(false)
    } catch (error) {
      if (seq !== zoneDetailSeqRef.current || controller.signal.aborted || isAbortError(error)) {
        return
      }
      setZoneDetailLoading(false)
      setZoneDetailError(describeError(error))
    }
  }, [])

  const loadIncidentDetail = useCallback(
    async (targetScope: string, incidentId: string): Promise<Incident | null> => {
      const currentAdapter = adapterRef.current
      if (!currentAdapter) return null
      const seq = ++incidentDetailSeqRef.current
      incidentDetailAbortRef.current?.abort()
      const controller = new AbortController()
      incidentDetailAbortRef.current = controller
      setIncidentDetailLoading(true)
      setIncidentDetailError(null)
      try {
        const detail = await currentAdapter.getIncident(targetScope, incidentId, controller.signal)
        if (seq !== incidentDetailSeqRef.current || controller.signal.aborted) return null
        setIncidentDetail(detail)
        setIncidentDetailLoading(false)
        return detail
      } catch (error) {
        if (seq !== incidentDetailSeqRef.current || controller.signal.aborted || isAbortError(error)) {
          return null
        }
        setIncidentDetailLoading(false)
        setIncidentDetailError(describeError(error))
        return null
      }
    },
    [],
  )

  const refreshCurrentDetails = useCallback(
    async (targetScope: string): Promise<void> => {
      const jobs: Array<Promise<unknown>> = []
      if (selectedZoneIdRef.current) {
        jobs.push(loadZoneDetail(targetScope, selectedZoneIdRef.current))
      }
      if (selectedIncidentIdRef.current) {
        jobs.push(loadIncidentDetail(targetScope, selectedIncidentIdRef.current))
      }
      await Promise.all(jobs)
    },
    [loadIncidentDetail, loadZoneDetail],
  )

  const startPolling = useCallback(
    async (options: PollOptions): Promise<void> => {
      stopPolling()
      const mySeq = ++pollSeqRef.current
      const controller = new AbortController()
      pollAbortRef.current = controller
      setPollNotice(null)
      setPolling({ label: options.label })

      const startedAt = Date.now()
      let completed = false
      let loadFailed = false

      for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt += 1) {
        if (Date.now() - startedAt + POLL_INTERVAL_MS > POLL_MAX_MS) break
        try {
          await sleep(POLL_INTERVAL_MS, controller.signal)
        } catch {
          return
        }
        if (
          controller.signal.aborted ||
          pollSeqRef.current !== mySeq ||
          scopeRef.current !== options.targetScope
        ) {
          return
        }

        const result = await loadLists(options.targetScope, 'poll', startedAt + POLL_MAX_MS)
        if (
          controller.signal.aborted ||
          pollSeqRef.current !== mySeq ||
          scopeRef.current !== options.targetScope
        ) {
          return
        }
        if (!result) {
          loadFailed = true
          break
        }

        if (selectedIncidentIdRef.current) {
          void loadIncidentDetail(options.targetScope, selectedIncidentIdRef.current)
        }
        if (selectedZoneIdRef.current) {
          void loadZoneDetail(options.targetScope, selectedZoneIdRef.current)
        }

        if (options.step !== null) {
          if (allZonesAtStep(result.zones, options.step)) {
            completed = true
            break
          }
        } else {
          const changed = result.zones.filter((zone) => {
            const fingerprint = zone.latest
              ? `${zone.latest.eventId}|${zone.latest.evaluatedAt}`
              : null
            return fingerprint !== (options.baseline?.[zone.zoneId] ?? null)
          }).length
          const needed = Math.min(3, Math.max(1, options.accepted))
          if (changed >= needed) {
            completed = true
            break
          }
        }
      }

      if (
        controller.signal.aborted ||
        pollSeqRef.current !== mySeq ||
        scopeRef.current !== options.targetScope
      ) {
        return
      }
      pollAbortRef.current = null
      setPolling(null)
      if (completed) {
        setPollNotice(null)
        setFeedback({ kind: 'success', text: options.successText })
      } else if (loadFailed) {
        setPollNotice('Waiting stopped because the API read failed. Use Refresh to try again.')
      } else {
        setPollNotice(
          options.step === null
            ? 'No update confirmed for all stops. The provider may still be reporting the same observation times. Use Refresh to check.'
            : 'Some stops are still pending. Refresh or repeat the step when ready.',
        )
      }
    },
    [loadIncidentDetail, loadLists, loadZoneDetail, stopPolling],
  )

  const switchScope = (next: string, snapshot?: LoadResult) => {
    scopeRef.current = next
    loadSeqRef.current += 1
    loadAbortRef.current?.abort()
    stopPolling()
    setPollNotice(null)
    setFeedback(null)
    setLoading(!snapshot)
    setZones(snapshot?.zones ?? null)
    setIncidents(snapshot?.incidents ?? null)
    setLoadError(null)
    setRefreshing(false)
    setScope(next)
    if (!snapshot) void loadLists(next, 'initial')

    zoneDetailSeqRef.current += 1
    zoneDetailAbortRef.current?.abort()
    setSelectedZoneId(null)
    setZoneDetail(null)
    setZoneHistory(null)
    setZoneDetailLoading(false)
    setZoneDetailError(null)

    incidentDetailSeqRef.current += 1
    incidentDetailAbortRef.current?.abort()
    setSelectedIncidentId(null)
    setIncidentDetail(null)
    setIncidentDetailLoading(false)
    setIncidentDetailError(null)

  }

  const beginAction = (name: string): boolean => {
    if (actionInFlightRef.current) return false
    if (!token.trim()) {
      setFeedback({
        kind: 'error',
        text: 'Enter the operator token before performing this action.',
      })
      focusTokenInput()
      return false
    }
    actionInFlightRef.current = true
    setPendingAction(name)
    return true
  }

  const endAction = () => {
    actionInFlightRef.current = false
    setPendingAction(null)
  }

  const handleRefresh = async () => {
    if (actionInFlightRef.current || polling || refreshing) return
    const targetScope = scopeRef.current
    const stepAtClick = scenarioStep
    setPollNotice(null)
    const result = await loadLists(targetScope, zones ? 'refresh' : 'initial')
    if (!result) return
    if (scopeRef.current !== targetScope) return
    await refreshCurrentDetails(targetScope)
    if (scopeRef.current !== targetScope) return
    if (targetScope !== PROVIDER_SCOPE && stepAtClick >= 1 && !allZonesAtStep(result.zones, stepAtClick)) {
      setPollNotice(
        `Readings for step ${stepAtClick} are still incomplete. Repeat the step or refresh again when ready.`,
      )
    } else {
      setPollNotice(null)
    }
    setFeedback({ kind: 'info', text: 'Latest state refreshed.' })
  }

  const handleConflictRefresh = async (targetScope: string): Promise<void> => {
    await loadLists(targetScope, 'refresh')
    if (scopeRef.current !== targetScope) return
    await refreshCurrentDetails(targetScope)
  }

  const submitReplay = async (
    step: number,
    requestScope: string | null,
    mode: 'start' | 'next' | 'repeat',
  ) => {
    if (!beginAction('fog')) return
    const currentAdapter = adapterRef.current
    if (!currentAdapter) {
      endAction()
      return
    }
    const tokenValue = token.trim()
    setPollNotice(null)
    try {
      const result = await currentAdapter.replayFog(step, requestScope, tokenValue)
      if (mode === 'start') {
        const firstPoll = {
          targetScope: result.scope,
          step: 1,
          accepted: result.accepted,
          label: 'Waiting for all three stops to record step 1…',
          successText: 'Step 1 readings processed for all three stops.',
        }
        rememberRun(result.scope)
        setRunScope(result.scope)
        setScenarioStep(1)
        switchScope(result.scope)
        void startPolling(firstPoll)
        setFeedback({
          kind: 'info',
          text: `Fog replay started. Step 1 queued (${result.accepted} readings). Waiting for all three stops…`,
        })
      } else if (requestScope) {
        setScenarioStep(step)
        setFeedback({
          kind: 'info',
          text: `Step ${step} queued (${result.accepted} readings). Waiting for all three stops…`,
        })
        void startPolling({
          targetScope: requestScope,
          step,
          accepted: result.accepted,
          label: `Waiting for all three stops to record step ${step}…`,
          successText: `Step ${step} readings processed for all three stops.`,
        })
      }
    } catch (error) {
      const targetScope = requestScope ?? scopeRef.current
      if (error instanceof ApiError && error.isConflict) {
        await handleConflictRefresh(targetScope)
        if (scopeRef.current === targetScope) {
          setFeedback({
            kind: 'error',
            text: 'Conflict (409): the replay state changed. Refreshed the latest data; review before retrying.',
          })
        }
      } else {
        setFeedback({ kind: 'error', text: describeError(error) })
        if (error instanceof ApiError && error.status === 401) focusTokenInput()
      }
    } finally {
      endAction()
    }
  }

  const handleProviderRefresh = async () => {
    if (!beginAction('ingest')) return
    const currentAdapter = adapterRef.current
    if (!currentAdapter) {
      endAction()
      return
    }
    const baseline = snapshotFingerprints(zones)
    setPollNotice(null)
    try {
      const result = await currentAdapter.runIngestion(token.trim())
      if (result.accepted <= 0) {
        setFeedback({ kind: 'info', text: 'Provider refresh accepted no readings.' })
        await loadLists(PROVIDER_SCOPE, 'refresh')
        return
      }
      setFeedback({
        kind: 'info',
        text: `Provider refresh queued (${result.accepted} accepted). Waiting for new readings…`,
      })
      void startPolling({
        targetScope: PROVIDER_SCOPE,
        step: null,
        baseline,
        accepted: result.accepted,
        label: `Waiting for ${result.accepted} provider reading${result.accepted === 1 ? '' : 's'}…`,
        successText: 'Provider readings updated.',
      })
    } catch (error) {
      if (scopeRef.current !== PROVIDER_SCOPE) return
      if (error instanceof ApiError && error.status === 503) {
        setFeedback({
          kind: 'error',
          text: 'Provider refresh unavailable (503). The provider or queue may be unavailable. No fixture data was substituted.',
        })
      } else {
        setFeedback({ kind: 'error', text: describeError(error) })
        if (error instanceof ApiError && error.status === 401) focusTokenInput()
      }
    } finally {
      endAction()
    }
  }

  const handleIncidentAction = async (status: 'ACKNOWLEDGED' | 'RESOLVED') => {
    const incidentId = selectedIncidentIdRef.current
    if (!incidentId) return
    const actionName = status === 'ACKNOWLEDGED' ? 'acknowledge' : 'resolve'
    if (!beginAction(actionName)) return
    const currentAdapter = adapterRef.current
    if (!currentAdapter) {
      endAction()
      return
    }
    const targetScope = scopeRef.current
    const targetIncident =
      incidentDetail && incidentDetail.incidentId === incidentId
        ? incidentDetail
        : incidents?.find((incident) => incident.incidentId === incidentId)
    if (!targetIncident) {
      setFeedback({ kind: 'error', text: 'Case state is unavailable. Refresh and try again.' })
      endAction()
      return
    }
    try {
      const updated = await currentAdapter.patchIncident(
        targetScope,
        incidentId,
        status,
        targetIncident.revision,
        token.trim(),
      )
      if (scopeRef.current !== targetScope) return
      setIncidentDetail(updated)
      setFeedback({
        kind: 'success',
        text: status === 'ACKNOWLEDGED' ? 'Case acknowledged.' : 'Case resolved.',
      })
      await loadLists(targetScope, 'refresh')
    } catch (error) {
      if (scopeRef.current !== targetScope) return
      if (error instanceof ApiError && error.isConflict) {
        await handleConflictRefresh(targetScope)
        if (scopeRef.current !== targetScope) return
        setFeedback({
          kind: 'error',
          text: 'Conflict (409): the case changed before this action was applied. Refreshed the latest case and stop state; review before retrying.',
        })
      } else {
        setFeedback({ kind: 'error', text: describeError(error) })
        if (error instanceof ApiError && error.status === 401) focusTokenInput()
      }
    } finally {
      endAction()
    }
  }

  const closeZoneDrawer = () => {
    zoneDetailSeqRef.current += 1
    zoneDetailAbortRef.current?.abort()
    setSelectedZoneId(null)
    setZoneDetail(null)
    setZoneHistory(null)
    setZoneDetailLoading(false)
    setZoneDetailError(null)
  }

  const openZoneDrawer = (zoneId: string) => {
    setFeedback(null)
    setSelectedZoneId(zoneId)
    selectedZoneIdRef.current = zoneId
    setZoneDetail(null)
    setZoneHistory(null)
    setZoneDetailError(null)
    void loadZoneDetail(scopeRef.current, zoneId)
  }

  const closeIncidentDrawer = () => {
    incidentDetailSeqRef.current += 1
    incidentDetailAbortRef.current?.abort()
    setSelectedIncidentId(null)
    selectedIncidentIdRef.current = null
    setIncidentDetail(null)
    setIncidentDetailLoading(false)
    setIncidentDetailError(null)
  }

  const openIncidentDrawer = (incidentId: string) => {
    setFeedback(null)
    setSelectedIncidentId(incidentId)
    selectedIncidentIdRef.current = incidentId
    setIncidentDetail(null)
    setIncidentDetailError(null)
    void loadIncidentDetail(scopeRef.current, incidentId)
  }

  const resumeReplay = async () => {
    if (!savedRun || !adapter || actionInFlightRef.current) return
    actionInFlightRef.current = true
    setPendingAction('resume')
    setFeedback(null)
    try {
      const signal = AbortSignal.timeout(15000)
      const savedZones = await adapter.getZones(savedRun, signal)
      const step = replayPosition(savedRun, savedZones)
      if (!step) {
        rememberRun(null)
        setFeedback({ kind: 'info', text: 'No readings found for the saved run. Start a new replay.' })
        return
      }
      const savedCases = await adapter.getIncidents(savedRun, signal)
      setRunScope(savedRun)
      setScenarioStep(step)
      switchScope(savedRun, { zones: savedZones, incidents: savedCases })
      if (!allZonesAtStep(savedZones, step)) {
        setPollNotice('This step is incomplete. Refresh or repeat the step to finish it.')
      }
    } catch (error) {
      setFeedback({ kind: 'error', text: describeError(error) })
    } finally {
      endAction()
    }
  }

  const handleBackToProvider = () => {
    if (actionInFlightRef.current) return
    setRunScope(null)
    setScenarioStep(0)
    setPollNotice(null)
    switchScope(PROVIDER_SCOPE)
  }

  const isSimulation = scope !== PROVIDER_SCOPE
  const scenarioStepTime = scenarioStep >= 1 ? (FOG_STEPS[scenarioStep]?.time ?? null) : null
  const stepReady = scenarioStep >= 1 ? allZonesAtStep(zones, scenarioStep) : false
  const hasAnyReading = Boolean(zones?.some((zone) => zone.latest !== null))
  const canRepeat = Boolean(
    runScope &&
      scenarioStep >= 1 &&
      (scenarioStep === 1 ? hasAnyReading : allZonesAtStep(zones, scenarioStep - 1)),
  )
  const actionPending = pendingAction !== null
  const controlsBusy = actionPending || polling !== null || refreshing

  const rankedZones = useMemo(() => {
    if (!zones) return []
    return [...zones].sort((a, b) => {
      const aScore = a.latest?.riskScore ?? -1
      const bScore = b.latest?.riskScore ?? -1
      if (bScore !== aScore) return bScore - aScore
      return (ZONE_ORDER[a.zoneId] ?? 99) - (ZONE_ORDER[b.zoneId] ?? 99)
    })
  }, [zones])

  const activeIncidents = useMemo(
    () => (incidents ?? []).filter((incident) => incident.status !== 'RESOLVED'),
    [incidents],
  )

  const staleZones = useMemo(() => {
    if (isSimulation || !zones) return []
    return zones.filter(
      (zone) => zone.latest && isStaleProvider(zone.latest.observedAt, nowMs),
    )
  }, [isSimulation, nowMs, zones])

  const priority = useMemo<Priority>(() => {
    const stop = rankedZones.find(z => z.latest)
    if (!stop?.latest) return {
      severity: null,
      headline: isSimulation ? 'Waiting for the first fog readings' : 'No weather readings for the Delhi stops yet',
      detail: 'The desk compares three stops. A score of 50 or higher opens a case for the coordinator.',
    }
    const latest = stop.latest
    const active = activeIncidents.find(c => c.zoneId === stop.zoneId)
    const recovered = rankedZones.find(z => z.latest && z.latest.riskScore < 50 &&
      activeIncidents.some(c => c.zoneId === z.zoneId))
    const earlier = activeIncidents.find(c => c.zoneId === recovered?.zoneId)
    const missing = rankedZones.filter(z => !z.latest).length
    const concern = latest.visibilityMeters < stop.thresholds.reducedVisibilityM
      ? 'Limited visibility' : latest.windSpeedKmh > stop.thresholds.strongWindKmh
        ? 'Strong winds' : 'Low temperature'
    const facts = [formatVisibility(latest.visibilityMeters) + ' visibility',
      formatTemperature(latest.temperatureCelsius), formatWind(latest.windSpeedKmh) + ' wind'].join(' · ')
    if (earlier && recovered?.latest && latest.riskScore < 50) {
      return {
        headline: recovered.name + ' has improved. Its case is still active.',
        severity: recovered.latest.severity,
        detail: 'The score fell from ' + earlier.evidence.riskScore + ' to ' + recovered.latest.riskScore +
          '. The case stays open until a coordinator resolves it.',
      }
    }
    const status = active?.status === 'OPEN' ? 'Waiting for acknowledgement.'
      : active ? 'A coordinator has acknowledged this case.'
        : activeIncidents.length ? activeIncidents.length + (activeIncidents.length === 1 ? ' active case.' : ' active cases.') : 'No active cases.'
    return {
      severity: latest.severity,
      headline: latest.riskScore ? concern + ' at ' + stop.name :
        missing ? 'No thresholds crossed at reporting stops' : 'No weather thresholds crossed at any stop',
      detail: (latest.riskScore ? facts + '. ' : '') + status + (missing ? ' Some readings are missing.' : ''),
    }
  }, [activeIncidents, isSimulation, rankedZones])

  const zoneForDrawer = selectedZoneId
    ? (zones?.find((zone) => zone.zoneId === selectedZoneId) ??
      (zoneDetail?.zoneId === selectedZoneId ? zoneDetail : null))
    : null
  const incidentZone = incidentDetail
    ? (zones?.find((zone) => zone.zoneId === incidentDetail.zoneId) ?? null)
    : null

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header className="app-header">
        <div className="header-inner">
          <div className="brand-group">
            <span className="brand-mark" aria-hidden="true">
              F
            </span>
            <div>
              <p className="eyebrow header-eyebrow">Delhi · campus shuttle desk</p>
              <h1>FrostWatch</h1>
            </div>
          </div>
          <p className="header-note">
            Compare three fictional stops and follow weather problems until they’re resolved.
          </p>
          <button className="button button-quiet" type="button" onClick={onOverview}>← Weather overview</button>
          <div className="token-field header-token">
            <label htmlFor="header-token">Operator token</label>
            <input
              id="header-token"
              ref={headerTokenRef}
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="Memory only"
            />
            <span className="muted small">Only needed to make changes</span>
          </div>
        </div>
      </header>

      <main id="main-content" className="work-surface">
        <div className="container">
          {adapterError && (
            <div className="state-panel state-error" role="alert">
              <p className="eyebrow">Startup error</p>
              <h2>Could not start the dashboard</h2>
              <p>{adapterError}</p>
              <p className="muted">Reload the page to try again.</p>
            </div>
          )}

          {!adapter && !adapterError && (
            <div className="state-panel" role="status" aria-live="polite">
              <span className="spinner" aria-hidden="true" />
              Starting FrostWatch…
            </div>
          )}

          {adapter && (
            <>
              {adapter.kind === 'fixture' && (
                <div className="fixture-banner" role="status">
                  <strong>Development fixture adapter active.</strong> Data is synthetic and does not
                  come from the API. This mode is unavailable in production builds.
                </div>
              )}

              <section className="control-bar" aria-label="Data mode and scenario controls">
                <div className="control-summary">
                  <p className="eyebrow">{isSimulation ? 'Fog simulation' : 'Delhi · weather estimates'}</p>
                  {isSimulation && scenarioStepTime ? (
                    <>
                      <div className="control-title-row">
                        <strong>{FOG_STEPS[scenarioStep].label}</strong>
                        <span className="chip" title={runScope ?? ''}>Step {scenarioStep} of 3</span>
                      </div>
                      <p className="scenario-clock">{formatIST(scenarioStepTime)} · simulated time</p>
                      <p className="muted small">{!stepReady ? 'Waiting for the stops to update…' :
                        scenarioStep === 3 ? 'The replay is complete. Case closure is manual.' :
                          'Next up — ' + FOG_STEPS[scenarioStep + 1].label.toLowerCase() + ' in five simulated minutes.'}</p>
                    </>
                  ) : (
                    <p className="muted small">Refresh to check saved readings. Fetch new weather or start a separate fog simulation with an operator token.</p>
                  )}
                </div>

                <div className="control-actions">
                  <button
                    type="button"
                    className="button button-quiet"
                    onClick={() => void handleRefresh()}
                    disabled={actionPending || polling !== null || refreshing}
                  >
                    {refreshing ? 'Refreshing…' : 'Refresh'}
                  </button>

                  {!isSimulation && (
                    <>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => void handleProviderRefresh()}
                        disabled={controlsBusy || loading}
                      >
                        {pendingAction === 'ingest' ? 'Queueing…' : 'Refresh provider readings'}
                      </button>
                      <button
                        type="button"
                        className="button button-primary"
                        onClick={() => void submitReplay(1, null, 'start')}
                        disabled={controlsBusy || loading}
                      >
                        {pendingAction === 'fog' ? 'Starting…' : 'Start fog replay'}
                      </button>
                      {savedRun && adapter?.kind === 'live' && (
                        <button type="button" className="button button-quiet" disabled={controlsBusy || loading}
                          onClick={() => void resumeReplay()}>
                          {pendingAction === 'resume' ? 'Resuming…' : 'Resume last run'}
                        </button>
                      )}
                    </>
                  )}

                  {isSimulation && (
                    <>
                      {scenarioStep < 3 ? (
                        <button
                          type="button"
                          className="button button-primary"
                          onClick={() => void submitReplay(scenarioStep + 1, runScope, 'next')}
                          disabled={!stepReady || controlsBusy || !runScope}
                        >
                          {pendingAction === 'fog' ? 'Queueing…' : `Next step · ${scenarioStep + 1}`}
                        </button>
                      ) : (
                        <button type="button" className="button button-primary" disabled>
                          Next step · complete
                        </button>
                      )}
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => void submitReplay(scenarioStep, runScope, 'repeat')}
                        disabled={!canRepeat || controlsBusy}
                      >
                        {pendingAction === 'fog' ? 'Queueing…' : `Repeat step ${scenarioStep}`}
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => void submitReplay(1, null, 'start')}
                        disabled={controlsBusy || loading}
                      >
                        {pendingAction === 'fog' ? 'Starting…' : 'New fog run'}
                      </button>
                      <button
                        type="button"
                        className="button button-quiet"
                        onClick={handleBackToProvider}
                        disabled={actionPending}
                      >
                        Back to provider
                      </button>
                    </>
                  )}
                </div>
              </section>

              {loadError && zones && (
                <div className="alert alert-error" role="alert">
                  <p>
                    <strong>Refresh failed:</strong> {loadError}
                  </p>
                  <button
                    type="button"
                    className="button button-quiet"
                    onClick={() => void handleRefresh()}
                    disabled={actionPending || polling !== null || refreshing}
                  >
                    Retry
                  </button>
                </div>
              )}

              {polling && (
                <div className="alert alert-info" role="status" aria-live="polite">
                  <span className="spinner" aria-hidden="true" />
                  <p>
                    {polling.label}{' '}
                    <span className="muted">Checking for updates…</span>
                  </p>
                </div>
              )}

              {pollNotice && (
                <div className="alert alert-warning" role="status" aria-live="polite">
                  <p>{pollNotice}</p>
                  <button
                    type="button"
                    className="button button-quiet"
                    onClick={() => void handleRefresh()}
                    disabled={actionPending || polling !== null || refreshing}
                  >
                    Refresh now
                  </button>
                </div>
              )}

              {staleZones.length > 0 && (
                <div className="alert alert-warning" role="status" aria-live="polite">
                  <p>
                    <strong>Stale provider readings.</strong>{' '}
                    {staleZones.map((zone) => zone.name).join(', ')}{' '}
                    {staleZones.length === 1 ? 'is' : 'are'} older than 30 minutes. Refresh before
                    relying on {staleZones.length === 1 ? 'it' : 'them'}.
                  </p>
                </div>
              )}

              {loading && !zones && (
                <div className="state-panel" role="status" aria-live="polite">
                  <span className="spinner" aria-hidden="true" />
                  Loading stop conditions and incidents…
                </div>
              )}

              {!loading && !zones && loadError && (
                <div className="state-panel state-error" role="alert">
                  <p className="eyebrow">Connection error</p>
                  <h2>Could not load operations data</h2>
                  <p>{loadError}</p>
                  <p className="muted">
                    The dashboard does not substitute fixture data when the live API is unavailable.
                  </p>
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => void handleRefresh()}
                  >
                    Retry
                  </button>
                </div>
              )}

              {!loading && zones && (
                <>
                  <section
                    className={`priority-banner priority-${(priority.severity ?? 'none').toLowerCase()}`}
                    aria-live="polite"
                    aria-label="What matters now"
                  >
                    <div className="priority-copy">
                      <p className="eyebrow">What matters now</p>
                      <h2>{priority.headline}</h2>
                      <p>{priority.detail}</p>
                    </div>
                    {priority.severity && (
                      <div className="route-compare">
                        <p className="eyebrow">Current risk · 50 opens a case</p>
                        {zones.map(z => (
                          <button key={z.zoneId} type="button" onClick={() => openZoneDrawer(z.zoneId)}
                            aria-label={z.name + (z.latest ? ' score ' + z.latest.riskScore : ' no reading') + ', see details'}>
                            <span>{z.name}</span>
                            <span className="route-track">
                              <span data-level={z.latest?.severity} style={{width: (z.latest?.riskScore ?? 0) + '%'}}/>
                            </span>
                            <strong>{z.latest?.riskScore ?? '—'}</strong>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>

                  {adapter && zones.length > 0 && incidents && (
                    <DeskTools key={scope} scope={scope} adapter={adapter} zones={zones}
                      incidents={incidents} disabled={controlsBusy || Boolean(loadError)}
                      onOpen={() => setFeedback(null)} />
                  )}

                  <div className="desk-grid">
                    <section className="panel stop-panel" aria-labelledby="stops-heading">
                      <div className="panel-heading">
                        <div>
                          <p className="eyebrow">Compared by current risk</p>
                          <h2 id="stops-heading">Stop conditions</h2>
                        </div>
                        <p className="muted small">50 points opens a case</p>
                      </div>
                      <ol className="stop-list">
                        {rankedZones.map((zone, index) => (
                          <StopRow
                            key={zone.zoneId}
                            zone={zone}
                            rank={index + 1}
                            cases={activeCaseCount(incidents, zone.zoneId)}
                            isSimulation={isSimulation}
                            scenarioStepTime={scenarioStepTime}
                            nowMs={nowMs}
                            onOpen={openZoneDrawer}
                          />
                        ))}
                      </ol>
                    </section>

                    <section className="panel incident-panel" aria-labelledby="incidents-heading">
                      <div className="panel-heading">
                        <div>
                          <p className="eyebrow">Active first, then recently resolved</p>
                          <h2 id="incidents-heading">Incident feed</h2>
                        </div>
                        <span className="chip">
                          {activeIncidents.length} active
                        </span>
                      </div>

                      {incidents === null && loading && (
                        <p className="empty-note">Loading incidents…</p>
                      )}
                      {incidents !== null && incidents.length === 0 && (
                        <div className="empty-note">
                          <p>No cases for this view.</p>
                          <p className="muted small">
                            A case stays open until
                            acknowledged and resolved.
                          </p>
                        </div>
                      )}
                      {incidents !== null && incidents.length > 0 && (
                        <ul className="incident-list">
                          {incidents.map((incident) => {
                            const incidentZoneName = zoneName(zones, incident.zoneId)
                            return (
                              <li key={incident.incidentId} className="incident-list-item">
                                <article
                                  className={`incident-card ${
                                    incident.status === 'RESOLVED' ? 'incident-resolved' : ''
                                  }`}
                                >
                                  <div className="incident-topline">
                                    <h3>{incidentZoneName}</h3>
                                    <span
                                      className={`status-badge status-${incident.status.toLowerCase()}`}
                                    >
                                      {incident.status}
                                    </span>
                                  </div>
                                  <div className="incident-riskline">
                                    <span className="small">Last trigger</span>
                                    <span
                                      className={`severity-badge ${severityClass(incident.evidence.severity)}`}
                                    >
                                      {incident.evidence.severity}
                                    </span>
                                    <span className="tabular incident-score">
                                      {incident.evidence.riskScore} / 100
                                    </span>
                                  </div>
                                  <p className="incident-time">
                                    {timeLabel(incident.evidence.source)}:{' '}
                                    {formatIST(incident.evidence.observedAt)}
                                  </p>
                                  <p className="muted small">
                                    Updated {formatIST(incident.updatedAt)} · rev {incident.revision}
                                  </p>
                                  <p className="muted small mono" title={incident.incidentId}>
                                    Case {shortId(incident.incidentId)}
                                  </p>
                                  <button
                                    type="button"
                                    className="button button-quiet incident-button"
                                    onClick={() => openIncidentDrawer(incident.incidentId)}
                                    aria-label={`Open case for ${incidentZoneName}`}
                                  >
                                    View case
                                  </button>
                                </article>
                              </li>
                            )
                          })}
                        </ul>
                      )}
                    </section>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </main>

      <footer className="app-footer">
        <div className="container footer-inner">
          <p>
            FrostWatch is a winter-hack demonstration for fictional campus stops around Delhi. Demo
            thresholds and simulated fog replay are illustrative, not real operational advice.
          </p>
          <p className="muted small">
            Weather by <a href="https://open-meteo.com/" rel="noreferrer" target="_blank">Open-Meteo</a> (CC BY 4.0). Provider readings are model estimates. Scenario time is labelled separately from
            recorded API times; all displayed times use IST (UTC+05:30).
          </p>
        </div>
      </footer>

      {feedback && (
        <div
          className={`feedback-toast feedback-${feedback.kind}`}
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          aria-live={feedback.kind === 'error' ? 'assertive' : 'polite'}
          aria-atomic="true"
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            className="toast-dismiss"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
      )}

      {selectedZoneId && zoneForDrawer && (
        <ZoneDrawer
          zone={zoneForDrawer}
          detail={zoneDetail && zoneDetail.zoneId === selectedZoneId ? zoneDetail : null}
          history={zoneHistory}
          loading={zoneDetailLoading}
          error={zoneDetailError}
          nowMs={nowMs}
          onClose={closeZoneDrawer}
          onRetry={() => void loadZoneDetail(scopeRef.current, selectedZoneId)}
        />
      )}

      {selectedIncidentId && (
        <IncidentDrawer
          incident={incidentDetail}
          zone={incidentZone}
          loading={incidentDetailLoading}
          error={incidentDetailError}
          pendingAction={pendingAction}
          token={token}
          tokenInputRef={drawerTokenRef}
          onTokenChange={setToken}
          onClose={closeIncidentDrawer}
          onRetry={() => void loadIncidentDetail(scopeRef.current, selectedIncidentId)}
          onAction={(status) => void handleIncidentAction(status)}
        />
      )}
    </>
  )
}

export default App
