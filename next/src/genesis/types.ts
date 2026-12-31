// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
export type ZoneId = 'fl' | 'fr' | 'rl' | 'rr'
type NodeKind = 'compute' | 'zone' | 'sensor' | 'actuator' | 'ecu'
export type BusType = 'Eth 1000BASE-T1' | 'Eth 100BASE-T1' | '10BASE-T1S' | 'CAN-FD' | 'LIN'

export interface Zone {
  id: ZoneId
  name: string
  short: string
  controller: string
  summary: string
}

export interface VehicleNode {
  id: string
  label: string
  short: string
  kind: NodeKind
  zone: ZoneId | null
  bus: BusType
  role: string
  x: number
  y: number
}

type LinkRole = 'backbone' | 'ring' | 'edge'

export interface Link {
  id: string
  a: string
  b: string
  bus: BusType
  role: LinkRole
  bandwidthMbps: number
}

export type SignalType = 'float32' | 'int16' | 'uint8' | 'uint16' | 'bool' | 'enum'
export type Asil = 'QM' | 'A' | 'B' | 'C' | 'D'
type Transport = 'SOME/IP' | 'CAN-FD' | 'LIN' | '10BASE-T1S'

export interface SignalSpec {
  id: string
  name: string
  type: SignalType
  unit: string
  min: number
  max: number
  periodMs: number
  latencyBudgetMs: number
  asil: Asil
  enumValues: string[]
  description: string
}

export interface Contract {
  id: string
  name: string
  version: string
  provider: string
  consumers: string[]
  transport: Transport
  signals: SignalSpec[]
}
