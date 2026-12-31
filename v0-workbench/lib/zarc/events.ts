import type { SimEvent } from './types'

export const DURATION_MS = 120_000

export const SCENARIO = {
  id: 'scn-urban-07',
  name: 'Urban drive cycle · 120 s',
  description: 'Synthetic mixed urban profile: launch, cruise, regen braking, lighting changes.',
}

type Scripted = Omit<SimEvent, 'id' | 'source'>

export const LIVE_SCRIPT: Scripted[] = [
  { t: 0, lane: 'system', severity: 'info', title: 'Session started', detail: 'Synthetic generator seeded · scenario scn-urban-07' },
  { t: 1800, lane: 'system', node: 'hpc', severity: 'ok', title: 'Backbone link training complete', detail: '4/4 backbone links up · ring in standby' },
  { t: 4200, lane: 'rr', node: 'chg', severity: 'info', title: 'Charge inlet locked', detail: 'charge.port_state = LOCKED' },
  { t: 15000, lane: 'rl', node: 'door-rl', severity: 'info', title: 'Door RL latch locked', detail: 'door.rl_latch UNLOCKED → LOCKED' },
  { t: 22000, lane: 'fr', node: 'esc', severity: 'info', title: 'Launch phase complete', detail: 'vehicle.speed crossed 80 km/h' },
  { t: 30000, lane: 'fl', node: 'lamp-hl', severity: 'info', title: 'Headlamps LOW → HIGH', detail: 'Ambient light below threshold (synthetic)' },
  { t: 41000, lane: 'fl', node: 'radar-f', severity: 'info', title: 'In-path target acquired', detail: 'radar.target_range ≈ 47 m' },
  { t: 56000, lane: 'fr', node: 'esc', severity: 'info', title: 'Regenerative braking event', detail: 'brake.pressure blended with rear torque' },
  { t: 75000, lane: 'fl', node: 'lamp-hl', severity: 'info', title: 'Headlamps HIGH → LOW', detail: 'Oncoming traffic detected (synthetic)' },
  { t: 90000, lane: 'system', node: 'hpc', severity: 'info', title: 'Drive cycle phase 3', detail: 'Steady cruise segment' },
  { t: 119900, lane: 'system', severity: 'ok', title: 'Scenario complete', detail: 'End of 120 s synthetic profile' },
]

export const REPLAY_FILE = {
  name: 'zx7-urban-2026-12-14T0942.zrec',
  recordedOn: '2026-12-14 09:42 (synthetic)',
  frames: 48213,
  note: 'Pre-generated demo recording. No hardware was involved.',
}

export const REPLAY_FAULTS = [
  { uid: 'rf-1', faultId: 'f-link-fl', injectedAt: 24_000, recoveredAt: 38_000 },
  { uid: 'rf-2', faultId: 'f-radar-off', injectedAt: 52_000, recoveredAt: 71_400 },
  { uid: 'rf-3', faultId: 'f-crc-bms', injectedAt: 88_000, recoveredAt: 96_500 },
]

export const REPLAY_EVENTS: SimEvent[] = ([
  ...LIVE_SCRIPT,
  { t: 24000, lane: 'fl', node: 'zc-fl', severity: 'error', title: 'Backbone link down: HPC ↔ ZC-FL', detail: 'PHY link-down on port 2' },
  { t: 24120, lane: 'fl', node: 'zc-fl', severity: 'warn', title: 'Detected: keep-alive timeout', detail: 'HPC lost 3 consecutive heartbeats from ZC-FL' },
  { t: 24420, lane: 'fl', node: 'zc-fl', severity: 'ok', title: 'Rerouted via ZC-FR ring', detail: 'Recovery 420 ms · +0.6 ms path latency' },
  { t: 38000, lane: 'fl', node: 'zc-fl', severity: 'ok', title: 'Backbone restored: HPC ↔ ZC-FL', detail: 'Ring returned to standby' },
  { t: 52000, lane: 'fl', node: 'radar-f', severity: 'error', title: 'Front radar offline', detail: 'Supply removed at ZC-FL output 7' },
  { t: 52100, lane: 'fl', node: 'radar-f', severity: 'warn', title: 'Detected: radar.target_range stale', detail: 'Age > 2× period (100 ms)' },
  { t: 71400, lane: 'fl', node: 'radar-f', severity: 'ok', title: 'Front radar recovered', detail: 'Service re-offered after 19.4 s' },
  { t: 88000, lane: 'rl', node: 'bms', severity: 'error', title: 'E2E CRC failures on BMS frames', detail: '≈30% of frames rejected' },
  { t: 88060, lane: 'rl', node: 'bms', severity: 'warn', title: 'Detected: E2E profile check', detail: 'Consumer HPC flagged invalid samples' },
  { t: 96500, lane: 'rl', node: 'bms', severity: 'ok', title: 'BMS frames valid again', detail: 'Corruption cleared after 8.5 s' },
] satisfies Omit<SimEvent, 'id' | 'source'>[] as Omit<SimEvent, 'id' | 'source'>[])
  .sort((a, b) => a.t - b.t)
  .map((e, i) => ({ ...e, id: `rev-${i}`, source: 'replay' as const }))
