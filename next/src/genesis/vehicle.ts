// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import type { BusType, Link, VehicleNode, Zone, ZoneId } from './types'

export const ZONES: Zone[] = [
  { id: 'fl', name: 'Front-Left', short: 'FL', controller: 'zc-fl', summary: 'Forward radar, left lighting, front-left braking' },
  { id: 'fr', name: 'Front-Right', short: 'FR', controller: 'zc-fr', summary: 'Forward vision, right lighting, stability control' },
  { id: 'rl', name: 'Rear-Left', short: 'RL', controller: 'zc-rl', summary: 'Energy storage, rear-left body and lighting' },
  { id: 'rr', name: 'Rear-Right', short: 'RR', controller: 'zc-rr', summary: 'Rear propulsion, charging, rear-right lighting' },
]

export const ZONE_BY_ID = Object.fromEntries(ZONES.map((z) => [z.id, z])) as Record<ZoneId, Zone>

export const NODES: VehicleNode[] = [
  { id: 'hpc', label: 'Central Compute', short: 'HPC', kind: 'compute', zone: null, bus: 'Eth 1000BASE-T1', role: 'Service broker � vehicle functions host', x: 500, y: 240 },
  { id: 'zc-fl', label: 'Zone Controller FL', short: 'ZC-FL', kind: 'zone', zone: 'fl', bus: 'Eth 1000BASE-T1', role: 'Zonal gateway � power distribution', x: 612, y: 165 },
  { id: 'zc-fr', label: 'Zone Controller FR', short: 'ZC-FR', kind: 'zone', zone: 'fr', bus: 'Eth 1000BASE-T1', role: 'Zonal gateway � power distribution', x: 612, y: 315 },
  { id: 'zc-rl', label: 'Zone Controller RL', short: 'ZC-RL', kind: 'zone', zone: 'rl', bus: 'Eth 1000BASE-T1', role: 'Zonal gateway � power distribution', x: 365, y: 165 },
  { id: 'zc-rr', label: 'Zone Controller RR', short: 'ZC-RR', kind: 'zone', zone: 'rr', bus: 'Eth 1000BASE-T1', role: 'Zonal gateway � power distribution', x: 365, y: 315 },
  { id: 'radar-f', label: 'Front Radar', short: 'RDR', kind: 'sensor', zone: 'fl', bus: 'Eth 100BASE-T1', role: '77 GHz long-range radar (modelled)', x: 872, y: 205 },
  { id: 'lamp-hl', label: 'Headlamp Left', short: 'HL-L', kind: 'actuator', zone: 'fl', bus: 'LIN', role: 'Matrix headlamp driver', x: 838, y: 132 },
  { id: 'brk-fl', label: 'Brake Caliper FL', short: 'BRK', kind: 'actuator', zone: 'fl', bus: 'CAN-FD', role: 'Electro-mechanical caliper', x: 735, y: 128 },
  { id: 'cam-f', label: 'Front Camera', short: 'CAM', kind: 'sensor', zone: 'fr', bus: 'Eth 1000BASE-T1', role: 'Windshield vision module', x: 705, y: 282 },
  { id: 'lamp-hr', label: 'Headlamp Right', short: 'HL-R', kind: 'actuator', zone: 'fr', bus: 'LIN', role: 'Matrix headlamp driver', x: 838, y: 348 },
  { id: 'esc', label: 'Stability Control', short: 'ESC', kind: 'ecu', zone: 'fr', bus: 'CAN-FD', role: 'Wheel speed, brake pressure arbitration', x: 735, y: 352 },
  { id: 'lamp-tl', label: 'Tail Lamp Left', short: 'TL-L', kind: 'actuator', zone: 'rl', bus: 'LIN', role: 'Rear light cluster', x: 122, y: 140 },
  { id: 'door-rl', label: 'Door Module RL', short: 'DR', kind: 'actuator', zone: 'rl', bus: '10BASE-T1S', role: 'Latch, window, handle', x: 268, y: 112 },
  { id: 'bms', label: 'Battery Management', short: 'BMS', kind: 'ecu', zone: 'rl', bus: 'CAN-FD', role: 'Cell supervision � 96s pack (modelled)', x: 440, y: 196 },
  { id: 'lamp-tr', label: 'Tail Lamp Right', short: 'TL-R', kind: 'actuator', zone: 'rr', bus: 'LIN', role: 'Rear light cluster', x: 122, y: 340 },
  { id: 'inv-r', label: 'Rear Inverter', short: 'INV', kind: 'ecu', zone: 'rr', bus: 'CAN-FD', role: 'Traction inverter � rear drive unit', x: 196, y: 318 },
  { id: 'chg', label: 'Charge Port', short: 'CHG', kind: 'actuator', zone: 'rr', bus: 'CAN-FD', role: 'Inlet lock, pilot, thermal', x: 282, y: 368 },
]

export const NODE_BY_ID = Object.fromEntries(NODES.map((n) => [n.id, n])) as Record<string, VehicleNode>

const backbone: Link[] = ZONES.map((z) => ({
  id: `bb-${z.id}`,
  a: 'hpc',
  b: z.controller,
  bus: 'Eth 1000BASE-T1' as BusType,
  role: 'backbone' as const,
  bandwidthMbps: 1000,
}))

const ringPairs: [ZoneId, ZoneId][] = [
  ['fl', 'fr'],
  ['fr', 'rr'],
  ['rr', 'rl'],
  ['rl', 'fl'],
]

const ring: Link[] = ringPairs.map(([a, b]) => ({
  id: `ring-${a}-${b}`,
  a: `zc-${a}`,
  b: `zc-${b}`,
  bus: 'Eth 100BASE-T1' as BusType,
  role: 'ring' as const,
  bandwidthMbps: 100,
}))

const BUS_BANDWIDTH: Record<BusType, number> = {
  'Eth 1000BASE-T1': 1000,
  'Eth 100BASE-T1': 100,
  '10BASE-T1S': 10,
  'CAN-FD': 5,
  LIN: 0.02,
}

const edges: Link[] = NODES.filter((n) => n.kind !== 'compute' && n.kind !== 'zone').map((n) => ({
  id: `edge-${n.id}`,
  a: `zc-${n.zone}`,
  b: n.id,
  bus: n.bus,
  role: 'edge' as const,
  bandwidthMbps: BUS_BANDWIDTH[n.bus],
}))

export const LINKS: Link[] = [...backbone, ...ring, ...edges]
export const LINK_BY_ID = Object.fromEntries(LINKS.map((l) => [l.id, l])) as Record<string, Link>

export const BUS_BASE_LATENCY_MS: Record<BusType, number> = {
  'Eth 1000BASE-T1': 0.18,
  'Eth 100BASE-T1': 0.42,
  '10BASE-T1S': 0.9,
  'CAN-FD': 1.2,
  LIN: 6.5,
}

export function nodesInZone(zone: ZoneId) {
  return NODES.filter((n) => n.zone === zone)
}

export function formatBandwidth(mbps: number) {
  if (mbps >= 1000) return `${mbps / 1000} Gbit/s`
  if (mbps >= 1) return `${mbps} Mbit/s`
  return `${Math.round(mbps * 1000)} kbit/s`
}

