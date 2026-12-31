'use client'

import { cn } from '@/lib/utils'
import { checkCompatibility, impactOf, slotRequirements, type Finding } from '@/lib/zarc/model/compat'
import { CATALOG, COMPONENT_BY_ID, DEFAULT_INSTALLED, SLOTS, SLOT_BY_ID, SUPPLIERS, SUPPLIER_BY_ID, type CatalogComponent } from '@/lib/zarc/model/genesis'
import { useStudio } from '@/lib/zarc/store'
import { Check, RotateCcw, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Btn, PanelHeader, Pill, SectionLabel, Tag } from '../primitives'

const CATEGORY_LABEL: Record<string, string> = {
  'central-compute': 'Central compute',
  'zone-controller': 'Zone controller',
  ecu: 'ECU',
  switch: 'Switch',
  sensor: 'Sensor',
  actuator: 'Actuator',
  os: 'Operating system',
  middleware: 'Middleware',
}

export function CatalogView() {
  const { state, dispatch } = useStudio()
  const [q, setQ] = useState('')
  const [supplier, setSupplier] = useState('all')
  const [onlySlot, setOnlySlot] = useState(true)
  const slot = SLOT_BY_ID[state.catalogSlot]
  const installedId = state.installed[slot.nodeId]

  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    return CATALOG.filter((c) => (supplier === 'all' || c.supplierId === supplier) && (!onlySlot || c.slotKinds.includes(slot.slotKind)) && (!term || `${c.name} ${c.model} ${c.capabilities.join(' ')} ${SUPPLIER_BY_ID[c.supplierId].name}`.toLowerCase().includes(term)))
  }, [q, supplier, onlySlot, slot.slotKind])

  const checks = useMemo(() => Object.fromEntries(list.map((c) => [c.id, checkCompatibility(slot.nodeId, c.id, state.contracts)])), [list, slot.nodeId, state.contracts])
  const compared = state.compare.map((id) => COMPONENT_BY_ID[id]).filter(Boolean)
  const req = slotRequirements(slot.nodeId, state.contracts)
  const impact = impactOf(slot.nodeId, state.contracts)
  const check = state.lastCheck && state.lastCheck.slotId === slot.nodeId ? state.lastCheck : null

  const toggleCompare = (id: string) => dispatch({ type: 'compare', ids: state.compare.includes(id) ? state.compare.filter((x) => x !== id) : [...state.compare, id] })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="Component Catalog" meta={`${CATALOG.length} components · ${SUPPLIERS.length} fictional suppliers`}>
        {installedId !== DEFAULT_INSTALLED[slot.nodeId] ? (
          <Btn variant="outline" size="sm" onClick={() => dispatch({ type: 'install', slotId: slot.nodeId, componentId: DEFAULT_INSTALLED[slot.nodeId] })}>
            <RotateCcw className="size-3.5" aria-hidden />
            Roll back {slot.short}
          </Btn>
        ) : null}
      </PanelHeader>

      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Target slot</span>
          <select value={slot.nodeId} onChange={(e) => dispatch({ type: 'catalogSlot', slotId: e.target.value })} className="h-8 rounded-md border border-border bg-surface px-2 text-sm">
            {SLOTS.map((s) => (
              <option key={s.nodeId} value={s.nodeId}>
                {s.short} · {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="relative flex items-center">
          <span className="sr-only">Search components</span>
          <Search className="pointer-events-none absolute left-2 size-3.5 text-muted-foreground" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search model, capability" className="h-8 w-52 rounded-md border border-border bg-surface pl-7 pr-2 text-sm" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="sr-only">Supplier</span>
          <select value={supplier} onChange={(e) => setSupplier(e.target.value)} className="h-8 rounded-md border border-border bg-surface px-2 text-sm">
            <option value="all">All suppliers</option>
            {SUPPLIERS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <input type="checkbox" checked={onlySlot} onChange={(e) => setOnlySlot(e.target.checked)} className="accent-[var(--primary)]" />
          Only fits {slot.short}
        </label>
      </div>

      <div className="thin-scroll flex min-h-0 flex-1 flex-col gap-6 overflow-auto p-4">
        <section aria-labelledby="slot-req" className="flex flex-col gap-2">
          <h2 id="slot-req" className="label-caps">
            {slot.label} requires
          </h2>
          <div className="flex flex-wrap gap-1.5">
            <Tag>{slot.slotKind}</Tag>
            {req.bus ? <Tag>{req.bus}</Tag> : null}
            <Tag>ASIL {req.asil}</Tag>
            <Tag>≥ {req.dmips.toLocaleString()} DMIPS</Tag>
            <Tag>≥ {req.memoryMb} MB</Tag>
            <Tag>≤ {req.powerBudgetW} W</Tag>
            {req.provides.map((c) => (
              <Tag key={c.id}>provides {c.name} {c.version}</Tag>
            ))}
            {req.consumes.map((c) => (
              <Tag key={c.id}>consumes {c.name} {c.version}</Tag>
            ))}
          </div>
        </section>

        <section aria-labelledby="cands" className="flex flex-col gap-2">
          <h2 id="cands" className="label-caps">
            Candidates · {list.length}
          </h2>
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[46rem] text-sm">
              <thead className="bg-surface text-left text-xs text-muted-foreground">
                <tr>
                  <th className="w-10 px-3 py-2 font-normal"><span className="sr-only">Compare</span></th>
                  <th className="px-3 py-2 font-normal">Component</th>
                  <th className="px-3 py-2 font-normal">Supplier</th>
                  <th className="px-3 py-2 text-right font-normal">DMIPS</th>
                  <th className="px-3 py-2 text-right font-normal">Mem</th>
                  <th className="px-3 py-2 text-right font-normal">Power</th>
                  <th className="px-3 py-2 font-normal">ASIL</th>
                  <th className="px-3 py-2 font-normal">Compatibility</th>
                  <th className="px-3 py-2 font-normal"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => {
                  const r = checks[c.id]
                  const fails = r.findings.filter((f) => f.level === 'fail')
                  const installed = installedId === c.id
                  return (
                    <tr key={c.id} className={cn('border-t border-line', installed && 'bg-primary/5')}>
                      <td className="px-3 py-2">
                        <input type="checkbox" aria-label={`Compare ${c.model}`} checked={state.compare.includes(c.id)} onChange={() => toggleCompare(c.id)} className="accent-[var(--primary)]" />
                      </td>
                      <td className="px-3 py-2">
                        <button type="button" onClick={() => dispatch({ type: 'select', selection: { kind: 'component', id: c.id } })} className="flex flex-col text-left hover:text-primary">
                          <span className="font-medium">{c.model}</span>
                          <span className="text-xs text-muted-foreground">{c.name}</span>
                        </button>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{SUPPLIER_BY_ID[c.supplierId].short}</td>
                      <td className="px-3 py-2 text-right font-mono text-xs">{c.dmips.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right font-mono text-xs">{c.memoryMb >= 1024 ? `${c.memoryMb / 1024} GB` : `${c.memoryMb} MB`}</td>
                      <td className="px-3 py-2 text-right font-mono text-xs">{c.powerW} W</td>
                      <td className="px-3 py-2 font-mono text-xs">{c.asil}</td>
                      <td className="px-3 py-2">
                        {installed ? <Pill tone="info">Installed</Pill> : r.ok ? <Pill tone="ok">Compatible</Pill> : <Pill tone="error" title={fails[0]?.title}>{fails.length} blocking</Pill>}
                      </td>
                      <td className="px-3 py-2">
                        <span className="flex justify-end gap-1">
                          <Btn variant="ghost" size="sm" onClick={() => dispatch({ type: 'checkCompat', slotId: slot.nodeId, componentId: c.id })}>
                            Check
                          </Btn>
                          <Btn variant={r.ok && !installed ? 'primary' : 'outline'} size="sm" disabled={installed} onClick={() => dispatch({ type: 'install', slotId: slot.nodeId, componentId: c.id })}>
                            Install
                          </Btn>
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>

        <div className="grid gap-6 2xl:grid-cols-2">
          <section aria-labelledby="findings" className="flex flex-col gap-2">
            <h2 id="findings" className="label-caps">
              Compatibility report
            </h2>
            {check ? <FindingsReport componentId={check.componentId} ok={check.ok} findings={check.findings} /> : <p className="text-sm text-muted-foreground">Choose Check on a candidate to see every obligation it meets or breaks.</p>}
          </section>

          <section aria-labelledby="impact" className="flex flex-col gap-2">
            <h2 id="impact" className="label-caps">
              Affected by replacing {slot.short}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <ImpactList title="Hosted services" items={impact.services.map((s) => ({ id: s.id, label: s.name, meta: `ASIL ${s.asil}`, onClick: () => dispatch({ type: 'select', selection: { kind: 'service', id: s.id } }) }))} />
              <ImpactList title="Dependent services" items={impact.dependents.map((s) => ({ id: s.id, label: s.name, meta: SLOT_BY_ID[s.host]?.short ?? s.host, onClick: () => dispatch({ type: 'select', selection: { kind: 'service', id: s.id } }) }))} />
              <ImpactList title="Signals" items={impact.signals.map((s) => ({ id: s.id, label: s.name, meta: s.unit, onClick: () => dispatch({ type: 'select', selection: { kind: 'signal', id: s.id } }) }))} />
              <ImpactList title="Vehicle functions" items={impact.functions.map((f) => ({ id: f.id, label: f.name, meta: f.domain }))} />
            </div>
          </section>
        </div>

        {compared.length ? (
          <section aria-labelledby="cmp" className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 id="cmp" className="label-caps">
                Specification comparison
              </h2>
              <Btn variant="ghost" size="sm" onClick={() => dispatch({ type: 'compare', ids: [] })}>
                Clear
              </Btn>
            </div>
            <CompareTable items={compared} slotId={slot.nodeId} />
          </section>
        ) : null}
      </div>
    </div>
  )
}

function FindingsReport({ componentId, ok, findings }: { componentId: string; ok: boolean; findings: Finding[] }) {
  const c = COMPONENT_BY_ID[componentId]
  const sorted = [...findings].sort((a, b) => (a.level === b.level ? 0 : a.level === 'fail' ? -1 : b.level === 'fail' ? 1 : a.level === 'warn' ? -1 : 1))
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{c.model}</span>
        {ok ? <Pill tone="ok">Replacement admissible</Pill> : <Pill tone="error">Replacement refused</Pill>}
      </div>
      <ul className="flex flex-col">
        {sorted.map((f) => (
          <li key={f.id} className="flex items-start gap-2 border-t border-line py-1.5 first:border-t-0">
            {f.level === 'pass' ? <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-label="Pass" /> : <X className={cn('mt-0.5 size-3.5 shrink-0', f.level === 'fail' ? 'text-destructive' : 'text-warning')} aria-label={f.level === 'fail' ? 'Fail' : 'Warning'} />}
            <span className="flex min-w-0 flex-col">
              <span className={cn('text-sm', f.level === 'fail' && 'text-destructive', f.level === 'warn' && 'text-warning')}>
                <span className="font-mono text-xs text-muted-foreground">{f.area} · </span>
                {f.title}
              </span>
              {f.level !== 'pass' ? <span className="text-xs leading-relaxed text-muted-foreground">{f.detail}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ImpactList({ title, items }: { title: string; items: { id: string; label: string; meta?: string; onClick?: () => void }[] }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-line p-2.5">
      <SectionLabel>
        {title} · {items.length}
      </SectionLabel>
      {items.length === 0 ? <p className="text-xs text-muted-foreground">None</p> : null}
      <ul className="flex flex-col">
        {items.map((i) => (
          <li key={i.id}>
            {i.onClick ? (
              <button type="button" onClick={i.onClick} className="flex w-full items-center justify-between gap-2 py-0.5 text-left text-sm hover:text-primary">
                <span className="truncate">{i.label}</span>
                <span className="font-mono text-xs text-muted-foreground">{i.meta}</span>
              </button>
            ) : (
              <span className="flex items-center justify-between gap-2 py-0.5 text-sm">
                <span className="truncate">{i.label}</span>
                <span className="font-mono text-xs text-muted-foreground">{i.meta}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

function CompareTable({ items, slotId }: { items: CatalogComponent[]; slotId: string }) {
  const { state } = useStudio()
  const rows: { k: string; v: (c: CatalogComponent) => string }[] = [
    { k: 'Supplier', v: (c) => SUPPLIER_BY_ID[c.supplierId].name },
    { k: 'Category', v: (c) => CATEGORY_LABEL[c.category] },
    { k: 'Processor', v: (c) => c.soc },
    { k: 'Firmware', v: (c) => c.firmware },
    { k: 'Compute', v: (c) => `${c.dmips.toLocaleString()} DMIPS` },
    { k: 'Memory', v: (c) => `${c.memoryMb} MB` },
    { k: 'Power', v: (c) => `${c.powerW} W` },
    { k: 'ASIL capability', v: (c) => c.asil },
    { k: 'Networks', v: (c) => c.buses.join(', ') },
    { k: 'Processing latency', v: (c) => `${c.processingMs} ms` },
    { k: 'Provides', v: (c) => c.provides.map((p) => `${p.contract} ${p.version}`).join(', ') || '—' },
    { k: 'Consumes', v: (c) => c.consumes.map((p) => `${p.contract} ${p.version}`).join(', ') || '—' },
    { k: 'vehicle.speed unit', v: (c) => c.provides.flatMap((p) => p.signals ?? []).find((s) => s.name === 'vehicle.speed')?.unit ?? '—' },
    { k: 'Capabilities', v: (c) => c.capabilities.join(', ') },
    { k: 'License', v: (c) => c.license },
    { k: `Fits ${SLOT_BY_ID[slotId].short}`, v: (c) => (checkCompatibility(slotId, c.id, state.contracts).ok ? 'Yes' : 'No') },
  ]
  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full min-w-[40rem] text-sm">
        <thead className="bg-surface text-left">
          <tr>
            <th className="w-40 px-3 py-2 text-xs font-normal text-muted-foreground">Property</th>
            {items.map((c) => (
              <th key={c.id} className="px-3 py-2 font-medium">
                {c.model}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const vals = items.map(r.v)
            const differs = new Set(vals).size > 1
            return (
              <tr key={r.k} className="border-t border-line">
                <th scope="row" className="px-3 py-1.5 text-left text-xs font-normal text-muted-foreground">
                  {r.k}
                </th>
                {vals.map((v, i) => (
                  <td key={items[i].id} className={cn('px-3 py-1.5 font-mono text-xs', differs && 'text-foreground', !differs && 'text-muted-foreground', v === 'No' && 'text-destructive')}>
                    {v}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
