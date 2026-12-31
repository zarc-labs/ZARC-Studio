// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import type { Asil, BusType, SignalType } from '../types'

export type Provenance = 'synthetic' | 'recorded' | 'live' | 'derived' | 'verified'

export interface Supplier {
  id: string
  name: string
  short: string
  region: string
  focus: string
}

export type ComponentCategory = 'central-compute' | 'zone-controller' | 'ecu' | 'switch' | 'sensor' | 'actuator' | 'os' | 'middleware'

export interface SignalDecl {
  name: string
  type: SignalType
  unit: string
  min: number
  max: number
  periodMs: number
  asil: Asil
}

export interface InterfaceDecl {
  contract: string
  version: string
  signals?: SignalDecl[]
}

export interface CatalogComponent {
  id: string
  supplierId: string
  category: ComponentCategory
  model: string
  name: string
  firmware: string
  soc: string
  cores: number
  dmips: number
  memoryMb: number
  powerW: number
  asil: Asil
  buses: BusType[]
  provides: InterfaceDecl[]
  consumes: InterfaceDecl[]
  processingMs: number
  license: string
  capabilities: string[]
  slotKinds: string[]
  notes: string
}

export interface Slot {
  nodeId: string
  label: string
  short: string
  bus: BusType
  slotKind: string
  zone: string
  powerBudgetW: number
  defaultComponent: string
}

export interface Service {
  id: string
  name: string
  host: string
  dmips: number
  memoryMb: number
  publishes: string[]
  subscribes: string[]
  functions: string[]
  asil: Asil
}

export interface VehicleFunction {
  id: string
  name: string
  domain: 'Chassis' | 'Propulsion' | 'Energy' | 'ADAS' | 'Body' | 'Cockpit'
}

export interface RuntimeInstance {
  id: string
  nodeId: string
  version: string
}

export const SUPPLIERS: Supplier[] = [
  { id: 'sup-aster', name: 'Aster Microsystems', short: 'Aster', region: 'Fictional � EU', focus: 'Chassis and safety ECUs' },
  { id: 'sup-borealis', name: 'Borealis Automotive', short: 'Borealis', region: 'Fictional � Nordics', focus: 'Cost-optimised body and chassis ECUs' },
  { id: 'sup-corvane', name: 'Corvane Electronics', short: 'Corvane', region: 'Fictional � APAC', focus: 'Motion control and sensors' },
  { id: 'sup-delta', name: 'Delta Kinetik', short: 'Delta', region: 'Fictional � EU', focus: 'ASIL D motion and energy controllers' },
  { id: 'sup-halden', name: 'Halden Systems', short: 'Halden', region: 'Fictional � NA', focus: 'Central compute and zonal gateways' },
]

export const SUPPLIER_BY_ID = Object.fromEntries(SUPPLIERS.map((s) => [s.id, s])) as Record<string, Supplier>

const chassis24: SignalDecl[] = [
  { name: 'vehicle.speed', type: 'float32', unit: 'km/h', min: 0, max: 300, periodMs: 10, asil: 'D' },
  { name: 'brake.pressure', type: 'float32', unit: 'bar', min: 0, max: 220, periodMs: 10, asil: 'D' },
  { name: 'brake.pad_temp_fl', type: 'int16', unit: '�C', min: -40, max: 900, periodMs: 100, asil: 'B' },
]

export const CATALOG: CatalogComponent[] = [
  {
    id: 'cmp-aster-esc9',
    supplierId: 'sup-aster',
    category: 'ecu',
    model: 'ESC-9',
    name: 'Aster ESC-9 Stability Controller',
    firmware: '9.4.2',
    soc: 'Dual-lockstep R52 @ 400 MHz',
    cores: 2,
    dmips: 1600,
    memoryMb: 16,
    powerW: 9,
    asil: 'D',
    buses: ['CAN-FD', 'Eth 100BASE-T1'],
    provides: [{ contract: 'ChassisDynamics', version: '2.3.0', signals: chassis24.map((s) => ({ ...s, max: s.name === 'vehicle.speed' ? 250 : s.name === 'brake.pressure' ? 200 : 800 })) }],
    consumes: [{ contract: 'RearPropulsion', version: '1.2.0' }],
    processingMs: 1.6,
    license: 'Per-unit � production',
    capabilities: ['abs', 'esc', 'tcs', 'brake-blend'],
    slotKinds: ['chassis-ecu'],
    notes: 'Currently installed reference stability controller.',
  },
  {
    id: 'cmp-borealis-bsc410',
    supplierId: 'sup-borealis',
    category: 'ecu',
    model: 'BSC-410',
    name: 'Borealis BSC-410 Brake Controller',
    firmware: '4.1.0',
    soc: 'Single-core M7 @ 300 MHz',
    cores: 1,
    dmips: 640,
    memoryMb: 8,
    powerW: 6,
    asil: 'B',
    buses: ['CAN-FD'],
    provides: [
      {
        contract: 'ChassisDynamics',
        version: '1.6.0',
        signals: [
          { name: 'vehicle.speed', type: 'float32', unit: 'km/h', min: 0, max: 250, periodMs: 20, asil: 'B' },
          { name: 'brake.pressure', type: 'float32', unit: 'bar', min: 0, max: 200, periodMs: 20, asil: 'B' },
        ],
      },
    ],
    consumes: [{ contract: 'RearPropulsion', version: '1.0.0' }],
    processingMs: 3.1,
    license: 'Per-unit � production',
    capabilities: ['abs', 'tcs'],
    slotKinds: ['chassis-ecu'],
    notes: 'Low-cost alternative for QM/ASIL B programmes.',
  },
  {
    id: 'cmp-corvane-vsc7',
    supplierId: 'sup-corvane',
    category: 'ecu',
    model: 'VSC-7',
    name: 'Corvane VSC-7 Motion Controller',
    firmware: '7.0.3',
    soc: 'Tri-core TC3x-class @ 300 MHz',
    cores: 3,
    dmips: 2100,
    memoryMb: 24,
    powerW: 11,
    asil: 'D',
    buses: ['CAN-FD', 'Eth 100BASE-T1'],
    provides: [
      {
        contract: 'ChassisDynamics',
        version: '2.3.0',
        signals: [
          { name: 'vehicle.speed', type: 'float32', unit: 'm/s', min: 0, max: 85, periodMs: 10, asil: 'D' },
          { name: 'brake.pressure', type: 'float32', unit: 'bar', min: 0, max: 200, periodMs: 10, asil: 'D' },
          { name: 'brake.pad_temp_fl', type: 'int16', unit: '�C', min: -40, max: 800, periodMs: 100, asil: 'B' },
        ],
      },
    ],
    consumes: [{ contract: 'RearPropulsion', version: '1.2.0' }],
    processingMs: 1.2,
    license: 'Per-unit � production',
    capabilities: ['abs', 'esc', 'tcs', 'brake-blend', 'torque-vectoring'],
    slotKinds: ['chassis-ecu'],
    notes: 'Publishes vehicle speed in m/s; no admitted unit mapping in this project.',
  },
  {
    id: 'cmp-delta-dk3',
    supplierId: 'sup-delta',
    category: 'ecu',
    model: 'DK-ESC 3',
    name: 'Delta Kinetik DK-ESC 3',
    firmware: '3.2.1',
    soc: 'Dual-lockstep R52 @ 600 MHz',
    cores: 2,
    dmips: 2400,
    memoryMb: 32,
    powerW: 8,
    asil: 'D',
    buses: ['CAN-FD', 'Eth 100BASE-T1', 'Eth 1000BASE-T1'],
    provides: [{ contract: 'ChassisDynamics', version: '2.4.0', signals: chassis24 }],
    consumes: [{ contract: 'RearPropulsion', version: '1.2.0' }],
    processingMs: 1.1,
    license: 'Per-unit � production',
    capabilities: ['abs', 'esc', 'tcs', 'brake-blend', 'torque-vectoring'],
    slotKinds: ['chassis-ecu'],
    notes: 'Backward-compatible minor version of ChassisDynamics (2.4.0 ? 2.3.0).',
  },
  {
    id: 'cmp-delta-bms5',
    supplierId: 'sup-delta',
    category: 'ecu',
    model: 'BMS-5',
    name: 'Delta Kinetik BMS-5',
    firmware: '5.0.8',
    soc: 'Dual-lockstep M7 @ 400 MHz',
    cores: 2,
    dmips: 1200,
    memoryMb: 16,
    powerW: 5,
    asil: 'C',
    buses: ['CAN-FD'],
    provides: [
      {
        contract: 'EnergyStorage',
        version: '3.0.1',
        signals: [
          { name: 'battery.soc', type: 'float32', unit: '%', min: 0, max: 100, periodMs: 1000, asil: 'QM' },
          { name: 'battery.cell_temp_max', type: 'float32', unit: '�C', min: -40, max: 80, periodMs: 100, asil: 'C' },
          { name: 'battery.pack_voltage', type: 'float32', unit: 'V', min: 0, max: 900, periodMs: 10, asil: 'C' },
          { name: 'charge.port_current', type: 'float32', unit: 'A', min: 0, max: 250, periodMs: 100, asil: 'B' },
        ],
      },
    ],
    consumes: [],
    processingMs: 2.0,
    license: 'Per-unit � production',
    capabilities: ['cell-balance', 'soc-estimation', 'isolation-monitor'],
    slotKinds: ['energy-ecu'],
    notes: 'Installed battery management controller.',
  },
  {
    id: 'cmp-corvane-bmx',
    supplierId: 'sup-corvane',
    category: 'ecu',
    model: 'BMX-2',
    name: 'Corvane BMX-2 Battery Controller',
    firmware: '2.3.0',
    soc: 'Dual-core M7 @ 480 MHz',
    cores: 2,
    dmips: 1500,
    memoryMb: 16,
    powerW: 4,
    asil: 'C',
    buses: ['CAN-FD'],
    provides: [
      {
        contract: 'EnergyStorage',
        version: '3.1.0',
        signals: [
          { name: 'battery.soc', type: 'float32', unit: '%', min: 0, max: 100, periodMs: 500, asil: 'QM' },
          { name: 'battery.cell_temp_max', type: 'float32', unit: '�C', min: -40, max: 85, periodMs: 100, asil: 'C' },
          { name: 'battery.pack_voltage', type: 'float32', unit: 'V', min: 0, max: 1000, periodMs: 10, asil: 'C' },
          { name: 'charge.port_current', type: 'float32', unit: 'A', min: 0, max: 350, periodMs: 50, asil: 'B' },
        ],
      },
    ],
    consumes: [],
    processingMs: 1.7,
    license: 'Per-unit � production',
    capabilities: ['cell-balance', 'soc-estimation', 'isolation-monitor', '800v'],
    slotKinds: ['energy-ecu'],
    notes: 'Compatible alternative BMS with 800 V capability.',
  },
  {
    id: 'cmp-delta-inv4',
    supplierId: 'sup-delta',
    category: 'ecu',
    model: 'INV-4',
    name: 'Delta Kinetik INV-4 Traction Inverter',
    firmware: '4.4.0',
    soc: 'Tri-core @ 300 MHz',
    cores: 3,
    dmips: 1800,
    memoryMb: 12,
    powerW: 14,
    asil: 'D',
    buses: ['CAN-FD'],
    provides: [
      {
        contract: 'RearPropulsion',
        version: '1.2.0',
        signals: [
          { name: 'drive.rear_torque', type: 'float32', unit: 'N�m', min: -400, max: 400, periodMs: 10, asil: 'D' },
          { name: 'drive.rear_motor_temp', type: 'float32', unit: '�C', min: -40, max: 180, periodMs: 100, asil: 'QM' },
        ],
      },
    ],
    consumes: [{ contract: 'EnergyStorage', version: '3.0.0' }],
    processingMs: 0.9,
    license: 'Per-unit � production',
    capabilities: ['field-oriented-control', 'regen'],
    slotKinds: ['propulsion-ecu'],
    notes: 'Installed rear inverter.',
  },
  {
    id: 'cmp-halden-hpc',
    supplierId: 'sup-halden',
    category: 'central-compute',
    model: 'HX-2',
    name: 'Halden HX-2 Vehicle Computer',
    firmware: '2.8.0',
    soc: '12� A78AE + safety island',
    cores: 12,
    dmips: 180000,
    memoryMb: 16384,
    powerW: 65,
    asil: 'D',
    buses: ['Eth 1000BASE-T1'],
    provides: [
      { contract: 'FrontPerception', version: '1.8.2' },
      { contract: 'BodyAndLighting', version: '0.9.4' },
    ],
    consumes: [
      { contract: 'ChassisDynamics', version: '2.3.0' },
      { contract: 'EnergyStorage', version: '3.0.0' },
      { contract: 'RearPropulsion', version: '1.2.0' },
    ],
    processingMs: 0.4,
    license: 'Per-unit � production',
    capabilities: ['hypervisor', 'gpu', 'service-broker'],
    slotKinds: ['central-compute'],
    notes: 'Central high-performance computer.',
  },
  {
    id: 'cmp-halden-zc',
    supplierId: 'sup-halden',
    category: 'zone-controller',
    model: 'ZG-40',
    name: 'Halden ZG-40 Zonal Gateway',
    firmware: '1.9.1',
    soc: 'Quad R52 + switch',
    cores: 4,
    dmips: 6000,
    memoryMb: 256,
    powerW: 12,
    asil: 'B',
    buses: ['Eth 1000BASE-T1', 'Eth 100BASE-T1', '10BASE-T1S', 'CAN-FD', 'LIN'],
    provides: [],
    consumes: [],
    processingMs: 0.2,
    license: 'Per-unit � production',
    capabilities: ['tsn-switch', 'power-distribution', 'can-gateway'],
    slotKinds: ['zone-controller'],
    notes: 'Zonal gateway used in all five zones.',
  },
  {
    id: 'cmp-halden-ivi',
    supplierId: 'sup-halden',
    category: 'central-compute',
    model: 'CX-1',
    name: 'Halden CX-1 Cockpit Domain',
    firmware: '1.3.0',
    soc: '8� A76 + GPU',
    cores: 8,
    dmips: 90000,
    memoryMb: 8192,
    powerW: 30,
    asil: 'B',
    buses: ['Eth 1000BASE-T1'],
    provides: [],
    consumes: [{ contract: 'ChassisDynamics', version: '2.0.0' }],
    processingMs: 0.6,
    license: 'Per-unit � production',
    capabilities: ['cluster', 'infotainment'],
    slotKinds: ['cockpit'],
    notes: 'Cluster and centre display host.',
  },
]

export const COMPONENT_BY_ID = Object.fromEntries(CATALOG.map((c) => [c.id, c])) as Record<string, CatalogComponent>

export const SLOTS: Slot[] = [
  { nodeId: 'hpc', label: 'Central Compute', short: 'HPC', bus: 'Eth 1000BASE-T1', slotKind: 'central-compute', zone: 'Central', powerBudgetW: 80, defaultComponent: 'cmp-halden-hpc' },
  { nodeId: 'zc-fl', label: 'Zone Controller FL', short: 'ZC-FL', bus: 'Eth 1000BASE-T1', slotKind: 'zone-controller', zone: 'FL', powerBudgetW: 15, defaultComponent: 'cmp-halden-zc' },
  { nodeId: 'zc-fr', label: 'Zone Controller FR', short: 'ZC-FR', bus: 'Eth 1000BASE-T1', slotKind: 'zone-controller', zone: 'FR', powerBudgetW: 15, defaultComponent: 'cmp-halden-zc' },
  { nodeId: 'zc-rl', label: 'Zone Controller RL', short: 'ZC-RL', bus: 'Eth 1000BASE-T1', slotKind: 'zone-controller', zone: 'RL', powerBudgetW: 15, defaultComponent: 'cmp-halden-zc' },
  { nodeId: 'zc-rr', label: 'Zone Controller RR', short: 'ZC-RR', bus: 'Eth 1000BASE-T1', slotKind: 'zone-controller', zone: 'RR', powerBudgetW: 15, defaultComponent: 'cmp-halden-zc' },
  { nodeId: 'zc-cab', label: 'Zone Controller Cabin', short: 'ZC-CAB', bus: 'Eth 1000BASE-T1', slotKind: 'zone-controller', zone: 'Cabin', powerBudgetW: 15, defaultComponent: 'cmp-halden-zc' },
  { nodeId: 'ivi', label: 'Cockpit Domain', short: 'CDC', bus: 'Eth 1000BASE-T1', slotKind: 'cockpit', zone: 'Cabin', powerBudgetW: 40, defaultComponent: 'cmp-halden-ivi' },
  { nodeId: 'esc', label: 'Stability Control', short: 'ESC', bus: 'CAN-FD', slotKind: 'chassis-ecu', zone: 'FR', powerBudgetW: 10, defaultComponent: 'cmp-aster-esc9' },
  { nodeId: 'bms', label: 'Battery Management', short: 'BMS', bus: 'CAN-FD', slotKind: 'energy-ecu', zone: 'RL', powerBudgetW: 6, defaultComponent: 'cmp-delta-bms5' },
  { nodeId: 'inv-r', label: 'Rear Inverter', short: 'INV', bus: 'CAN-FD', slotKind: 'propulsion-ecu', zone: 'RR', powerBudgetW: 16, defaultComponent: 'cmp-delta-inv4' },
]

export const SLOT_BY_ID = Object.fromEntries(SLOTS.map((s) => [s.nodeId, s])) as Record<string, Slot>

export const DEFAULT_INSTALLED: Record<string, string> = Object.fromEntries(SLOTS.map((s) => [s.nodeId, s.defaultComponent]))

export const FUNCTIONS: VehicleFunction[] = [
  { id: 'fn-brake', name: 'Service braking', domain: 'Chassis' },
  { id: 'fn-esc', name: 'Electronic stability', domain: 'Chassis' },
  { id: 'fn-acc', name: 'Adaptive cruise control', domain: 'ADAS' },
  { id: 'fn-aeb', name: 'Emergency braking', domain: 'ADAS' },
  { id: 'fn-drive', name: 'Rear propulsion', domain: 'Propulsion' },
  { id: 'fn-regen', name: 'Regenerative braking', domain: 'Propulsion' },
  { id: 'fn-charge', name: 'DC fast charging', domain: 'Energy' },
  { id: 'fn-thermal', name: 'Battery thermal management', domain: 'Energy' },
  { id: 'fn-light', name: 'Adaptive lighting', domain: 'Body' },
  { id: 'fn-access', name: 'Vehicle access', domain: 'Body' },
  { id: 'fn-cluster', name: 'Driver display', domain: 'Cockpit' },
  { id: 'fn-climate', name: 'Cabin climate', domain: 'Cockpit' },
]

export const FUNCTION_BY_ID = Object.fromEntries(FUNCTIONS.map((f) => [f.id, f])) as Record<string, VehicleFunction>

export const SERVICES: Service[] = [
  { id: 'svc-abs', name: 'AbsArbitration', host: 'esc', dmips: 420, memoryMb: 3, publishes: ['ChassisDynamics'], subscribes: ['RearPropulsion'], functions: ['fn-brake', 'fn-aeb'], asil: 'D' },
  { id: 'svc-yaw', name: 'YawStability', host: 'esc', dmips: 380, memoryMb: 3, publishes: ['ChassisDynamics'], subscribes: [], functions: ['fn-esc'], asil: 'D' },
  { id: 'svc-wheel', name: 'WheelSpeedFusion', host: 'esc', dmips: 210, memoryMb: 2, publishes: ['ChassisDynamics'], subscribes: [], functions: ['fn-brake', 'fn-esc', 'fn-acc'], asil: 'D' },
  { id: 'svc-blend', name: 'BrakeBlending', host: 'esc', dmips: 160, memoryMb: 2, publishes: [], subscribes: ['RearPropulsion'], functions: ['fn-regen'], asil: 'C' },
  { id: 'svc-cell', name: 'CellSupervisor', host: 'bms', dmips: 380, memoryMb: 4, publishes: ['EnergyStorage'], subscribes: [], functions: ['fn-thermal', 'fn-charge'], asil: 'C' },
  { id: 'svc-soc', name: 'SocEstimator', host: 'bms', dmips: 240, memoryMb: 3, publishes: ['EnergyStorage'], subscribes: [], functions: ['fn-charge', 'fn-cluster'], asil: 'QM' },
  { id: 'svc-foc', name: 'MotorControl', host: 'inv-r', dmips: 900, memoryMb: 4, publishes: ['RearPropulsion'], subscribes: ['EnergyStorage'], functions: ['fn-drive', 'fn-regen'], asil: 'D' },
  { id: 'svc-torque', name: 'TorqueArbiter', host: 'hpc', dmips: 4000, memoryMb: 128, publishes: [], subscribes: ['ChassisDynamics', 'RearPropulsion'], functions: ['fn-drive', 'fn-esc'], asil: 'D' },
  { id: 'svc-percep', name: 'FrontPerceptionFusion', host: 'hpc', dmips: 60000, memoryMb: 4096, publishes: ['FrontPerception'], subscribes: [], functions: ['fn-acc', 'fn-aeb'], asil: 'B' },
  { id: 'svc-acc', name: 'AdaptiveCruise', host: 'hpc', dmips: 8000, memoryMb: 512, publishes: [], subscribes: ['ChassisDynamics', 'FrontPerception'], functions: ['fn-acc'], asil: 'B' },
  { id: 'svc-aeb', name: 'EmergencyBrakeCoordinator', host: 'hpc', dmips: 6000, memoryMb: 256, publishes: [], subscribes: ['ChassisDynamics', 'FrontPerception'], functions: ['fn-aeb'], asil: 'D' },
  { id: 'svc-body', name: 'BodyController', host: 'hpc', dmips: 2000, memoryMb: 64, publishes: ['BodyAndLighting'], subscribes: [], functions: ['fn-light', 'fn-access'], asil: 'A' },
  { id: 'svc-zfl', name: 'ZoneIoFL', host: 'zc-fl', dmips: 800, memoryMb: 32, publishes: [], subscribes: ['BodyAndLighting'], functions: ['fn-light'], asil: 'QM' },
  { id: 'svc-zfr', name: 'ZoneIoFR', host: 'zc-fr', dmips: 800, memoryMb: 32, publishes: [], subscribes: ['BodyAndLighting'], functions: ['fn-light'], asil: 'QM' },
  { id: 'svc-zrl', name: 'ZoneIoRL', host: 'zc-rl', dmips: 800, memoryMb: 32, publishes: [], subscribes: ['BodyAndLighting'], functions: ['fn-access'], asil: 'QM' },
  { id: 'svc-zrr', name: 'ZoneIoRR', host: 'zc-rr', dmips: 800, memoryMb: 32, publishes: [], subscribes: ['BodyAndLighting', 'EnergyStorage'], functions: ['fn-charge'], asil: 'QM' },
  { id: 'svc-climate', name: 'CabinClimate', host: 'zc-cab', dmips: 1200, memoryMb: 48, publishes: [], subscribes: ['EnergyStorage'], functions: ['fn-climate'], asil: 'QM' },
  { id: 'svc-cluster', name: 'ClusterRenderer', host: 'ivi', dmips: 20000, memoryMb: 1024, publishes: [], subscribes: ['ChassisDynamics', 'EnergyStorage'], functions: ['fn-cluster'], asil: 'B' },
]

export const SERVICE_BY_ID = Object.fromEntries(SERVICES.map((s) => [s.id, s])) as Record<string, Service>

export const RUNTIMES: RuntimeInstance[] = SLOTS.map((s) => ({ id: `rt-${s.nodeId}`, nodeId: s.nodeId, version: 'zarc-rt 0.9 (synthetic provider)' }))

export const VEHICLE_TEMPLATES = [
  { id: 'tpl-bev', name: 'Battery electric vehicle', detail: 'Genesis reference � 5 zones � HPC � BMS � rear drive', available: true },
  { id: 'tpl-ice', name: 'Internal combustion vehicle', detail: 'Engine ECU and transmission controller replace BMS and inverter', available: false },
  { id: 'tpl-hev', name: 'Hybrid vehicle', detail: 'Adds engine ECU and hybrid supervisor to the BEV layout', available: false },
  { id: 'tpl-lcv', name: 'Commercial vehicle', detail: 'Hauler LCV � 4 zones � trailer gateway', available: false },
]

export function servicesOn(nodeId: string) {
  return SERVICES.filter((s) => s.host === nodeId)
}

