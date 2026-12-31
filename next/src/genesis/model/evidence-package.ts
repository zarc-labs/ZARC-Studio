// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import type { Contract } from '../types'
import { checkCompatibility, digest, type Campaign } from './compat'
import { COMPONENT_BY_ID, DEFAULT_INSTALLED, SLOTS, SUPPLIER_BY_ID } from './genesis'

export function buildEvidencePackage(installed: Record<string, string>, contracts: Contract[], campaigns: Campaign[], history: { label: string }[]) {
  const changed = SLOTS.filter((s) => installed[s.nodeId] !== DEFAULT_INSTALLED[s.nodeId])
  const before = campaigns.find((c) => digest(c.installed) === digest(DEFAULT_INSTALLED))
  const after = campaigns.find((c) => digest(c.installed) === digest(installed))
  const comparison =
    before && after
      ? after.results.map((r) => {
          const b = before.results.find((x) => x.id === r.id)
          return { test: r.id, name: r.name, unit: r.unit, limit: r.limit, before: b?.value ?? null, after: r.value, delta: b ? +(r.value - b.value).toFixed(2) : null, pass: r.pass }
        })
      : []
  const body = {
    schema: 'zarc-studio.evidence-package/synthetic-v1',
    project: 'Genesis SDV Reference',
    generatedAt: new Date().toISOString(),
    provenance: {
      data: 'synthetic',
      runtime: 'in-browser simulated runtime provider (not native ZARC execution)',
      suppliers: 'fictional',
      disclaimer: 'Demonstration evidence. Not valid for homologation, safety cases, or release decisions.',
    },
    configurationDigest: digest(installed),
    contracts: contracts.map((c) => ({ name: c.name, version: c.version, provider: c.provider, signals: c.signals.length })),
    replacements: changed.map((s) => {
      const from = COMPONENT_BY_ID[DEFAULT_INSTALLED[s.nodeId]]
      const to = COMPONENT_BY_ID[installed[s.nodeId]]
      const check = checkCompatibility(s.nodeId, to.id, contracts)
      return {
        slot: s.nodeId,
        from: { id: from.id, model: from.model, supplier: SUPPLIER_BY_ID[from.supplierId].name },
        to: { id: to.id, model: to.model, supplier: SUPPLIER_BY_ID[to.supplierId].name, firmware: to.firmware },
        admissible: check.ok,
        findings: check.findings.map((f) => ({ level: f.level, area: f.area, title: f.title })),
      }
    }),
    campaigns: { before: before?.id ?? null, after: after?.id ?? null },
    comparison,
    changeHistory: history.map((h) => h.label),
  }
  return { ...body, packageDigest: digest(body) }
}

export function downloadJson(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

