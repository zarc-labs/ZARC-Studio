'use client'

import { cn } from '@/lib/utils'
import { findSpec } from '@/lib/zarc/contracts'
import { nodeStatus, sampleSignal } from '@/lib/zarc/engine'
import { fmtValue } from '@/lib/zarc/format'
import { useSession, useStudio } from '@/lib/zarc/store'
import type { ZoneId } from '@/lib/zarc/types'
import { ZONES, nodesInZone } from '@/lib/zarc/vehicle'
import { Play } from 'lucide-react'
import { Btn, Dot, NODE_STATUS, PanelHeader, QUALITY, Segmented } from '../primitives'
import { VehicleCutaway } from '../vehicle-cutaway'
import { VehicleFallback } from '../vehicle-fallback'

const KEY_SIGNAL: Record<ZoneId, string> = { fl: 'sig-rdr-range', fr: 'sig-speed', rl: 'sig-soc', rr: 'sig-torque' }

type Rep = 'perspective' | 'plan' | '2d'

export function VehicleView() {
  const { state, dispatch } = useStudio()
  const { t, active, run, mode, hasData, project } = useSession()
  const { prefs } = state
  const rep: Rep = prefs.fallback2d ? '2d' : prefs.perspective ? 'perspective' : 'plan'
  const setRep = (r: Rep) => {
    dispatch({ type: 'pref', key: 'fallback2d', value: r === '2d' })
    if (r !== '2d') dispatch({ type: 'pref', key: 'perspective', value: r === 'perspective' })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="Vehicle workspace" meta={`${project.name} · top view · front →`}>
        <Segmented
          label="Representation"
          value={rep}
          onChange={setRep}
          options={[
            { value: 'perspective', label: 'Perspective' },
            { value: 'plan', label: 'Plan' },
            { value: '2d', label: '2D list' },
          ]}
        />
      </PanelHeader>

      <div className="thin-scroll min-h-0 flex-1 overflow-auto">
        {rep === '2d' ? (
          <div className="p-4">
            <VehicleFallback />
          </div>
        ) : (
          <div className="canvas-grid relative flex min-h-full flex-col justify-center px-4 py-6 md:px-8">
            {!hasData ? (
              <div className="absolute inset-x-0 top-4 z-10 flex justify-center px-4">
                <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface/95 px-3 py-2 text-sm">
                  <span className="text-muted-foreground">Simulation stopped · no signal data.</span>
                  <Btn size="sm" variant="primary" onClick={() => dispatch({ type: 'start' })}>
                    <Play className="size-3.5" aria-hidden />
                    Start synthetic run
                  </Btn>
                </div>
              </div>
            ) : null}
            <VehicleCutaway
              faults={active}
              t={t}
              flowing={run === 'running' && !prefs.reducedMotion}
              selection={state.selection}
              onSelect={(s) => dispatch({ type: 'select', selection: s })}
              perspective={rep === 'perspective'}
              className="mx-auto max-w-5xl"
            />
            <Legend />
          </div>
        )}
      </div>

      <div className="grid shrink-0 grid-cols-2 border-t border-line xl:grid-cols-4">
        {ZONES.map((z, i) => {
          const nodes = nodesInZone(z.id)
          const alerts = nodes.filter((n) => nodeStatus(n.id, active, t) !== 'nominal').length
          const zc = NODE_STATUS[nodeStatus(z.controller, active, t)]
          const found = findSpec(state.contracts, KEY_SIGNAL[z.id])
          const sample = found ? sampleSignal(found.spec, t, active, hasData) : null
          const selected = state.selection?.kind === 'zone' && state.selection.id === z.id
          return (
            <button
              key={z.id}
              type="button"
              onClick={() => dispatch({ type: 'select', selection: { kind: 'zone', id: z.id } })}
              aria-pressed={selected}
              className={cn(
                'flex flex-col gap-2 border-line px-4 py-3 text-left transition-colors hover:bg-surface',
                i % 2 === 1 && 'border-l',
                i >= 2 && 'border-t xl:border-t-0',
                i === 2 && 'xl:border-l',
                selected && 'bg-surface shadow-[inset_0_2px_0_var(--primary)]',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">
                  <span className="font-mono text-muted-foreground">{z.short}</span> {z.name}
                </span>
                <span className={cn('flex items-center gap-1.5 font-mono text-xs', alerts ? 'text-warning' : 'text-muted-foreground')}>
                  <Dot tone={zc.tone} />
                  {alerts ? `${alerts} alert${alerts > 1 ? 's' : ''}` : 'nominal'}
                </span>
              </span>
              {found && sample ? (
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-mono text-xs text-muted-foreground">{found.spec.name}</span>
                  <span className="whitespace-nowrap font-mono text-sm">
                    {fmtValue(sample.value, found.spec)}
                    <span className="ml-1 text-xs text-muted-foreground">{found.spec.unit}</span>
                    <span className={cn('ml-2 text-xs', sample.quality === 'nominal' ? 'text-muted-foreground' : 'text-warning')}>{QUALITY[sample.quality].label.toLowerCase()}</span>
                  </span>
                </span>
              ) : null}
              <span className="sr-only">{mode === 'replay' ? 'Replay data' : 'Synthetic live data'}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Legend() {
  const items = [
    { label: 'Backbone 1000BASE-T1', el: <line x1="0" y1="5" x2="22" y2="5" stroke="color-mix(in oklch, var(--primary) 70%, var(--blueprint))" strokeWidth="2" /> },
    { label: 'Ring standby', el: <line x1="0" y1="5" x2="22" y2="5" stroke="var(--border)" strokeWidth="1.25" strokeDasharray="2 4" /> },
    { label: 'Carrying reroute', el: <line x1="0" y1="5" x2="22" y2="5" stroke="var(--primary)" strokeWidth="1.5" /> },
    { label: 'Down', el: <line x1="0" y1="5" x2="22" y2="5" stroke="var(--destructive)" strokeWidth="1.5" strokeDasharray="5 5" /> },
    { label: 'Degraded', el: <circle cx="11" cy="5" r="4" fill="none" stroke="var(--warning)" strokeWidth="1.5" /> },
  ]
  return (
    <ul aria-label="Legend" className="mx-auto mt-4 flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-2">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-2 text-xs text-muted-foreground">
          <svg width="22" height="10" aria-hidden>
            {it.el}
          </svg>
          {it.label}
        </li>
      ))}
    </ul>
  )
}
