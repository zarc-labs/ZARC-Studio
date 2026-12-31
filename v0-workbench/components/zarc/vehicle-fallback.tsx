'use client'

import { cn } from '@/lib/utils'
import { linkStatus, nodeStatus } from '@/lib/zarc/engine'
import { useSession, useStudio } from '@/lib/zarc/store'
import type { ZoneId } from '@/lib/zarc/types'
import { LINKS, NODE_BY_ID, ZONE_BY_ID, nodesInZone } from '@/lib/zarc/vehicle'
import { LINK_STATUS, NODE_STATUS, Pill, Tag } from './primitives'

const ORDER: ZoneId[] = ['rl', 'fl', 'rr', 'fr']

export function VehicleFallback() {
  const { state, dispatch } = useStudio()
  const { t, active } = useSession()
  const hpc = nodeStatus('hpc', active, t)
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        2D schematic: zones arranged as seen from above, front of vehicle to the right.
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {ORDER.map((zid) => {
          const z = ZONE_BY_ID[zid]
          const selected = state.selection?.kind === 'zone' && state.selection.id === zid
          return (
            <section key={zid} aria-labelledby={`fb-${zid}`} className={cn('rounded-md border bg-surface', selected ? 'border-primary/60' : 'border-line')}>
              <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
                <button type="button" id={`fb-${zid}`} onClick={() => dispatch({ type: 'select', selection: { kind: 'zone', id: zid } })} className="text-left text-sm font-medium hover:text-primary">
                  Zone {z.short} · {z.name}
                </button>
                <span className="label-caps">{zid.startsWith('f') ? 'Front' : 'Rear'}</span>
              </header>
              <ul className="flex flex-col">
                {nodesInZone(zid).map((n) => {
                  const st = NODE_STATUS[nodeStatus(n.id, active, t)]
                  return (
                    <li key={n.id} className="border-t border-line first:border-t-0">
                      <button
                        type="button"
                        onClick={() => dispatch({ type: 'select', selection: { kind: 'node', id: n.id } })}
                        aria-pressed={state.selection?.kind === 'node' && state.selection.id === n.id}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2 aria-pressed:bg-primary/5"
                      >
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{n.label}</span>
                          <span className="font-mono text-xs text-muted-foreground">{n.bus}</span>
                        </span>
                        <Pill tone={st.tone}>{st.label}</Pill>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </div>
      <section aria-labelledby="fb-backbone" className="rounded-md border border-line bg-surface">
        <header className="flex items-center justify-between border-b border-line px-3 py-2">
          <h3 id="fb-backbone" className="text-sm font-medium">Central compute and backbone</h3>
          <Pill tone={NODE_STATUS[hpc].tone}>HPC {NODE_STATUS[hpc].label}</Pill>
        </header>
        <ul className="grid grid-cols-1 sm:grid-cols-2">
          {LINKS.filter((l) => l.role !== 'edge').map((l) => {
            const st = LINK_STATUS[linkStatus(l, active, t)]
            return (
              <li key={l.id} className="border-t border-line sm:[&:nth-child(-n+2)]:border-t-0 first:border-t-0">
                <button type="button" onClick={() => dispatch({ type: 'select', selection: { kind: 'link', id: l.id } })} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2">
                  <span className="font-mono text-xs">
                    {NODE_BY_ID[l.a].short} ↔ {NODE_BY_ID[l.b].short}
                  </span>
                  <span className="flex items-center gap-2">
                    <Tag>{l.role}</Tag>
                    <Pill tone={st.tone}>{st.label}</Pill>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
