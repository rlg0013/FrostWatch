import { FOG_STEPS, formatIST, formatTemperature, formatVisibility, formatWind, isStaleProvider, PROVIDER_SCOPE } from './format.ts'
import type { Evaluation, Incident, Zone } from './types'

export const runPattern = /^run-[a-f0-9]{32}$/

// A partial batch must be retried at the highest observed step, not skipped.
export function replayPosition(scope: string, zones: Zone[]) {
  if (!runPattern.test(scope) || zones.length !== 3) return 0
  let step = 0
  for (const zone of zones) {
    const e = zone.latest
    if (!e) continue
    if (e.scope !== scope || e.source !== 'simulation' || e.zoneId !== zone.zoneId) return 0
    const match = Object.keys(FOG_STEPS).find((key) => FOG_STEPS[Number(key)].time === e.observedAt)
    if (!match) return 0
    step = Math.max(step, Number(match))
  }
  return step
}

export function readingsCsv(history: Evaluation[]) {
  // Export validated observation fields only. No operator inputs or authorization data.
  const header = 'Observed UTC,Source,Stop,Visibility (m),Temperature (C),Wind (km/h),Risk,Severity,Event ID'
  const rows = history.toReversed().map(e => [
    e.observedAt, e.source, e.zoneId, e.visibilityMeters, e.temperatureCelsius,
    e.windSpeedKmh, e.riskScore, e.severity, e.eventId,
  ].join(','))
  return [header, ...rows].join('\r\n') + '\r\n'
}

function describe(e: Evaluation) {
  return [
    e.severity + ' ' + e.riskScore + '/100',
    formatVisibility(e.visibilityMeters), formatTemperature(e.temperatureCelsius),
    formatWind(e.windSpeedKmh), formatIST(e.observedAt),
  ].join(' · ')
}

export function handover(scope: string, zones: Zone[], cases: Incident[], now: Date, notes: string) {
  const provider = scope === PROVIDER_SCOPE
  const lines = [
    'FROSTWATCH  /  SHIFT HANDOVER',
    'Prepared ' + formatIST(now.toISOString()),
    provider ? 'Provider estimates · Open-Meteo (CC BY 4.0) · https://open-meteo.com/' : 'Simulation · scenario times · ' + scope,
    'Fictional stops · illustrative scores',
    '',
    'CURRENT CONDITIONS',
  ]
  for (const zone of zones) {
    const e = zone.latest
    const stale = e && provider && isStaleProvider(e.observedAt, now.getTime())
    lines.push(zone.name + ' — ' + (e ? describe(e) : 'No reading') + (stale ? ' · STALE' : ''))
  }
  const active = cases.filter(c => c.status !== 'RESOLVED')
  lines.push('', 'ACTIVE CASES (' + active.length + ')')
  if (!active.length) lines.push('None')
  const name = (id: string) => zones.find(z => z.zoneId === id)?.name ?? id
  for (const c of active) {
    lines.push(name(c.zoneId) + ' · ' + c.status + ' · revision ' + c.revision,
      'Case ' + c.incidentId,
      'Trigger — ' + describe(c.evidence),
      ...c.evidence.factors.map(f => '  • ' + f),
      'Last update ' + formatIST(c.updatedAt))
  }
  const closed = cases.filter(c => c.status === 'RESOLVED')
  if (closed.length) {
    lines.push('', 'RECENTLY RESOLVED IN FEED')
    for (const c of closed) lines.push(name(c.zoneId) + ' · ' + formatIST(c.updatedAt) + ' · ' + c.incidentId)
  }
  if (notes.trim()) lines.push('', 'OPERATOR NOTES', notes.trim())
  return lines.join('\n')
}
