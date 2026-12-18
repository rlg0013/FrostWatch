import type { Observation, Severity, Thresholds } from './types'

function numberText(value: number): string {
  return String(value)
}

function severityFor(score: number): Severity {
  if (score >= 75) return 'CRITICAL'
  if (score >= 50) return 'HIGH'
  if (score >= 25) return 'MODERATE'
  return 'LOW'
}

export type Conditions = Pick<Observation, 'visibilityMeters' | 'temperatureCelsius' | 'windSpeedKmh'>

// Hypothetical readings never become server events. Live scores always come from Go.
export function previewRisk(observation: Conditions, thresholds: Thresholds) {
  let score = 0
  const factors: string[] = []
  if (observation.visibilityMeters < thresholds.severeVisibilityM) {
    score += 50
    factors.push(
      `visibility ${numberText(observation.visibilityMeters)} m below severe threshold ${numberText(thresholds.severeVisibilityM)} m (+50 points)`,
    )
  } else if (observation.visibilityMeters < thresholds.reducedVisibilityM) {
    score += 30
    factors.push(
      `visibility ${numberText(observation.visibilityMeters)} m below reduced threshold ${numberText(thresholds.reducedVisibilityM)} m (+30 points)`,
    )
  }
  if (observation.temperatureCelsius < thresholds.coldC) {
    score += 20
    factors.push(
      `temperature ${numberText(observation.temperatureCelsius)} °C below cold threshold ${numberText(thresholds.coldC)} °C (+20 points)`,
    )
  }
  if (observation.windSpeedKmh > thresholds.strongWindKmh) {
    score += 15
    factors.push(
      `wind ${numberText(observation.windSpeedKmh)} km/h above strong threshold ${numberText(thresholds.strongWindKmh)} km/h (+15 points)`,
    )
  }
  score = Math.max(0, Math.min(100, score))
  return {
    riskScore: score,
    severity: severityFor(score),
    factors,
    rulesVersion: thresholds.version,
  }
}

