import { test } from 'node:test'
import assert from 'node:assert/strict'
import { previewRisk } from '../src/risk.ts'
import { handover, readingsCsv, replayPosition } from '../src/desk.ts'

const rules = {
  severeVisibilityM: 500, reducedVisibilityM: 1000, coldC: 3, strongWindKmh: 40, version: 'v1',
}
const scope = 'run-' + 'a'.repeat(32)
function reading(minute, visibilityMeters, temperatureCelsius, windSpeedKmh) {
  const inputs = { visibilityMeters, temperatureCelsius, windSpeedKmh }
  return {
    zoneId: 'north', source: 'simulation', scope,
    observedAt: '2026-12-17T01:' + minute + ':00Z',
    eventId: 'event' + minute, ...inputs, ...previewRisk(inputs, rules),
  }
}

const first = reading(30, 420, 5, 12)
const fog = reading(35, 180, 1, 45)
const clear = reading(40, 1400, 6, 10)
const north = { zoneId: 'north', name: 'North Gate', latest: clear }

test('preview matches replay and preserves strict boundaries and zero', () => {
  assert.deepEqual([first, fog, clear].map(e => [e.riskScore, e.severity]), [[50, 'HIGH'], [85, 'CRITICAL'], [0, 'LOW']])
  assert.equal(reading(30, 1000, 3, 40).riskScore, 0)
  assert.equal(reading(30, 500, 3, 40).riskScore, 30)
  assert.equal(reading(30, 499, 2.9, 40.1).riskScore, 85)
  assert.equal(reading(30, 0, 0, 0).riskScore, 70)
  assert.equal(previewRisk(first, { ...rules, severeVisibilityM: 400 }).riskScore, 30)
})

test('resume infers a partial step from the server and rejects missing or mixed observations', () => {
  const zones = [north, ...['lake', 'depot'].map(zoneId => ({ zoneId, latest: { ...fog, zoneId } }))]
  assert.equal(replayPosition(scope, zones), 3)
  assert.equal(replayPosition(scope, zones.map(z => ({ ...z, latest: null }))), 0)
  assert.equal(replayPosition('provider', zones), 0)
  assert.equal(replayPosition(scope, [{ ...north, latest: { ...clear, scope: 'provider' } }, ...zones.slice(1)]), 0)
})

test('CSV is chronological with zero retained', () => {
  const csv = readingsCsv([clear, fog, first])
  const rows = csv.trim().split('\r\n')
  assert.deepEqual(rows.slice(1).map(r => Number(r.split(',')[6])), [50, 85, 0])
})

test('handover separates recovery from triggering evidence and reports missing data', () => {
  const incident = { status: 'ACKNOWLEDGED', revision: 3, evidence: fog, updatedAt: fog.observedAt, incidentId: first.eventId, zoneId: 'north' }
  const text = handover(scope, [north, { name: 'Depot', latest: null }], [incident], new Date(), 'Call at 8')
  for (const phrase of ['LOW 0/100', 'CRITICAL 85/100', 'ACKNOWLEDGED', 'No reading', 'Call at 8']) assert.ok(text.includes(phrase))
  assert.ok(!text.includes('STALE'))
  const provider = handover('provider', [{ ...north, latest: { ...clear, source: 'provider', scope: 'provider' } }], [], new Date('2026-12-17T04:00:00Z'), '')
  assert.ok(provider.includes('STALE'))
  assert.ok(!provider.includes(scope))
})
