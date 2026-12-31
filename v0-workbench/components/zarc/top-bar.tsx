'use client'

import { cn } from '@/lib/utils'
import { useSession, useStudio } from '@/lib/zarc/store'
import type { Perspective, View } from '@/lib/zarc/types'
import { Command, Keyboard, PanelLeft, PanelRight, PlayCircle, Redo2, SlidersHorizontal, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Btn, Switch } from './primitives'

export const VIEWS: { id: View; label: string; key: string }[] = [
  { id: 'welcome', label: 'Projects', key: '1' },
  { id: 'demo', label: 'Demo', key: '2' },
  { id: 'vehicle', label: 'Vehicle', key: '3' },
  { id: 'architecture', label: 'Architecture', key: '4' },
  { id: 'catalog', label: 'Catalog', key: '5' },
  { id: 'topology', label: 'Topology', key: '6' },
  { id: 'contracts', label: 'Contracts', key: '7' },
  { id: 'runtime', label: 'Runtime', key: '8' },
  { id: 'traces', label: 'Traces', key: '9' },
  { id: 'evidence', label: 'Evidence', key: '0' },
]

export const PERSPECTIVES: { id: Perspective; label: string; focus: View[] }[] = [
  { id: 'executive', label: 'Executive', focus: ['demo', 'evidence', 'architecture'] },
  { id: 'oem', label: 'OEM program', focus: ['demo', 'architecture', 'catalog', 'evidence'] },
  { id: 'architect', label: 'System architect', focus: ['architecture', 'topology', 'contracts', 'catalog'] },
  { id: 'engineer', label: 'Vehicle engineer', focus: ['vehicle', 'architecture', 'catalog', 'runtime', 'traces'] },
  { id: 'developer', label: 'Software developer', focus: ['contracts', 'runtime', 'traces'] },
  { id: 'supplier', label: 'Supplier', focus: ['catalog', 'contracts', 'evidence'] },
  { id: 'vendor', label: 'Software vendor', focus: ['contracts', 'runtime', 'catalog'] },
  { id: 'test', label: 'Test engineer', focus: ['runtime', 'traces', 'evidence'] },
  { id: 'student', label: 'Student', focus: ['demo', 'vehicle', 'architecture'] },
  { id: 'explorer', label: 'Explorer', focus: ['demo', 'vehicle', 'catalog'] },
]

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('size-5', className)} aria-hidden>
      <rect x="2.5" y="5" width="8" height="6" rx="1" fill="none" stroke="currentColor" strokeWidth="1.25" />
      <rect x="13.5" y="5" width="8" height="6" rx="1" fill="none" stroke="currentColor" strokeWidth="1.25" />
      <rect x="2.5" y="13" width="8" height="6" rx="1" fill="none" stroke="currentColor" strokeWidth="1.25" />
      <rect x="13.5" y="13" width="8" height="6" rx="1" fill="none" stroke="currentColor" strokeWidth="1.25" />
      <circle cx="12" cy="12" r="2" fill="var(--primary)" />
    </svg>
  )
}

export function TopBar({ onShortcuts }: { onShortcuts: () => void }) {
  const { state, dispatch } = useStudio()
  const { project } = useSession()
  const { prefs } = state
  const focus = PERSPECTIVES.find((p) => p.id === state.perspective)?.focus ?? []

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-background px-3">
      <Btn
        variant="ghost"
        size="icon"
        aria-label={prefs.leftOpen ? 'Hide project panel' : 'Show project panel'}
        aria-expanded={prefs.leftOpen}
        aria-controls="project-panel"
        aria-keyshortcuts="["
        onClick={() => dispatch({ type: 'pref', key: 'leftOpen', value: !prefs.leftOpen })}
      >
        <PanelLeft className="size-4" aria-hidden />
      </Btn>
      <button type="button" onClick={() => dispatch({ type: 'view', view: 'welcome' })} className="flex items-center gap-2 rounded-sm" aria-label="ZARC Studio, open projects">
        <BrandMark />
        <span className="font-mono text-sm font-medium tracking-[0.25em]">ZARC</span>
        <span className="hidden text-sm text-muted-foreground sm:inline">Studio</span>
      </button>
      <span className="hidden h-5 w-px bg-line md:block" aria-hidden />
      <span className="hidden max-w-48 truncate text-sm text-muted-foreground lg:block">{project.name}</span>

      <nav aria-label="Workspace views" className="mx-auto hidden 2xl:block">
        <ul className="flex items-center gap-0.5">
          {VIEWS.map((v) => {
            const current = state.view === v.id
            return (
              <li key={v.id}>
                <button
                  type="button"
                  aria-current={current ? 'page' : undefined}
                  aria-keyshortcuts={v.key}
                  onClick={() => dispatch({ type: 'view', view: v.id })}
                  className={cn('relative h-12 px-2.5 text-sm transition-colors', current ? 'text-foreground shadow-[inset_0_-2px_0_var(--primary)]' : focus.includes(v.id) ? 'text-foreground/85 hover:text-foreground' : 'text-muted-foreground hover:text-foreground')}
                >
                  {v.label}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>

      <label className="ml-auto 2xl:hidden">
        <span className="sr-only">Workspace view</span>
        <select
          value={state.view}
          onChange={(e) => dispatch({ type: 'view', view: e.target.value as View })}
          className="h-8 rounded-md border border-border bg-surface px-2 text-sm"
        >
          {VIEWS.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
      </label>

      <div className="flex items-center gap-1 md:ml-0">
        <Btn variant="ghost" size="icon" aria-label="Undo" aria-keyshortcuts="Control+Z" disabled={!state.past.length} title={state.past.at(-1)?.label ? `Undo: ${state.past.at(-1)?.label}` : 'Nothing to undo'} onClick={() => dispatch({ type: 'undo' })} className="hidden sm:inline-flex">
          <Undo2 className="size-4" aria-hidden />
        </Btn>
        <Btn variant="ghost" size="icon" aria-label="Redo" aria-keyshortcuts="Control+Shift+Z" disabled={!state.future.length} title={state.future[0]?.label ? `Redo: ${state.future[0]?.label}` : 'Nothing to redo'} onClick={() => dispatch({ type: 'redo' })} className="hidden sm:inline-flex">
          <Redo2 className="size-4" aria-hidden />
        </Btn>
        <label className="hidden lg:block">
          <span className="sr-only">Perspective</span>
          <select value={state.perspective} onChange={(e) => dispatch({ type: 'perspective', perspective: e.target.value as Perspective })} className="h-8 rounded-md border border-border bg-surface px-2 text-sm" title="Adjusts emphasis only. Perspectives are not access control.">
            {PERSPECTIVES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <Btn variant={state.demo.active ? 'outline' : 'primary'} size="sm" onClick={() => (state.demo.active ? dispatch({ type: 'view', view: 'demo' }) : dispatch({ type: 'view', view: 'demo' }))}>
          <PlayCircle className="size-4" aria-hidden />
          <span className="hidden sm:inline">{state.demo.active ? `Demo ${state.demo.step + 1}/20` : 'Flagship demo'}</span>
        </Btn>
        <Btn variant="ghost" size="icon" aria-label="Command palette" aria-keyshortcuts="Control+K" onClick={() => dispatch({ type: 'palette', open: true })}>
          <Command className="size-4" aria-hidden />
        </Btn>
        <DisplayMenu />
        <Btn variant="ghost" size="icon" aria-label="Keyboard shortcuts" aria-keyshortcuts="?" onClick={onShortcuts}>
          <Keyboard className="size-4" aria-hidden />
        </Btn>
        <Btn
          variant="ghost"
          size="icon"
          aria-label={prefs.rightOpen ? 'Hide inspector' : 'Show inspector'}
          aria-expanded={prefs.rightOpen}
          aria-controls="inspector-panel"
          aria-keyshortcuts="]"
          onClick={() => dispatch({ type: 'pref', key: 'rightOpen', value: !prefs.rightOpen })}
        >
          <PanelRight className="size-4" aria-hidden />
        </Btn>
      </div>
    </header>
  )
}

function DisplayMenu() {
  const { state, dispatch } = useStudio()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        btn.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const p = state.prefs
  const set = (key: keyof typeof p) => (value: boolean) => dispatch({ type: 'pref', key, value })
  return (
    <div ref={ref} className="relative">
      <Btn ref={btn} variant="ghost" size="sm" aria-expanded={open} aria-haspopup="dialog" aria-controls="display-menu" onClick={() => setOpen((o) => !o)}>
        <SlidersHorizontal className="size-4" aria-hidden />
        <span className="hidden lg:inline">Display</span>
      </Btn>
      {open ? (
        <div id="display-menu" role="dialog" aria-label="Display and accessibility" className="absolute right-0 top-10 z-50 w-80 rounded-md border border-border bg-surface-2 p-2 shadow-2xl">
          <Switch checked={p.highContrast} onChange={set('highContrast')} label="High contrast" description="Pure neutrals, brighter strokes and stronger dividers." />
          <Switch checked={p.reducedMotion} onChange={set('reducedMotion')} label="Reduce motion" description="Stops packet flow animation and view transitions." />
          <Switch checked={p.fallback2d} onChange={set('fallback2d')} label="2D readable fallback" description="Replace the cutaway with a structured list of zones, nodes and links." />
          <Switch checked={p.perspective} onChange={set('perspective')} label="Perspective tilt" description="Tilt the cutaway plane. Off shows a flat plan view." />
          <Switch checked={p.timelineOpen} onChange={set('timelineOpen')} label="Show timeline" />
        </div>
      ) : null}
    </div>
  )
}
