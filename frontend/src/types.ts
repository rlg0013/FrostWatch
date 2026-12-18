export type Severity = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'

export type Source = 'provider' | 'simulation'

export type IncidentStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED'

export interface Thresholds {
  severeVisibilityM: number
  reducedVisibilityM: number
  coldC: number
  strongWindKmh: number
  version: string
}

export interface Observation {
  eventId: string
  zoneId: string
  observedAt: string
  visibilityMeters: number
  temperatureCelsius: number
  windSpeedKmh: number
  source: Source
  scope: string
}

export interface Evaluation extends Observation {
  riskScore: number
  severity: Severity
  factors: string[]
  evaluatedAt: string
  rulesVersion: string
}

export interface TimelineEntry {
  at: string
  kind: string
  eventId: string
}

export interface Incident {
  incidentId: string
  zoneId: string
  status: IncidentStatus
  createdAt: string
  updatedAt: string
  revision: number
  evidence: Evaluation
  timeline: TimelineEntry[]
  briefing: string
}

export interface Zone {
  zoneId: string
  name: string
  latitude: number
  longitude: number
  thresholds: Thresholds
  latest: Evaluation | null
}

export interface QueuedResult {
  scope: string
  accepted: number
}

export interface ApiErrorEnvelope {
  error?: {
    code?: string
    message?: string
  }
}
