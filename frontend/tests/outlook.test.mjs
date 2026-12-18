import test from 'node:test'
import assert from 'node:assert/strict'
import { parseForecast, headline, exampleFrames, flags, changeText, mainMeasure, cities, scenarios } from '../src/outlook.ts'

const hour = Date.UTC(2026, 11, 18, 23) / 1000
const now = hour * 1000 + 900000
function payload() {
  return {
    utc_offset_seconds: 0,
    hourly_units: { time: 'unixtime', visibility: 'm', temperature_2m: '°C', wind_speed_10m: 'km/h' },
    hourly: {
      time: Array.from({length: 9}, (_, i) => hour + (i-1)*3600),
      visibility: [1600,0,200,1500,1800,2000,2100,2400,2500],
      temperature_2m: [0,-1,0,1,2,3,4,5,6],
      wind_speed_10m: [6,0,1,2,3,4,5,6,7],
    },
  }
}

test('hourly view starts at the current UTC hour and preserves zeros across midnight', () => {
  const frames = parseForecast(payload(),now)
  assert.equal(frames.length,7)
  assert.equal(frames[0].time,hour*1000)
  assert.equal(frames[0].visibilityMeters,0)
  assert.equal(frames[0].temperatureCelsius,-1)
  assert.equal(frames[0].windSpeedKmh,0)
  assert.equal(frames.at(-1).time,(hour+21600)*1000)
  assert.equal(changeText('visibilityMeters',frames[1],frames[0]),'Up 200 m in 60 min')
})

test('invalid forecasts fail instead of producing example readings', () => {
  for (const change of [
    d => d.hourly.time[3]++,
    d => d.hourly.visibility.pop(),
    d => { d.hourly.temperature_2m[1] = null },
    d => { d.hourly.wind_speed_10m[2] = -2 },
    d => { d.hourly_units.visibility = 'km' },
    d => { d.utc_offset_seconds = 3600 },
  ]) {
    const data = payload()
    change(data)
    assert.throws(() => parseForecast(data, now))
  }
  assert.throws(() => parseForecast(payload(), now+86400000))
})

test('each city has a playable example and the guide explains changes', () => {
  for (const city of cities) assert.ok(scenarios.includes(city.example))
  for (const pattern of scenarios) {
    const frames = exampleFrames(pattern)
    assert.equal(frames.length,7)
    assert.ok(frames.slice(1).every((f,i) => f.time - frames[i].time === 300000))
  }
  const frames = exampleFrames('Fog')
  assert.equal(changeText('visibilityMeters',frames[3],frames[2]),'Down 240 m in 5 min')
  assert.match(headline(frames[4],frames[3]),/improved/)
  assert.equal(mainMeasure(exampleFrames('Strong wind')[3]),'windSpeedKmh')
  assert.equal(mainMeasure(exampleFrames('Cold snap')[3]),'temperatureCelsius')
  assert.deepEqual(flags({ visibilityMeters: 500, temperatureCelsius: 3, windSpeedKmh: 40 }),
    {visibilityMeters:'Reduced',temperatureCelsius:'',windSpeedKmh:''})
})
