import { isNumericType } from './contracts'
import { FAULT_BY_ID } from './faults'
import type { ActiveFault, Link, LinkStatus, NodeStatus, SignalQuality, SignalSample, SignalSpec } from './types'
import { BUS_BASE_LATENCY_MS, NODE_BY_ID, NODES } from './vehicle'

type Gen = (s: number) => number | string

interface Runtime {
  node: string
  gen: Gen
}

export const SIGNAL_RUNTIME: Record<string, Runtime> = {
  'sig-speed': { node: 'esc', gen: (s) => Math.max(0, 62 + 28 * Math.sin(s / 9) + 6 * Math.sin(s / 2.3)) },
  'sig-brake-p': { node: 'esc', gen: (s) => Math.max(0, 46 * Math.sin(s / 9 + 2.2) - 8) },
  'sig-pad-t': { node: 'brk-fl', gen: (s) => Math.round(182 + 60 * Math.sin(s / 30) + s * 0.4) },
  'sig-rdr-range': { node: 'radar-f', gen: (s) => 84 + 40 * Math.sin(s / 7) },
  'sig-rdr-count': { node: 'radar-f', gen: (s) => Math.round(6 + 3 * Math.sin(s / 5)) },
  'sig-cam-fps': { node: 'cam-f', gen: (s) => (s % 17 < 0.6 ? 27 : 30) },
  'sig-cam-lane': { node: 'cam-f', gen: (s) => 0.18 * Math.sin(s / 3.1) },
  'sig-soc': { node: 'bms', gen: (s) => 78.4 - s * 0.021 },
  'sig-cell-t': { node: 'bms', gen: (s) => 31 + 2 * Math.sin(s / 40) + s * 0.012 },
  'sig-pack-v': { node: 'bms', gen: (s) => 742 + 6 * Math.sin(s / 4) - s * 0.05 },
  'sig-chg-i': { node: 'chg', gen: () => 0 },
  'sig-torque': { node: 'inv-r', gen: (s) => 120 * Math.sin(s / 9 + 0.5) + 30 * Math.sin(s / 1.7) },
  'sig-motor-t': { node: 'inv-r', gen: (s) => 64 + s * 0.03 + 1.5 * Math.sin(s / 11) },
  'sig-hl-l': { node: 'lamp-hl', gen: (s) => (s < 30 ? 'LOW' : s < 75 ? 'HIGH' : 'LOW') },
  'sig-hl-r': { node: 'lamp-hr', gen: (s) => (s < 30 ? 'LOW' : s < 75 ? 'HIGH' : 'LOW') },
  'sig-door': { node: 'door-rl', gen: (s) => (s < 15 ? 'UNLOCKED' : 'LOCKED') },
  'sig-chg-st': { node: 'chg', gen: () => 'LOCKED' },
}

export function signalNode(specId: string) {
  return SIGNAL_RUNTIME[specId]?.node
}

function hash(n: number) {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

const QUALITY_RANK: Record<SignalQuality, number> = { nominal: 0, degraded: 1, invalid: 2, stale: 3, 'no-data': 4 }
const worse = (a: SignalQuality, b: SignalQuality) => (QUALITY_RANK[b] > QUALITY_RANK[a] ? b : a)

export function sampleSignal(spec: SignalSpec, t: number, faults: ActiveFault[], hasData: boolean): SignalSample {
  const rt = SIGNAL_RUNTIME[spec.id]
  if (!rt || !hasData) return { value: null, ageMs: null, latencyMs: null, quality: 'no-data', outOfRange: false }
  const node = NODE_BY_ID[rt.node]
  const period = Math.max(1, spec.periodMs)
  let sampleT = Math.floor(t / period) * period
  let quality: SignalQuality = 'nominal'
  let latency = BUS_BASE_LATENCY_MS[node.bus] + 0.25
  let offset = 0

  const hold = (at: number) => {
    sampleT = Math.min(sampleT, Math.floor(at / period) * period)
    quality = worse(quality, 'stale')
  }

  for (const f of faults) {
    const def = FAULT_BY_ID[f.faultId]
    if (!def) continue
    switch (def.kind) {
      case 'node-offline':
        if (def.target === rt.node) hold(f.injectedAt)
        break
      case 'bus-off':
        if (node.zone === def.zone && node.bus === 'CAN-FD') hold(f.injectedAt)
        break
      case 'link-cut':
        if (node.zone === def.zone) {
          if (t - f.injectedAt < (def.autoRecoverMs ?? 0)) hold(f.injectedAt)
          else {
            latency += def.latencyPenaltyMs ?? 0
            quality = worse(quality, 'degraded')
          }
        }
        break
      case 'drift':
        if (def.target === rt.node && spec.id === 'sig-cam-lane') {
          offset += def.driftOffset ?? 0
          quality = worse(quality, 'degraded')
        }
        break
      case 'crc':
        if (def.target === rt.node && hash(Math.floor(t / period)) < 0.3) quality = worse(quality, 'invalid')
        break
      case 'clock-skew':
        if (node.zone === def.zone) {
          latency += def.latencyPenaltyMs ?? 0
          quality = worse(quality, 'degraded')
        }
        break
    }
  }

  let value: number | string = rt.gen(sampleT / 1000)
  if (typeof value === 'number') value += offset
  const ageMs = t - sampleT
  if (quality === 'nominal' && ageMs > 2 * period) quality = 'stale'
  if (quality === 'nominal' && latency > spec.latencyBudgetMs) quality = 'degraded'
  const outOfRange = isNumericType(spec.type) && typeof value === 'number' && (value < spec.min || value > spec.max)
  return { value, ageMs, latencyMs: latency, quality, outOfRange }
}

export function signalHistory(spec: SignalSpec, t: number, faults: ActiveFault[], points = 48, spanMs = 12000) {
  const out: (number | null)[] = []
  for (let i = points - 1; i >= 0; i--) {
    const at = t - (i * spanMs) / (points - 1)
    if (at < 0) {
      out.push(null)
      continue
    }
    const s = sampleSignal(spec, at, faults, true)
    out.push(typeof s.value === 'number' ? s.value : null)
  }
  return out
}

export function nodeStatus(nodeId: string, faults: ActiveFault[], t: number): NodeStatus {
  const node = NODE_BY_ID[nodeId]
  let status: NodeStatus = 'nominal'
  const rank: Record<NodeStatus, number> = { nominal: 0, degraded: 1, fault: 2, offline: 3 }
  const bump = (s: NodeStatus) => {
    if (rank[s] > rank[status]) status = s
  }
  for (const f of faults) {
    const def = FAULT_BY_ID[f.faultId]
    if (!def) continue
    switch (def.kind) {
      case 'node-offline':
        if (def.target === nodeId) bump('offline')
        break
      case 'bus-off':
        if (nodeId === def.target) bump('fault')
        else if (node.zone === def.zone && node.bus === 'CAN-FD') bump('offline')
        break
      case 'link-cut':
        if (nodeId === `zc-${def.zone}`) bump(t - f.injectedAt < (def.autoRecoverMs ?? 0) ? 'fault' : 'degraded')
        else if (nodeId === 'hpc') bump('degraded')
        break
      case 'drift':
      case 'crc':
        if (def.target === nodeId) bump(def.kind === 'crc' ? 'fault' : 'degraded')
        break
      case 'clock-skew':
        if (node.zone === def.zone) bump('degraded')
        break
    }
  }
  return status
}

export function linkStatus(link: Link, faults: ActiveFault[], t: number): LinkStatus {
  let status: LinkStatus = link.role === 'ring' ? 'standby' : 'up'
  for (const f of faults) {
    const def = FAULT_BY_ID[f.faultId]
    if (!def) continue
    if (def.kind === 'link-cut') {
      if (def.target === link.id) return 'down'
      if (def.reroute?.includes(link.id) && t - f.injectedAt >= (def.autoRecoverMs ?? 0)) status = 'carrying'
    }
    if (link.role === 'edge') {
      const end = NODE_BY_ID[link.b]
      if (def.kind === 'node-offline' && def.target === end.id) return 'down'
      if (def.kind === 'bus-off' && end.zone === def.zone && end.bus === 'CAN-FD') return 'down'
      if (def.kind === 'crc' && def.target === end.id) status = 'degraded'
      if (def.kind === 'clock-skew' && end.zone === def.zone) status = 'degraded'
    }
  }
  return status
}

export function linkUtilisation(link: Link, faults: ActiveFault[], t: number) {
  const s = t / 1000
  const seed = link.id.length * 1.7
  let base = link.role === 'backbone' ? 18 + 6 * Math.sin(s / 6 + seed) : link.role === 'ring' ? 0.4 : 22 + 14 * Math.sin(s / 4 + seed)
  const st = linkStatus(link, faults, t)
  if (st === 'down') return 0
  if (st === 'carrying') base += link.role === 'ring' ? 41 : 12
  return Math.max(0, Math.min(100, base))
}

export function linkLatency(link: Link, faults: ActiveFault[], t: number) {
  const st = linkStatus(link, faults, t)
  if (st === 'down' || st === 'standby') return null
  const base = BUS_BASE_LATENCY_MS[link.bus]
  return base + (st === 'carrying' ? 0.6 : 0) + (st === 'degraded' ? 1.1 : 0) + 0.03 * Math.sin(t / 700 + link.id.length)
}

export function cpuLoad(t: number) {
  return 41 + 9 * Math.sin(t / 5000) + 3 * Math.sin(t / 900)
}

export { NODES }
