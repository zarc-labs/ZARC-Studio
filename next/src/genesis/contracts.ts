// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import type { Contract, SignalSpec, SignalType } from './types'

function spec(s: Partial<SignalSpec> & Pick<SignalSpec, 'id' | 'name' | 'type'>): SignalSpec {
  return {
    unit: '',
    min: 0,
    max: 1,
    periodMs: 100,
    latencyBudgetMs: 10,
    asil: 'QM',
    enumValues: [],
    description: '',
    ...s,
  }
}

export const INITIAL_CONTRACTS: Contract[] = [
  {
    id: 'ct-chassis',
    name: 'ChassisDynamics',
    version: '2.3.0',
    provider: 'esc',
    consumers: ['hpc', 'zc-fl', 'brk-fl'],
    transport: 'SOME/IP',
    signals: [
      spec({ id: 'sig-speed', name: 'vehicle.speed', type: 'float32', unit: 'km/h', min: 0, max: 250, periodMs: 10, latencyBudgetMs: 5, asil: 'D', description: 'Fused longitudinal vehicle speed' }),
      spec({ id: 'sig-brake-p', name: 'brake.pressure', type: 'float32', unit: 'bar', min: 0, max: 200, periodMs: 10, latencyBudgetMs: 5, asil: 'D', description: 'Master cylinder pressure demand' }),
      spec({ id: 'sig-pad-t', name: 'brake.pad_temp_fl', type: 'int16', unit: '�C', min: -40, max: 800, periodMs: 100, latencyBudgetMs: 50, asil: 'B', description: 'Front-left pad temperature estimate' }),
    ],
  },
  {
    id: 'ct-perception',
    name: 'FrontPerception',
    version: '1.8.2',
    provider: 'hpc',
    consumers: ['hpc'],
    transport: 'SOME/IP',
    signals: [
      spec({ id: 'sig-rdr-range', name: 'radar.target_range', type: 'float32', unit: 'm', min: 0, max: 250, periodMs: 50, latencyBudgetMs: 20, asil: 'B', description: 'Closest in-path target distance' }),
      spec({ id: 'sig-rdr-count', name: 'radar.target_count', type: 'uint8', unit: 'count', min: 0, max: 64, periodMs: 50, latencyBudgetMs: 20, asil: 'QM', description: 'Tracked object count' }),
      spec({ id: 'sig-cam-fps', name: 'camera.frame_rate', type: 'float32', unit: 'Hz', min: 0, max: 60, periodMs: 100, latencyBudgetMs: 40, asil: 'QM', description: 'Delivered frame rate' }),
      spec({ id: 'sig-cam-lane', name: 'camera.lane_offset', type: 'float32', unit: 'm', min: -2, max: 2, periodMs: 33, latencyBudgetMs: 15, asil: 'B', description: 'Lateral offset from lane centre' }),
    ],
  },
  {
    id: 'ct-energy',
    name: 'EnergyStorage',
    version: '3.0.1',
    provider: 'bms',
    consumers: ['hpc', 'inv-r', 'chg'],
    transport: 'CAN-FD',
    signals: [
      spec({ id: 'sig-soc', name: 'battery.soc', type: 'float32', unit: '%', min: 0, max: 100, periodMs: 1000, latencyBudgetMs: 200, asil: 'QM', description: 'State of charge' }),
      spec({ id: 'sig-cell-t', name: 'battery.cell_temp_max', type: 'float32', unit: '�C', min: -40, max: 80, periodMs: 100, latencyBudgetMs: 20, asil: 'C', description: 'Hottest cell temperature' }),
      spec({ id: 'sig-pack-v', name: 'battery.pack_voltage', type: 'float32', unit: 'V', min: 0, max: 900, periodMs: 10, latencyBudgetMs: 5, asil: 'C', description: 'HV pack terminal voltage' }),
      spec({ id: 'sig-chg-i', name: 'charge.port_current', type: 'float32', unit: 'A', min: 0, max: 250, periodMs: 100, latencyBudgetMs: 30, asil: 'B', description: 'Inlet current (0 while driving)' }),
    ],
  },
  {
    id: 'ct-propulsion',
    name: 'RearPropulsion',
    version: '1.2.0',
    provider: 'inv-r',
    consumers: ['hpc', 'esc'],
    transport: 'CAN-FD',
    signals: [
      spec({ id: 'sig-torque', name: 'drive.rear_torque', type: 'float32', unit: 'N�m', min: -400, max: 400, periodMs: 10, latencyBudgetMs: 5, asil: 'D', description: 'Delivered axle torque' }),
      spec({ id: 'sig-motor-t', name: 'drive.rear_motor_temp', type: 'float32', unit: '�C', min: -40, max: 180, periodMs: 100, latencyBudgetMs: 50, asil: 'QM', description: 'Stator winding temperature' }),
    ],
  },
  {
    id: 'ct-body',
    name: 'BodyAndLighting',
    version: '0.9.4',
    provider: 'hpc',
    consumers: ['lamp-hl', 'lamp-hr', 'door-rl', 'chg'],
    transport: '10BASE-T1S',
    signals: [
      spec({ id: 'sig-hl-l', name: 'lamp.head_left', type: 'enum', unit: '', periodMs: 200, latencyBudgetMs: 50, enumValues: ['OFF', 'LOW', 'HIGH'], description: 'Left headlamp mode' }),
      spec({ id: 'sig-hl-r', name: 'lamp.head_right', type: 'enum', unit: '', periodMs: 200, latencyBudgetMs: 50, enumValues: ['OFF', 'LOW', 'HIGH'], description: 'Right headlamp mode' }),
      spec({ id: 'sig-door', name: 'door.rl_latch', type: 'enum', unit: '', periodMs: 500, latencyBudgetMs: 100, asil: 'A', enumValues: ['LOCKED', 'UNLOCKED', 'OPEN'], description: 'Rear-left latch state' }),
      spec({ id: 'sig-chg-st', name: 'charge.port_state', type: 'enum', unit: '', periodMs: 500, latencyBudgetMs: 100, enumValues: ['LOCKED', 'UNLOCKED', 'PLUGGED'], description: 'Inlet lock state' }),
    ],
  },
]

export const TYPE_RANGE: Partial<Record<SignalType, [number, number]>> = {
  uint8: [0, 255],
  uint16: [0, 65535],
  int16: [-32768, 32767],
  float32: [-3.4e38, 3.4e38],
}

export const isNumericType = (t: SignalType) => t !== 'bool' && t !== 'enum'

const NAME_RE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/

export type SpecErrors = Partial<Record<keyof SignalSpec, string>>

export function validateSpec(s: SignalSpec, siblings: SignalSpec[]): SpecErrors {
  const e: SpecErrors = {}
  const name = s.name.trim()
  if (!name) e.name = 'Name is required.'
  else if (name.length > 48) e.name = 'Use 48 characters or fewer.'
  else if (!NAME_RE.test(name)) e.name = 'Use lowercase dotted form, e.g. battery.cell_temp_max.'
  else if (siblings.some((o) => o.id !== s.id && o.name.trim() === name)) e.name = 'Another signal in this contract already uses this name.'

  if (isNumericType(s.type)) {
    if (!s.unit.trim()) e.unit = 'Numeric signals need a unit (SI preferred).'
    else if (s.unit.length > 12) e.unit = 'Use 12 characters or fewer.'
    if (!Number.isFinite(s.min)) e.min = 'Enter a number.'
    if (!Number.isFinite(s.max)) e.max = 'Enter a number.'
    if (Number.isFinite(s.min) && Number.isFinite(s.max) && s.min >= s.max) e.max = 'Maximum must be greater than minimum.'
    const r = TYPE_RANGE[s.type]
    if (r && !e.min && s.min < r[0]) e.min = `Below ${s.type} range (${r[0]}).`
    if (r && !e.max && s.max > r[1]) e.max = `Above ${s.type} range (${r[1]}).`
    if ((s.type === 'uint8' || s.type === 'uint16' || s.type === 'int16') && !e.min && !Number.isInteger(s.min)) e.min = 'Integer types need whole numbers.'
    if ((s.type === 'uint8' || s.type === 'uint16' || s.type === 'int16') && !e.max && !Number.isInteger(s.max)) e.max = 'Integer types need whole numbers.'
  }

  if (s.type === 'enum') {
    const vals = s.enumValues.map((v) => v.trim()).filter(Boolean)
    if (vals.length < 2) e.enumValues = 'Enumerations need at least two values.'
    else if (new Set(vals).size !== vals.length) e.enumValues = 'Enumeration values must be unique.'
  }

  if (!Number.isInteger(s.periodMs) || s.periodMs < 1 || s.periodMs > 10000) e.periodMs = 'Period must be a whole number from 1 to 10000 ms.'
  if (!Number.isFinite(s.latencyBudgetMs) || s.latencyBudgetMs <= 0) e.latencyBudgetMs = 'Latency budget must be greater than 0 ms.'
  else if (!e.periodMs && s.latencyBudgetMs > s.periodMs) e.latencyBudgetMs = 'Latency budget cannot exceed the period.'

  if ((s.asil === 'C' || s.asil === 'D') && !e.periodMs && s.periodMs > 100) e.asil = 'ASIL C/D signals must publish at 100 ms or faster.'

  if (s.description.length > 140) e.description = 'Use 140 characters or fewer.'
  return e
}

export function contractErrorCount(c: Contract) {
  return c.signals.reduce((n, s) => n + Object.keys(validateSpec(s, c.signals)).length, 0)
}

export function findSpec(contracts: Contract[], specId: string) {
  for (const c of contracts) {
    const s = c.signals.find((x) => x.id === specId)
    if (s) return { contract: c, spec: s }
  }
  return null
}

