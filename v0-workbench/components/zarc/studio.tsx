'use client'

import { cn } from '@/lib/utils'
import { digest } from '@/lib/zarc/model/compat'
import { DEFAULT_INSTALLED } from '@/lib/zarc/model/genesis'
import { StudioProvider, useStudio } from '@/lib/zarc/store'
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CommandPalette } from './command-palette'
import { DemoGuide } from './demo-guide'
import { Inspector } from './inspector'
import { Btn, Kbd } from './primitives'
import { ProjectTree } from './project-tree'
import { SessionBar } from './session-bar'
import { Timeline } from './timeline'
import { TopBar, VIEWS } from './top-bar'
import { ArchitectureView } from './views/architecture-view'
import { CatalogView } from './views/catalog-view'
import { ContractsView } from './views/contracts-view'
import { DemoView } from './views/demo-view'
import { RuntimeView } from './views/runtime-view'
import { EvidenceView } from './views/evidence-view'
import { TopologyView } from './views/topology-view'
import { TracesView } from './views/traces-view'
import { VehicleView } from './views/vehicle-view'
import { WelcomeView } from './views/welcome-view'

export function Studio() {
  return (
    <StudioProvider>
      <Shell />
    </StudioProvider>
  )
}

function isTyping(el: EventTarget | null) {
  const n = el as HTMLElement | null
  if (!n) return false
  return n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.tagName === 'SELECT' || n.isContentEditable
}

function Shell() {
  const { state, dispatch } = useStudio()
  const [shortcuts, setShortcuts] = useState(false)
  const { prefs, view } = state

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        dispatch({ type: 'palette', open: true })
        return
      }
      if (mod && !isTyping(e.target) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
        return
      }
      if (mod && !isTyping(e.target) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        dispatch({ type: 'redo' })
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      const target = e.target as HTMLElement
      const onButton = target.tagName === 'BUTTON' || target.getAttribute('role') === 'button' || target.getAttribute('role') === 'treeitem'
      const v = VIEWS.find((x) => x.key === e.key)
      if (v) {
        dispatch({ type: 'view', view: v.id })
      } else if (e.key === ' ' && !onButton) {
        dispatch({ type: state.run === 'running' ? 'pause' : 'start' })
      } else if (e.key === '.') {
        dispatch({ type: 'step', ms: 100 })
      } else if (e.key === 'S' && e.shiftKey) {
        dispatch({ type: 'stop' })
      } else if (e.key === '[') {
        dispatch({ type: 'pref', key: 'leftOpen', value: !prefs.leftOpen })
      } else if (e.key === ']') {
        dispatch({ type: 'pref', key: 'rightOpen', value: !prefs.rightOpen })
      } else if (e.key === 't') {
        dispatch({ type: 'pref', key: 'timelineOpen', value: !prefs.timelineOpen })
      } else if (e.key === '?') {
        setShortcuts(true)
      } else if (e.key === 'Escape' && state.selection) {
        dispatch({ type: 'select', selection: null })
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch, prefs.leftOpen, prefs.rightOpen, prefs.timelineOpen, state.run, state.selection])

  const showTimeline = view !== 'welcome'

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <a href="#workspace" className="sr-only z-[60] rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to workspace
      </a>
      <TopBar onShortcuts={() => setShortcuts(true)} />
      {view !== 'welcome' ? <SessionBar /> : null}
      <DemoGuide />

      <div className="relative flex min-h-0 flex-1">
        {prefs.leftOpen ? (
          <>
            <button type="button" aria-label="Close project panel" className="fixed inset-0 z-30 bg-background/60 lg:hidden" onClick={() => dispatch({ type: 'pref', key: 'leftOpen', value: false })} />
            <aside id="project-panel" aria-label="Project hierarchy" className="fixed inset-y-0 left-0 z-40 w-72 border-r border-line bg-background lg:static lg:z-auto lg:w-64 lg:shrink-0">
              <ProjectTree onClose={() => dispatch({ type: 'pref', key: 'leftOpen', value: false })} />
            </aside>
          </>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <main id="workspace" tabIndex={-1} className={cn('flex min-h-0 flex-1 flex-col outline-none', !prefs.reducedMotion && 'view-enter')} key={view}>
            {view === 'welcome' && <WelcomeView />}
            {view === 'vehicle' && <VehicleView />}
            {view === 'demo' && <DemoView />}
            {view === 'architecture' && <ArchitectureView />}
            {view === 'catalog' && <CatalogView />}
            {view === 'runtime' && <RuntimeView />}
            {view === 'topology' && <TopologyView />}
            {view === 'contracts' && <ContractsView />}
            {view === 'traces' && <TracesView />}
            {view === 'evidence' && <EvidenceView />}
          </main>
          {showTimeline ? <Timeline open={prefs.timelineOpen} onToggle={() => dispatch({ type: 'pref', key: 'timelineOpen', value: !prefs.timelineOpen })} /> : null}
        </div>

        {prefs.rightOpen && view !== 'welcome' ? (
          <>
            <button type="button" aria-label="Close inspector" className="fixed inset-0 z-30 bg-background/60 lg:hidden" onClick={() => dispatch({ type: 'pref', key: 'rightOpen', value: false })} />
            <aside id="inspector-panel" aria-label="Inspector" className="fixed inset-y-0 right-0 z-40 w-[22rem] max-w-[92vw] border-l border-line bg-background lg:static lg:z-auto lg:w-80 lg:shrink-0 xl:w-[22rem]">
              <Inspector onClose={() => dispatch({ type: 'pref', key: 'rightOpen', value: false })} />
            </aside>
          </>
        ) : null}
      </div>

      <StatusBar />
      <Toast />
      <CommandPalette />
      {shortcuts ? <ShortcutsDialog onClose={() => setShortcuts(false)} /> : null}
    </div>
  )
}

function StatusBar() {
  const { state } = useStudio()
  const replay = state.mode === 'replay'
  const configDigest = digest(state.installed)
  const changed = Object.keys(state.installed).filter((k) => state.installed[k] !== DEFAULT_INSTALLED[k]).length
  const total = Object.keys(state.runtime).length
  const running = Object.values(state.runtime).filter((v) => v === 'running').length
  return (
    <footer className="flex h-7 shrink-0 items-center gap-4 overflow-hidden border-t border-line bg-surface/50 px-3 font-mono text-xs text-muted-foreground">
      <span className="whitespace-nowrap">
        <span className="text-warning">●</span> Visual prototype · synthetic demo data · no hardware or backend connected
      </span>
      <span className="hidden whitespace-nowrap md:inline">Source: {replay ? 'offline replay file' : 'in-browser synthetic generator'}</span>
      <span className="hidden whitespace-nowrap lg:inline">Config {configDigest}{changed ? ` · ${changed} changed` : ' · reference'}</span>
      <span className="hidden whitespace-nowrap xl:inline">Runtime {running}/{total} up</span>
      <span className="ml-auto hidden whitespace-nowrap sm:inline">
        Press <Kbd>?</Kbd> for shortcuts
      </span>
    </footer>
  )
}

function Toast() {
  const { state, dispatch } = useStudio()
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed bottom-10 left-1/2 z-50 -translate-x-1/2">
      {state.toast ? (
        <div key={state.toast.id} className="pointer-events-auto flex items-center gap-3 rounded-md border border-border bg-surface-2 py-2 pl-3 pr-1.5 text-sm shadow-2xl">
          {state.toast.text}
          <Btn variant="ghost" size="icon" className="size-6" aria-label="Dismiss notification" onClick={() => dispatch({ type: 'dismissToast' })}>
            <X className="size-3.5" aria-hidden />
          </Btn>
        </div>
      ) : null}
    </div>
  )
}

const SHORTCUTS: [string, string][] = [
  ['1 – 0', 'Switch view'],
  ['Ctrl + K', 'Command palette'],
  ['Ctrl + Z', 'Undo architecture change'],
  ['Ctrl + Shift + Z', 'Redo'],
  ['Space', 'Start / pause'],
  ['.', 'Step 100 ms'],
  ['Shift + S', 'Stop and reset'],
  ['[  ]', 'Toggle project panel / inspector'],
  ['t', 'Toggle timeline'],
  ['Esc', 'Clear selection'],
  ['↑ ↓ ← →', 'Navigate project tree'],
  ['← → PgUp PgDn', 'Seek replay scrubber'],
]

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    d?.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="sc-title" className="m-auto w-[28rem] max-w-[92vw] rounded-lg border border-border bg-surface-2 p-0 text-foreground backdrop:bg-background/70">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 id="sc-title" className="text-sm font-medium">
          Keyboard shortcuts
        </h2>
        <Btn variant="ghost" size="icon" className="size-7" aria-label="Close" onClick={onClose} autoFocus>
          <X className="size-4" aria-hidden />
        </Btn>
      </div>
      <dl className="flex flex-col px-4 py-2">
        {SHORTCUTS.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-4 border-t border-line py-2 text-sm first:border-t-0">
            <dt className="text-muted-foreground">{v}</dt>
            <dd>
              <Kbd>{k}</Kbd>
            </dd>
          </div>
        ))}
      </dl>
    </dialog>
  )
}
