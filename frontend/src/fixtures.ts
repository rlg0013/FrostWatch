import { previewRisk } from './risk'
import { ApiError, type ApiAdapter } from './api'
import { FOG_STEPS, PROVIDER_SCOPE } from './format'
import type {
  Evaluation,
  Incident,
  IncidentStatus,
  Observation,
  QueuedResult,
  Thresholds,
  Zone,
} from './types'

interface PartitionState {
  latest: Evaluation | null
  history: Evaluation[]
  activeIncidentId: string | null
}

interface ScopeState {
  partitions: Map<string, PartitionState>
  incidents: Map<string, Incident>
}

const DEFAULT_THRESHOLDS: Thresholds = {
  severeVisibilityM: 500,
  reducedVisibilityM: 1000,
  coldC: 3,
  strongWindKmh: 40,
  version: 'v1',
}

const ZONE_CONFIG: Array<Pick<Zone, 'zoneId' | 'name' | 'latitude' | 'longitude' | 'thresholds'>> = [
  {
    zoneId: 'north',
    name: 'North Gate',
    latitude: 28.7301,
    longitude: 77.1152,
    thresholds: { ...DEFAULT_THRESHOLDS },
  },
  {
    zoneId: 'lake',
    name: 'Lake Road',
    latitude: 28.689,
    longitude: 77.123,
    thresholds: { ...DEFAULT_THRESHOLDS },
  },
  {
    zoneId: 'depot',
    name: 'Main Depot',
    latitude: 28.6612,
    longitude: 77.081,
    thresholds: { ...DEFAULT_THRESHOLDS },
  },
]

const FOG_VALUES: Record<number, Record<string, [number, number, number]>> = {
  1: { north: [420, 5, 12], lake: [800, 6, 10], depot: [1500, 6, 10] },
  2: { north: [180, 1, 45], lake: [800, 6, 10], depot: [1500, 6, 10] },
  3: { north: [1400, 6, 10], lake: [800, 6, 10], depot: [1500, 6, 10] },
}

const RUN_PATTERN = /^run-[a-f0-9]{32}$/

function clone<T>(value: T): T {
  return structuredClone(value)
}

function isoSeconds(ms: number): string {
  return new Date(Math.floor(ms / 1000) * 1000).toISOString().replace('.000Z', 'Z')
}

function briefing(evaluation: Evaluation): string {
  const factorText =
    evaluation.factors.length > 0 ? `${evaluation.factors.join('; ')}.` : 'No threshold factors.'
  return `Zone ${evaluation.zoneId}: ${evaluation.severity} risk, ${evaluation.riskScore}/100. ${factorText} Observed ${evaluation.observedAt} (${evaluation.source}). Rules ${evaluation.rulesVersion}.`
}

function evaluate(observation: Observation, thresholds: Thresholds, evaluatedAt: string): Evaluation {
  return { ...observation, ...previewRisk(observation, thresholds), evaluatedAt }
}

async function stableEventId(scope: string, zoneId: string, observedAt: string): Promise<string> {
  const text = `${scope}|${zoneId}|${observedAt}`
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')
  }
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `fixture-${(hash >>> 0).toString(16).padStart(8, '0').repeat(8)}`
}

function randomRunId(): string {
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  return `run-${Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')}`
}

function zoneConfig(zoneId: string) {
  return ZONE_CONFIG.find((zone) => zone.zoneId === zoneId)
}

export function createFixtureAdapter(): ApiAdapter {
  const scopes = new Map<string, ScopeState>()
  let providerSeedPromise: Promise<void> | null = null

  function scopeState(scope: string): ScopeState {
    let state = scopes.get(scope)
    if (!state) {
      state = { partitions: new Map(), incidents: new Map() }
      scopes.set(scope, state)
    }
    return state
  }

  function partition(state: ScopeState, zoneId: string): PartitionState {
    let existing = state.partitions.get(zoneId)
    if (!existing) {
      existing = { latest: null, history: [], activeIncidentId: null }
      state.partitions.set(zoneId, existing)
    }
    return existing
  }

  function applyEvaluation(state: ScopeState, evaluation: Evaluation, nowText: string): void {
    const part = partition(state, evaluation.zoneId)
    if (part.latest) {
      if (part.latest.eventId === evaluation.eventId) return
      if (Date.parse(evaluation.observedAt) <= Date.parse(part.latest.observedAt)) return
    }
    part.latest = clone(evaluation)
    part.history.push(clone(evaluation))
    if (evaluation.riskScore < 50) return

    const active = part.activeIncidentId ? state.incidents.get(part.activeIncidentId) : undefined
    if (active && active.status !== 'RESOLVED') {
      active.evidence = clone(evaluation)
      active.updatedAt = nowText
      active.revision += 1
      active.timeline.push({ at: nowText, kind: 'UPDATED', eventId: evaluation.eventId })
      active.briefing = briefing(evaluation)
      return
    }

    const incident: Incident = {
      incidentId: evaluation.eventId,
      zoneId: evaluation.zoneId,
      status: 'OPEN',
      createdAt: nowText,
      updatedAt: nowText,
      revision: 1,
      evidence: clone(evaluation),
      timeline: [{ at: nowText, kind: 'OPENED', eventId: evaluation.eventId }],
      briefing: briefing(evaluation),
    }
    state.incidents.set(incident.incidentId, incident)
    part.activeIncidentId = incident.incidentId
  }

  function requireToken(token: string): void {
    if (!token.trim()) {
      throw new ApiError(401, 'unauthorized', 'Bearer token required')
    }
  }

  function ensureProviderSeeded(): Promise<void> {
    if (providerSeedPromise) return providerSeedPromise
    providerSeedPromise = (async () => {
      const state = scopeState(PROVIDER_SCOPE)
      const nowMs = Date.now()
      const nowText = isoSeconds(nowMs)
      const sample: Array<{ zoneId: string; minutesAgo: number; values: [number, number, number] }> = [
        { zoneId: 'north', minutesAgo: 4, values: [420, 5, 12] },
        { zoneId: 'lake', minutesAgo: 6, values: [800, 6, 10] },
        { zoneId: 'depot', minutesAgo: 8, values: [1500, 6, 10] },
      ]
      for (const item of sample) {
        const config = zoneConfig(item.zoneId)
        if (!config) continue
        const observedAt = isoSeconds(nowMs - item.minutesAgo * 60_000)
        const eventId = await stableEventId(PROVIDER_SCOPE, item.zoneId, observedAt)
        const observation: Observation = {
          eventId,
          zoneId: item.zoneId,
          observedAt,
          visibilityMeters: item.values[0],
          temperatureCelsius: item.values[1],
          windSpeedKmh: item.values[2],
          source: 'provider',
          scope: PROVIDER_SCOPE,
        }
        applyEvaluation(state, evaluate(observation, config.thresholds, nowText), nowText)
      }
    })()
    return providerSeedPromise
  }

  function findIncident(scope: string, incidentId: string): { incident: Incident; state: ScopeState } {
    const state = scopeState(scope)
    const incident = state.incidents.get(incidentId)
    if (!incident) throw new ApiError(404, 'not_found', 'Resource not found')
    return { incident, state }
  }

  function facesZones(scope: string): Zone[] {
    const state = scopes.get(scope)
    return ZONE_CONFIG.map((config) => ({
      ...clone(config),
      latest: state?.partitions.get(config.zoneId)?.latest
        ? clone(state.partitions.get(config.zoneId)!.latest!)
        : null,
    }))
  }

  async function replayStep(step: number, scope: string | null, token: string): Promise<QueuedResult> {
    requireToken(token)
    if (!Number.isInteger(step) || step < 1 || step > 3) {
      throw new ApiError(400, 'invalid', 'Invalid request')
    }
    let runScope = scope
    if (!runScope) {
      if (step !== 1) throw new ApiError(400, 'invalid', 'Invalid request')
      runScope = randomRunId()
      scopeState(runScope)
    } else {
      if (!RUN_PATTERN.test(runScope)) throw new ApiError(400, 'invalid', 'Invalid request')
      const existing = scopes.get(runScope)
      if (!existing) throw new ApiError(409, 'conflict', 'Refresh state before retrying')
      const prevTime = step > 1 ? FOG_STEPS[step - 1]?.time : null
      let seen = false
      for (const config of ZONE_CONFIG) {
        const part = existing.partitions.get(config.zoneId)
        if (part?.latest) seen = true
        if (
          step > 1 &&
          prevTime &&
          (!part?.latest || Date.parse(part.latest.observedAt) < Date.parse(prevTime))
        ) {
          throw new ApiError(409, 'conflict', 'Refresh state before retrying')
        }
      }
      if (!seen) throw new ApiError(409, 'conflict', 'Refresh state before retrying')
    }

    const state = scopeState(runScope)
    const observedAt = FOG_STEPS[step]!.time
    const nowText = isoSeconds(Date.now())
    for (const config of ZONE_CONFIG) {
      const values = FOG_VALUES[step]![config.zoneId]!
      const eventId = await stableEventId(runScope, config.zoneId, observedAt)
      const observation: Observation = {
        eventId,
        zoneId: config.zoneId,
        observedAt,
        visibilityMeters: values[0],
        temperatureCelsius: values[1],
        windSpeedKmh: values[2],
        source: 'simulation',
        scope: runScope,
      }
      applyEvaluation(state, evaluate(observation, config.thresholds, nowText), nowText)
    }
    return { scope: runScope, accepted: 3 }
  }

  const adapter: ApiAdapter = {
    kind: 'fixture',
    label: 'Development fixtures',

    async getZones(scope: string): Promise<Zone[]> {
      if (scope === PROVIDER_SCOPE) await ensureProviderSeeded()
      return facesZones(scope)
    },

    async getZone(scope: string, zoneId: string): Promise<Zone> {
      if (scope === PROVIDER_SCOPE) await ensureProviderSeeded()
      const zone = facesZones(scope).find((item) => item.zoneId === zoneId)
      if (!zone) throw new ApiError(404, 'not_found', 'Resource not found')
      return zone
    },

    async getObservations(scope: string, zoneId: string): Promise<Evaluation[]> {
      if (scope === PROVIDER_SCOPE) await ensureProviderSeeded()
      const history = scopes.get(scope)?.partitions.get(zoneId)?.history ?? []
      return clone(history.slice(-20).reverse())
    },

    async getIncidents(scope: string): Promise<Incident[]> {
      if (scope === PROVIDER_SCOPE) await ensureProviderSeeded()
      const state = scopes.get(scope)
      if (!state) return []
      const incidents = Array.from(state.incidents.values()).map(clone)
      incidents.sort((a, b) => {
        const aResolved = a.status === 'RESOLVED'
        const bResolved = b.status === 'RESOLVED'
        if (aResolved !== bResolved) return aResolved ? 1 : -1
        if (a.updatedAt !== b.updatedAt) return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
        return b.incidentId.localeCompare(a.incidentId)
      })
      return incidents.slice(0, 20)
    },

    async getIncident(scope: string, incidentId: string): Promise<Incident> {
      if (scope === PROVIDER_SCOPE) await ensureProviderSeeded()
      return clone(findIncident(scope, incidentId).incident)
    },

    async patchIncident(
      scope: string,
      incidentId: string,
      status: IncidentStatus,
      revision: number,
      token: string,
    ): Promise<Incident> {
      requireToken(token)
      if (scope === PROVIDER_SCOPE) await ensureProviderSeeded()
      const { incident, state } = findIncident(scope, incidentId)
      if (incident.revision !== revision) {
        throw new ApiError(409, 'conflict', 'Refresh state before retrying')
      }
      const valid =
        (incident.status === 'OPEN' && status === 'ACKNOWLEDGED') ||
        (incident.status === 'ACKNOWLEDGED' && status === 'RESOLVED')
      if (!valid) throw new ApiError(409, 'conflict', 'Refresh state before retrying')
      const part = partition(state, incident.zoneId)
      if (part.activeIncidentId !== incidentId) {
        throw new ApiError(409, 'conflict', 'Refresh state before retrying')
      }

      const nowText = isoSeconds(Date.now())
      incident.status = status
      incident.updatedAt = nowText
      incident.revision += 1
      incident.timeline.push({
        at: nowText,
        kind: status,
        eventId: incident.evidence.eventId,
      })
      if (status === 'RESOLVED') part.activeIncidentId = null
      return clone(incident)
    },

    async runIngestion(token: string): Promise<QueuedResult> {
      requireToken(token)
      await ensureProviderSeeded()
      const state = scopeState(PROVIDER_SCOPE)
      const nowMs = Date.now()
      let latestMs = nowMs
      for (const part of state.partitions.values()) {
        if (part.latest) latestMs = Math.max(latestMs, Date.parse(part.latest.observedAt) + 1000)
      }
      const observedAt = isoSeconds(latestMs)
      const nowText = isoSeconds(Date.now())
      for (const config of ZONE_CONFIG) {
        const values: [number, number, number] =
          config.zoneId === 'north' ? [420, 5, 12] : [config.zoneId === 'lake' ? 800 : 1500, 6, 10]
        const eventId = await stableEventId(PROVIDER_SCOPE, config.zoneId, observedAt)
        const observation: Observation = {
          eventId,
          zoneId: config.zoneId,
          observedAt,
          visibilityMeters: values[0],
          temperatureCelsius: values[1],
          windSpeedKmh: values[2],
          source: 'provider',
          scope: PROVIDER_SCOPE,
        }
        applyEvaluation(state, evaluate(observation, config.thresholds, nowText), nowText)
      }
      return { scope: PROVIDER_SCOPE, accepted: 3 }
    },

    async replayFog(step: number, scope: string | null, token: string): Promise<QueuedResult> {
      return replayStep(step, scope, token)
    },
  }

  return adapter
}
