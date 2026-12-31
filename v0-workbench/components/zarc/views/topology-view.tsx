'use client'

import { cn } from '@/lib/utils'
import { linkLatency, linkStatus, linkUtilisation, nodeStatus } from '@/lib/zarc/engine'
import { fmtMs } from '@/lib/zarc/format'
import { useSession, useStudio } from '@/lib/zarc/store'
import type { LinkRole, LinkStatus, NodeStatus, ZoneId } from '@/lib/zarc/types'
import { formatBandwidth, LINKS, NODE_BY_ID, NODES, ZONES, nodesInZone } from '@/lib/zarc/vehicle'
import { useState, type KeyboardEvent } from 'react'
import { LINK_STATUS, PanelHeader, Pill, Segmented } from '../primitives'

const W = 960
const H = 560
const CX = W / 2
const CY = H / 2
const ZPOS: Record<ZoneId, { x: number; y: number; dir: [number, number] }> = {
  fl: { x: CX + 210, y: CY - 130, dir: [1, -1] },
  fr: { x: CX + 210, y: CY + 130, dir: [1, 1] },
  rl: { x: CX - 210, y: CY - 130, dir: [-1, -1] },
  rr: { x: CX - 210, y: CY + 130, dir: [-1, 1] },
}

function layout() {
  const pos: Record<string, { x: number; y: number }> = { hpc: { x: CX, y: CY } }
  for (const z of ZONES) {
    const zp = ZPOS[z.id]
    pos[z.controller] = { x: zp.x, y: zp.y }
    const devices = nodesInZone(z.id).filter((n) => n.id !== z.controller)
    devices.forEach((d, i) => {
      const spread = (i - (devices.length - 1) / 2) * 46
      pos[d.id] = { x: zp.x + zp.dir[0] * 150, y: zp.y + spread + zp.dir[1] * 20 }
    })
  }
  for (const n of NODES) if (!pos[n.id]) pos[n.id] = { x: CX, y: CY + 200 }
  return pos
}
const POS = layout()

const NODE_COLOR: Record<NodeStatus, string> = { nominal: 'var(--blueprint)', degraded: 'var(--warning)', fault: 'var(--destructive)', offline: 'var(--destructive)' }
function stroke(s: LinkStatus, role: LinkRole) {
  if (s === 'down') return 'var(--destructive)'
  if (s === 'degraded') return 'var(--warning)'
  if (s === 'carrying') return 'var(--primary)'
  if (s === 'standby') return 'var(--border)'
  return role === 'backbone' ? 'var(--primary)' : 'var(--blueprint)'
}

export function TopologyView() {
  const { state, dispatch } = useStudio()
  const { t, active, hasData } = useSession()
  const [roles, setRoles] = useState<'all' | 'backbone'>('all')
  const links = LINKS.filter((l) => roles === 'all' || l.role !== 'edge')
  const nodes = NODES.filter((n) => roles === 'all' || n.kind === 'compute' || n.kind === 'zone')
  const selNode = state.selection?.kind === 'node' ? state.selection.id : null
  const selLink = state.selection?.kind === 'link' ? state.selection.id : null
  const key = (fn: () => void) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      fn()
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="Network topology" meta="Logical view · HPC hub, 4 zone controllers, ring failover">
        <Segmented
          label="Layer"
          value={roles}
          onChange={setRoles}
          options={[
            { value: 'all', label: 'All links' },
            { value: 'backbone', label: 'Backbone + ring' },
          ]}
        />
      </PanelHeader>
      <div className="thin-scroll grid min-h-0 flex-1 overflow-auto xl:grid-cols-[1fr_24rem]">
        <div className="canvas-grid flex items-center justify-center p-4">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-5xl" role="group" aria-label="Logical network topology. Use Tab to move between nodes and links.">
            {links.map((l) => {
              const a = POS[l.a]
              const b = POS[l.b]
              const st = linkStatus(l, active, t)
              const sel = selLink === l.id
              return (
                <g
                  key={l.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`${l.role} link ${NODE_BY_ID[l.a].short} to ${NODE_BY_ID[l.b].short}, ${LINK_STATUS[st].label}`}
                  aria-pressed={sel}
                  onClick={() => dispatch({ type: 'select', selection: { kind: 'link', id: l.id } })}
                  onKeyDown={key(() => dispatch({ type: 'select', selection: { kind: 'link', id: l.id } }))}
                  className="cursor-pointer outline-none [&:focus-visible>line:last-child]:stroke-[var(--ring)]"
                >
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={14} />
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={sel ? 'var(--foreground)' : stroke(st, l.role)}
                    strokeWidth={l.role === 'backbone' ? 2.2 : l.role === 'ring' ? 1.5 : 1}
                    strokeDasharray={st === 'down' ? '6 6' : st === 'standby' ? '2 5' : undefined}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              )
            })}
            {nodes.map((n) => {
              const p = POS[n.id]
              const st = nodeStatus(n.id, active, t)
              const sel = selNode === n.id
              const big = n.kind === 'compute' ? 34 : n.kind === 'zone' ? 24 : 0
              return (
                <g
                  key={n.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`${n.label}, ${st}`}
                  aria-pressed={sel}
                  onClick={() => dispatch({ type: 'select', selection: { kind: 'node', id: n.id } })}
                  onKeyDown={key(() => dispatch({ type: 'select', selection: { kind: 'node', id: n.id } }))}
                  className="group cursor-pointer outline-none"
                >
                  {big ? (
                    <rect x={p.x - big} y={p.y - big * 0.62} width={big * 2} height={big * 1.24} rx={4} fill="var(--surface-2)" stroke={sel ? 'var(--foreground)' : NODE_COLOR[st]} strokeWidth={sel ? 2 : 1.25} className="group-focus-visible:stroke-[var(--ring)]" />
                  ) : (
                    <circle cx={p.x} cy={p.y} r={7} fill="var(--surface)" stroke={sel ? 'var(--foreground)' : NODE_COLOR[st]} strokeWidth={sel ? 2 : 1.25} className="group-focus-visible:stroke-[var(--ring)]" />
                  )}
                  {st !== 'nominal' ? <circle cx={p.x + (big || 7)} cy={p.y - (big ? big * 0.62 : 7)} r={4} fill={NODE_COLOR[st]} /> : null}
                  <text
                    x={big ? p.x : p.x + (p.x > CX ? 14 : -14)}
                    y={big ? p.y + 4 : p.y + 4}
                    textAnchor={big ? 'middle' : p.x > CX ? 'start' : 'end'}
                    className="fill-foreground font-mono"
                    fontSize={big ? 12 : 11}
                  >
                    {n.short}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
        <section aria-labelledby="links-title" className="border-t border-line xl:border-l xl:border-t-0">
          <h3 id="links-title" className="label-caps px-4 pb-2 pt-4">
            Links · {links.length}
          </h3>
          <table className="w-full text-sm">
            <caption className="sr-only">Link status, utilisation and latency. Synthetic values.</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted-foreground">
                <th scope="col" className="px-4 py-2 font-normal">
                  Link
                </th>
                <th scope="col" className="py-2 font-normal">
                  Status
                </th>
                <th scope="col" className="py-2 text-right font-normal">
                  Util
                </th>
                <th scope="col" className="px-4 py-2 text-right font-normal">
                  Latency
                </th>
              </tr>
            </thead>
            <tbody>
              {links.map((l) => {
                const st = linkStatus(l, active, t)
                return (
                  <tr key={l.id} className={cn('border-b border-line', selLink === l.id && 'bg-surface')}>
                    <th scope="row" className="px-4 py-1.5 text-left font-normal">
                      <button type="button" className="text-left hover:text-primary" onClick={() => dispatch({ type: 'select', selection: { kind: 'link', id: l.id } })}>
                        <span className="font-mono text-xs">
                          {NODE_BY_ID[l.a].short}–{NODE_BY_ID[l.b].short}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {l.bus} · {formatBandwidth(l.bandwidthMbps)}
                        </span>
                      </button>
                    </th>
                    <td className="py-1.5">
                      <Pill tone={LINK_STATUS[st].tone}>{LINK_STATUS[st].label}</Pill>
                    </td>
                    <td className="py-1.5 text-right font-mono text-xs tabular-nums">{hasData ? `${linkUtilisation(l, active, t).toFixed(1)}%` : '—'}</td>
                    <td className="px-4 py-1.5 text-right font-mono text-xs tabular-nums">{hasData ? fmtMs(linkLatency(l, active, t)) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  )
}
