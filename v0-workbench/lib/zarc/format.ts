import type { SignalSpec } from './types'

export function fmtClock(ms: number) {
  const s = Math.max(0, ms) / 1000
  return `T+${s.toFixed(3).padStart(7, '0')} s`
}

export function fmtSec(ms: number, digits = 1) {
  return `${(ms / 1000).toFixed(digits)} s`
}

export function fmtAge(ms: number | null) {
  if (ms === null) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  return `${(ms / 1000).toFixed(1)} s`
}

export function fmtValue(v: number | string | null, spec?: Pick<SignalSpec, 'type'>) {
  if (v === null) return '—'
  if (typeof v === 'string') return v
  if (spec && (spec.type === 'uint8' || spec.type === 'uint16' || spec.type === 'int16')) return Math.round(v).toString()
  const abs = Math.abs(v)
  if (abs >= 100) return v.toFixed(1)
  if (abs >= 10) return v.toFixed(2)
  return v.toFixed(3)
}

export function fmtMs(v: number | null, digits = 2) {
  return v === null ? '—' : `${v.toFixed(digits)} ms`
}
