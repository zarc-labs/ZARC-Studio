'use client'

import { cn } from '@/lib/utils'
import { contractErrorCount } from '@/lib/zarc/contracts'
import { linkStatus, nodeStatus } from '@/lib/zarc/engine'
import { REPLAY_FILE, SCENARIO } from '@/lib/zarc/events'
import { RUNS } from '@/lib/zarc/evidence'
import { useSession, useStudio } from '@/lib/zarc/store'
import type { Selection, Severity, View } from '@/lib/zarc/types'
import { LINKS, NODE_BY_ID, ZONES, nodesInZone } from '@/lib/zarc/vehicle'
import { ChevronRight, PanelLeftClose } from 'lucide-react'
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Btn, Dot } from './primitives'

interface TNode {
  id: string
  label: string
  meta?: string
  tone?: Severity
  children?: TNode[]
  view?: View
  selection?: Selection
  action?: () => void
}

function flatten(nodes: TNode[], expanded: Set<string>, depth = 0, parent: string | null = null, out: { node: TNode; depth: number; parent: string | null }[] = []) {
  for (const n of nodes) {
    out.push({ node: n, depth, parent })
    if (n.children && expanded.has(n.id)) flatten(n.children, expanded, depth + 1, n.id, out)
  }
  return out
}

function selKey(s: Selection) {
  return s ? `${s.kind}:${s.id}` : ''
}

export function ProjectTree({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useStudio()
  const { t, active, project } = useSession()
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['root', 'vehicle', 'zones', 'zone-fl', 'contracts']))
  const [focusId, setFocusId] = useState('root')
  const refs = useRef<Record<string, HTMLDivElement | null>>({})

  const tree: TNode[] = useMemo(() => {
    const nodeTone = (id: string): Severity => {
      const s = nodeStatus(id, active, t)
      return s === 'nominal' ? 'ok' : s === 'degraded' ? 'warn' : 'error'
    }
    return [
      {
        id: 'root',
        label: project.name,
        meta: project.demo ? 'demo' : 'new',
        view: 'welcome',
        children: [
          {
            id: 'vehicle',
            label: 'Vehicle',
            meta: project.platform,
            view: 'vehicle',
            selection: null,
            children: [
              {
                id: 'zones',
                label: 'Zones',
                meta: '4',
                view: 'vehicle',
                children: ZONES.map((z) => ({
                  id: `zone-${z.id}`,
                  label: `${z.short} · ${z.name}`,
                  view: 'vehicle' as View,
                  selection: { kind: 'zone' as const, id: z.id },
                  tone: nodesInZone(z.id).some((n) => nodeStatus(n.id, active, t) !== 'nominal') ? ('warn' as Severity) : undefined,
                  children: nodesInZone(z.id).map((n) => ({
                    id: `node-${n.id}`,
                    label: n.label,
                    meta: n.short,
                    view: 'vehicle' as View,
                    selection: { kind: 'node' as const, id: n.id },
                    tone: nodeTone(n.id) === 'ok' ? undefined : nodeTone(n.id),
                  })),
                })),
              },
              { id: 'node-hpc', label: 'Central Compute', meta: 'HPC', view: 'vehicle', selection: { kind: 'node', id: 'hpc' }, tone: nodeTone('hpc') === 'ok' ? undefined : nodeTone('hpc') },
            ],
          },
          {
            id: 'topology',
            label: 'Network topology',
            meta: `${LINKS.length} links`,
            view: 'topology',
            children: LINKS.filter((l) => l.role !== 'edge').map((l) => {
              const st = linkStatus(l, active, t)
              return {
                id: `link-${l.id}`,
                label: `${NODE_BY_ID[l.a].short} ↔ ${NODE_BY_ID[l.b].short}`,
                meta: l.role,
                view: 'topology' as View,
                selection: { kind: 'link' as const, id: l.id },
                tone: st === 'down' ? ('error' as Severity) : st === 'degraded' ? ('warn' as Severity) : undefined,
              }
            }),
          },
          {
            id: 'contracts',
            label: 'Contracts',
            meta: `${state.contracts.length}`,
            view: 'contracts',
            children: state.contracts.map((c) => ({
              id: `contract-${c.id}`,
              label: c.name,
              meta: `v${c.version}`,
              view: 'contracts' as View,
              selection: { kind: 'contract' as const, id: c.id },
              tone: contractErrorCount(c) ? ('error' as Severity) : undefined,
              children: c.signals.map((s) => ({
                id: `signal-${s.id}`,
                label: s.name,
                meta: s.unit || s.type,
                view: 'contracts' as View,
                selection: { kind: 'signal' as const, id: s.id },
              })),
            })),
          },
          {
            id: 'scenarios',
            label: 'Scenarios',
            meta: '1',
            children: [{ id: 'scn', label: SCENARIO.name, meta: 'synthetic', action: () => dispatch({ type: 'mode', mode: 'live' }) }],
          },
          {
            id: 'recordings',
            label: 'Recordings',
            meta: '1',
            children: [{ id: 'rec', label: REPLAY_FILE.name, meta: 'demo', action: () => dispatch({ type: 'mode', mode: 'replay' }) }],
          },
          { id: 'traces', label: 'Trace search', view: 'traces' },
          {
            id: 'evidence',
            label: 'Evidence',
            meta: `${RUNS.length} runs`,
            view: 'evidence',
            children: RUNS.map((r) => ({ id: `run-${r.id}`, label: r.id, meta: r.name.split(' · ')[0], view: 'evidence' as View })),
          },
        ],
      },
    ]
  }, [active, t, project, state.contracts, dispatch])

  const visible = flatten(tree, expanded)
  const current = selKey(state.selection)

  const toggle = (id: string, open?: boolean) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      const willOpen = open ?? !next.has(id)
      if (willOpen) next.add(id)
      else next.delete(id)
      return next
    })

  const activateNode = (n: TNode) => {
    if (n.action) n.action()
    if (n.selection !== undefined) dispatch({ type: 'select', selection: n.selection, view: n.view })
    else if (n.view) dispatch({ type: 'view', view: n.view })
  }

  const focus = (id: string) => {
    setFocusId(id)
    refs.current[id]?.focus()
  }

  const onKey = (e: KeyboardEvent, idx: number) => {
    const item = visible[idx]
    const hasKids = !!item.node.children?.length
    const open = expanded.has(item.node.id)
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (visible[idx + 1]) focus(visible[idx + 1].node.id)
        break
      case 'ArrowUp':
        e.preventDefault()
        if (visible[idx - 1]) focus(visible[idx - 1].node.id)
        break
      case 'ArrowRight':
        e.preventDefault()
        if (hasKids && !open) toggle(item.node.id, true)
        else if (hasKids && visible[idx + 1]) focus(visible[idx + 1].node.id)
        break
      case 'ArrowLeft':
        e.preventDefault()
        if (hasKids && open) toggle(item.node.id, false)
        else if (item.parent) focus(item.parent)
        break
      case 'Home':
        e.preventDefault()
        focus(visible[0].node.id)
        break
      case 'End':
        e.preventDefault()
        focus(visible[visible.length - 1].node.id)
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        activateNode(item.node)
        break
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-line px-3">
        <h2 className="label-caps">Project</h2>
        <Btn variant="ghost" size="icon" className="size-7" aria-label="Collapse project panel" onClick={onClose}>
          <PanelLeftClose className="size-4" aria-hidden />
        </Btn>
      </div>
      <div role="tree" aria-label="Project hierarchy" className="thin-scroll min-h-0 flex-1 overflow-auto py-1.5">
        {visible.map(({ node, depth }, idx) => {
          const hasKids = !!node.children?.length
          const open = expanded.has(node.id)
          const selected = node.selection ? selKey(node.selection) === current : node.view === state.view && !node.selection && node.id !== 'root' && !current
          return (
            <div
              key={node.id}
              ref={(el) => {
                refs.current[node.id] = el
              }}
              role="treeitem"
              aria-level={depth + 1}
              aria-expanded={hasKids ? open : undefined}
              aria-selected={selected}
              tabIndex={focusId === node.id ? 0 : -1}
              onFocus={() => setFocusId(node.id)}
              onKeyDown={(e) => onKey(e, idx)}
              onClick={() => {
                setFocusId(node.id)
                activateNode(node)
              }}
              className={cn(
                'group flex h-7 cursor-pointer items-center gap-1 pr-2 text-sm outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--ring)]',
                selected ? 'bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-surface-2 hover:text-foreground',
              )}
              style={{ paddingLeft: 8 + depth * 14 }}
            >
              {hasKids ? (
                <span
                  aria-hidden
                  onClick={(e) => {
                    e.stopPropagation()
                    toggle(node.id)
                  }}
                  className="flex size-4 shrink-0 items-center justify-center rounded-sm hover:bg-surface-2"
                >
                  <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
                </span>
              ) : (
                <span aria-hidden className="size-4 shrink-0" />
              )}
              {node.tone ? <Dot tone={node.tone} className="mr-0.5" /> : null}
              <span className={cn('min-w-0 flex-1 truncate', depth === 0 && 'font-medium text-foreground', node.id.startsWith('signal-') && 'font-mono text-xs')}>{node.label}</span>
              {node.meta ? <span className="shrink-0 truncate font-mono text-xs text-muted-foreground/80">{node.meta}</span> : null}
            </div>
          )
        })}
      </div>
      <p className="border-t border-line px-3 py-2 text-xs leading-relaxed text-muted-foreground">
        Arrow keys navigate · Enter selects · ← → collapse/expand
      </p>
    </div>
  )
}
