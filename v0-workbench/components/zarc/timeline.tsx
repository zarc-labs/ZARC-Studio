'use client'

import { cn } from '@/lib/utils'
import { DURATION_MS } from '@/lib/zarc/events'
import { FAULT_BY_ID } from '@/lib/zarc/faults'
import { fmtClock } from '@/lib/zarc/format'
import { useSession, useStudio } from '@/lib/zarc/store'
import type { Lane, Severity } from '@/lib/zarc/types'
import { ZONE_BY_ID } from '@/lib/zarc/vehicle'
import { ChevronDown } from 'lucide-react'
import { useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Btn, Segmented } from './primitives'

const LANES: Lane[] = ['system', 'fl', 'fr', 'rl', 'rr']
const TICKS = [0, 15, 30, 45, 60, 75, 90, 105, 120]
const COLOR: Record<Severity, string> = { info: 'bg-muted-foreground', ok: 'bg-primary', warn: 'bg-warning', error: 'bg-destructive' }

export function Timeline({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { state, dispatch } = useStudio()
  const { t, mode, events, log } = useSession()
  const [filter, setFilter] = useState<'all' | 'alerts'>('all')
  const pct = (ms: number) => `${(ms / DURATION_MS) * 100}%`
  const visible = events.filter((e) => (mode === 'replay' ? true : e.t <= t) && (filter === 'all' || e.severity === 'warn' || e.severity === 'error'))
  const past = visible.filter((e) => e.t <= t)
  const latest = past[past.length - 1]

  const seekFromPointer = (e: MouseEvent<HTMLDivElement>) => {
    if (mode !== 'replay') return
    const r = e.currentTarget.getBoundingClientRect()
    dispatch({ type: 'seek', t: ((e.clientX - r.left) / r.width) * DURATION_MS })
  }
  const onSliderKey = (e: KeyboardEvent) => {
    const delta = e.key === 'ArrowRight' ? 1000 : e.key === 'ArrowLeft' ? -1000 : e.key === 'PageUp' ? 10000 : e.key === 'PageDown' ? -10000 : null
    if (e.key === 'Home') dispatch({ type: 'seek', t: 0 })
    else if (e.key === 'End') dispatch({ type: 'seek', t: DURATION_MS })
    else if (delta !== null) dispatch({ type: 'seek', t: t + delta })
    else return
    e.preventDefault()
  }

  return (
    <section aria-labelledby="timeline-title" className="flex min-h-0 flex-col border-t border-line bg-background">
      <div className="flex h-10 shrink-0 items-center justify-between gap-3 px-3">
        <div className="flex min-w-0 items-center gap-3">
          <Btn variant="ghost" size="icon" className="size-7" aria-expanded={open} aria-controls="timeline-body" aria-label={open ? 'Collapse timeline' : 'Expand timeline'} onClick={onToggle}>
            <ChevronDown className={cn('size-4 transition-transform', !open && '-rotate-90')} aria-hidden />
          </Btn>
          <h2 id="timeline-title" className="text-sm font-medium">
            Event timeline
          </h2>
          <span className="hidden truncate font-mono text-xs text-muted-foreground sm:inline">
            {past.length} events · {mode === 'replay' ? 'recorded' : 'synthetic live'}
          </span>
          {latest ? (
            <span className="hidden min-w-0 truncate text-xs text-muted-foreground lg:inline" aria-live="polite">
              Latest: <span className="text-foreground">{latest.title}</span>
            </span>
          ) : null}
        </div>
        {open ? (
          <Segmented
            label="Event filter"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'alerts', label: 'Alerts' },
            ]}
          />
        ) : null}
      </div>

      {open ? (
        <div id="timeline-body" className="flex flex-col px-3 pb-3">
          <div className="grid grid-cols-[4.5rem_1fr] gap-x-3">
            <div aria-hidden />
            <div className="relative h-5 font-mono text-xs text-muted-foreground">
              {TICKS.map((s) => (
                <span key={s} className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full" style={{ left: pct(s * 1000) }}>
                  {s}s
                </span>
              ))}
            </div>

            {LANES.map((lane) => {
              const laneEvents = visible.filter((e) => e.lane === lane)
              const laneFaults = log.filter((f) => FAULT_BY_ID[f.faultId].zone === lane && f.injectedAt <= (mode === 'replay' ? DURATION_MS : t))
              return (
                <div key={lane} className="contents">
                  <span className="flex h-7 items-center font-mono text-xs text-muted-foreground">{lane === 'system' ? 'SYSTEM' : `ZONE ${ZONE_BY_ID[lane].short}`}</span>
                  <div className="relative h-7 border-t border-line">
                    <span aria-hidden className="pointer-events-none absolute -top-px bottom-0 w-px bg-primary/80" style={{ left: pct(t) }} />
                    {laneFaults.map((f) => {
                      const end = f.recoveredAt ?? t
                      return (
                        <span
                          key={f.uid}
                          aria-hidden
                          className="absolute top-2.5 h-2 rounded-sm border border-destructive/50 bg-destructive/15"
                          style={{ left: pct(f.injectedAt), width: pct(Math.max(250, end - f.injectedAt)) }}
                        />
                      )
                    })}
                    {laneEvents.map((e) => {
                      const selected = state.selection?.kind === 'event' && state.selection.id === e.id
                      return (
                        <button
                          key={e.id}
                          type="button"
                          aria-label={`${fmtClock(e.t)} ${e.severity}: ${e.title}`}
                          title={`${fmtClock(e.t)} · ${e.title}`}
                          onClick={() => {
                            dispatch({ type: 'select', selection: { kind: 'event', id: e.id } })
                            if (mode === 'replay') dispatch({ type: 'seek', t: e.t })
                          }}
                          className="group absolute top-1/2 flex size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
                          style={{ left: pct(e.t) }}
                        >
                          <span
                            className={cn(
                              'block size-2 rotate-45 transition-transform group-hover:scale-150',
                              COLOR[e.severity],
                              e.t > t && 'opacity-35',
                              selected && 'scale-150 ring-1 ring-foreground ring-offset-1 ring-offset-background',
                            )}
                          />
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}

            <div aria-hidden />
            <div
              role={mode === 'replay' ? 'slider' : 'progressbar'}
              aria-label={mode === 'replay' ? 'Replay position' : 'Simulation progress'}
              aria-valuemin={0}
              aria-valuemax={DURATION_MS / 1000}
              aria-valuenow={Number((t / 1000).toFixed(1))}
              aria-valuetext={fmtClock(t)}
              tabIndex={mode === 'replay' ? 0 : undefined}
              onKeyDown={mode === 'replay' ? onSliderKey : undefined}
              onClick={seekFromPointer}
              className={cn('relative mt-1 h-4 border-t border-line', mode === 'replay' && 'cursor-ew-resize')}
            >
              <span className="absolute left-0 top-1.5 h-0.5 bg-primary/40" style={{ width: pct(t) }} />
              <span className="absolute top-0.5 size-2.5 -translate-x-1/2 rounded-full border border-primary bg-background" style={{ left: pct(t) }} />
            </div>
          </div>
          {mode === 'replay' ? <p className="mt-1 text-xs text-muted-foreground">Click the track or use ← → (1 s), PgUp/PgDn (10 s) on the scrubber to seek the recording.</p> : null}
        </div>
      ) : null}
    </section>
  )
}
