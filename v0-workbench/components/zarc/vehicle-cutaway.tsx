'use client'

import { cn } from '@/lib/utils'
import { linkStatus, nodeStatus } from '@/lib/zarc/engine'
import type { ActiveFault, LinkStatus, NodeStatus, Selection, VehicleNode, ZoneId } from '@/lib/zarc/types'
import { LINKS, NODE_BY_ID, NODES, ZONES, nodesInZone } from '@/lib/zarc/vehicle'
import type { KeyboardEvent } from 'react'

const BODY =
  'M150 86 C112 90 92 125 90 175 L90 305 C92 355 112 390 150 394 L750 396 C838 393 896 360 906 300 L912 240 L906 180 C896 120 838 87 750 84 Z'
const CABIN =
  'M262 118 L640 114 C682 117 704 156 706 240 C704 324 682 363 640 366 L262 362 C236 360 226 330 226 240 C226 150 236 120 262 118 Z'

const ZONE_RECT: Record<ZoneId, { x: number; y: number; w: number; h: number; lx: number; ly: number; anchor: 'start' | 'end' }> = {
  fl: { x: 500, y: 60, w: 430, h: 180, lx: 600, ly: 50, anchor: 'start' },
  fr: { x: 500, y: 240, w: 430, h: 180, lx: 600, ly: 440, anchor: 'start' },
  rl: { x: 70, y: 60, w: 430, h: 180, lx: 400, ly: 50, anchor: 'end' },
  rr: { x: 70, y: 240, w: 430, h: 180, lx: 400, ly: 440, anchor: 'end' },
}

const STATUS_STROKE: Record<NodeStatus, string> = {
  nominal: 'var(--blueprint)',
  degraded: 'var(--warning)',
  fault: 'var(--destructive)',
  offline: 'var(--destructive)',
}

function linkStroke(s: LinkStatus, role: string) {
  if (s === 'down') return 'var(--destructive)'
  if (s === 'degraded') return 'var(--warning)'
  if (s === 'carrying') return 'var(--primary)'
  if (s === 'standby') return 'var(--border)'
  return role === 'backbone' ? 'color-mix(in oklch, var(--primary) 70%, var(--blueprint))' : 'var(--blueprint)'
}

function activate(e: KeyboardEvent, fn: () => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    fn()
  }
}

export interface CutawayProps {
  faults: ActiveFault[]
  t: number
  flowing: boolean
  selection: Selection
  onSelect?: (s: Selection) => void
  perspective?: boolean
  interactive?: boolean
  className?: string
}

export function VehicleCutaway({ faults, t, flowing, selection, onSelect, perspective = false, interactive = true, className }: CutawayProps) {
  const statuses = Object.fromEntries(NODES.map((n) => [n.id, nodeStatus(n.id, faults, t)])) as Record<string, NodeStatus>
  const selectedZone = selection?.kind === 'zone' ? selection.id : null
  const selectedNode = selection?.kind === 'node' ? selection.id : null
  const selectedLink = selection?.kind === 'link' ? selection.id : null
  const hit = interactive ? { tabIndex: 0, role: 'button' as const } : { 'aria-hidden': true as const }

  return (
    <div className={cn('relative w-full', className)} style={{ perspective: '1800px' }}>
      <div
        className="transition-transform duration-700 ease-out"
        style={{ transform: perspective ? 'rotateX(24deg) scale(0.97)' : 'none', transformOrigin: '50% 62%' }}
      >
        <svg
          viewBox="0 0 1000 490"
          className="h-auto w-full select-none"
          role={interactive ? 'group' : 'img'}
          aria-label="Vehicle cutaway, top view, front of vehicle to the right. Four zones with zone controllers linked to central compute."
        >
          <defs>
            <clipPath id="zarc-body-clip">
              <path d={BODY} />
            </clipPath>
            <pattern id="zarc-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--line)" strokeWidth="1" />
            </pattern>
          </defs>

          {perspective ? <ellipse cx="500" cy="420" rx="430" ry="34" fill="var(--background)" opacity="0.6" /> : null}

          {/* zones */}
          {ZONES.map((z) => {
            const r = ZONE_RECT[z.id]
            const selected = selectedZone === z.id
            const alerts = nodesInZone(z.id).filter((n) => statuses[n.id] !== 'nominal').length
            return (
              <g
                key={z.id}
                {...hit}
                aria-pressed={interactive ? selected : undefined}
                aria-label={interactive ? `Zone ${z.name}. ${nodesInZone(z.id).length} nodes. ${alerts ? `${alerts} with alerts` : 'All nominal'}.` : undefined}
                className={cn('svg-hit group', interactive && 'cursor-pointer')}
                onClick={() => onSelect?.({ kind: 'zone', id: z.id })}
                onKeyDown={(e) => activate(e, () => onSelect?.({ kind: 'zone', id: z.id }))}
              >
                <rect
                  x={r.x}
                  y={r.y}
                  width={r.w}
                  height={r.h}
                  clipPath="url(#zarc-body-clip)"
                  className={cn('transition-colors', selected ? 'fill-primary/10' : 'fill-transparent group-hover:fill-primary/5')}
                />
                <rect x={r.x + 4} y={r.y + 4} width={r.w - 8} height={r.h - 8} clipPath="url(#zarc-body-clip)" fill="none" stroke="var(--ring)" strokeWidth="2" className="focus-ring" />
                <text x={r.lx} y={r.ly} textAnchor={r.anchor} className="font-mono" fontSize="13" letterSpacing="1.5" fill={selected ? 'var(--primary)' : 'var(--muted-foreground)'}>
                  {`ZONE ${z.short} · ${z.name.toUpperCase()}`}
                </text>
                {alerts ? <circle cx={r.anchor === 'start' ? r.lx - 10 : r.lx + 10} cy={r.ly - 4.5} r="3.5" fill="var(--warning)" /> : null}
              </g>
            )
          })}

          {/* chassis layer */}
          <g pointerEvents="none" fill="none" strokeLinejoin="round">
            {[
              [190, 60],
              [190, 390],
              [690, 60],
              [690, 390],
            ].map(([x, y]) => (
              <rect key={`${x}-${y}`} x={x} y={y} width="100" height="32" rx="7" fill="url(#zarc-hatch)" stroke="var(--blueprint)" strokeOpacity="0.55" strokeWidth="1" />
            ))}
            <path d={BODY} stroke="var(--foreground)" strokeOpacity="0.55" strokeWidth="1.5" />
            <path d={CABIN} stroke="var(--blueprint)" strokeOpacity="0.45" strokeWidth="1" />
            <path d="M628 118 C660 170 660 310 628 362" stroke="var(--blueprint)" strokeOpacity="0.35" />
            <path d="M282 120 C262 180 262 300 282 360" stroke="var(--blueprint)" strokeOpacity="0.35" />
            <path d="M772 92 C804 160 804 320 772 388" stroke="var(--blueprint)" strokeOpacity="0.2" />
            <line x1="240" y1="92" x2="240" y2="390" stroke="var(--blueprint)" strokeOpacity="0.2" strokeDasharray="2 6" />
            <line x1="740" y1="92" x2="740" y2="390" stroke="var(--blueprint)" strokeOpacity="0.2" strokeDasharray="2 6" />
            <rect x="300" y="150" width="350" height="180" rx="6" stroke="var(--blueprint)" strokeOpacity="0.35" strokeDasharray="4 4" />
            {[350, 400, 450, 550, 600].map((x) => (
              <line key={x} x1={x} y1="150" x2={x} y2="330" stroke="var(--blueprint)" strokeOpacity="0.14" />
            ))}
            <text x="645" y="324" textAnchor="end" className="font-mono" fontSize="11" fill="var(--muted-foreground)" opacity="0.7">
              HV PACK
            </text>
            <rect x="140" y="205" width="70" height="70" rx="6" stroke="var(--blueprint)" strokeOpacity="0.4" />
            <rect x="792" y="212" width="58" height="56" rx="6" stroke="var(--blueprint)" strokeOpacity="0.4" />
            <line x1="500" y1="88" x2="500" y2="394" clipPath="url(#zarc-body-clip)" stroke="var(--border)" strokeDasharray="1 5" />
            <line x1="88" y1="240" x2="914" y2="240" clipPath="url(#zarc-body-clip)" stroke="var(--border)" strokeDasharray="1 5" />
          </g>

          {/* front indicator + dimension */}
          <g pointerEvents="none" className="font-mono" fill="var(--muted-foreground)">
            <text x="958" y="244" fontSize="12" letterSpacing="2" textAnchor="middle" transform="rotate(90 958 240)">
              FRONT →
            </text>
            <line x1="240" y1="470" x2="740" y2="470" stroke="var(--border)" />
            <line x1="240" y1="463" x2="240" y2="477" stroke="var(--border)" />
            <line x1="740" y1="463" x2="740" y2="477" stroke="var(--border)" />
            <rect x="420" y="461" width="160" height="18" fill="var(--background)" />
            <text x="500" y="474" fontSize="11" textAnchor="middle" letterSpacing="1">
              WHEELBASE 2 920 mm
            </text>
          </g>

          {/* network links */}
          <g>
            {LINKS.map((l) => {
              const a = NODE_BY_ID[l.a]
              const b = NODE_BY_ID[l.b]
              const st = linkStatus(l, faults, t)
              const stroke = linkStroke(st, l.role)
              const width = l.role === 'backbone' ? 2 : l.role === 'ring' ? 1.25 : 1
              const selected = selectedLink === l.id
              const moving = flowing && st !== 'down' && st !== 'standby' && l.role !== 'edge'
              return (
                <g
                  key={l.id}
                  {...(interactive && l.role !== 'edge' ? hit : { 'aria-hidden': true })}
                  aria-label={interactive && l.role !== 'edge' ? `Link ${a.short} to ${b.short}, ${l.bus}, ${st}` : undefined}
                  aria-pressed={interactive && l.role !== 'edge' ? selected : undefined}
                  className={cn('svg-hit', interactive && 'cursor-pointer')}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelect?.({ kind: 'link', id: l.id })
                  }}
                  onKeyDown={(e) => activate(e, () => onSelect?.({ kind: 'link', id: l.id }))}
                >
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth="14" />
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--ring)" strokeWidth={width + 4} className="focus-ring" />
                  {selected ? <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--primary)" strokeOpacity="0.35" strokeWidth={width + 6} /> : null}
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={stroke}
                    strokeWidth={width}
                    strokeOpacity={l.role === 'edge' ? 0.7 : 1}
                    strokeDasharray={st === 'down' ? '5 5' : st === 'standby' ? '2 4' : undefined}
                  />
                  {moving ? <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--foreground)" strokeOpacity="0.8" strokeWidth={width} strokeLinecap="round" className="flow-active" /> : null}
                  {st === 'down' ? (
                    <g transform={`translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2})`}>
                      <circle r="9" fill="var(--background)" stroke="var(--destructive)" />
                      <path d="M-4 -4 L4 4 M4 -4 L-4 4" stroke="var(--destructive)" strokeWidth="1.5" />
                    </g>
                  ) : null}
                </g>
              )
            })}
          </g>

          {/* nodes */}
          <g>
            {NODES.map((n) => (
              <NodeGlyph
                key={n.id}
                node={n}
                status={statuses[n.id]}
                selected={selectedNode === n.id}
                interactive={interactive}
                onSelect={() => onSelect?.({ kind: 'node', id: n.id })}
              />
            ))}
          </g>
        </svg>
      </div>
    </div>
  )
}

function NodeGlyph({ node: n, status, selected, interactive, onSelect }: { node: VehicleNode; status: NodeStatus; selected: boolean; interactive: boolean; onSelect: () => void }) {
  const stroke = selected ? 'var(--primary)' : STATUS_STROKE[status]
  const isBox = n.kind === 'compute' || n.kind === 'zone'
  const w = n.kind === 'compute' ? 72 : 56
  const h = n.kind === 'compute' ? 36 : 24
  const labelBelow = n.y < 240 ? n.y - 14 : n.y + 24
  return (
    <g
      {...(interactive ? { tabIndex: 0, role: 'button' as const } : { 'aria-hidden': true as const })}
      aria-pressed={interactive ? selected : undefined}
      aria-label={interactive ? `${n.label}, ${n.bus}, ${status}` : undefined}
      className={cn('svg-hit', interactive && 'cursor-pointer')}
      onClick={(e) => {
        e.stopPropagation()
        onSelect()
      }}
      onKeyDown={(e) => activate(e, onSelect)}
    >
      <title>{`${n.label} · ${n.bus} · ${status}`}</title>
      {isBox ? (
        <>
          <rect x={n.x - w / 2 - 6} y={n.y - h / 2 - 6} width={w + 12} height={h + 12} rx="6" fill="none" stroke="var(--ring)" strokeWidth="2" className="focus-ring" />
          {selected ? <rect x={n.x - w / 2 - 4} y={n.y - h / 2 - 4} width={w + 8} height={h + 8} rx="5" fill="none" stroke="var(--primary)" strokeOpacity="0.5" /> : null}
          <rect x={n.x - w / 2} y={n.y - h / 2} width={w} height={h} rx="3" fill="var(--surface)" stroke={stroke} strokeWidth={n.kind === 'compute' ? 1.5 : 1.25} />
          <text x={n.x} y={n.y + 4.5} textAnchor="middle" className="font-mono" fontSize={n.kind === 'compute' ? 14 : 12} fill="var(--foreground)">
            {n.short}
          </text>
        </>
      ) : (
        <>
          <circle cx={n.x} cy={n.y} r="16" fill="transparent" />
          <circle cx={n.x} cy={n.y} r="12" fill="none" stroke="var(--ring)" strokeWidth="2" className="focus-ring" />
          {selected ? <circle cx={n.x} cy={n.y} r="11" fill="none" stroke="var(--primary)" strokeOpacity="0.5" /> : null}
          <circle cx={n.x} cy={n.y} r="6.5" fill="var(--surface)" stroke={stroke} strokeWidth="1.5" />
          <circle cx={n.x} cy={n.y} r="2" fill={status === 'nominal' ? 'var(--blueprint)' : stroke} />
          <text x={n.x} y={labelBelow} textAnchor="middle" className="font-mono" fontSize="12" fill={selected ? 'var(--primary)' : 'var(--muted-foreground)'}>
            {n.short}
          </text>
        </>
      )}
      {status === 'offline' || status === 'fault' ? (
        <path
          d={`M${n.x + (isBox ? w / 2 : 7) - 1} ${n.y - (isBox ? h / 2 : 7) - 5} l6 0 l-3 -5 z`}
          fill="var(--destructive)"
        />
      ) : null}
    </g>
  )
}
