'use client'

import { DEMO_STEPS } from '@/lib/zarc/model/demo-script'
import { useStudio } from '@/lib/zarc/store'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Btn } from './primitives'

export function DemoGuide() {
  const { state, dispatch } = useStudio()
  if (!state.demo.active) return null
  const i = Math.min(state.demo.step, DEMO_STEPS.length - 1)
  const step = DEMO_STEPS[i]
  const done = step.done?.(state)
  const last = i === DEMO_STEPS.length - 1

  return (
    <section aria-label="Demo guide" aria-live="polite" className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-primary/30 bg-primary/5 px-3 py-2">
      <span className="font-mono text-xs text-primary">
        {i + 1}/{DEMO_STEPS.length}
      </span>
      <span className="flex min-w-0 flex-1 basis-64 flex-col">
        <span className="text-sm font-medium">{step.title}</span>
        <span className="text-pretty text-xs leading-relaxed text-muted-foreground">{step.detail}</span>
      </span>
      <span className="flex items-center gap-1">
        <Btn variant="ghost" size="icon" aria-label="Previous step" disabled={i === 0} onClick={() => { dispatch({ type: 'demo', op: 'prev' }); dispatch({ type: 'view', view: DEMO_STEPS[i - 1].view }) }}>
          <ChevronLeft className="size-4" aria-hidden />
        </Btn>
        <Btn variant={done ? 'outline' : 'primary'} size="sm" onClick={() => step.run(state, dispatch)}>
          {step.cta}
        </Btn>
        <Btn
          variant={done ? 'primary' : 'outline'}
          size="sm"
          onClick={() => {
            if (last) {
              dispatch({ type: 'demo', op: 'exit' })
              dispatch({ type: 'toast', text: 'Demo complete' })
              return
            }
            dispatch({ type: 'demo', op: 'next' })
            dispatch({ type: 'view', view: DEMO_STEPS[i + 1].view })
          }}
        >
          {last ? 'Finish' : 'Next'}
          {last ? null : <ChevronRight className="size-3.5" aria-hidden />}
        </Btn>
        <Btn variant="ghost" size="icon" aria-label="Exit demo guide" onClick={() => dispatch({ type: 'demo', op: 'exit' })}>
          <X className="size-4" aria-hidden />
        </Btn>
      </span>
    </section>
  )
}
