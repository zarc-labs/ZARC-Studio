'use client'

import { cn } from '@/lib/utils'
import { contractErrorCount, isNumericType, validateSpec, type SpecErrors } from '@/lib/zarc/contracts'
import { useStudio } from '@/lib/zarc/store'
import type { Asil, Contract, SignalSpec, SignalType } from '@/lib/zarc/types'
import { NODE_BY_ID } from '@/lib/zarc/vehicle'
import { AlertTriangle, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { Btn, PanelHeader, Pill, SectionLabel, Tag } from '../primitives'

const TYPES: SignalType[] = ['float32', 'int16', 'uint8', 'uint16', 'bool', 'enum']
const ASILS: Asil[] = ['QM', 'A', 'B', 'C', 'D']

export function ContractsView() {
  const { state, dispatch } = useStudio()
  const sel = state.selection
  const selectedId =
    sel?.kind === 'contract' ? sel.id : sel?.kind === 'signal' ? state.contracts.find((c) => c.signals.some((s) => s.id === sel.id))?.id : undefined
  const contract = state.contracts.find((c) => c.id === selectedId) ?? state.contracts[0]
  const focusSignal = sel?.kind === 'signal' ? sel.id : undefined

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="Signal contracts" meta={`${state.contracts.length} contracts · edits stay in this browser session`} />
      <div className="grid min-h-0 flex-1 md:grid-cols-[16rem_1fr]">
        <nav aria-label="Contracts" className="thin-scroll overflow-auto border-b border-line md:border-b-0 md:border-r">
          <ul className="flex flex-col py-2">
            {state.contracts.map((c) => {
              const errs = contractErrorCount(c)
              const current = c.id === contract.id
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-current={current ? 'true' : undefined}
                    onClick={() => dispatch({ type: 'select', selection: { kind: 'contract', id: c.id } })}
                    className={cn('flex w-full flex-col gap-0.5 px-4 py-2.5 text-left transition-colors hover:bg-surface', current && 'bg-surface shadow-[inset_2px_0_0_var(--primary)]')}
                  >
                    <span className="flex items-center justify-between gap-2 text-sm">
                      {c.name}
                      {errs ? <Pill tone="error">{errs}</Pill> : null}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      v{c.version} · {c.transport} · {c.signals.length} signals
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
        <ContractEditor key={contract.id + contract.version} contract={contract} focusSignal={focusSignal} />
      </div>
    </div>
  )
}

function ContractEditor({ contract, focusSignal }: { contract: Contract; focusSignal?: string }) {
  const { dispatch } = useStudio()
  const [draft, setDraft] = useState<Contract>(contract)
  const [activeId, setActiveId] = useState(focusSignal ?? contract.signals[0]?.id)
  const [attempted, setAttempted] = useState(false)
  const dirty = JSON.stringify(draft) !== JSON.stringify(contract)
  const errorsById = useMemo(() => Object.fromEntries(draft.signals.map((s) => [s.id, validateSpec(s, draft.signals)])) as Record<string, SpecErrors>, [draft])
  const totalErrors = Object.values(errorsById).reduce((n, e) => n + Object.keys(e).length, 0)
  const active = draft.signals.find((s) => s.id === activeId) ?? draft.signals[0]

  const update = (patch: Partial<SignalSpec>) => setDraft((d) => ({ ...d, signals: d.signals.map((s) => (s.id === active.id ? { ...s, ...patch } : s)) }))
  const add = () => {
    const id = `sig-new-${Date.now().toString(36)}`
    const s: SignalSpec = { id, name: '', type: 'float32', unit: '', min: 0, max: 100, periodMs: 100, latencyBudgetMs: 20, asil: 'QM', enumValues: [], description: '' }
    setDraft((d) => ({ ...d, signals: [...d.signals, s] }))
    setActiveId(id)
  }
  const remove = () => {
    const rest = draft.signals.filter((s) => s.id !== active.id)
    setDraft((d) => ({ ...d, signals: rest }))
    setActiveId(rest[0]?.id)
  }
  const save = () => {
    setAttempted(true)
    if (totalErrors) {
      const first = draft.signals.find((s) => Object.keys(errorsById[s.id]).length)
      if (first) setActiveId(first.id)
      return
    }
    const [maj, min, patch] = draft.version.split('.').map(Number)
    dispatch({ type: 'saveContract', contract: { ...draft, version: `${maj}.${min}.${(patch || 0) + 1}` } })
  }

  return (
    <div className="thin-scroll flex min-h-0 flex-col overflow-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-6 py-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-medium">{draft.name}</h2>
          <p className="font-mono text-xs text-muted-foreground">
            v{draft.version} · {draft.transport} · provider {NODE_BY_ID[draft.provider]?.short ?? draft.provider} → {draft.consumers.map((c) => NODE_BY_ID[c]?.short ?? c).join(', ')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {dirty ? <Tag>unsaved</Tag> : null}
          <Btn size="sm" variant="ghost" onClick={() => { setDraft(contract); setAttempted(false) }} disabled={!dirty}>
            <RotateCcw className="size-3.5" aria-hidden />
            Revert
          </Btn>
          <Btn size="sm" variant="primary" onClick={save} disabled={!dirty} aria-describedby="save-status">
            Save as v{bump(draft.version)}
          </Btn>
        </div>
      </div>

      <div id="save-status" role="status" aria-live="polite" className="px-6">
        {totalErrors ? (
          <p className={cn('mt-4 flex items-center gap-2 rounded-md border px-3 py-2 text-sm', attempted ? 'border-destructive/50 text-destructive' : 'border-warning/40 text-warning')}>
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {totalErrors} validation issue{totalErrors > 1 ? 's' : ''} {attempted ? 'must be fixed before saving.' : 'in this contract.'}
          </p>
        ) : null}
      </div>

      <div className="grid gap-6 px-6 py-5 xl:grid-cols-[1fr_26rem]">
        <section aria-label="Signals">
          <div className="mb-2 flex items-center justify-between">
            <SectionLabel>Signals · {draft.signals.length}</SectionLabel>
            <Btn size="sm" variant="ghost" onClick={add}>
              <Plus className="size-3.5" aria-hidden />
              Add signal
            </Btn>
          </div>
          <table className="w-full text-sm">
            <caption className="sr-only">Signals in {draft.name}. Select a row to edit.</caption>
            <thead>
              <tr className="border-y border-line text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-2 font-normal">Name</th>
                <th scope="col" className="py-2 pr-2 font-normal">Type</th>
                <th scope="col" className="py-2 pr-2 font-normal">Range · unit</th>
                <th scope="col" className="py-2 pr-2 text-right font-normal">Period</th>
                <th scope="col" className="py-2 text-right font-normal">ASIL</th>
              </tr>
            </thead>
            <tbody>
              {draft.signals.map((s) => {
                const n = Object.keys(errorsById[s.id]).length
                const cur = s.id === active?.id
                return (
                  <tr key={s.id} className={cn('border-b border-line', cur && 'bg-surface')}>
                    <th scope="row" className="py-2 pr-2 text-left font-normal">
                      <button type="button" aria-pressed={cur} onClick={() => setActiveId(s.id)} className="flex items-center gap-2 font-mono text-xs hover:text-primary">
                        {n ? <span className="size-1.5 rounded-full bg-destructive" aria-label={`${n} issues`} /> : null}
                        {s.name || <span className="italic text-muted-foreground">unnamed</span>}
                      </button>
                    </th>
                    <td className="py-2 pr-2 font-mono text-xs text-muted-foreground">{s.type}</td>
                    <td className="py-2 pr-2 font-mono text-xs">
                      {isNumericType(s.type) ? `${s.min} … ${s.max} ${s.unit}` : s.type === 'enum' ? s.enumValues.join(' | ') : 'true | false'}
                    </td>
                    <td className="py-2 pr-2 text-right font-mono text-xs tabular-nums">{s.periodMs} ms</td>
                    <td className="py-2 text-right font-mono text-xs">{s.asil}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>

        {active ? <SignalForm key={active.id} spec={active} errors={errorsById[active.id]} showAll={attempted} onChange={update} onRemove={remove} /> : null}
      </div>
    </div>
  )
}

function bump(v: string) {
  const [a, b, c] = v.split('.').map(Number)
  return `${a}.${b}.${(c || 0) + 1}`
}

function SignalForm({ spec, errors, showAll, onChange, onRemove }: { spec: SignalSpec; errors: SpecErrors; showAll: boolean; onChange: (p: Partial<SignalSpec>) => void; onRemove: () => void }) {
  const [touched, setTouched] = useState<Set<string>>(new Set())
  const touch = (k: string) => setTouched((t) => new Set(t).add(k))
  const err = (k: keyof SignalSpec) => (showAll || touched.has(k) ? errors[k] : undefined)
  const numeric = isNumericType(spec.type)
  const num = (v: string) => (v.trim() === '' ? Number.NaN : Number(v))

  return (
    <section aria-label={`Edit ${spec.name || 'new signal'}`} className="flex flex-col gap-4 rounded-lg border border-line bg-surface/50 p-5">
      <div className="flex items-center justify-between">
        <SectionLabel>Edit signal</SectionLabel>
        <Btn size="sm" variant="ghost" onClick={onRemove} aria-label="Remove signal">
          <Trash2 className="size-3.5" aria-hidden />
        </Btn>
      </div>
      <Field label="Name" error={err('name')} hint="Lowercase dotted, e.g. battery.soc">
        {(p) => <input {...p} value={spec.name} onChange={(e) => onChange({ name: e.target.value })} onBlur={() => touch('name')} className={cn(input, 'font-mono', p['aria-invalid'] && 'border-destructive')} />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          {(p) => (
            <select {...p} value={spec.type} onChange={(e) => onChange({ type: e.target.value as SignalType })} className={input}>
              {TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          )}
        </Field>
        <Field label="ASIL" error={err('asil') ?? (errors.asil && touched.has('periodMs') ? errors.asil : undefined)}>
          {(p) => (
            <select {...p} value={spec.asil} onChange={(e) => { onChange({ asil: e.target.value as Asil }); touch('asil') }} className={cn(input, p['aria-invalid'] && 'border-destructive')}>
              {ASILS.map((a) => <option key={a}>{a}</option>)}
            </select>
          )}
        </Field>
      </div>
      {numeric ? (
        <div className="grid grid-cols-3 gap-3">
          <Field label="Min" error={err('min')}>
            {(p) => <input {...p} type="number" inputMode="decimal" value={Number.isFinite(spec.min) ? spec.min : ''} onChange={(e) => onChange({ min: num(e.target.value) })} onBlur={() => touch('min')} className={cn(input, 'font-mono', p['aria-invalid'] && 'border-destructive')} />}
          </Field>
          <Field label="Max" error={err('max')}>
            {(p) => <input {...p} type="number" inputMode="decimal" value={Number.isFinite(spec.max) ? spec.max : ''} onChange={(e) => onChange({ max: num(e.target.value) })} onBlur={() => touch('max')} className={cn(input, 'font-mono', p['aria-invalid'] && 'border-destructive')} />}
          </Field>
          <Field label="Unit" error={err('unit')}>
            {(p) => <input {...p} value={spec.unit} onChange={(e) => onChange({ unit: e.target.value })} onBlur={() => touch('unit')} className={cn(input, 'font-mono', p['aria-invalid'] && 'border-destructive')} />}
          </Field>
        </div>
      ) : null}
      {spec.type === 'enum' ? (
        <Field label="Values" error={err('enumValues')} hint="Comma separated">
          {(p) => <input {...p} value={spec.enumValues.join(', ')} onChange={(e) => onChange({ enumValues: e.target.value.split(',').map((v) => v.trim()) })} onBlur={() => touch('enumValues')} className={cn(input, 'font-mono', p['aria-invalid'] && 'border-destructive')} />}
        </Field>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Period (ms)" error={err('periodMs')}>
          {(p) => <input {...p} type="number" inputMode="numeric" value={Number.isFinite(spec.periodMs) ? spec.periodMs : ''} onChange={(e) => onChange({ periodMs: num(e.target.value) })} onBlur={() => touch('periodMs')} className={cn(input, 'font-mono', p['aria-invalid'] && 'border-destructive')} />}
        </Field>
        <Field label="Latency budget (ms)" error={err('latencyBudgetMs')}>
          {(p) => <input {...p} type="number" inputMode="decimal" value={Number.isFinite(spec.latencyBudgetMs) ? spec.latencyBudgetMs : ''} onChange={(e) => onChange({ latencyBudgetMs: num(e.target.value) })} onBlur={() => touch('latencyBudgetMs')} className={cn(input, 'font-mono', p['aria-invalid'] && 'border-destructive')} />}
        </Field>
      </div>
      <Field label="Description" error={err('description')} hint={`${spec.description.length}/140`}>
        {(p) => <textarea {...p} rows={2} value={spec.description} onChange={(e) => onChange({ description: e.target.value })} onBlur={() => touch('description')} className={cn(input, 'h-auto py-2', p['aria-invalid'] && 'border-destructive')} />}
      </Field>
    </section>
  )
}

const input = 'h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm outline-none focus-visible:border-primary'

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (p: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId()
  const msg = error ?? hint
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': msg ? `${id}-m` : undefined })}
      {msg ? (
        <p id={`${id}-m`} className={cn('text-xs leading-snug', error ? 'text-destructive' : 'text-muted-foreground')}>
          {msg}
        </p>
      ) : null}
    </div>
  )
}
