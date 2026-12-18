import type {
  ApiErrorEnvelope,
  Evaluation,
  Incident,
  IncidentStatus,
  QueuedResult,
  Zone,
} from './types'
import { PROVIDER_SCOPE } from './format'

export interface ApiAdapter {
  readonly kind: 'live' | 'fixture'
  readonly label: string
  getZones(scope: string, signal?: AbortSignal): Promise<Zone[]>
  getZone(scope: string, zoneId: string, signal?: AbortSignal): Promise<Zone>
  getObservations(scope: string, zoneId: string, signal?: AbortSignal): Promise<Evaluation[]>
  getIncidents(scope: string, signal?: AbortSignal): Promise<Incident[]>
  getIncident(scope: string, incidentId: string, signal?: AbortSignal): Promise<Incident>
  patchIncident(
    scope: string,
    incidentId: string,
    status: IncidentStatus,
    revision: number,
    token: string,
    signal?: AbortSignal,
  ): Promise<Incident>
  runIngestion(token: string, signal?: AbortSignal): Promise<QueuedResult>
  replayFog(step: number, scope: string | null, token: string, signal?: AbortSignal): Promise<QueuedResult>
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }

  get isConflict(): boolean {
    return this.status === 409
  }
}

function scopeQuery(scope: string): string {
  if (scope === PROVIDER_SCOPE) return ''
  return `?scope=${encodeURIComponent(scope)}`
}

function messageFor(status: number, serverMessage: string): string {
  if (status === 401) return 'Operator token rejected (401). Check the token and try again.'
  if (status === 403) return 'Request blocked by origin policy (403).'
  if (409 === status) return 'Conflict (409): state changed. Refreshing the latest data.'
  if (status === 503) {
    return serverMessage && serverMessage !== 'Service unavailable'
      ? `Service unavailable (503): ${serverMessage}`
      : 'Service unavailable (503). The API or queue is busy.'
  }
  if (status === 404) return 'Resource not found (404). Refresh to load the latest state.'
  if (status === 400) return 'The API rejected the request (400).'
  return serverMessage || `Request failed (${status}).`
}

function requireToken(token: string): string {
  const trimmed = token.trim()
  if (!trimmed) {
    throw new ApiError(401, 'token_missing', 'Enter an operator token before performing this action.')
  }
  return trimmed
}

async function parseResponse<T>(response: Response): Promise<T> {
  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok) {
    const envelope = payload as ApiErrorEnvelope | null
    const code = envelope?.error?.code || `http_${response.status}`
    const serverMessage = envelope?.error?.message || ''
    throw new ApiError(response.status, code, messageFor(response.status, serverMessage))
  }

  if (
    payload === null ||
    typeof payload !== 'object' ||
    !('data' in payload)
  ) {
    throw new ApiError(502, 'invalid_response', 'Unexpected response shape from the API.')
  }
  return (payload as { data: T }).data
}

export class LiveApi implements ApiAdapter {
  readonly kind = 'live' as const
  readonly label = 'Live API'
  private readonly baseUrl: string

  constructor(baseUrl?: string) {
    const configured = (baseUrl ?? import.meta.env.VITE_API_BASE_URL ?? '').trim()
    if (configured) {
      const url = new URL(configured)
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))) {
        throw new Error('Use HTTPS for remote APIs.')
      }
    }
    this.baseUrl = (configured || 'http://127.0.0.1:8080').replace(/\/+$/, '')
  }

  private async request<T>(
    path: string,
    options: { method?: string; body?: unknown; token?: string; signal?: AbortSignal } = {},
  ): Promise<T> {
    const headers = new Headers()
    headers.set('Accept', 'application/json')
    if (options.body !== undefined) headers.set('Content-Type', 'application/json')
    if (options.token !== undefined) headers.set('Authorization', `Bearer ${options.token}`)

    let response: Response
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error
      throw new ApiError(
        0,
        'network',
        `Could not reach the local API at ${this.baseUrl}. Is the backend running?`,
      )
    }
    return parseResponse<T>(response)
  }

  getZones(scope: string, signal?: AbortSignal): Promise<Zone[]> {
    return this.request<Zone[]>(`/zones${scopeQuery(scope)}`, { signal })
  }

  getZone(scope: string, zoneId: string, signal?: AbortSignal): Promise<Zone> {
    return this.request<Zone>(`/zones/${encodeURIComponent(zoneId)}${scopeQuery(scope)}`, { signal })
  }

  getObservations(scope: string, zoneId: string, signal?: AbortSignal): Promise<Evaluation[]> {
    return this.request<Evaluation[]>(
      `/observations/${encodeURIComponent(zoneId)}${scopeQuery(scope)}`,
      { signal },
    )
  }

  getIncidents(scope: string, signal?: AbortSignal): Promise<Incident[]> {
    return this.request<Incident[]>(`/incidents${scopeQuery(scope)}`, { signal })
  }

  getIncident(scope: string, incidentId: string, signal?: AbortSignal): Promise<Incident> {
    return this.request<Incident>(
      `/incidents/${encodeURIComponent(incidentId)}${scopeQuery(scope)}`,
      { signal },
    )
  }

  patchIncident(
    scope: string,
    incidentId: string,
    status: IncidentStatus,
    revision: number,
    token: string,
    signal?: AbortSignal,
  ): Promise<Incident> {
    const bearer = requireToken(token)
    return this.request<Incident>(
      `/incidents/${encodeURIComponent(incidentId)}${scopeQuery(scope)}`,
      { method: 'PATCH', body: { status, revision }, token: bearer, signal },
    )
  }

  runIngestion(token: string, signal?: AbortSignal): Promise<QueuedResult> {
    const bearer = requireToken(token)
    return this.request<QueuedResult>('/ingestion/run', {
      method: 'POST',
      token: bearer,
      signal,
    })
  }

  replayFog(
    step: number,
    scope: string | null,
    token: string,
    signal?: AbortSignal,
  ): Promise<QueuedResult> {
    const bearer = requireToken(token)
    const body = scope ? { step, scope } : { step }
    return this.request<QueuedResult>('/scenarios/fog/replay', {
      method: 'POST',
      body,
      token: bearer,
      signal,
    })
  }
}

export async function createApi(): Promise<ApiAdapter> {
  if (import.meta.env.DEV && import.meta.env.VITE_USE_FIXTURES === 'true') {
    const { createFixtureAdapter } = await import('./fixtures')
    return createFixtureAdapter()
  }
  return new LiveApi()
}
