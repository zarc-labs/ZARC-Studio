import { sampleSignal, SIGNAL_RUNTIME } from './engine'
import { FAULT_BY_ID } from './faults'
import { fmtValue } from './format'
import type { ActiveFault, Contract, FaultRecord, Severity, ZoneId } from './types'
import { NODE_BY_ID } from './vehicle'

export interface TraceRecord {
  id: string
  t: number
  node: string
  zone: ZoneId | 'system'
  bus: string
  frameId: string
  signal: string
  value: string
  unit: string
  severity: Severity
  kind: 'frame' | 'diag'
}

function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function activeAt(records: FaultRecord[], t: number): ActiveFault[] {
  return records.filter((r) => r.injectedAt <= t && (r.recoveredAt === null || t < r.recoveredAt))
}

export function generateTrace(contracts: Contract[], faults: FaultRecord[], upTo: number): TraceRecord[] {
  const specs = contracts.flatMap((c) => c.signals).filter((s) => SIGNAL_RUNTIME[s.id])
  const rand = rng(7)
  const out: TraceRecord[] = []
  let n = 0
  for (let t = 0; t <= upTo; t += 250) {
    const active = activeAt(faults, t)
    const count = 2 + Math.floor(rand() * 2)
    for (let i = 0; i < count; i++) {
      const spec = specs[Math.floor(rand() * specs.length)]
      const at = t + Math.floor(rand() * 240)
      if (at > upTo) continue
      const nodeId = SIGNAL_RUNTIME[spec.id].node
      const node = NODE_BY_ID[nodeId]
      const s = sampleSignal(spec, at, active, true)
      if (s.quality === 'stale') continue
      const severity: Severity = s.quality === 'invalid' || s.outOfRange ? 'error' : s.quality === 'degraded' ? 'warn' : 'info'
      out.push({
        id: `tr-${n++}`,
        t: at,
        node: nodeId,
        zone: node.zone ?? 'system',
        bus: node.bus,
        frameId: `0x${(0x100 + specs.indexOf(spec) * 0x21).toString(16).toUpperCase()}`,
        signal: spec.name,
        value: s.quality === 'invalid' ? 'CRC_MISMATCH' : fmtValue(s.value, spec),
        unit: s.quality === 'invalid' ? '' : spec.unit,
        severity,
        kind: 'frame',
      })
    }
    if (t % 1000 === 0) {
      for (const f of active) {
        const def = FAULT_BY_ID[f.faultId]
        const nodeId = def.kind === 'link-cut' ? `zc-${def.zone}` : def.target
        const node = NODE_BY_ID[nodeId]
        out.push({
          id: `tr-${n++}`,
          t,
          node: nodeId,
          zone: node?.zone ?? 'system',
          bus: 'DIAG',
          frameId: 'DTC',
          signal: `diag.${def.kind.replace('-', '_')}`,
          value: def.detection,
          unit: '',
          severity: def.severity,
          kind: 'diag',
        })
      }
    }
  }
  return out.sort((a, b) => a.t - b.t)
}

export interface TraceQuery {
  text: string[]
  node?: string
  sev?: string
  bus?: string
  sig?: string
  zone?: string
  tMin?: number
  tMax?: number
}

export function parseQuery(q: string): TraceQuery {
  const out: TraceQuery = { text: [] }
  for (const raw of q.trim().split(/\s+/).filter(Boolean)) {
    const tok = raw.toLowerCase()
    const m = tok.match(/^(node|sev|bus|sig|zone):(.+)$/)
    const tm = tok.match(/^t([<>])(\d+(?:\.\d+)?)$/)
    if (m) out[m[1] as 'node' | 'sev' | 'bus' | 'sig' | 'zone'] = m[2]
    else if (tm) {
      if (tm[1] === '>') out.tMin = Number(tm[2]) * 1000
      else out.tMax = Number(tm[2]) * 1000
    } else out.text.push(tok)
  }
  return out
}

export function matchRecord(r: TraceRecord, q: TraceQuery) {
  const node = NODE_BY_ID[r.node]
  if (q.node && !r.node.includes(q.node) && !node?.short.toLowerCase().includes(q.node)) return false
  if (q.sev && r.severity !== q.sev) return false
  if (q.bus && !r.bus.toLowerCase().replace(/\s/g, '').includes(q.bus)) return false
  if (q.sig && !r.signal.includes(q.sig)) return false
  if (q.zone && r.zone !== q.zone) return false
  if (q.tMin !== undefined && r.t < q.tMin) return false
  if (q.tMax !== undefined && r.t > q.tMax) return false
  if (q.text.length) {
    const hay = `${r.signal} ${r.value} ${r.frameId} ${node?.label ?? ''} ${node?.short ?? ''}`.toLowerCase()
    return q.text.every((w) => hay.includes(w))
  }
  return true
}
