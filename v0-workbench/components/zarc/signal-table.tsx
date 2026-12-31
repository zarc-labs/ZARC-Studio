'use client'

import { cn } from '@/lib/utils'
import { sampleSignal, SIGNAL_RUNTIME } from '@/lib/zarc/engine'
import { fmtAge, fmtValue } from '@/lib/zarc/format'
import { useSession, useStudio } from '@/lib/zarc/store'
import type { SignalSpec } from '@/lib/zarc/types'
import { NODE_BY_ID } from '@/lib/zarc/vehicle'
import { Dot, QUALITY } from './primitives'

export function useSpecs(filter: (s: SignalSpec, node: string) => boolean) {
  const { state } = useStudio()
  return state.contracts.flatMap((c) => c.signals).filter((s) => SIGNAL_RUNTIME[s.id] && filter(s, SIGNAL_RUNTIME[s.id].node))
}

export function SignalTable({ specs, showNode = false, caption }: { specs: SignalSpec[]; showNode?: boolean; caption: string }) {
  const { state, dispatch } = useStudio()
  const { t, active, hasData } = useSession()
  if (!specs.length) return <p className="text-sm text-muted-foreground">No contracted signals on this element.</p>
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="label-caps text-left">
          <th scope="col" className="pb-1.5 font-normal">Signal</th>
          <th scope="col" className="pb-1.5 text-right font-normal">Value</th>
          <th scope="col" className="pb-1.5 text-right font-normal">Age</th>
        </tr>
      </thead>
      <tbody>
        {specs.map((s) => {
          const sample = sampleSignal(s, t, active, hasData)
          const q = QUALITY[sample.quality]
          const selected = state.selection?.kind === 'signal' && state.selection.id === s.id
          return (
            <tr key={s.id} className={cn('border-t border-line', selected && 'bg-primary/5')}>
              <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'select', selection: { kind: 'signal', id: s.id } })}
                  className="flex min-w-0 max-w-full items-center gap-2 text-left hover:text-primary"
                >
                  <Dot tone={sample.outOfRange ? 'error' : q.tone} />
                  <span className="truncate font-mono text-xs">{s.name}</span>
                </button>
                {showNode ? <span className="ml-3.5 block text-xs text-muted-foreground">{NODE_BY_ID[SIGNAL_RUNTIME[s.id].node].label}</span> : null}
              </th>
              <td className="py-1.5 text-right font-mono text-xs whitespace-nowrap">
                <span className={cn(sample.outOfRange && 'text-destructive', sample.quality === 'invalid' && 'text-destructive line-through')}>{fmtValue(sample.value, s)}</span>
                {s.unit ? <span className="ml-1 text-muted-foreground">{s.unit}</span> : null}
              </td>
              <td className="py-1.5 pl-2 text-right font-mono text-xs whitespace-nowrap" title={q.hint}>
                <span className={cn(sample.quality === 'stale' ? 'text-warning' : 'text-muted-foreground')}>{fmtAge(sample.ageMs)}</span>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
