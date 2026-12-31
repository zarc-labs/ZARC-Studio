// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import { BUS_BASE_LATENCY_MS, LINKS } from '../vehicle'
import type { Asil, Contract } from '../types'
import { COMPONENT_BY_ID, FUNCTION_BY_ID, SERVICES, SLOT_BY_ID, servicesOn, type CatalogComponent } from './genesis'

export type FindingLevel = 'pass' | 'warn' | 'fail'

export interface Finding {
  id: string
  level: FindingLevel
  area: 'Slot' | 'Network' | 'Interface' | 'Signal' | 'Safety' | 'Resources' | 'Power'
  title: string
  detail: string
}

export interface CompatResult {
  slotId: string
  componentId: string
  ok: boolean
  findings: Finding[]
}

const ASIL_RANK: Record<Asil, number> = { QM: 0, A: 1, B: 2, C: 3, D: 4 }

export function maxAsil(list: Asil[]): Asil {
  return list.reduce<Asil>((m, a) => (ASIL_RANK[a] > ASIL_RANK[m] ? a : m), 'QM')
}

function parseVer(v: string) {
  const [maj = 0, min = 0, pat = 0] = v.split('.').map((n) => Number.parseInt(n, 10) || 0)
  return { maj, min, pat }
}

export function slotRequirements(slotId: string, contracts: Contract[]) {
  const node = SLOT_BY_ID[slotId]
  const services = servicesOn(slotId)
  const provides = contracts.filter((c) => c.provider === slotId)
  const consumes = Array.from(new Set(services.flatMap((s) => s.subscribes)))
    .map((name) => contracts.find((c) => c.name === name))
    .filter((c): c is Contract => !!c)
  const dmips = services.reduce((n, s) => n + s.dmips, 0)
  const memoryMb = services.reduce((n, s) => n + s.memoryMb, 0)
  const asil = maxAsil([...services.map((s) => s.asil), ...provides.flatMap((c) => c.signals.map((x) => x.asil))])
  return { node, services, provides, consumes, dmips, memoryMb, asil, bus: node?.bus ?? null, powerBudgetW: node?.powerBudgetW ?? 0 }
}

// Illustrative declared processing + bus + two fixed backbone hops. This
// is the same formula used by the synthetic regression, not a measured path.
function declaredLatencyMs(component: CatalogComponent, bus: ReturnType<typeof slotRequirements>["bus"]): number {
  return +(component.processingMs + (bus ? BUS_BASE_LATENCY_MS[bus] : 0) + 0.18 * 2).toFixed(2)
}

export function checkCompatibility(slotId: string, componentId: string, contracts: Contract[]): CompatResult {
  const slot = SLOT_BY_ID[slotId]
  const cmp = COMPONENT_BY_ID[componentId]
  const f: Finding[] = []
  let n = 0
  const add = (level: FindingLevel, area: Finding['area'], title: string, detail: string) => f.push({ id: `f-${n++}`, level, area, title, detail })

  if (!slot || !cmp) {
    add('fail', 'Slot', 'Unknown slot or component', `${slotId} / ${componentId} is not part of this project.`)
    return { slotId, componentId, ok: false, findings: f }
  }
  const req = slotRequirements(slotId, contracts)

  if (cmp.slotKinds.includes(slot.slotKind)) add('pass', 'Slot', 'Slot type', `${cmp.model} declares the ${slot.slotKind} slot type.`)
  else add('fail', 'Slot', 'Slot type mismatch', `${slot.label} requires ${slot.slotKind}; ${cmp.model} declares ${cmp.slotKinds.join(', ')}.`)

  if (req.bus) {
    if (cmp.buses.includes(req.bus)) add('pass', 'Network', 'Network attachment', `Supports ${req.bus} used by this slot.`)
    else add('fail', 'Network', 'Missing network interface', `Slot is wired for ${req.bus}; ${cmp.model} supports ${cmp.buses.join(', ')}.`)
  }

  for (const contract of req.provides) {
    const decl = cmp.provides.find((p) => p.contract === contract.name)
    if (!decl) {
      add('fail', 'Interface', `Does not provide ${contract.name}`, `${contract.consumers.length} consumers depend on ${contract.name} v${contract.version}.`)
      continue
    }
    const need = parseVer(contract.version)
    const have = parseVer(decl.version)
    if (have.maj !== need.maj) {
      add('fail', 'Interface', `${contract.name} major version ${have.maj}.x ? ${need.maj}.x`, `Consumers are bound to v${contract.version}. A major change is not backward compatible.`)
    } else if (have.min < need.min) {
      add('fail', 'Interface', `${contract.name} v${decl.version} older than v${contract.version}`, 'Provider minor version must be equal or newer than the project contract.')
    } else {
      add('pass', 'Interface', `${contract.name} v${decl.version}`, have.min > need.min ? `Backward-compatible minor update of v${contract.version}.` : have.pat === need.pat ? 'Exact version match.' : 'Compatible major/minor; patch version differs.')
    }
    if (!decl.signals) {
      add('fail', 'Signal', `${contract.name} signal declarations missing`, 'Interface version alone is insufficient to evaluate required signal semantics; virtual replacement is refused.')
      continue
    }
    for (const sig of contract.signals) {
      const d = decl.signals.find((s) => s.name === sig.name)
      if (!d) {
        add('fail', 'Signal', `${sig.name} missing`, `Required by ${contract.name}; ${cmp.model} does not publish it.`)
        continue
      }
      const projected = declaredLatencyMs(cmp,req.bus)
      add(projected > sig.latencyBudgetMs ? 'fail' : 'pass','Signal',`${sig.name} declared latency budget`,`${projected} ms calculated from the fixture processing and bus assumptions; budget ${sig.latencyBudgetMs} ms.`)
      if (d.unit !== sig.unit) add('fail', 'Signal', `${sig.name} unit ${d.unit} ? ${sig.unit}`, 'Semantic unit mismatch. No admitted unit mapping exists in this project, so substitution is refused.')
      else if (d.type !== sig.type) add('fail', 'Signal', `${sig.name} type ${d.type} ? ${sig.type}`, 'Data type change breaks consumer decoding.')
      else if (sig.type === 'enum') add('fail', 'Signal', `${sig.name} enumeration mapping not declared`, 'Catalog declaration does not carry an enum value mapping.')
      else if (d.min > sig.min || d.max < sig.max) add('fail', 'Signal', `${sig.name} range too narrow`, `Provides ${d.min}.${d.max} ${d.unit}; contract requires ${sig.min}.${sig.max} ${sig.unit}.`)
      else if (d.periodMs > sig.periodMs) add('fail', 'Signal', `${sig.name} period ${d.periodMs} ms > ${sig.periodMs} ms`, 'Publication rate is slower than the contract requires.')
      else if (ASIL_RANK[d.asil] < ASIL_RANK[sig.asil]) add('fail', 'Safety', `${sig.name} ASIL ${d.asil} < ${sig.asil}`, 'Signal integrity level is below the contract requirement.')
      else add('pass', 'Signal', sig.name, `${d.type} � ${d.unit || 'enum'} � ${d.min}.${d.max} � ${d.periodMs} ms � ASIL ${d.asil}`)
    }
  }

  for (const contract of req.consumes) {
    const decl = cmp.consumes.find((c) => c.contract === contract.name)
    if (!decl) {
      add('fail', 'Interface', `Cannot consume ${contract.name}`, `Hosted services subscribe to ${contract.name}.`)
      continue
    }
    const need = parseVer(contract.version)
    const want = parseVer(decl.version)
    if (want.maj !== need.maj || want.min > need.min) add('fail', 'Interface', `Consumes ${contract.name} v${decl.version}`, `Project provides v${contract.version}; negotiation fails.`)
    else add('pass', 'Interface', `Consumes ${contract.name}`, `Negotiates v${decl.version} against provided v${contract.version}.`)
  }

  if (ASIL_RANK[cmp.asil] >= ASIL_RANK[req.asil]) add('pass', 'Safety', `ASIL ${cmp.asil} capability`, `Hosted services require up to ASIL ${req.asil}.`)
  else add('fail', 'Safety', `ASIL ${cmp.asil} below ASIL ${req.asil}`, `${req.services.filter((s) => ASIL_RANK[s.asil] > ASIL_RANK[cmp.asil]).map((s) => s.name).join(', ')} cannot be hosted.`)

  const cpuPct = req.dmips / cmp.dmips
  if (cpuPct > 1) add('fail', 'Resources', 'CPU capacity exceeded', `${req.dmips} DMIPS required, ${cmp.dmips} available (${Math.round(cpuPct * 100)}%).`)
  else if (cpuPct > 0.75) add('warn', 'Resources', 'Low CPU headroom', `${Math.round(cpuPct * 100)}% load; target = 75%.`)
  else add('pass', 'Resources', 'CPU headroom', `${Math.round(cpuPct * 100)}% of ${cmp.dmips} DMIPS.`)

  const memPct = req.memoryMb / cmp.memoryMb
  if (memPct > 1) add('fail', 'Resources', 'Memory exceeded', `${req.memoryMb} MB required, ${cmp.memoryMb} MB available.`)
  else add(memPct > 0.8 ? 'warn' : 'pass', 'Resources', 'Memory', `${req.memoryMb} of ${cmp.memoryMb} MB (${Math.round(memPct * 100)}%).`)

  if (cmp.powerW > req.powerBudgetW) add('fail', 'Power', 'Power budget exceeded', `${cmp.powerW} W > ${req.powerBudgetW} W zone allocation.`)
  else add('pass', 'Power', 'Power budget', `${cmp.powerW} W of ${req.powerBudgetW} W.`)

  return { slotId, componentId, ok: !f.some((x) => x.level === 'fail'), findings: f }
}

export function impactOf(slotId: string, contracts: Contract[]) {
  const services = servicesOn(slotId)
  const provided = contracts.filter((c) => c.provider === slotId)
  const providedNames = new Set(provided.map((c) => c.name))
  const dependents = SERVICES.filter((s) => s.host !== slotId && s.subscribes.some((c) => providedNames.has(c)))
  const fnIds = new Set([...services, ...dependents].flatMap((s) => s.functions))
  const links = LINKS.filter((l) => l.a === slotId || l.b === slotId)
  return {
    services,
    dependents,
    contracts: provided,
    signals: provided.flatMap((c) => c.signals),
    links,
    functions: Array.from(fnIds).map((id) => FUNCTION_BY_ID[id]).filter(Boolean),
  }
}

export interface TestResult {
  id: string
  name: string
  slotId: string
  value: number
  unit: string
  limit: number
  better: 'lower' | 'higher'
  pass: boolean
}

export interface Campaign {
  id: string
  label: string
  at: number
  digest: string
  installed: Record<string, string>
  contracts: Contract[]
  scenarioId: string
  results: TestResult[]
}

export function digest(input: unknown) {
  const s = JSON.stringify(input)
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

const ECU_SLOTS = ['esc', 'bms', 'inv-r', 'hpc']

export function runRegression(installed: Record<string, string>, contracts: Contract[]): TestResult[] {
  const out: TestResult[] = []
  for (const slotId of ECU_SLOTS) {
    const cmp: CatalogComponent | undefined = COMPONENT_BY_ID[installed[slotId]]
    if (!cmp) continue
    const req = slotRequirements(slotId, contracts)
    const tag = slotId.toUpperCase().replace('-R', '')
    const e2e = declaredLatencyMs(cmp,req.bus)
    const budget = Math.min(...req.provides.flatMap((c) => c.signals.map((s) => s.latencyBudgetMs)), 10)
    out.push({ id: `TC-${tag}-LAT`, name: `${req.node.short} end-to-end latency`, slotId, value: e2e, unit: 'ms', limit: budget, better: 'lower', pass: e2e <= budget })
    const cpu = +((req.dmips / cmp.dmips) * 100).toFixed(1)
    out.push({ id: `TC-${tag}-CPU`, name: `${req.node.short} CPU load`, slotId, value: cpu, unit: '%', limit: 75, better: 'lower', pass: cpu <= 75 })
    const mem = +((req.memoryMb / cmp.memoryMb) * 100).toFixed(1)
    out.push({ id: `TC-${tag}-MEM`, name: `${req.node.short} memory use`, slotId, value: mem, unit: '%', limit: 80, better: 'lower', pass: mem <= 80 })
    const check = checkCompatibility(slotId, cmp.id, contracts)
    const conf = check.findings.filter((x) => x.area === 'Signal' || x.area === 'Interface')
    const confPct = conf.length ? +((conf.filter((x) => x.level === 'pass').length / conf.length) * 100).toFixed(0) : 100
    out.push({ id: `TC-${tag}-CTR`, name: `${req.node.short} declared interface/signal checks`, slotId, value: confPct, unit: '%', limit: 100, better: 'higher', pass: confPct >= 100 })
    out.push({ id: `TC-${tag}-PWR`, name: `${req.node.short} power draw`, slotId, value: cmp.powerW, unit: 'W', limit: req.powerBudgetW, better: 'lower', pass: cmp.powerW <= req.powerBudgetW })
  }
  return out
}

export function utilisation(nodeId: string, installed: Record<string, string>) {
  const cmp = COMPONENT_BY_ID[installed[nodeId]]
  const services = servicesOn(nodeId)
  const dmips = services.reduce((n, s) => n + s.dmips, 0)
  const mem = services.reduce((n, s) => n + s.memoryMb, 0)
  return {
    cpu: cmp ? dmips / cmp.dmips : 0,
    mem: cmp ? mem / cmp.memoryMb : 0,
    dmips,
    mem_mb: mem,
    component: cmp,
  }
}
