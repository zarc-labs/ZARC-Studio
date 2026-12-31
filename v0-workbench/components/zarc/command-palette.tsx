'use client'

import { cn } from '@/lib/utils'
import { CATALOG, SLOTS } from '@/lib/zarc/model/genesis'
import { useStudio, type Action } from '@/lib/zarc/store'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PERSPECTIVES, VIEWS } from './top-bar'

interface Cmd {
  id: string
  group: string
  label: string
  hint?: string
  actions: Action[]
}

export function CommandPalette() {
  const { state, dispatch } = useStudio()
  const ref = useRef<HTMLDialogElement>(null)
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)

  const cmds = useMemo<Cmd[]>(
    () => [
      ...VIEWS.map((v) => ({ id: `v-${v.id}`, group: 'Go to', label: v.label, hint: v.key, actions: [{ type: 'view', view: v.id } as Action] })),
      { id: 'demo', group: 'Demo', label: 'Start flagship demo', actions: [{ type: 'demo', op: 'start' }, { type: 'view', view: 'demo' }] },
      { id: 'run', group: 'Simulation', label: state.run === 'running' ? 'Pause simulation' : 'Start simulation', hint: 'Space', actions: [{ type: state.run === 'running' ? 'pause' : 'start' }] },
      { id: 'reg', group: 'Validation', label: 'Run regression campaign', actions: [{ type: 'runCampaign' }] },
      { id: 'undo', group: 'Edit', label: 'Undo', hint: 'Ctrl+Z', actions: [{ type: 'undo' }] },
      { id: 'redo', group: 'Edit', label: 'Redo', hint: 'Ctrl+Shift+Z', actions: [{ type: 'redo' }] },
      { id: 'restore', group: 'Edit', label: 'Restore reference configuration', actions: [{ type: 'restoreDefaults' }] },
      { id: 'snap', group: 'Edit', label: 'Save snapshot', actions: [{ type: 'snapshot', name: `Snapshot ${state.snapshots.length + 1}` }] },
      ...SLOTS.map((s) => ({ id: `n-${s.nodeId}`, group: 'Select node', label: `${s.short} · ${s.label}`, actions: [{ type: 'select', selection: { kind: 'node', id: s.nodeId }, view: 'architecture' } as Action] })),
      ...CATALOG.map((c) => ({ id: `c-${c.id}`, group: 'Component', label: `${c.model} · ${c.name}`, actions: [{ type: 'select', selection: { kind: 'component', id: c.id }, view: 'catalog' } as Action] })),
      ...PERSPECTIVES.map((p) => ({ id: `p-${p.id}`, group: 'Perspective', label: p.label, actions: [{ type: 'perspective', perspective: p.id } as Action] })),
    ],
    [state.run, state.snapshots.length],
  )

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (t ? cmds.filter((c) => `${c.group} ${c.label}`.toLowerCase().includes(t)) : cmds).slice(0, 40)
  }, [cmds, q])

  useEffect(() => {
    const d = ref.current
    if (state.paletteOpen) {
      d?.showModal()
      setQ('')
      setIdx(0)
    } else d?.close()
  }, [state.paletteOpen])

  const exec = (c: Cmd | undefined) => {
    if (!c) return
    c.actions.forEach((a) => dispatch(a))
    dispatch({ type: 'palette', open: false })
  }

  return (
    <dialog
      ref={ref}
      onClose={() => dispatch({ type: 'palette', open: false })}
      aria-label="Command palette"
      className="m-auto mt-[12vh] w-[34rem] max-w-[92vw] rounded-lg border border-border bg-surface-2 p-0 text-foreground backdrop:bg-background/70"
    >
      <input
        autoFocus
        value={q}
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={filtered[idx] ? `pc-${filtered[idx].id}` : undefined}
        aria-label="Type a command"
        placeholder="Type a command, view, node or component"
        onChange={(e) => {
          setQ(e.target.value)
          setIdx(0)
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setIdx((i) => Math.min(filtered.length - 1, i + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setIdx((i) => Math.max(0, i - 1))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            exec(filtered[idx])
          }
        }}
        className="h-11 w-full border-b border-line bg-transparent px-4 text-sm outline-none"
      />
      <ul id="palette-list" role="listbox" className="thin-scroll max-h-80 overflow-auto p-1">
        {filtered.length === 0 ? <li className="px-3 py-2 text-sm text-muted-foreground">No matching commands</li> : null}
        {filtered.map((c, i) => (
          <li
            key={c.id}
            id={`pc-${c.id}`}
            role="option"
            aria-selected={i === idx}
            onMouseEnter={() => setIdx(i)}
            onClick={() => exec(c)}
            className={cn('flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-1.5 text-sm', i === idx && 'bg-surface')}
          >
            <span className="min-w-0 truncate">
              <span className="text-xs text-muted-foreground">{c.group} · </span>
              {c.label}
            </span>
            {c.hint ? <span className="font-mono text-xs text-muted-foreground">{c.hint}</span> : null}
          </li>
        ))}
      </ul>
    </dialog>
  )
}
