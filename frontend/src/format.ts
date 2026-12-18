import type { Severity, Source } from './types'

export const PROVIDER_SCOPE = 'provider'

export const FOG_STEPS: Record<number, { time: string; label: string }> = {
  1: { time: '2026-12-17T01:30:00Z', label: 'Fog begins' },
  2: { time: '2026-12-17T01:35:00Z', label: 'Fog thickens' },
  3: { time: '2026-12-17T01:40:00Z', label: 'Fog clears' },
}

export const STALE_AFTER_MS = 30 * 60 * 1000

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

const shortTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

const numberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 1,
})

const integerFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
})

export function formatIST(iso: string | null | undefined): string {
  if (!iso) return 'No timestamp'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Invalid time'
  return `${dateTimeFormatter.format(date)} IST`
}

export function formatShortIST(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Invalid time'
  return `${shortTimeFormatter.format(date)} IST`
}

export function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return numberFormatter.format(value)
}

export function formatVisibility(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return `${integerFormatter.format(value)} m`
}

export function formatTemperature(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return `${formatAmount(value)} °C`
}

export function formatWind(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return `${formatAmount(value)} km/h`
}

export function formatRelative(iso: string, nowMs: number): string {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return 'time unknown'
  const delta = nowMs - then
  const future = delta < 0
  const seconds = Math.round(Math.abs(delta) / 1000)
  let text: string
  if (seconds < 45) {
    text = 'just now'
  } else if (seconds < 3600) {
    text = `${Math.max(1, Math.round(seconds / 60))} min`
  } else if (seconds < 86400) {
    const hours = Math.round(seconds / 3600)
    text = `${hours} hr`
  } else {
    const days = Math.round(seconds / 86400)
    text = `${days} day${days === 1 ? '' : 's'}`
  }
  if (text === 'just now') return text
  return future ? `in ${text}` : `${text} ago`
}

export function isStaleProvider(iso: string, nowMs: number): boolean {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return true
  return nowMs - then > STALE_AFTER_MS
}

export function severityClass(severity: Severity | null): string {
  if (!severity) return 'severity-none'
  return `severity-${severity.toLowerCase()}`
}

export function sourceLabel(source: Source): string {
  return source === 'provider' ? 'Provider estimate' : 'Simulation replay'
}

export function isSimulationSource(source: Source): boolean {
  return source === 'simulation'
}

export function shortId(id: string, length = 10): string {
  if (id.length <= length) return id
  return `${id.slice(0, length)}…`
}

export function timeLabel(source: Source, prefix = 'Observed'): string {
  return source === 'simulation' ? `${prefix} (scenario time)` : prefix
}

export function describeError(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Something went wrong.'
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}
