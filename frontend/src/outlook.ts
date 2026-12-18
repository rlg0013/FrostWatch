import { formatAmount } from './format.ts'
import type { Conditions } from './risk'

export const cities = [
  { name: 'Delhi', lat: 28.61, lon: 77.21, route: 'Campus shuttle', hills: false, example: 'Fog' },
  { name: 'Shimla', lat: 31.10, lon: 77.17, route: 'Hill road', hills: true, example: 'Cold snap' },
  { name: 'Chandigarh', lat: 30.73, lon: 76.78, route: 'School bus', hills: false, example: 'Fog' },
  { name: 'Srinagar', lat: 34.08, lon: 74.80, route: 'Airport shuttle', hills: true, example: 'Cold snap' },
  { name: 'Jaipur', lat: 26.91, lon: 75.79, route: 'City commute', hills: false, example: 'Strong wind' },
  { name: 'Manali', lat: 32.24, lon: 77.19, route: 'Mountain pass', hills: true, example: 'Strong wind' },
] as const
export type City = typeof cities[number]
export const scenarios = ['Fog', 'Cold snap', 'Strong wind', 'Clear'] as const
export type Scenario = typeof scenarios[number]
export type Measure = keyof Conditions
export interface Frame extends Conditions { time: number }

export const measures = {
  visibilityMeters: { label: 'Visibility', unit: 'm', limit: 500, description: 'How far you can see' },
  temperatureCelsius: { label: 'Temperature', unit: '°C', limit: 3, description: 'Air temperature' },
  windSpeedKmh: { label: 'Wind', unit: 'km/h', limit: 40, description: 'Wind speed' },
}

export function valueText(key: Measure, value: number) {
  if (key === 'visibilityMeters' && value >= 1000) {
    return Number((value / 1000).toFixed(2)) + ' km'
  }
  return formatAmount(value) + ' ' + measures[key].unit
}

export function mainMeasure(f: Conditions): Measure {
  if (f.visibilityMeters < 500) return 'visibilityMeters'
  if (f.windSpeedKmh > 40) return 'windSpeedKmh'
  if (f.temperatureCelsius < 3) return 'temperatureCelsius'
  return 'visibilityMeters'
}

export function flags(f: Conditions) {
  return {
    visibilityMeters: f.visibilityMeters < 500 ? 'Very limited' : f.visibilityMeters < 1000 ? 'Reduced' : '',
    temperatureCelsius: f.temperatureCelsius < 3 ? 'Cold' : '',
    windSpeedKmh: f.windSpeedKmh > 40 ? 'Strong' : '',
  }
}

export function headline(f: Conditions, previous?: Conditions) {
  if (f.visibilityMeters < 500) return 'Very little visibility ahead'
  if (f.windSpeedKmh > 40) return 'Strong winds along the route'
  if (f.temperatureCelsius < 3) return f.temperatureCelsius < 0 ? 'Temperatures below freezing' : 'A cold stretch ahead'
  if (f.visibilityMeters < 1000) return 'Visibility is reduced'
  if (previous && previous.visibilityMeters < 1000) return 'Visibility has improved'
  if (previous && previous.windSpeedKmh > 40) return 'Winds have eased'
  if (previous && previous.temperatureCelsius < 3) return 'Temperatures have risen'
  return 'Clear view along the route'
}

export function changeText(key: Measure, frame: Frame, prev?: Frame) {
  if (!prev) return 'First reading shown'
  const diff = frame[key] - prev[key]
  const minutes = Math.round((frame.time - prev.time) / 60000)
  return (diff === 0 ? 'No change' : (diff > 0 ? 'Up ' : 'Down ') + valueText(key, Math.abs(diff))) +
    ' in ' + minutes + ' min'
}

// Illustrative profiles. They are never sent to the operator API.
const profiles: Record<Scenario, [number, number, number][]> = {
  Fog: [[2200,8,10],[870,7,10],[420,5,12],[180,1,45],[1400,6,10],[2300,8,12],[3800,9,11]],
  'Cold snap': [[4000,6,8],[3500,3,9],[3200,1,12],[2900,-4,16],[3000,-2,11],[4300,2,8],[5200,5,9]],
  'Strong wind': [[6200,9,12],[5600,8,25],[5000,8,42],[4300,7,58],[5000,8,47],[5400,9,34],[6100,10,21]],
  Clear: [[2400,5,9],[3500,6,8],[4000,7,9],[5300,8,10],[6000,9,12],[7100,10,11],[8400,11,10]],
}

export function exampleFrames(scenario: Scenario): Frame[] {
  return profiles[scenario].map(([visibilityMeters, temperatureCelsius, windSpeedKmh], i) => ({
    visibilityMeters, temperatureCelsius, windSpeedKmh,
    time: Date.UTC(2026, 11, 17, 1, 20 + i * 5),
  }))
}

const weatherKeys = ['visibility', 'temperature_2m', 'wind_speed_10m'] as const

export function parseForecast(payload: unknown, now: number): Frame[] {
  const data = payload as {
    utc_offset_seconds: number
    hourly_units: Record<string, string>
    hourly: Record<string, unknown[]>
  }
  const invalid = new Error('Incomplete weather data. Please try again later.')
  const units = data?.hourly_units
  const rows = data?.hourly
  if (data?.utc_offset_seconds !== 0 || units?.time !== 'unixtime' || units.visibility !== 'm' ||
    units.temperature_2m !== '°C' || units.wind_speed_10m !== 'km/h' || !Array.isArray(rows?.time) ||
    weatherKeys.some(k => !Array.isArray(rows[k]) || rows[k].length !== rows.time.length)) throw invalid
  const hour = Math.floor(now / 3600000) * 3600
  const start = rows.time.indexOf(hour)
  if (start < 0) throw invalid
  return Array.from({ length: 7 }, (_, i) => {
    const idx = start + i
    const [v, t, w] = weatherKeys.map(key => rows[key][idx])
    if (rows.time[idx] !== hour + i * 3600 || typeof v !== 'number' || typeof t !== 'number' ||
      typeof w !== 'number' || ![v,t,w].every(Number.isFinite) || v < 0 || w < 0) throw invalid
    return { time: (hour + i * 3600) * 1000, visibilityMeters: v, temperatureCelsius: t, windSpeedKmh: w }
  })
}

export async function fetchForecast(city: City, signal: AbortSignal) {
  const params = new URLSearchParams({
    latitude: String(city.lat), longitude: String(city.lon), hourly: weatherKeys.join(','),
    timeformat: 'unixtime', timezone: 'UTC', temperature_unit: 'celsius', wind_speed_unit: 'kmh',
    forecast_days: '2', past_days: '1',
  })
  const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
  })
  if (!response.ok) throw new Error('Weather service unavailable.')
  return parseForecast(await response.json(), Date.now())
}
