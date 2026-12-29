'use client'

import { cn } from '@/lib/utils'
import { utilisation } from '@/lib/zarc/model/compat'
import { COMPONENT_BY_ID, RUNTIMES, SERVICES, SLOT_BY_ID, SUPPLIER_BY_ID } from '@/lib/zarc/model/genesis'
import { fmtClock } from '@/lib/zarc/format'
import { useSession, useStudio, type RuntimeState } from '@/lib/zarc/store'
import { Play, RotateCw, Square } from 'lucide-react'
import { useMemo } from 'react'
import { Btn, PanelHeader, Pill, SectionLabel } from '../primitives'

const RT_TONE: Record<RuntimeState, 'ok' | 'warn' | 'error'> = { running: 'ok', starting: 'warn', stopped: 'error' }

function Bar({ value, label }: { value: number; label: string }) {
  const pct = Math.min(100, Math.round(value * 100))
  return (
    <div className="flex items-center gap-2" role="meter" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-2">
        <div className={cn('h-full rounded-full', pct > 75 ? 'bg-warning' : 'bg-primary')} style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
      <span className="w-10 text-right font-mono text-xs text-muted-foreground">{value < 0.01 && value > 0 ? '<1' : pct}%</span>
    </div>
  )
}

export function RuntimeView() {
  const { state, dispatch } = useStudio()
  const { run, t, hasData } = useSession()

  const svcState = (hostId: string) => state.runtime[`rt-${hostId}`] ?? 'stopped'

  const channels = useMemo(
    () =>
      state.contracts.map((c) => {
        const provider = SERVICES.filter((s) => s.publishes.includes(c.name))
        const subs = SERVICES.filter((s) => s.subscribes.includes(c.name))
        const rate = c.signals.reduce((n, s) => n + 1000 / s.periodMs, 0)
        const providerUp = provider.some((p) => svcState(p.host) === 'running')
        return { c, provider, subs, rate, providerUp }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.contracts, state.runtime],
  )

  const logs = [...state.runtimeLog].reverse().slice(0, 40)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="ZARC Runtime" meta={`${RUNTIMES.length} instances · synthetic provider`}>
        <Pill tone="warn" title="No native ZARC runtime is connected. Activity below is generated in the browser.">Simulated runtime · not native execution</Pill>
      </PanelHeader>

      <div className="thin-scroll flex min-h-0 flex-1 flex-col gap-6 overflow-auto p-4">
        <section aria-labelledby="rt-inst" className="flex flex-col gap-2">
          <h2 id="rt-inst" className="label-caps">Runtime instances</h2>
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="bg-surface text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-normal">Instance</th>
                  <th className="px-3 py-2 font-normal">Hardware</th>
                  <th className="px-3 py-2 font-normal">State</th>
                  <th className="px-3 py-2 font-normal">CPU</th>
                  <th className="px-3 py-2 font-normal">Memory</th>
                  <th className="px-3 py-2 text-right font-normal">Services</th>
                  <th className="px-3 py-2 font-normal"><span className="sr-only">Controls</span></th>
                </tr>
              </thead>
              <tbody>
                {RUNTIMES.map((r) => {
                  const st = state.runtime[r.id]
                  const u = utilisation(r.nodeId, state.installed)
                  const cmp = COMPONENT_BY_ID[state.installed[r.nodeId]]
                  const live = st === 'running' && run === 'running'
                  const svcCount = SERVICES.filter((s) => s.host === r.nodeId).length
                  return (
                    <tr key={r.id} className="border-t border-line">
                      <td className="px-3 py-2">
                        <button type="button" onClick={() => dispatch({ type: 'select', selection: SLOT_BY_ID[r.nodeId] ? { kind: 'node', id: r.nodeId } : null })} className="flex flex-col text-left hover:text-primary">
                          <span className="font-mono text-xs">{r.id}</span>
                          <span className="text-xs text-muted-foreground">{SLOT_BY_ID[r.nodeId].label}</span>
                        </button>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {cmp.model} <span className="text-muted-foreground">· {SUPPLIER_BY_ID[cmp.supplierId].short} · fw {cmp.firmware}</span>
                      </td>
                      <td className="px-3 py-2">
                        <Pill tone={RT_TONE[st]}>{st}</Pill>
                      </td>
                      <td className="px-3 py-2">{st === 'stopped' ? <span className="text-xs text-muted-foreground">—</span> : <Bar value={u.cpu * (live ? 1 : 0.15)} label={`${r.id} CPU`} />}</td>
                      <td className="px-3 py-2">{st === 'stopped' ? <span className="text-xs text-muted-foreground">—</span> : <Bar value={u.mem} label={`${r.id} memory`} />}</td>
                      <td className="px-3 py-2 text-right font-mono text-xs">{svcCount}</td>
                      <td className="px-3 py-2">
                        <span className="flex justify-end gap-0.5">
                          <Btn variant="ghost" size="icon" className="size-7" aria-label={`Start ${r.id}`} disabled={st !== 'stopped'} onClick={() => dispatch({ type: 'runtime', id: r.id, op: 'start' })}>
                            <Play className="size-3.5" aria-hidden />
                          </Btn>
                          <Btn variant="ghost" size="icon" className="size-7" aria-label={`Stop ${r.id}`} disabled={st === 'stopped'} onClick={() => dispatch({ type: 'runtime', id: r.id, op: 'stop' })}>
                            <Square className="size-3.5" aria-hidden />
                          </Btn>
                          <Btn variant="ghost" size="icon" className="size-7" aria-label={`Restart ${r.id}`} disabled={st !== 'running'} onClick={() => dispatch({ type: 'runtime', id: r.id, op: 'restart' })}>
                            <RotateCw className="size-3.5" aria-hidden />
                          </Btn>
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {!hasData ? <p className="text-xs text-muted-foreground">Simulation is stopped: CPU shows idle load. Press Space or Start in the session bar to drive traffic.</p> : null}
        </section>

        <section aria-labelledby="rt-pubsub" className="flex flex-col gap-2">
          <h2 id="rt-pubsub" className="label-caps">Publish / subscribe channels</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {channels.map(({ c, provider, subs, rate, providerUp }) => {
              const delivered = run !== 'stopped' && providerUp ? Math.floor((rate * t) / 1000) : 0
              return (
                <article key={c.id} className="flex flex-col gap-2 rounded-md border border-line p-3">
                  <header className="flex items-center justify-between gap-2">
                    <button type="button" onClick={() => dispatch({ type: 'select', selection: { kind: 'contract', id: c.id } })} className="font-medium hover:text-primary">
                      {c.name} <span className="font-mono text-xs text-muted-foreground">v{c.version} · {c.transport}</span>
                    </button>
                    <Pill tone={providerUp ? 'ok' : 'error'}>{providerUp ? 'publishing' : 'no provider'}</Pill>
                  </header>
                  <div className="flex items-start gap-3 text-sm">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <SectionLabel>Provider</SectionLabel>
                      {provider.map((p) => (
                        <ServiceChip key={p.id} id={p.id} name={p.name} host={p.host} state={svcState(p.host)} />
                      ))}
                    </div>
                    <span aria-hidden className={cn('mt-6 font-mono text-xs', providerUp && run === 'running' ? 'text-primary' : 'text-muted-foreground')}>
                      →
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <SectionLabel>Subscribers · {subs.length}</SectionLabel>
                      {subs.map((p) => (
                        <ServiceChip key={p.id} id={p.id} name={p.name} host={p.host} state={svcState(p.host)} />
                      ))}
                    </div>
                  </div>
                  <footer className="flex gap-4 font-mono text-xs text-muted-foreground">
                    <span>{rate.toFixed(0)} msg/s declared</span>
                    <span>{delivered.toLocaleString()} delivered</span>
                    <span>{c.signals.length} signals</span>
                  </footer>
                </article>
              )
            })}
          </div>
        </section>

        <section aria-labelledby="rt-log" className="flex flex-col gap-2">
          <h2 id="rt-log" className="label-caps">Runtime log</h2>
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No runtime events yet. Stop, restart, or redeploy an instance to see lifecycle entries.</p>
          ) : (
            <ol className="flex flex-col rounded-md border border-line font-mono text-xs">
              {logs.map((l) => (
                <li key={l.id} className="flex gap-3 border-t border-line px-3 py-1.5 first:border-t-0">
                  <span className="w-20 shrink-0 text-muted-foreground">{fmtClock(l.at)}</span>
                  <span className={cn('w-12 shrink-0 uppercase', l.level === 'warn' && 'text-warning', l.level === 'error' && 'text-destructive', l.level === 'info' && 'text-muted-foreground')}>{l.level}</span>
                  <span className="w-20 shrink-0">{l.instance}</span>
                  <span className="min-w-0 text-muted-foreground">{l.msg}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  )
}

function ServiceChip({ id, name, host, state }: { id: string; name: string; host: string; state: RuntimeState }) {
  const { dispatch } = useStudio()
  return (
    <button type="button" onClick={() => dispatch({ type: 'select', selection: { kind: 'service', id } })} className="flex items-center justify-between gap-2 rounded-sm border border-line px-2 py-1 text-left hover:border-primary">
      <span className="truncate">{name}</span>
      <span className={cn('shrink-0 font-mono text-xs', state === 'running' ? 'text-muted-foreground' : 'text-destructive')}>{SLOT_BY_ID[host]?.short ?? host}</span>
    </button>
  )
}
