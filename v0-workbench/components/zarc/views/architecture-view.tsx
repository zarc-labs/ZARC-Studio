'use client'

import { cn } from '@/lib/utils'
import { checkCompatibility, digest, impactOf, utilisation } from '@/lib/zarc/model/compat'
import { COMPONENT_BY_ID, DEFAULT_INSTALLED, SLOTS, SLOT_BY_ID, SUPPLIER_BY_ID, servicesOn } from '@/lib/zarc/model/genesis'
import { useStudio } from '@/lib/zarc/store'
import { Camera, Download, LayoutGrid, Redo2, RotateCcw, Undo2 } from 'lucide-react'
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { Btn, Pill, PanelHeader, SectionLabel, Segmented, Tag } from '../primitives'

type Pos = Record<string, { x: number; y: number }>

const AUTO: Pos = {
  hpc: { x: 480, y: 250 },
  'zc-cab': { x: 480, y: 90 },
  ivi: { x: 480, y: 410 },
  'zc-fl': { x: 690, y: 150 },
  'zc-fr': { x: 690, y: 350 },
  'zc-rl': { x: 270, y: 150 },
  'zc-rr': { x: 270, y: 350 },
  esc: { x: 870, y: 350 },
  bms: { x: 90, y: 150 },
  'inv-r': { x: 90, y: 350 },
}

const EDGES: { a: string; b: string; kind: 'backbone' | 'ring' | 'can' }[] = [
  { a: 'hpc', b: 'zc-fl', kind: 'backbone' },
  { a: 'hpc', b: 'zc-fr', kind: 'backbone' },
  { a: 'hpc', b: 'zc-rl', kind: 'backbone' },
  { a: 'hpc', b: 'zc-rr', kind: 'backbone' },
  { a: 'hpc', b: 'zc-cab', kind: 'backbone' },
  { a: 'hpc', b: 'ivi', kind: 'backbone' },
  { a: 'zc-fl', b: 'zc-fr', kind: 'ring' },
  { a: 'zc-fr', b: 'zc-rr', kind: 'ring' },
  { a: 'zc-rr', b: 'zc-rl', kind: 'ring' },
  { a: 'zc-rl', b: 'zc-fl', kind: 'ring' },
  { a: 'esc', b: 'zc-fr', kind: 'can' },
  { a: 'bms', b: 'zc-rl', kind: 'can' },
  { a: 'inv-r', b: 'zc-rr', kind: 'can' },
]

const POWER: { from: string; to: string }[] = [
  { from: 'zc-fr', to: 'esc' },
  { from: 'zc-rl', to: 'bms' },
  { from: 'zc-rr', to: 'inv-r' },
  { from: 'zc-cab', to: 'ivi' },
]

type Layer = 'network' | 'power' | 'services'

export function ArchitectureView() {
  const { state, dispatch } = useStudio()
  const [pos, setPos] = useState<Pos>(AUTO)
  const [layer, setLayer] = useState<Layer>('network')
  const [style, setStyle] = useState<'zonal' | 'domain' | 'distributed' | 'centralized' | 'hybrid'>('zonal')
  const [snapName, setSnapName] = useState('')
  const [diffWith, setDiffWith] = useState<string>('reference')
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null)
  const selected = state.selection?.kind === 'node' && SLOT_BY_ID[state.selection.id] ? state.selection.id : null

  const validation = useMemo(
    () => SLOTS.map((s) => ({ slot: s, result: checkCompatibility(s.nodeId, state.installed[s.nodeId], state.contracts) })),
    [state.installed, state.contracts],
  )
  const issues = validation.flatMap((v) => v.result.findings.filter((f) => f.level !== 'pass').map((f) => ({ ...f, slot: v.slot })))

  const diffBase = diffWith === 'reference' ? DEFAULT_INSTALLED : state.snapshots.find((x) => x.id === diffWith)?.installed ?? DEFAULT_INSTALLED
  const diff = SLOTS.filter((s) => diffBase[s.nodeId] !== state.installed[s.nodeId])

  const toSvg = (e: RPointerEvent) => {
    const m = svg.current?.getScreenCTM()
    if (!m) return { x: 0, y: 0 }
    return { x: (e.clientX - m.e) / m.a, y: (e.clientY - m.f) / m.d }
  }

  const onDown = (id: string) => (e: RPointerEvent<SVGGElement>) => {
    const p = toSvg(e)
    drag.current = { id, dx: p.x - pos[id].x, dy: p.y - pos[id].y, moved: false }
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }
  const onMove = (e: RPointerEvent<SVGGElement>) => {
    const d = drag.current
    if (!d) return
    const p = toSvg(e)
    d.moved = true
    setPos((prev) => ({ ...prev, [d.id]: { x: Math.max(60, Math.min(900, p.x - d.dx)), y: Math.max(40, Math.min(460, p.y - d.dy)) } }))
  }
  const onUp = (id: string) => () => {
    const d = drag.current
    drag.current = null
    if (!d?.moved) dispatch({ type: 'select', selection: { kind: 'node', id } })
  }

  const exportArch = () => {
    const data = {
      schema: 'zarc-studio.architecture/synthetic-v1',
      project: 'Genesis SDV Reference',
      style,
      digest: digest(state.installed),
      slots: SLOTS.map((s) => {
        const c = COMPONENT_BY_ID[state.installed[s.nodeId]]
        return { slot: s.nodeId, label: s.label, component: c.id, model: c.model, supplier: SUPPLIER_BY_ID[c.supplierId].name, firmware: c.firmware, services: servicesOn(s.nodeId).map((x) => x.name), position: pos[s.nodeId] }
      }),
      connections: EDGES,
      provenance: 'synthetic demonstration data',
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `genesis-architecture-${data.digest}.json`
    a.click()
    URL.revokeObjectURL(url)
    dispatch({ type: 'toast', text: 'Architecture exported as JSON' })
  }

  const impact = selected ? impactOf(selected, state.contracts) : null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="E/E Architecture" meta={`Genesis · ${SLOTS.length} hardware nodes · ${digest(state.installed)}`}>
        <Btn variant="ghost" size="icon" aria-label="Undo" disabled={!state.past.length} onClick={() => dispatch({ type: 'undo' })} title={state.past.at(-1)?.label}>
          <Undo2 className="size-4" aria-hidden />
        </Btn>
        <Btn variant="ghost" size="icon" aria-label="Redo" disabled={!state.future.length} onClick={() => dispatch({ type: 'redo' })} title={state.future[0]?.label}>
          <Redo2 className="size-4" aria-hidden />
        </Btn>
        <Btn variant="ghost" size="sm" onClick={() => setPos(AUTO)}>
          <LayoutGrid className="size-3.5" aria-hidden />
          Auto layout
        </Btn>
        <Btn variant="outline" size="sm" onClick={exportArch}>
          <Download className="size-3.5" aria-hidden />
          Export
        </Btn>
      </PanelHeader>

      <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            <Segmented
              label="Architecture pattern"
              value={style}
              onChange={(v) => {
                setStyle(v)
                if (v !== 'zonal') dispatch({ type: 'toast', text: `${v} pattern shown as reference only · Genesis is modelled zonal` })
              }}
              options={[
                { value: 'zonal', label: 'Zonal' },
                { value: 'domain', label: 'Domain' },
                { value: 'distributed', label: 'Distributed' },
                { value: 'centralized', label: 'Central' },
                { value: 'hybrid', label: 'Hybrid' },
              ]}
            />
            <Segmented label="Overlay" value={layer} onChange={setLayer} options={[{ value: 'network', label: 'Network' }, { value: 'power', label: 'Power' }, { value: 'services', label: 'Services' }]} />
            <span className="ml-auto text-xs text-muted-foreground">Drag nodes to reposition · click to inspect</span>
          </div>

          <div className="canvas-grid relative min-h-72 flex-1 overflow-hidden">
            {style !== 'zonal' ? (
              <p className="absolute left-3 top-3 z-10 rounded-sm border border-dashed border-border bg-surface px-2 py-1 text-xs text-muted-foreground">
                {style} pattern: reference template only. Genesis instance remains zonal.
              </p>
            ) : null}
            <svg ref={svg} viewBox="0 0 960 500" className="size-full" role="group" aria-label="Genesis E/E architecture canvas">
              {EDGES.map((e) => {
                const a = pos[e.a]
                const b = pos[e.b]
                const hot = selected && (e.a === selected || e.b === selected)
                return (
                  <line
                    key={`${e.a}-${e.b}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={hot ? 'var(--primary)' : e.kind === 'can' ? 'var(--blueprint)' : 'var(--border)'}
                    strokeWidth={e.kind === 'backbone' ? 2 : 1.25}
                    strokeDasharray={e.kind === 'ring' ? '6 5' : undefined}
                    opacity={layer === 'network' ? 1 : 0.35}
                  />
                )
              })}
              {layer === 'power'
                ? POWER.map((p) => {
                    const a = pos[p.from]
                    const b = pos[p.to]
                    const w = COMPONENT_BY_ID[state.installed[p.to]].powerW
                    const mx = (a.x + b.x) / 2
                    const my = (a.y + b.y) / 2
                    return (
                      <g key={p.to}>
                        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--warning)" strokeWidth="1.5" strokeDasharray="2 4" />
                        <text x={mx} y={my - 6} textAnchor="middle" className="fill-warning font-mono text-[11px]">
                          {w} W / {SLOT_BY_ID[p.to].powerBudgetW} W
                        </text>
                      </g>
                    )
                  })
                : null}
              {SLOTS.map((s) => {
                const p = pos[s.nodeId]
                const c = COMPONENT_BY_ID[state.installed[s.nodeId]]
                const u = utilisation(s.nodeId, state.installed)
                const changed = DEFAULT_INSTALLED[s.nodeId] !== c.id
                const bad = validation.find((v) => v.slot.nodeId === s.nodeId)?.result.ok === false
                const sel = selected === s.nodeId
                const w = s.slotKind === 'central-compute' || s.slotKind === 'cockpit' ? 150 : 124
                const svcs = servicesOn(s.nodeId)
                return (
                  <g
                    key={s.nodeId}
                    className="svg-hit cursor-grab active:cursor-grabbing"
                    transform={`translate(${p.x - w / 2} ${p.y - 30})`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${s.label}, ${c.model} by ${SUPPLIER_BY_ID[c.supplierId].short}, CPU ${Math.round(u.cpu * 100)}%${bad ? ', has blocking findings' : ''}`}
                    aria-pressed={sel}
                    onPointerDown={onDown(s.nodeId)}
                    onPointerMove={onMove}
                    onPointerUp={onUp(s.nodeId)}
                    onKeyDown={(e) => {
                      const step = e.shiftKey ? 30 : 10
                      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
                      if (d) {
                        e.preventDefault()
                        setPos((prev) => ({ ...prev, [s.nodeId]: { x: prev[s.nodeId].x + d[0], y: prev[s.nodeId].y + d[1] } }))
                      } else if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        dispatch({ type: 'select', selection: { kind: 'node', id: s.nodeId } })
                      }
                    }}
                  >
                    <rect className="focus-ring" x="-4" y="-4" width={w + 8} height="68" rx="7" fill="none" stroke="var(--ring)" strokeWidth="2" />
                    <rect width={w} height="60" rx="5" fill="var(--surface)" stroke={bad ? 'var(--destructive)' : sel ? 'var(--primary)' : changed ? 'var(--warning)' : 'var(--border)'} strokeWidth={sel ? 2 : 1.25} />
                    <text x="10" y="18" className="fill-foreground font-mono text-[12px] font-medium">
                      {s.short}
                    </text>
                    <text x={w - 10} y="18" textAnchor="end" className="fill-muted-foreground font-mono text-[10px]">
                      {SUPPLIER_BY_ID[c.supplierId].short}
                    </text>
                    <text x="10" y="34" className="fill-muted-foreground text-[11px]">
                      {layer === 'services' ? `${svcs.length} service${svcs.length === 1 ? '' : 's'}` : c.model}
                    </text>
                    <rect x="10" y="44" width={w - 20} height="4" rx="2" fill="var(--surface-2)" />
                    <rect x="10" y="44" width={Math.max(2, Math.min(1, u.cpu) * (w - 20))} height="4" rx="2" fill={u.cpu > 0.75 ? 'var(--warning)' : 'var(--primary)'} />
                    <text x={w - 10} y="34" textAnchor="end" className="fill-muted-foreground font-mono text-[10px]">
                      {Math.round(u.cpu * 100)}% CPU
                    </text>
                  </g>
                )
              })}
            </svg>
            <ul className="absolute bottom-2 left-3 flex flex-wrap gap-3 text-xs text-muted-foreground" aria-label="Legend">
              <li className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-border" aria-hidden /> 1000BASE-T1 backbone</li>
              <li className="flex items-center gap-1.5"><span className="h-px w-4 border-t border-dashed border-border" aria-hidden /> Ring</li>
              <li className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-blueprint" aria-hidden /> CAN-FD</li>
              <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm border border-warning" aria-hidden /> Changed from reference</li>
            </ul>
          </div>
        </div>

        <aside className="thin-scroll flex max-h-[45vh] shrink-0 flex-col gap-5 overflow-auto border-t border-line p-4 xl:max-h-none xl:w-80 xl:border-l xl:border-t-0" aria-label="Architecture analysis">
          <section className="flex flex-col gap-2">
            <SectionLabel>Validation</SectionLabel>
            {issues.length === 0 ? (
              <Pill tone="ok" className="self-start">All {SLOTS.length} nodes satisfy declared constraints</Pill>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {issues.slice(0, 8).map((f) => (
                  <li key={`${f.slot.nodeId}-${f.id}`} className="flex flex-col gap-0.5 rounded-md border border-line px-2 py-1.5">
                    <span className={cn('text-sm', f.level === 'fail' ? 'text-destructive' : 'text-warning')}>
                      {f.slot.short} · {f.title}
                    </span>
                    <span className="text-xs leading-relaxed text-muted-foreground">{f.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {impact && selected ? (
            <section className="flex flex-col gap-2">
              <SectionLabel>Change impact · {SLOT_BY_ID[selected].short}</SectionLabel>
              <p className="text-xs leading-relaxed text-muted-foreground">Removing or replacing this node affects:</p>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-md border border-line p-2"><dt className="text-xs text-muted-foreground">Hosted services</dt><dd className="font-mono">{impact.services.length}</dd></div>
                <div className="rounded-md border border-line p-2"><dt className="text-xs text-muted-foreground">Dependent services</dt><dd className="font-mono">{impact.dependents.length}</dd></div>
                <div className="rounded-md border border-line p-2"><dt className="text-xs text-muted-foreground">Provided signals</dt><dd className="font-mono">{impact.signals.length}</dd></div>
                <div className="rounded-md border border-line p-2"><dt className="text-xs text-muted-foreground">Network links</dt><dd className="font-mono">{impact.links.length}</dd></div>
              </dl>
              <div className="flex flex-wrap gap-1">
                {impact.functions.map((f) => (
                  <Tag key={f.id}>{f.name}</Tag>
                ))}
              </div>
              <Btn variant="outline" size="sm" className="self-start" onClick={() => { dispatch({ type: 'catalogSlot', slotId: selected }); dispatch({ type: 'view', view: 'catalog' }) }}>
                Find alternatives in catalog
              </Btn>
            </section>
          ) : null}

          <section className="flex flex-col gap-2">
            <SectionLabel>Snapshots</SectionLabel>
            <form
              className="flex gap-1.5"
              onSubmit={(e) => {
                e.preventDefault()
                const name = snapName.trim() || `Snapshot ${state.snapshots.length + 1}`
                dispatch({ type: 'snapshot', name: name.slice(0, 40) })
                setSnapName('')
              }}
            >
              <label className="sr-only" htmlFor="snap-name">Snapshot name</label>
              <input id="snap-name" value={snapName} maxLength={40} onChange={(e) => setSnapName(e.target.value)} placeholder="Name this configuration" className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-sm" />
              <Btn type="submit" variant="outline" size="md" aria-label="Save snapshot">
                <Camera className="size-3.5" aria-hidden />
              </Btn>
            </form>
            {state.snapshots.length ? (
              <ul className="flex flex-col">
                {state.snapshots.map((sn) => (
                  <li key={sn.id} className="flex items-center justify-between gap-2 border-t border-line py-1.5 text-sm first:border-t-0">
                    <span className="min-w-0 truncate">{sn.name}</span>
                    <span className="flex gap-1">
                      <Btn variant="ghost" size="sm" onClick={() => dispatch({ type: 'restoreSnapshot', id: sn.id })}>Restore</Btn>
                      <Btn variant="ghost" size="sm" onClick={() => dispatch({ type: 'deleteSnapshot', id: sn.id })} aria-label={`Delete ${sn.name}`}>×</Btn>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No snapshots yet. Snapshots persist in this browser.</p>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <SectionLabel>Compare with</SectionLabel>
              <label className="sr-only" htmlFor="diff-base">Comparison baseline</label>
              <select id="diff-base" value={diffWith} onChange={(e) => setDiffWith(e.target.value)} className="h-7 max-w-40 rounded-md border border-border bg-surface px-1.5 text-xs">
                <option value="reference">Reference</option>
                {state.snapshots.map((sn) => (
                  <option key={sn.id} value={sn.id}>{sn.name}</option>
                ))}
              </select>
            </div>
            {diff.length === 0 ? (
              <p className="text-xs text-muted-foreground">Identical hardware allocation.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {diff.map((s) => {
                  const a = COMPONENT_BY_ID[diffBase[s.nodeId]]
                  const b = COMPONENT_BY_ID[state.installed[s.nodeId]]
                  return (
                    <li key={s.nodeId} className="rounded-md border border-line p-2 text-sm">
                      <div className="font-mono text-xs text-muted-foreground">{s.short}</div>
                      <div>
                        <span className="text-muted-foreground line-through">{a.model}</span> → <span className="text-warning">{b.model}</span>
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {a.dmips}→{b.dmips} DMIPS · {a.memoryMb}→{b.memoryMb} MB · {a.powerW}→{b.powerW} W
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            {diff.length ? (
              <Btn variant="ghost" size="sm" className="self-start" onClick={() => dispatch({ type: 'restoreDefaults' })}>
                <RotateCcw className="size-3.5" aria-hidden />
                Restore reference
              </Btn>
            ) : null}
          </section>

          <section className="flex flex-col gap-1">
            <SectionLabel>History</SectionLabel>
            {state.past.length ? (
              <ol className="flex flex-col text-xs text-muted-foreground">
                {state.past.slice(-6).reverse().map((h, i) => (
                  <li key={i} className="border-t border-line py-1 first:border-t-0">{h.label}</li>
                ))}
              </ol>
            ) : (
              <p className="text-xs text-muted-foreground">No architecture changes in this session.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}
