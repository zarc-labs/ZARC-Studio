'use client'

import { cn } from '@/lib/utils'
import { contractErrorCount, findSpec, isNumericType } from '@/lib/zarc/contracts'
import { cpuLoad, linkLatency, linkStatus, linkUtilisation, nodeStatus, sampleSignal, signalHistory, SIGNAL_RUNTIME } from '@/lib/zarc/engine'
import { DURATION_MS, REPLAY_FILE } from '@/lib/zarc/events'
import { FAULT_BY_ID } from '@/lib/zarc/faults'
import { fmtAge, fmtClock, fmtMs, fmtSec, fmtValue } from '@/lib/zarc/format'
import { useSession, useStudio } from '@/lib/zarc/store'
import type { ZoneId } from '@/lib/zarc/types'
import { formatBandwidth, LINK_BY_ID, LINKS, NODE_BY_ID, ZONE_BY_ID, nodesInZone } from '@/lib/zarc/vehicle'
import { ArrowUpRight, PanelRightClose, X } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'
import { FaultPanel } from './fault-panel'
import { Btn, Dot, KeyValue, LINK_STATUS, NODE_STATUS, Pill, QUALITY, SectionLabel, sevText, Sparkline, SyntheticBadge, Tag } from './primitives'
import { SignalTable, useSpecs } from './signal-table'

export function Inspector({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useStudio()
  const { active } = useSession()
  const tabs = [
    { id: 'inspect' as const, label: 'Inspector' },
    { id: 'faults' as const, label: `Faults${active.length ? ` · ${active.length}` : ''}` },
  ]
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const next = state.inspectorTab === 'inspect' ? 'faults' : 'inspect'
    dispatch({ type: 'inspectorTab', tab: next })
    requestAnimationFrame(() => document.getElementById(`tab-${next}`)?.focus())
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-line pr-2">
        <div role="tablist" aria-label="Inspector panels" className="flex h-full">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={state.inspectorTab === tab.id}
              aria-controls={`panel-${tab.id}`}
              tabIndex={state.inspectorTab === tab.id ? 0 : -1}
              onKeyDown={onKey}
              onClick={() => dispatch({ type: 'inspectorTab', tab: tab.id })}
              className={cn(
                'h-full px-3 text-sm transition-colors',
                state.inspectorTab === tab.id ? 'text-foreground shadow-[inset_0_-2px_0_var(--primary)]' : 'text-muted-foreground hover:text-foreground',
                tab.id === 'faults' && active.length > 0 && state.inspectorTab !== 'faults' && 'text-destructive',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <Btn variant="ghost" size="icon" className="size-7" aria-label="Collapse inspector" onClick={onClose}>
          <PanelRightClose className="size-4" aria-hidden />
        </Btn>
      </div>
      <div id={`panel-${state.inspectorTab}`} role="tabpanel" aria-labelledby={`tab-${state.inspectorTab}`} className="thin-scroll min-h-0 flex-1 overflow-auto p-4">
        {state.inspectorTab === 'faults' ? <FaultPanel /> : <InspectorBody />}
      </div>
    </div>
  )
}

function Header({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  const { dispatch } = useStudio()
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="label-caps">{eyebrow}</span>
        <Btn variant="ghost" size="icon" className="size-6" aria-label="Clear selection" onClick={() => dispatch({ type: 'select', selection: null })}>
          <X className="size-3.5" aria-hidden />
        </Btn>
      </div>
      <h2 className="text-pretty text-lg font-medium leading-snug">{title}</h2>
      {children ? <div className="flex flex-wrap items-center gap-1.5">{children}</div> : null}
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 border-t border-line pt-4">
      <SectionLabel>{title}</SectionLabel>
      {children}
    </section>
  )
}

function Provenance() {
  const { mode } = useSession()
  return (
    <Section title="Provenance">
      <KeyValue
        items={[
          { k: 'Source', v: mode === 'replay' ? 'Offline replay' : 'Synthetic generator' },
          { k: 'Origin', v: mode === 'replay' ? REPLAY_FILE.name : 'seed 7 · scn-urban-07' },
          { k: 'Units', v: 'SI (km/h, bar, °C, V, N·m)' },
          { k: 'Clock', v: 'Simulation time' },
        ]}
      />
      <SyntheticBadge className="self-start" />
    </Section>
  )
}

function InspectorBody() {
  const { state } = useStudio()
  const sel = state.selection
  if (!sel) return <SessionOverview />
  switch (sel.kind) {
    case 'zone':
      return <ZoneInspector id={sel.id} />
    case 'node':
      return <NodeInspector id={sel.id} />
    case 'link':
      return <LinkInspector id={sel.id} />
    case 'signal':
      return <SignalInspector id={sel.id} />
    case 'contract':
      return <ContractInspector id={sel.id} />
    case 'event':
      return <EventInspector id={sel.id} />
  }
}

function SessionOverview() {
  const { state, dispatch } = useStudio()
  const { mode, run, t, active, events, project } = useSession()
  const errors = events.filter((e) => e.severity === 'error' && e.t <= t).length
  const contractErrors = state.contracts.reduce((n, c) => n + contractErrorCount(c), 0)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="label-caps">Session</span>
        <h2 className="text-lg font-medium">{project.name}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">Select a zone, node or link in the cutaway, the project tree or the timeline to inspect it.</p>
      </div>
      <Section title="State">
        <KeyValue
          items={[
            { k: 'Mode', v: mode === 'replay' ? 'Offline replay' : 'Live simulation' },
            { k: 'Run', v: run },
            { k: 'Time', v: `${fmtClock(t)} / ${fmtSec(DURATION_MS, 0)}` },
            { k: 'Active faults', v: <span className={active.length ? 'text-destructive' : undefined}>{active.length}</span> },
            { k: 'Error events', v: <span className={errors ? 'text-destructive' : undefined}>{errors}</span> },
            { k: 'Contract issues', v: <span className={contractErrors ? 'text-destructive' : undefined}>{contractErrors}</span> },
            { k: 'HPC load', v: run === 'stopped' && mode === 'live' ? '—' : `${cpuLoad(t).toFixed(1)} %` },
          ]}
        />
      </Section>
      <Section title="Zones">
        <ul className="flex flex-col">
          {(Object.keys(ZONE_BY_ID) as ZoneId[]).map((z) => {
            const alerts = nodesInZone(z).filter((n) => nodeStatus(n.id, active, t) !== 'nominal').length
            return (
              <li key={z}>
                <button type="button" onClick={() => dispatch({ type: 'select', selection: { kind: 'zone', id: z } })} className="flex w-full items-center justify-between gap-2 border-t border-line py-2 text-left text-sm first:border-t-0 hover:text-primary">
                  <span>
                    <span className="font-mono text-muted-foreground">{ZONE_BY_ID[z].short}</span> {ZONE_BY_ID[z].name}
                  </span>
                  <Pill tone={alerts ? 'warn' : 'ok'}>{alerts ? `${alerts} alerts` : 'nominal'}</Pill>
                </button>
              </li>
            )
          })}
        </ul>
      </Section>
      <Provenance />
    </div>
  )
}

function ZoneInspector({ id }: { id: ZoneId }) {
  const { dispatch } = useStudio()
  const { t, active } = useSession()
  const z = ZONE_BY_ID[id]
  const zc = NODE_STATUS[nodeStatus(z.controller, active, t)]
  const nodes = nodesInZone(id)
  const specs = useSpecs((_, node) => NODE_BY_ID[node].zone === id)
  return (
    <div className="flex flex-col gap-4">
      <Header eyebrow={`Zone ${z.short}`} title={z.name}>
        <Pill tone={zc.tone}>Controller {zc.label}</Pill>
        <Tag>{nodes.length} nodes</Tag>
      </Header>
      <p className="text-sm leading-relaxed text-muted-foreground">{z.summary}</p>
      <Section title="Nodes">
        <ul className="flex flex-col">
          {nodes.map((n) => {
            const st = NODE_STATUS[nodeStatus(n.id, active, t)]
            return (
              <li key={n.id}>
                <button type="button" onClick={() => dispatch({ type: 'select', selection: { kind: 'node', id: n.id } })} className="flex w-full items-center justify-between gap-2 border-t border-line py-2 text-left first:border-t-0 hover:text-primary">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm">{n.label}</span>
                    <span className="font-mono text-xs text-muted-foreground">{n.bus}</span>
                  </span>
                  <Pill tone={st.tone}>{st.label}</Pill>
                </button>
              </li>
            )
          })}
        </ul>
      </Section>
      <Section title="Signals">
        <SignalTable specs={specs} showNode caption={`Signals in zone ${z.name}`} />
      </Section>
      <Section title="Faults">
        <FaultPanel filterTarget={z.controller} />
      </Section>
    </div>
  )
}

function NodeInspector({ id }: { id: string }) {
  const { dispatch } = useStudio()
  const { t, active, hasData } = useSession()
  const n = NODE_BY_ID[id]
  const st = NODE_STATUS[nodeStatus(id, active, t)]
  const specs = useSpecs((_, node) => node === id)
  const links = LINKS.filter((l) => l.a === id || l.b === id)
  return (
    <div className="flex flex-col gap-4">
      <Header eyebrow={n.kind === 'zone' ? 'Zone controller' : n.kind === 'compute' ? 'Central compute' : n.kind} title={n.label}>
        <Pill tone={st.tone}>{st.label}</Pill>
        <Tag>{n.short}</Tag>
        {n.zone ? (
          <button type="button" onClick={() => dispatch({ type: 'select', selection: { kind: 'zone', id: n.zone! } })} className="font-mono text-xs text-muted-foreground underline-offset-2 hover:text-primary hover:underline">
            Zone {ZONE_BY_ID[n.zone].short}
          </button>
        ) : null}
      </Header>
      <KeyValue
        items={[
          { k: 'Role', v: n.role },
          { k: 'Bus', v: n.bus },
          { k: 'Links', v: links.length },
          ...(id === 'hpc' ? [{ k: 'CPU load', v: hasData ? `${cpuLoad(t).toFixed(1)} %` : '—' }] : []),
        ]}
      />
      {specs.length ? (
        <Section title="Published signals">
          <SignalTable specs={specs} caption={`Signals published by ${n.label}`} />
        </Section>
      ) : null}
      <Section title="Connections">
        <ul className="flex flex-col">
          {links.map((l) => {
            const other = NODE_BY_ID[l.a === id ? l.b : l.a]
            const ls = LINK_STATUS[linkStatus(l, active, t)]
            return (
              <li key={l.id}>
                <button type="button" onClick={() => dispatch({ type: 'select', selection: { kind: 'link', id: l.id } })} className="flex w-full items-center justify-between gap-2 border-t border-line py-1.5 text-left text-sm first:border-t-0 hover:text-primary">
                  <span className="truncate">{other.label}</span>
                  <Pill tone={ls.tone}>{ls.label}</Pill>
                </button>
              </li>
            )
          })}
        </ul>
      </Section>
      <Section title="Fault injection">
        <FaultPanel filterTarget={id} />
      </Section>
      <Provenance />
    </div>
  )
}

function LinkInspector({ id }: { id: string }) {
  const { dispatch } = useStudio()
  const { t, active, hasData } = useSession()
  const l = LINK_BY_ID[id]
  if (!l) return null
  const a = NODE_BY_ID[l.a]
  const b = NODE_BY_ID[l.b]
  const status = linkStatus(l, active, t)
  const st = LINK_STATUS[status]
  const reroute = active.map((f) => FAULT_BY_ID[f.faultId]).find((d) => d.kind === 'link-cut' && (d.target === id || d.reroute?.includes(id)))
  return (
    <div className="flex flex-col gap-4">
      <Header eyebrow={`${l.role} link`} title={`${a.short} ↔ ${b.short}`}>
        <Pill tone={st.tone}>{st.label}</Pill>
        <Tag>{l.bus}</Tag>
      </Header>
      <KeyValue
        items={[
          { k: 'Bandwidth', v: formatBandwidth(l.bandwidthMbps) },
          { k: 'Utilisation', v: hasData ? `${linkUtilisation(l, active, t).toFixed(1)} %` : '—' },
          { k: 'Latency', v: hasData ? fmtMs(linkLatency(l, active, t)) : '—' },
          { k: 'Endpoint A', v: a.label },
          { k: 'Endpoint B', v: b.label },
        ]}
      />
      {reroute ? (
        <Section title="Recovery path">
          <p className="text-sm leading-relaxed text-muted-foreground">{reroute.recovery}.</p>
          <div className="flex flex-wrap gap-1.5">
            {reroute.reroute?.map((r) => (
              <button key={r} type="button" onClick={() => dispatch({ type: 'select', selection: { kind: 'link', id: r } })}>
                <Tag className="hover:text-primary">{r}</Tag>
              </button>
            ))}
          </div>
        </Section>
      ) : null}
      <Section title="Endpoints">
        <div className="flex flex-col gap-1">
          {[a, b].map((n) => (
            <Btn key={n.id} variant="ghost" size="sm" className="justify-between" onClick={() => dispatch({ type: 'select', selection: { kind: 'node', id: n.id } })}>
              {n.label}
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Btn>
          ))}
        </div>
      </Section>
      {l.role === 'backbone' ? (
        <Section title="Fault injection">
          <FaultPanel filterTarget={id} />
        </Section>
      ) : null}
    </div>
  )
}

function SignalInspector({ id }: { id: string }) {
  const { state, dispatch } = useStudio()
  const { t, active, hasData } = useSession()
  const found = findSpec(state.contracts, id)
  if (!found) return null
  const { spec, contract } = found
  const s = sampleSignal(spec, t, active, hasData)
  const q = QUALITY[s.quality]
  const node = NODE_BY_ID[SIGNAL_RUNTIME[id]?.node]
  const history = isNumericType(spec.type) && hasData ? signalHistory(spec, t, active) : []
  return (
    <div className="flex flex-col gap-4">
      <Header eyebrow="Signal" title={spec.name}>
        <Pill tone={s.outOfRange ? 'error' : q.tone} title={q.hint}>
          {s.outOfRange ? 'Out of range' : q.label}
        </Pill>
        <Tag>{spec.type}</Tag>
        <Tag>ASIL {spec.asil}</Tag>
      </Header>
      <div className="flex flex-col gap-1 rounded-md border border-line bg-surface px-3 py-3">
        <div className="flex items-baseline gap-2">
          <span className={cn('font-mono text-3xl tabular-nums', s.outOfRange && 'text-destructive', s.quality === 'invalid' && 'text-destructive line-through')}>{fmtValue(s.value, spec)}</span>
          <span className="font-mono text-sm text-muted-foreground">{spec.unit}</span>
        </div>
        <span className="font-mono text-xs text-muted-foreground">
          age {fmtAge(s.ageMs)} · latency {fmtMs(s.latencyMs)} · budget {spec.latencyBudgetMs} ms
        </span>
        {history.length ? <Sparkline values={history} min={spec.min} max={spec.max} label={`${spec.name} over the last 12 seconds`} className="mt-2" /> : null}
        {history.length ? (
          <span className="flex justify-between font-mono text-xs text-muted-foreground">
            <span>−12 s</span>
            <span>
              range {spec.min}…{spec.max} {spec.unit}
            </span>
            <span>now</span>
          </span>
        ) : null}
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">{spec.description}</p>
      <Section title="Contract">
        <KeyValue
          items={[
            { k: 'Contract', v: `${contract.name} v${contract.version}` },
            { k: 'Publisher', v: node?.label ?? '—' },
            { k: 'Period', v: `${spec.periodMs} ms` },
            { k: 'Freshness limit', v: `${spec.periodMs * 2} ms (2× period)` },
            ...(spec.type === 'enum' ? [{ k: 'Values', v: spec.enumValues.join(' · ') }] : []),
          ]}
        />
        <Btn variant="outline" size="sm" className="self-start" onClick={() => dispatch({ type: 'select', selection: { kind: 'signal', id }, view: 'contracts' })}>
          Edit in contracts
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Btn>
      </Section>
      <Provenance />
    </div>
  )
}

function ContractInspector({ id }: { id: string }) {
  const { state, dispatch } = useStudio()
  const c = state.contracts.find((x) => x.id === id)
  if (!c) return null
  const errs = contractErrorCount(c)
  return (
    <div className="flex flex-col gap-4">
      <Header eyebrow="Contract" title={c.name}>
        <Tag>v{c.version}</Tag>
        <Tag>{c.transport}</Tag>
        <Pill tone={errs ? 'error' : 'ok'}>{errs ? `${errs} issues` : 'Valid'}</Pill>
      </Header>
      <KeyValue
        items={[
          { k: 'Provider', v: NODE_BY_ID[c.provider]?.label },
          { k: 'Consumers', v: c.consumers.map((x) => NODE_BY_ID[x]?.short).join(', ') },
          { k: 'Signals', v: c.signals.length },
        ]}
      />
      <Section title="Signals">
        <SignalTable specs={c.signals.filter((s) => SIGNAL_RUNTIME[s.id])} showNode caption={`Signals in ${c.name}`} />
      </Section>
      <Btn variant="outline" size="sm" className="self-start" onClick={() => dispatch({ type: 'view', view: 'contracts' })}>
        Open contract editor
        <ArrowUpRight className="size-3.5" aria-hidden />
      </Btn>
    </div>
  )
}

function EventInspector({ id }: { id: string }) {
  const { dispatch } = useStudio()
  const { events, mode } = useSession()
  const e = events.find((x) => x.id === id)
  if (!e) return <p className="text-sm text-muted-foreground">This event is no longer in the session.</p>
  return (
    <div className="flex flex-col gap-4">
      <Header eyebrow={`Event · ${e.source}`} title={e.title}>
        <span className={cn('inline-flex items-center gap-1.5 font-mono text-xs', sevText(e.severity))}>
          <Dot tone={e.severity} />
          {e.severity}
        </span>
        <Tag>{fmtClock(e.t)}</Tag>
      </Header>
      <p className="text-sm leading-relaxed text-muted-foreground">{e.detail}</p>
      <KeyValue
        items={[
          { k: 'Lane', v: e.lane === 'system' ? 'System' : `Zone ${ZONE_BY_ID[e.lane].short}` },
          { k: 'Node', v: e.node ? NODE_BY_ID[e.node]?.label : '—' },
          { k: 'Source', v: e.source },
        ]}
      />
      <div className="flex flex-wrap gap-2">
        {e.node ? (
          <Btn size="sm" variant="outline" onClick={() => dispatch({ type: 'select', selection: { kind: 'node', id: e.node! }, view: 'vehicle' })}>
            Show node
          </Btn>
        ) : null}
        {mode === 'replay' ? (
          <Btn size="sm" variant="outline" onClick={() => dispatch({ type: 'seek', t: e.t })}>
            Seek replay to event
          </Btn>
        ) : null}
        <Btn size="sm" variant="outline" onClick={() => dispatch({ type: 'view', view: 'traces' })}>
          Open traces
        </Btn>
      </div>
    </div>
  )
}
