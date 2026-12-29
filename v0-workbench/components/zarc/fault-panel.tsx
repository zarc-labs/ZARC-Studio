'use client'

import { cn } from '@/lib/utils'
import { FAULT_BY_ID, FAULTS } from '@/lib/zarc/faults'
import { fmtSec } from '@/lib/zarc/format'
import { useSession, useStudio } from '@/lib/zarc/store'
import { ZONE_BY_ID } from '@/lib/zarc/vehicle'
import { RotateCcw, Zap } from 'lucide-react'
import { Btn, Pill, SectionLabel, Tag } from './primitives'

export function FaultPanel({ filterTarget }: { filterTarget?: string }) {
  const { dispatch } = useStudio()
  const { mode, run, active, t, log } = useSession()
  const blocked = mode === 'replay' ? 'Faults are part of the recording and cannot be injected during offline replay.' : run === 'stopped' ? 'Start or step the simulation before injecting faults.' : null
  const catalog = filterTarget ? FAULTS.filter((f) => f.target === filterTarget || (f.kind === 'link-cut' && filterTarget === `zc-${f.zone}`)) : FAULTS

  return (
    <div className="flex flex-col gap-5">
      {!filterTarget ? (
        <section aria-labelledby="active-faults" className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <SectionLabel>
              <span id="active-faults">Active faults · {active.length}</span>
            </SectionLabel>
            {mode === 'live' && active.length > 1 ? (
              <Btn size="sm" variant="ghost" onClick={() => dispatch({ type: 'recoverAll' })}>
                <RotateCcw className="size-3.5" aria-hidden />
                Recover all
              </Btn>
            ) : null}
          </div>
          {active.length === 0 ? (
            <p className="rounded-md border border-dashed border-line px-3 py-3 text-sm text-muted-foreground">No faults active.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {active.map((f) => {
                const def = FAULT_BY_ID[f.faultId]
                const autoDone = def.autoRecoverMs !== undefined && t - f.injectedAt >= def.autoRecoverMs
                return (
                  <li key={f.uid} className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col">
                        <span className="text-sm font-medium">{def.name}</span>
                        <span className="text-xs text-muted-foreground">{def.targetLabel}</span>
                      </div>
                      <Pill tone={autoDone ? 'warn' : def.severity}>{autoDone ? 'rerouted' : 'active'}</Pill>
                    </div>
                    <div className="flex items-center justify-between gap-2 font-mono text-xs text-muted-foreground">
                      <span>since {fmtSec(f.injectedAt, 2)} · {fmtSec(t - f.injectedAt, 1)} ago</span>
                      {mode === 'live' ? (
                        <Btn size="sm" variant="outline" onClick={() => dispatch({ type: 'recover', uid: f.uid })}>
                          <RotateCcw className="size-3.5" aria-hidden />
                          Recover
                        </Btn>
                      ) : (
                        <Tag>recorded</Tag>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ) : null}

      <section aria-labelledby="fault-catalog" className="flex flex-col gap-2">
        <SectionLabel>
          <span id="fault-catalog">{filterTarget ? 'Inject on this element' : 'Fault catalog'}</span>
        </SectionLabel>
        {blocked ? <p className="text-sm leading-relaxed text-muted-foreground">{blocked}</p> : null}
        {catalog.length === 0 ? <p className="text-sm text-muted-foreground">No modelled faults target this element.</p> : null}
        <ul className="flex flex-col gap-2">
          {catalog.map((f) => {
            const isActive = active.some((a) => a.faultId === f.id)
            return (
              <li key={f.id} className={cn('flex flex-col gap-2 rounded-md border border-line bg-surface px-3 py-2.5', isActive && 'opacity-60')}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-sm font-medium">{f.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {f.targetLabel} · Zone {ZONE_BY_ID[f.zone].short}
                    </span>
                  </div>
                  <Btn
                    size="sm"
                    variant="danger"
                    disabled={!!blocked || isActive}
                    aria-label={`Inject ${f.name} on ${f.targetLabel}`}
                    onClick={() => dispatch({ type: 'inject', faultId: f.id })}
                  >
                    <Zap className="size-3.5" aria-hidden />
                    {isActive ? 'Active' : 'Inject'}
                  </Btn>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">{f.description}</p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                  <dt className="text-muted-foreground">Detect</dt>
                  <dd>{f.detection}</dd>
                  <dt className="text-muted-foreground">Recover</dt>
                  <dd>{f.recovery}</dd>
                </dl>
              </li>
            )
          })}
        </ul>
      </section>

      {!filterTarget && log.length ? (
        <section aria-labelledby="fault-history" className="flex flex-col gap-2">
          <SectionLabel>
            <span id="fault-history">History</span>
          </SectionLabel>
          <ul className="flex flex-col">
            {log.map((f) => (
              <li key={f.uid} className="flex items-center justify-between gap-2 border-t border-line py-1.5 text-xs first:border-t-0">
                <span className="truncate">{FAULT_BY_ID[f.faultId].name}</span>
                <span className="whitespace-nowrap font-mono text-muted-foreground">
                  {fmtSec(f.injectedAt, 1)} → {f.recoveredAt === null ? '…' : fmtSec(f.recoveredAt, 1)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
