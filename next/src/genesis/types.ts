// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
export type ZoneId = 'fl' | 'fr' | 'rl' | 'rr'
export type NodeKind = 'compute' | 'zone' | 'sensor' | 'actuator' | 'ecu'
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

export type LinkRole = 'backbone' | 'ring' | 'edge'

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
export type Transport = 'SOME/IP' | 'CAN-FD' | 'LIN' | '10BASE-T1S'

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

export type FaultKind = 'link-cut' | 'node-offline' | 'bus-off' | 'drift' | 'crc' | 'clock-skew'

export interface FaultDef {
  id: string
  name: string
  kind: FaultKind
  target: string
  targetLabel: string
  zone: ZoneId
  severity: 'warn' | 'error'
  description: string
  detection: string
  recovery: string
  detectMs: number
  autoRecoverMs?: number
  reroute?: string[]
  driftOffset?: number
  latencyPenaltyMs?: number
}

export interface ActiveFault {
  uid: string
  faultId: string
  injectedAt: number
}

export interface FaultRecord extends ActiveFault {
  recoveredAt: number | null
}

export type Severity = 'info' | 'ok' | 'warn' | 'error'
export type Lane = ZoneId | 'system'

export interface SimEvent {
  id: string
  t: number
  lane: Lane
  node?: string
  severity: Severity
  title: string
  detail: string
  source: 'scripted' | 'fault' | 'recovery' | 'user' | 'replay'
  faultUid?: string
}

export type SignalQuality = 'nominal' | 'degraded' | 'stale' | 'invalid' | 'no-data'

export interface SignalSample {
  value: number | string | null
  ageMs: number | null
  latencyMs: number | null
  quality: SignalQuality
  outOfRange: boolean
}

export type NodeStatus = 'nominal' | 'degraded' | 'fault' | 'offline'
export type LinkStatus = 'up' | 'degraded' | 'down' | 'standby' | 'carrying'

export type View = 'welcome' | 'demo' | 'vehicle' | 'architecture' | 'catalog' | 'topology' | 'contracts' | 'runtime' | 'traces' | 'evidence'

export type Perspective = 'oem' | 'executive' | 'architect' | 'engineer' | 'developer' | 'supplier' | 'vendor' | 'test' | 'student' | 'explorer'
export type SessionMode = 'live' | 'replay'
export type RunState = 'stopped' | 'running' | 'paused'

export type Selection =
  | { kind: 'zone'; id: ZoneId }
  | { kind: 'node'; id: string }
  | { kind: 'link'; id: string }
  | { kind: 'signal'; id: string }
  | { kind: 'contract'; id: string }
  | { kind: 'event'; id: string }
  | { kind: 'component'; id: string }
  | { kind: 'service'; id: string }
  | null

export interface Project {
  id: string
  name: string
  platform: string
  backbone: string
  createdAt: string
  demo: boolean
}

