'use client'

import { cn } from '@/lib/utils'
import { fmtClock } from '@/lib/zarc/format'
import { useSession, useStudio } from '@/lib/zarc/store'
import { generateTrace, matchRecord, parseQuery } from '@/lib/zarc/traces'
import { NODE_BY_ID } from '@/lib/zarc/vehicle'
import { DURATION_MS } from '@/lib/zarc/events'
import { Search, X } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import { Btn, PanelHeader, sevText } from '../primitives'

const EXAMPLES = ['sev:error', 'node:zc-fl', 'bus:can', 'sig:battery t>10', 'zone:fr crc']
const LIMIT = 400

export function TracesView() {
  const { state, dispatch } = useStudio()
  const { t, log, mode, hasData } = useSession()
  const [q, setQ] = useState('')
  const dq = useDeferredValue(q)
  const upTo = mode === 'replay' ? DURATION_MS : t
  const tick = Math.floor(upTo / 1000)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => (hasData ? generateTrace(state.contracts, log, upTo) : []), [state.contracts, log, tick, hasData, mode])
  const query = useMemo(() => parseQuery(dq), [dq])
  const hits = useMemo(() => all.filter((r) => matchRecord(r, query)), [all, query])
  const shown = hits.slice(-LIMIT)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="Trace search" meta={mode === 'replay' ? 'Offline replay · full 120 s recording' : 'Live synthetic · captured so far'} />
      <div className="flex flex-col gap-3 border-b border-line px-4 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <label htmlFor="trace-q" className="sr-only">
            Search traces
          </label>
          <input
            id="trace-q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search signals, values, frames… filters: node: sev: bus: sig: zone: t>s t<s"
            className="h-10 w-full rounded-md border border-border bg-surface pl-9 pr-9 font-mono text-sm outline-none focus-visible:border-primary"
            aria-describedby="trace-count"
            spellCheck={false}
            autoComplete="off"
          />
          {q ? (
            <Btn variant="ghost" size="icon" className="absolute right-1 top-1/2 size-8 -translate-y-1/2" aria-label="Clear search" onClick={() => setQ('')}>
              <X className="size-4" aria-hidden />
            </Btn>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Try</span>
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" onClick={() => setQ(ex)} className="rounded-sm border border-border px-1.5 py-0.5 font-mono text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground">
              {ex}
            </button>
          ))}
          <span id="trace-count" role="status" className="ml-auto font-mono text-xs text-muted-foreground">
            {hits.length.toLocaleString()} of {all.length.toLocaleString()} records{hits.length > LIMIT ? ` · showing latest ${LIMIT}` : ''}
          </span>
        </div>
      </div>

      <div className="thin-scroll min-h-0 flex-1 overflow-auto">
        {!hasData ? (
          <Empty>No trace captured. Start the synthetic simulation or switch to offline replay.</Empty>
        ) : !hits.length ? (
          <Empty>No records match “{dq}”.</Empty>
        ) : (
          <table className="w-full text-sm">
            <caption className="sr-only">Trace records. Synthetic demo data.</caption>
            <thead className="sticky top-0 bg-background">
              <tr className="border-b border-line text-left text-xs text-muted-foreground">
                <th scope="col" className="px-4 py-2 font-normal">Time</th>
                <th scope="col" className="py-2 pr-3 font-normal">Node</th>
                <th scope="col" className="hidden py-2 pr-3 font-normal md:table-cell">Bus</th>
                <th scope="col" className="hidden py-2 pr-3 font-normal lg:table-cell">Frame</th>
                <th scope="col" className="py-2 pr-3 font-normal">Signal</th>
                <th scope="col" className="px-4 py-2 text-right font-normal">Value</th>
              </tr>
            </thead>
            <tbody className="font-mono text-xs">
              {shown.map((r) => (
                <tr key={r.id} className={cn('border-b border-line/60 hover:bg-surface', r.kind === 'diag' && 'bg-surface/40')}>
                  <td className="whitespace-nowrap px-4 py-1.5 tabular-nums text-muted-foreground">
                    {mode === 'replay' ? (
                      <button type="button" className="hover:text-primary" onClick={() => dispatch({ type: 'seek', t: r.t })} aria-label={`Seek replay to ${fmtClock(r.t)}`}>
                        {fmtClock(r.t)}
                      </button>
                    ) : (
                      fmtClock(r.t)
                    )}
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-3">
                    <button type="button" className="hover:text-primary" onClick={() => dispatch({ type: 'select', selection: { kind: 'node', id: r.node } })}>
                      {NODE_BY_ID[r.node]?.short ?? r.node}
                    </button>
                  </td>
                  <td className="hidden whitespace-nowrap py-1.5 pr-3 text-muted-foreground md:table-cell">{r.bus}</td>
                  <td className="hidden py-1.5 pr-3 text-muted-foreground lg:table-cell">{r.frameId}</td>
                  <td className="py-1.5 pr-3">{r.signal}</td>
                  <td className={cn('whitespace-nowrap px-4 py-1.5 text-right tabular-nums', r.severity !== 'info' && sevText(r.severity))}>
                    {r.value}
                    {r.unit ? <span className="ml-1 text-muted-foreground">{r.unit}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-6 py-16 text-center text-sm text-muted-foreground">{children}</p>
}
