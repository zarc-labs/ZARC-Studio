'use client'

import { cn } from '@/lib/utils'
import { DURATION_MS, REPLAY_FILE, SCENARIO } from '@/lib/zarc/events'
import { fmtClock } from '@/lib/zarc/format'
import { useSession, useStudio } from '@/lib/zarc/store'
import { Pause, Play, SkipForward, Square } from 'lucide-react'
import { Btn, Segmented, SyntheticBadge } from './primitives'

export function SessionBar() {
  const { state, dispatch } = useStudio()
  const { mode, run, t, active } = useSession()
  const runLabel = run === 'running' ? (mode === 'replay' ? 'Replaying' : 'Running') : run === 'paused' ? 'Paused' : 'Stopped'
  const runTone = run === 'running' ? 'text-primary' : run === 'paused' ? 'text-warning' : 'text-muted-foreground'

  return (
    <div role="region" aria-label="Session controls" className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface/50 px-3 py-2">
      <Segmented
        label="Session mode"
        value={mode}
        onChange={(m) => dispatch({ type: 'mode', mode: m })}
        options={[
          { value: 'live', label: 'Live · synthetic' },
          { value: 'replay', label: 'Offline replay' },
        ]}
      />

      <div className="flex min-w-0 flex-col leading-tight">
        <span className="label-caps">{mode === 'replay' ? 'Recording · read-only' : 'Generator'}</span>
        <span className="truncate font-mono text-xs" title={mode === 'replay' ? REPLAY_FILE.note : SCENARIO.description}>
          {mode === 'replay' ? REPLAY_FILE.name : `seed 7 · ${SCENARIO.id}`}
        </span>
      </div>

      <div className="h-6 w-px bg-line" aria-hidden />

      <div className="flex items-center gap-1" role="group" aria-label="Transport">
        <Btn variant={run === 'running' ? 'outline' : 'primary'} size="sm" onClick={() => dispatch({ type: 'start' })} disabled={run === 'running'} aria-keyshortcuts="Space" title="Start (Space)">
          <Play className="size-3.5" aria-hidden />
          <span>{run === 'paused' ? 'Resume' : 'Start'}</span>
        </Btn>
        <Btn size="sm" onClick={() => dispatch({ type: 'pause' })} disabled={run !== 'running'} aria-keyshortcuts="Space" title="Pause (Space)">
          <Pause className="size-3.5" aria-hidden />
          <span className="hidden lg:inline">Pause</span>
          <span className="sr-only lg:hidden">Pause</span>
        </Btn>
        <Btn size="sm" onClick={() => dispatch({ type: 'step', ms: 100 })} disabled={run === 'running' || t >= DURATION_MS} aria-keyshortcuts="." title="Step 100 ms (.)">
          <SkipForward className="size-3.5" aria-hidden />
          <span className="hidden lg:inline">Step 100 ms</span>
          <span className="sr-only lg:hidden">Step 100 milliseconds</span>
        </Btn>
        <Btn size="sm" onClick={() => dispatch({ type: 'stop' })} disabled={run === 'stopped' && t === 0} aria-keyshortcuts="Shift+S" title="Stop and reset (Shift+S)">
          <Square className="size-3.5" aria-hidden />
          <span className="hidden lg:inline">Stop</span>
          <span className="sr-only lg:hidden">Stop</span>
        </Btn>
      </div>

      <div className="flex items-center gap-3" aria-live="polite">
        <span className={cn('font-mono text-xs uppercase tracking-wider', runTone)}>{runLabel}</span>
        <span className="font-mono text-sm tabular-nums">
          {fmtClock(t)}
          <span className="text-muted-foreground"> / 120 s</span>
        </span>
      </div>

      <Segmented
        label="Playback speed"
        value={String(state.speed)}
        onChange={(v) => dispatch({ type: 'speed', speed: Number(v) })}
        options={['0.5', '1', '2', '4'].map((v) => ({ value: v, label: `${v}×` }))}
        className="hidden md:inline-flex"
      />

      <div className="ml-auto flex items-center gap-2">
        {active.length ? (
          <button type="button" onClick={() => dispatch({ type: 'inspectorTab', tab: 'faults' })} className="rounded-sm border border-destructive/50 px-1.5 py-0.5 font-mono text-xs text-destructive hover:bg-destructive/10">
            {active.length} active fault{active.length > 1 ? 's' : ''}
          </button>
        ) : null}
        <SyntheticBadge />
      </div>
    </div>
  )
}
