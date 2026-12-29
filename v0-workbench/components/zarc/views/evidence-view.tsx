'use client'

import { cn } from '@/lib/utils'
import { findSpec } from '@/lib/zarc/contracts'
import { sampleSignal } from '@/lib/zarc/engine'
import { exportCsv, exportJson, REQUIREMENTS, RUNS, sessionRun, verdict, type Requirement, type Run } from '@/lib/zarc/evidence'
import { FAULT_BY_ID } from '@/lib/zarc/faults'
import { useSession, useStudio } from '@/lib/zarc/store'
import { Download } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { Btn, PanelHeader, Pill, SectionLabel, SyntheticBadge } from '../primitives'

function fmt(req: Requirement, v: number | null) {
  return v === null ? '—' : v.toFixed(req.digits)
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function EvidenceView() {
  const { state, dispatch } = useStudio()
  const { project, active } = useSession()
  const session = useMemo(() => {
    const oor = state.contracts.flatMap((c) => c.signals).filter((s) => {
      const f = findSpec(state.contracts, s.id)
      return f ? sampleSignal(f.spec, state.t, active, state.run !== 'stopped').outOfRange : false
    }).length
    return sessionRun(state.faultLog, state.t, oor)
  }, [state.faultLog, state.t, state.contracts, state.run, active])
  const runs: Run[] = state.mode === 'live' && state.faultLog.length + state.t > 0 ? [...RUNS, session] : RUNS
  const [aId, setA] = useState(RUNS[0].id)
  const [bId, setB] = useState(RUNS[2].id)
  const a = runs.find((r) => r.id === aId) ?? runs[0]
  const b = runs.find((r) => r.id === bId) ?? runs[runs.length - 1]

  const exportAs = (kind: 'json' | 'csv') => {
    const base = `zarc-evidence_${a.id}_vs_${b.id}_SYNTHETIC`
    if (kind === 'json') download(`${base}.json`, exportJson(a, b, project.name), 'application/json')
    else download(`${base}.csv`, exportCsv(a, b), 'text/csv')
    dispatch({ type: 'toast', text: `Exported ${kind.toUpperCase()} · labelled synthetic demo data` })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="Evidence comparison" meta="Requirement verdicts across runs">
        <Btn size="sm" onClick={() => exportAs('csv')}>
          <Download className="size-3.5" aria-hidden />
          CSV
        </Btn>
        <Btn size="sm" variant="primary" onClick={() => exportAs('json')}>
          <Download className="size-3.5" aria-hidden />
          Export JSON
        </Btn>
      </PanelHeader>
      <div className="thin-scroll min-h-0 flex-1 overflow-auto">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-6 py-6">
          <div className="grid gap-4 md:grid-cols-2">
            <RunPicker label="Baseline (A)" runs={runs} value={a.id} onChange={setA} run={a} />
            <RunPicker label="Candidate (B)" runs={runs} value={b.id} onChange={setB} run={b} />
          </div>

          <section aria-labelledby="req-title">
            <div className="mb-3 flex items-center justify-between gap-4">
              <h3 id="req-title" className="label-caps">Requirements</h3>
              <SyntheticBadge />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm">
                <caption className="sr-only">Requirement verdicts for run A and run B, with delta. Synthetic demo values.</caption>
                <thead>
                  <tr className="border-y border-line text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-normal">Requirement</th>
                    <th scope="col" className="py-2 pr-3 text-right font-normal">Limit</th>
                    <th scope="col" className="py-2 pr-3 text-right font-normal">A · {a.id}</th>
                    <th scope="col" className="py-2 pr-3 text-right font-normal">B · {b.id}</th>
                    <th scope="col" className="py-2 text-right font-normal">Δ B − A</th>
                  </tr>
                </thead>
                <tbody>
                  {REQUIREMENTS.map((r) => {
                    const va = a.kpis[r.key]
                    const vb = b.kpis[r.key]
                    const delta = va !== null && vb !== null ? vb - va : null
                    const worse = delta !== null && (r.better === 'lower' ? delta > 0 : delta < 0)
                    return (
                      <tr key={r.id} className="border-b border-line">
                        <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                          <span className="block">{r.label}</span>
                          <span className="font-mono text-xs text-muted-foreground">{r.id}</span>
                        </th>
                        <td className="py-2.5 pr-3 text-right font-mono text-xs text-muted-foreground">
                          {r.limit === null ? 'info' : `≤ ${r.limit} ${r.unit}`}
                        </td>
                        <Cell req={r} v={va} />
                        <Cell req={r} v={vb} />
                        <td className={cn('py-2.5 text-right font-mono text-xs tabular-nums', delta ? (worse ? 'text-warning' : 'text-success') : 'text-muted-foreground')}>
                          {delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(r.digits)} ${r.unit}`}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="hist-title" className="flex flex-col gap-3">
            <h3 id="hist-title" className="label-caps">Backbone latency distribution · ms</h3>
            <Histogram a={a} b={b} />
          </section>

          <p className="text-xs leading-relaxed text-muted-foreground">
            Exports carry a provenance header stating the data is synthetic and generated by this prototype. They are not hardware, HIL or test-bench evidence and must not be used for homologation.
          </p>
        </div>
      </div>
    </div>
  )
}

function Cell({ req, v }: { req: Requirement; v: number | null }) {
  const vd = verdict(req, v)
  return (
    <td className="py-2.5 pr-3 text-right">
      <span className="inline-flex items-center justify-end gap-2">
        <span className="font-mono text-xs tabular-nums">
          {fmt(req, v)} <span className="text-muted-foreground">{v === null ? '' : req.unit}</span>
        </span>
        {vd === 'n/a' ? <Pill tone="info">n/a</Pill> : <Pill tone={vd === 'pass' ? 'ok' : 'error'}>{vd}</Pill>}
      </span>
    </td>
  )
}

function RunPicker({ label, runs, value, onChange, run }: { label: string; runs: Run[]; value: string; onChange: (id: string) => void; run: Run }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface/50 p-4">
      <label htmlFor={id} className="label-caps">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
        {runs.map((r) => (
          <option key={r.id} value={r.id}>
            {r.id} · {r.name}
          </option>
        ))}
      </select>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">Source</dt>
        <dd className="font-mono">{run.source}</dd>
        <dt className="text-muted-foreground">Date</dt>
        <dd className="font-mono">{run.date}</dd>
        <dt className="text-muted-foreground">Faults</dt>
        <dd>{run.faults.length ? run.faults.map((f) => FAULT_BY_ID[f]?.name ?? f).join(', ') : 'none'}</dd>
      </dl>
    </div>
  )
}

function Histogram({ a, b }: { a: Run; b: Run }) {
  const max = Math.max(...a.histogram, ...b.histogram, 1)
  const bins = a.histogram.length
  return (
    <figure className="flex flex-col gap-2">
      <div className="flex h-40 items-end gap-1 border-b border-line" role="img" aria-label={`Latency histogram. A ${a.id} versus B ${b.id}, 16 bins of 0.25 ms from 0 to 4 ms.`}>
        {Array.from({ length: bins }, (_, i) => (
          <div key={i} className="flex h-full flex-1 items-end gap-px">
            <div className="flex-1 rounded-t-sm bg-blueprint/60" style={{ height: `${(a.histogram[i] / max) * 100}%` }} />
            <div className="flex-1 rounded-t-sm bg-primary" style={{ height: `${(b.histogram[i] / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="flex justify-between font-mono text-xs text-muted-foreground">
        <span>0</span>
        <span>1</span>
        <span>2</span>
        <span>3</span>
        <span>4 ms</span>
      </div>
      <figcaption className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-blueprint/60" />A · {a.id}</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-primary" />B · {b.id}</span>
        <SectionLabel className="ml-auto">frames per bin, relative</SectionLabel>
      </figcaption>
    </figure>
  )
}
