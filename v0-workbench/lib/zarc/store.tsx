'use client'

import { createContext, useContext, useEffect, useMemo, useReducer, type Dispatch, type ReactNode } from 'react'
import { INITIAL_CONTRACTS } from './contracts'
import { DURATION_MS, LIVE_SCRIPT, REPLAY_EVENTS, REPLAY_FAULTS } from './events'
import { FAULT_BY_ID } from './faults'
import { checkCompatibility, digest, runRegression, type Campaign, type CompatResult } from './model/compat'
import { COMPONENT_BY_ID, DEFAULT_INSTALLED, RUNTIMES, SLOT_BY_ID } from './model/genesis'
import type { ActiveFault, Contract, FaultRecord, Perspective, Project, RunState, Selection, SessionMode, SimEvent, View } from './types'

export type Installed = Record<string, string>
export type RuntimeState = 'running' | 'stopped' | 'starting'
export interface HistoryEntry {
  label: string
  installed: Installed
}
export interface Snapshot {
  id: string
  name: string
  at: number
  installed: Installed
}
export interface RuntimeLog {
  id: number
  at: number
  instance: string
  level: 'info' | 'warn' | 'error'
  msg: string
}
export interface Activity {
  id: number
  at: number
  text: string
  tone: 'info' | 'ok' | 'warn' | 'error'
}

export interface Prefs {
  highContrast: boolean
  reducedMotion: boolean
  fallback2d: boolean
  perspective: boolean
  leftOpen: boolean
  rightOpen: boolean
  timelineOpen: boolean
}

export interface StudioState {
  projects: Project[]
  projectId: string
  view: View
  mode: SessionMode
  run: RunState
  t: number
  processedUpTo: number
  speed: number
  selection: Selection
  inspectorTab: 'inspect' | 'faults'
  events: SimEvent[]
  pending: SimEvent[]
  faultLog: FaultRecord[]
  contracts: Contract[]
  prefs: Prefs
  seq: number
  toast: { id: number; text: string } | null
  installed: Installed
  past: HistoryEntry[]
  future: HistoryEntry[]
  snapshots: Snapshot[]
  perspective: Perspective
  runtime: Record<string, RuntimeState>
  runtimeLog: RuntimeLog[]
  campaigns: Campaign[]
  lastCheck: CompatResult | null
  compare: string[]
  catalogSlot: string
  demo: { active: boolean; step: number; attemptedIncompatible: boolean; exported: boolean }
  activity: Activity[]
  paletteOpen: boolean
  hydrated: boolean
}

const DEMO_PROJECTS: Project[] = [
  { id: 'p-genesis', name: 'Genesis SDV Reference', platform: 'BEV · 5-zone + HPC', backbone: '1000BASE-T1 ring', createdAt: '2026-12-01', demo: true },
  { id: 'p-zx7', name: 'ZX-7 Zonal Reference', platform: 'Sedan · 4-zone', backbone: '1000BASE-T1 ring', createdAt: '2026-11-02', demo: true },
  { id: 'p-hauler', name: 'Hauler LCV Concept', platform: 'Light commercial · 4-zone', backbone: '1000BASE-T1 ring', createdAt: '2026-09-18', demo: true },
]

const initialState: StudioState = {
  projects: DEMO_PROJECTS,
  projectId: 'p-genesis',
  view: 'vehicle',
  mode: 'live',
  run: 'stopped',
  t: 0,
  processedUpTo: -1,
  speed: 1,
  selection: null,
  inspectorTab: 'inspect',
  events: [],
  pending: [],
  faultLog: [],
  contracts: INITIAL_CONTRACTS,
  prefs: {
    highContrast: false,
    reducedMotion: false,
    fallback2d: false,
    perspective: true,
    leftOpen: true,
    rightOpen: true,
    timelineOpen: true,
  },
  seq: 0,
  toast: null,
  installed: DEFAULT_INSTALLED,
  past: [],
  future: [],
  snapshots: [],
  perspective: 'engineer',
  runtime: Object.fromEntries(RUNTIMES.map((r) => [r.id, 'running' as RuntimeState])),
  runtimeLog: [],
  campaigns: [],
  lastCheck: null,
  compare: ['cmp-aster-esc9', 'cmp-delta-dk3'],
  catalogSlot: 'esc',
  demo: { active: false, step: 0, attemptedIncompatible: false, exported: false },
  activity: [],
  paletteOpen: false,
  hydrated: false,
}

export type Action =
  | { type: 'view'; view: View }
  | { type: 'select'; selection: Selection; view?: View }
  | { type: 'inspectorTab'; tab: 'inspect' | 'faults' }
  | { type: 'mode'; mode: SessionMode }
  | { type: 'start' }
  | { type: 'pause' }
  | { type: 'stop' }
  | { type: 'step'; ms?: number }
  | { type: 'tick'; dt: number }
  | { type: 'seek'; t: number }
  | { type: 'speed'; speed: number }
  | { type: 'inject'; faultId: string }
  | { type: 'recover'; uid: string }
  | { type: 'recoverAll' }
  | { type: 'saveContract'; contract: Contract }
  | { type: 'createProject'; project: Omit<Project, 'id' | 'createdAt' | 'demo'> }
  | { type: 'openProject'; id: string }
  | { type: 'pref'; key: keyof Prefs; value: boolean }
  | { type: 'toast'; text: string }
  | { type: 'dismissToast' }
  | { type: 'hydrate'; data: Partial<Pick<StudioState, 'installed' | 'snapshots' | 'campaigns' | 'perspective' | 'prefs'>> }
  | { type: 'checkCompat'; slotId: string; componentId: string }
  | { type: 'install'; slotId: string; componentId: string }
  | { type: 'restoreDefaults' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'snapshot'; name: string }
  | { type: 'restoreSnapshot'; id: string }
  | { type: 'deleteSnapshot'; id: string }
  | { type: 'runtime'; id: string; op: 'start' | 'stop' | 'restart' | 'ready' }
  | { type: 'runCampaign'; label?: string }
  | { type: 'compare'; ids: string[] }
  | { type: 'catalogSlot'; slotId: string }
  | { type: 'perspective'; perspective: Perspective }
  | { type: 'demo'; op: 'start' | 'exit' | 'next' | 'prev' | 'goto'; step?: number }
  | { type: 'demoExported' }
  | { type: 'palette'; open: boolean }

function resetSession(s: StudioState): StudioState {
  return { ...s, run: 'stopped', t: 0, processedUpTo: -1, events: [], pending: [], faultLog: [] }
}

function advance(s: StudioState, dt: number): StudioState {
  const t = Math.min(DURATION_MS, s.t + dt)
  if (s.mode === 'replay') {
    return { ...s, t, run: t >= DURATION_MS ? 'paused' : s.run }
  }
  const from = s.processedUpTo
  let seq = s.seq
  const scripted = LIVE_SCRIPT.filter((e) => e.t > from && e.t <= t).map((e) => ({ ...e, id: `ev-${seq++}`, source: 'scripted' as const }))
  const due = s.pending.filter((e) => e.t <= t)
  const pending = s.pending.filter((e) => e.t > t)
  const events = due.length || scripted.length ? [...s.events, ...scripted, ...due].sort((a, b) => a.t - b.t) : s.events
  return { ...s, t, processedUpTo: t, events, pending, seq, run: t >= DURATION_MS ? 'paused' : s.run }
}

function log(s: StudioState, text: string, tone: Activity['tone'] = 'info'): StudioState {
  return { ...s, activity: [{ id: s.seq, at: Date.now(), text, tone }, ...s.activity].slice(0, 60), seq: s.seq + 1 }
}

function rlog(s: StudioState, instance: string, level: RuntimeLog['level'], msg: string): StudioState {
  return { ...s, runtimeLog: [...s.runtimeLog, { id: s.seq, at: s.t, instance, level, msg }].slice(-200), seq: s.seq + 1 }
}

function commit(s: StudioState, label: string, installed: Installed): StudioState {
  return { ...s, past: [...s.past, { label, installed: s.installed }].slice(-50), future: [], installed }
}

function reducer(s: StudioState, a: Action): StudioState {
  switch (a.type) {
    case 'hydrate':
      return { ...s, ...a.data, prefs: { ...s.prefs, ...(a.data.prefs ?? {}) }, hydrated: true }
    case 'checkCompat': {
      const lastCheck = checkCompatibility(a.slotId, a.componentId, s.contracts)
      const attemptedIncompatible = s.demo.attemptedIncompatible || !lastCheck.ok
      return { ...s, lastCheck, demo: { ...s.demo, attemptedIncompatible } }
    }
    case 'install': {
      const slot = SLOT_BY_ID[a.slotId]
      const cmp = COMPONENT_BY_ID[a.componentId]
      if (!slot || !cmp) return s
      if (s.installed[a.slotId] === a.componentId) return { ...s, toast: { id: s.seq, text: `${cmp.model} is already installed in ${slot.label}` }, seq: s.seq + 1 }
      const check = checkCompatibility(a.slotId, a.componentId, s.contracts)
      if (!check.ok) {
        const n = check.findings.filter((f) => f.level === 'fail').length
        const next = { ...s, lastCheck: check, demo: { ...s.demo, attemptedIncompatible: true }, toast: { id: s.seq, text: `Replacement refused · ${n} blocking finding${n === 1 ? '' : 's'}` }, seq: s.seq + 1 }
        return log(next, `Refused ${cmp.model} for ${slot.label}: ${check.findings.find((f) => f.level === 'fail')?.title}`, 'error')
      }
      const prev = COMPONENT_BY_ID[s.installed[a.slotId]]
      let next = commit(s, `Replace ${slot.short}: ${prev?.model ?? '—'} → ${cmp.model}`, { ...s.installed, [a.slotId]: a.componentId })
      next = { ...next, lastCheck: check, toast: { id: next.seq, text: `${slot.label}: ${prev?.model} replaced by ${cmp.model}` }, seq: next.seq + 1 }
      next = rlog(next, `rt-${a.slotId}`, 'info', `Redeployed ${cmp.model} fw ${cmp.firmware}; services re-registered`)
      return log(next, `Installed ${cmp.name} in ${slot.label}`, 'ok')
    }
    case 'restoreDefaults': {
      if (digest(s.installed) === digest(DEFAULT_INSTALLED)) return s
      const next = commit(s, 'Restore reference configuration', DEFAULT_INSTALLED)
      return log({ ...next, toast: { id: next.seq, text: 'Reference Genesis configuration restored' }, seq: next.seq + 1 }, 'Restored reference configuration', 'ok')
    }
    case 'undo': {
      const last = s.past[s.past.length - 1]
      if (!last) return s
      return log({ ...s, installed: last.installed, past: s.past.slice(0, -1), future: [{ label: last.label, installed: s.installed }, ...s.future], toast: { id: s.seq, text: `Undo: ${last.label}` }, seq: s.seq + 1 }, `Undo · ${last.label}`)
    }
    case 'redo': {
      const nx = s.future[0]
      if (!nx) return s
      return log({ ...s, installed: nx.installed, future: s.future.slice(1), past: [...s.past, { label: nx.label, installed: s.installed }], toast: { id: s.seq, text: `Redo: ${nx.label}` }, seq: s.seq + 1 }, `Redo · ${nx.label}`)
    }
    case 'snapshot': {
      const snap: Snapshot = { id: `snap-${s.seq}`, name: a.name, at: Date.now(), installed: s.installed }
      return log({ ...s, snapshots: [snap, ...s.snapshots], toast: { id: s.seq, text: `Snapshot “${a.name}” saved` }, seq: s.seq + 1 }, `Snapshot saved · ${a.name}`, 'ok')
    }
    case 'restoreSnapshot': {
      const snap = s.snapshots.find((x) => x.id === a.id)
      if (!snap) return s
      return log(commit(s, `Restore snapshot ${snap.name}`, snap.installed), `Restored snapshot · ${snap.name}`)
    }
    case 'deleteSnapshot':
      return { ...s, snapshots: s.snapshots.filter((x) => x.id !== a.id) }
    case 'runtime': {
      const cur = s.runtime[a.id]
      if (!cur) return s
      if (a.op === 'ready') return cur === 'starting' ? rlog({ ...s, runtime: { ...s.runtime, [a.id]: 'running' } }, a.id, 'info', 'Instance ready · services registered') : s
      if (a.op === 'stop') {
        if (cur === 'stopped') return s
        return log(rlog({ ...s, runtime: { ...s.runtime, [a.id]: 'stopped' } }, a.id, 'warn', 'Instance stopped by operator · subscribers will see stale data'), `Stopped ${a.id}`, 'warn')
      }
      return log(rlog({ ...s, runtime: { ...s.runtime, [a.id]: 'starting' } }, a.id, 'info', a.op === 'restart' ? 'Restart requested' : 'Start requested'), `${a.op === 'restart' ? 'Restarted' : 'Started'} ${a.id}`)
    }
    case 'runCampaign': {
      const results = runRegression(s.installed, s.contracts)
      const changed = Object.keys(s.installed).filter((k) => s.installed[k] !== DEFAULT_INSTALLED[k])
      const label = a.label ?? (changed.length ? `Variant · ${changed.map((k) => `${SLOT_BY_ID[k].short}=${COMPONENT_BY_ID[s.installed[k]].model}`).join(', ')}` : 'Reference configuration')
      const c: Campaign = { id: `CMP-${String(s.campaigns.length + 1).padStart(3, '0')}`, label, at: Date.now(), digest: digest({ installed: s.installed, contracts: s.contracts.map((x) => [x.name, x.version]) }), installed: s.installed, results }
      const failed = results.filter((r) => !r.pass).length
      return log({ ...s, campaigns: [c, ...s.campaigns].slice(0, 20), toast: { id: s.seq, text: `${c.id} complete · ${results.length - failed}/${results.length} passed` }, seq: s.seq + 1 }, `${c.id} · ${label} · ${failed ? `${failed} failed` : 'all passed'}`, failed ? 'warn' : 'ok')
    }
    case 'compare':
      return { ...s, compare: a.ids.slice(0, 4) }
    case 'catalogSlot':
      return { ...s, catalogSlot: a.slotId, lastCheck: null }
    case 'perspective':
      return log({ ...s, perspective: a.perspective }, `Perspective set to ${a.perspective}`)
    case 'demo': {
      if (a.op === 'start') return { ...s, demo: { active: true, step: 0, attemptedIncompatible: false, exported: false }, view: 'vehicle', selection: null }
      if (a.op === 'exit') return { ...s, demo: { ...s.demo, active: false } }
      const step = a.op === 'next' ? s.demo.step + 1 : a.op === 'prev' ? s.demo.step - 1 : (a.step ?? 0)
      return { ...s, demo: { ...s.demo, active: true, step: Math.max(0, step) } }
    }
    case 'demoExported':
      return { ...s, demo: { ...s.demo, exported: true } }
    case 'palette':
      return { ...s, paletteOpen: a.open }
    case 'view':
      return { ...s, view: a.view }
    case 'select':
      return { ...s, selection: a.selection, view: a.view ?? s.view, inspectorTab: 'inspect', prefs: a.selection ? { ...s.prefs, rightOpen: true } : s.prefs }
    case 'inspectorTab':
      return { ...s, inspectorTab: a.tab, prefs: { ...s.prefs, rightOpen: true } }
    case 'mode':
      if (a.mode === s.mode) return s
      return { ...resetSession(s), mode: a.mode, toast: { id: s.seq, text: a.mode === 'replay' ? 'Offline replay loaded · demo recording' : 'Live synthetic simulation ready' }, seq: s.seq + 1 }
    case 'start': {
      const base = s.t >= DURATION_MS ? resetSession(s) : s
      const started = { ...base, run: 'running' as const }
      return base.processedUpTo < 0 && base.mode === 'live' ? advance(started, 0) : started
    }
    case 'pause':
      return s.run === 'running' ? { ...s, run: 'paused' } : s
    case 'stop':
      return resetSession(s)
    case 'step': {
      if (s.run === 'running') return s
      const base = { ...s, run: 'paused' as const }
      return advance(base, a.ms ?? 100)
    }
    case 'tick':
      return s.run === 'running' ? advance(s, a.dt) : s
    case 'seek':
      if (s.mode !== 'replay') return s
      return { ...s, t: Math.max(0, Math.min(DURATION_MS, a.t)), run: s.run === 'stopped' ? 'paused' : s.run }
    case 'speed':
      return { ...s, speed: a.speed }
    case 'inject': {
      if (s.mode !== 'live' || s.run === 'stopped') return s
      const def = FAULT_BY_ID[a.faultId]
      if (!def || s.faultLog.some((f) => f.faultId === a.faultId && f.recoveredAt === null)) return s
      let seq = s.seq
      const uid = `fx-${seq++}`
      const node = def.kind === 'link-cut' ? `zc-${def.zone}` : def.target
      const injected: SimEvent = { id: `ev-${seq++}`, t: s.t, lane: def.zone, node, severity: def.severity, title: `Injected: ${def.name}`, detail: `${def.targetLabel} · ${def.description}`, source: 'fault', faultUid: uid }
      const pending: SimEvent[] = [
        { id: `ev-${seq++}`, t: s.t + def.detectMs, lane: def.zone, node, severity: 'warn', title: `Detected: ${def.name}`, detail: `${def.detection} · ${def.detectMs} ms after injection`, source: 'fault', faultUid: uid },
      ]
      if (def.autoRecoverMs) {
        pending.push({ id: `ev-${seq++}`, t: s.t + def.autoRecoverMs, lane: def.zone, node, severity: 'ok', title: 'Automatic recovery: rerouted', detail: `${def.recovery} · ${def.autoRecoverMs} ms · +${def.latencyPenaltyMs} ms path latency`, source: 'recovery', faultUid: uid })
      }
      return {
        ...s,
        seq,
        events: [...s.events, injected],
        pending: [...s.pending, ...pending],
        faultLog: [...s.faultLog, { uid, faultId: def.id, injectedAt: s.t, recoveredAt: null }],
        toast: { id: seq, text: `Fault injected: ${def.name} (${def.targetLabel})` },
      }
    }
    case 'recover':
    case 'recoverAll': {
      const targets = s.faultLog.filter((f) => f.recoveredAt === null && (a.type === 'recoverAll' || f.uid === a.uid))
      if (!targets.length) return s
      let seq = s.seq
      const uids = new Set(targets.map((f) => f.uid))
      const recEvents: SimEvent[] = targets.map((f) => {
        const def = FAULT_BY_ID[f.faultId]
        return {
          id: `ev-${seq++}`,
          t: s.t,
          lane: def.zone,
          node: def.kind === 'link-cut' ? `zc-${def.zone}` : def.target,
          severity: 'ok',
          title: `Recovered: ${def.name}`,
          detail: `${def.targetLabel} restored after ${((s.t - f.injectedAt) / 1000).toFixed(2)} s`,
          source: 'recovery',
          faultUid: f.uid,
        }
      })
      return {
        ...s,
        seq,
        events: [...s.events, ...recEvents],
        pending: s.pending.filter((e) => !e.faultUid || !uids.has(e.faultUid)),
        faultLog: s.faultLog.map((f) => (uids.has(f.uid) ? { ...f, recoveredAt: s.t } : f)),
        toast: { id: seq, text: targets.length > 1 ? `Recovered ${targets.length} faults` : `Recovered: ${FAULT_BY_ID[targets[0].faultId].name}` },
      }
    }
    case 'saveContract':
      return {
        ...s,
        contracts: s.contracts.map((c) => (c.id === a.contract.id ? a.contract : c)),
        toast: { id: s.seq, text: `${a.contract.name} saved to session (prototype, not persisted)` },
        seq: s.seq + 1,
      }
    case 'createProject': {
      const id = `p-${s.seq}`
      const project: Project = { ...a.project, id, createdAt: '2026-12-29', demo: false }
      return {
        ...resetSession(s),
        projects: [project, ...s.projects],
        projectId: id,
        contracts: INITIAL_CONTRACTS,
        mode: 'live',
        view: 'vehicle',
        selection: null,
        seq: s.seq + 1,
        toast: { id: s.seq, text: `Project “${project.name}” created from template` },
      }
    }
    case 'openProject':
      return { ...resetSession(s), projectId: a.id, view: 'vehicle', selection: null, contracts: INITIAL_CONTRACTS }
    case 'pref':
      return { ...s, prefs: { ...s.prefs, [a.key]: a.value } }
    case 'toast':
      return { ...s, toast: { id: s.seq, text: a.text }, seq: s.seq + 1 }
    case 'dismissToast':
      return { ...s, toast: null }
  }
}

const STORAGE_KEY = 'zarc-studio.workspace.v2'

const Ctx = createContext<{ state: StudioState; dispatch: Dispatch<Action> } | null>(null)

export function StudioProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState)

  useEffect(() => {
    if (state.run !== 'running') return
    const id = window.setInterval(() => dispatch({ type: 'tick', dt: 100 * state.speed }), 100)
    return () => window.clearInterval(id)
  }, [state.run, state.speed])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (mq.matches) dispatch({ type: 'pref', key: 'reducedMotion', value: true })
    const hc = window.matchMedia('(prefers-contrast: more)')
    if (hc.matches) dispatch({ type: 'pref', key: 'highContrast', value: true })
    if (window.innerWidth < 1024) {
      dispatch({ type: 'pref', key: 'leftOpen', value: false })
      dispatch({ type: 'pref', key: 'rightOpen', value: false })
    }
    if (window.innerWidth < 768) dispatch({ type: 'pref', key: 'fallback2d', value: true })
  }, [])

  useEffect(() => {
    const el = document.documentElement
    el.dataset.contrast = state.prefs.highContrast ? 'high' : 'normal'
    el.dataset.motion = state.prefs.reducedMotion ? 'reduced' : 'full'
  }, [state.prefs.highContrast, state.prefs.reducedMotion])

  useEffect(() => {
    if (!state.toast) return
    const id = window.setTimeout(() => dispatch({ type: 'dismissToast' }), 3600)
    return () => window.clearTimeout(id)
  }, [state.toast])

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      dispatch({ type: 'hydrate', data: raw ? JSON.parse(raw) : {} })
    } catch {
      dispatch({ type: 'hydrate', data: {} })
    }
  }, [])

  useEffect(() => {
    if (!state.hydrated) return
    const { installed, snapshots, campaigns, perspective, prefs } = state
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ installed, snapshots, campaigns, perspective, prefs }))
    } catch {}
  }, [state.hydrated, state.installed, state.snapshots, state.campaigns, state.perspective, state.prefs])

  const starting = Object.entries(state.runtime).filter(([, v]) => v === 'starting').map(([k]) => k).join(',')
  useEffect(() => {
    if (!starting) return
    const id = window.setTimeout(() => starting.split(',').forEach((rt) => dispatch({ type: 'runtime', id: rt, op: 'ready' })), 900)
    return () => window.clearTimeout(id)
  }, [starting])

  const value = useMemo(() => ({ state, dispatch }), [state])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStudio() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStudio must be used inside StudioProvider')
  return v
}

export function useSession() {
  const { state } = useStudio()
  return useMemo(() => {
    const { mode, t, run } = state
    const log: FaultRecord[] = mode === 'replay' ? REPLAY_FAULTS : state.faultLog
    const active: ActiveFault[] = log.filter((f) => f.injectedAt <= t && (f.recoveredAt === null || t < f.recoveredAt))
    const events = mode === 'replay' ? REPLAY_EVENTS : state.events
    const hasData = mode === 'replay' ? true : run !== 'stopped'
    const project = state.projects.find((p) => p.id === state.projectId) ?? state.projects[0]
    return { mode, t, run, log, active, events, hasData, project }
  }, [state])
}
