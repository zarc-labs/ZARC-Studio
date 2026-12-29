'use client'

import { cn } from '@/lib/utils'
import { digest } from '@/lib/zarc/model/compat'
import { DEMO_STEPS } from '@/lib/zarc/model/demo-script'
import { buildEvidencePackage, downloadJson } from '@/lib/zarc/model/evidence-package'
import { DEFAULT_INSTALLED } from '@/lib/zarc/model/genesis'
import { useStudio } from '@/lib/zarc/store'
import { Check, Download, FlaskConical, Play } from 'lucide-react'
import { Btn, PanelHeader, Pill, SectionLabel } from '../primitives'

export function DemoView() {
  const { state, dispatch } = useStudio()
  const { demo } = state
  const ref = digest(DEFAULT_INSTALLED)
  const before = state.campaigns.find((c) => digest(c.installed) === ref)
  const after = state.campaigns.find((c) => digest(c.installed) !== ref)

  const start = () => {
    dispatch({ type: 'demo', op: 'start' })
    DEMO_STEPS[0].run(state, dispatch)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title="Flagship demo · Replace a chassis ECU" meta="20 steps · synthetic data · fictional suppliers">
        {demo.active ? (
          <Btn variant="ghost" size="sm" onClick={() => dispatch({ type: 'demo', op: 'exit' })}>
            Exit guide
          </Btn>
        ) : (
          <Btn variant="primary" size="sm" onClick={start}>
            <Play className="size-3.5" aria-hidden />
            Start demo
          </Btn>
        )}
      </PanelHeader>

      <div className="thin-scroll flex min-h-0 flex-1 flex-col gap-6 overflow-auto p-4 lg:flex-row">
        <section aria-labelledby="demo-steps" className="flex min-w-0 flex-col gap-3 lg:w-[26rem] lg:shrink-0">
          <div className="flex flex-col gap-1">
            <h2 id="demo-steps" className="text-balance text-lg font-medium">
              Can a Genesis ECU be swapped for another supplier without breaking the vehicle?
            </h2>
            <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
              Walk through discovery, refusal of unsafe parts, validated replacement, regression, and an evidence package. Each step drives the real workspace views.
            </p>
          </div>
          <ol className="flex flex-col">
            {DEMO_STEPS.map((step, i) => {
              const current = demo.active && demo.step === i
              const done = step.done ? step.done(state) : demo.active && demo.step > i
              return (
                <li key={step.title}>
                  <button
                    type="button"
                    aria-current={current ? 'step' : undefined}
                    onClick={() => {
                      dispatch({ type: 'demo', op: 'goto', step: i })
                      dispatch({ type: 'view', view: step.view })
                    }}
                    className={cn('flex w-full items-start gap-3 border-t border-line px-2 py-2 text-left first:border-t-0 hover:bg-surface', current && 'bg-surface')}
                  >
                    <span className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px]', done ? 'border-primary bg-primary text-primary-foreground' : current ? 'border-primary text-primary' : 'border-border text-muted-foreground')}>
                      {done ? <Check className="size-3" aria-label="Done" /> : i + 1}
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className={cn('text-sm', current ? 'text-foreground' : 'text-foreground/85')}>{step.title}</span>
                      {current ? <span className="text-xs leading-relaxed text-muted-foreground">{step.detail}</span> : null}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </section>

        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <section aria-labelledby="demo-cmp" className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="demo-cmp" className="label-caps">
                Regression comparison
              </h2>
              <span className="flex gap-1.5">
                <Btn variant="outline" size="sm" onClick={() => dispatch({ type: 'runCampaign' })}>
                  <FlaskConical className="size-3.5" aria-hidden />
                  Run campaign
                </Btn>
                <Btn
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const pkg = buildEvidencePackage(state.installed, state.contracts, state.campaigns, state.past)
                    downloadJson(`genesis-evidence-${pkg.packageDigest}.json`, pkg)
                    dispatch({ type: 'demoExported' })
                    dispatch({ type: 'toast', text: `Evidence package ${pkg.packageDigest} downloaded` })
                  }}
                >
                  <Download className="size-3.5" aria-hidden />
                  Evidence package
                </Btn>
              </span>
            </div>
            {before && after ? (
              <div className="overflow-x-auto rounded-md border border-line">
                <table className="w-full min-w-[36rem] text-sm">
                  <caption className="sr-only">Before and after regression measurements</caption>
                  <thead className="bg-surface text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-normal">Test</th>
                      <th className="px-3 py-2 text-right font-normal">Limit</th>
                      <th className="px-3 py-2 text-right font-normal">{before.id}</th>
                      <th className="px-3 py-2 text-right font-normal">{after.id}</th>
                      <th className="px-3 py-2 text-right font-normal">Δ</th>
                      <th className="px-3 py-2 font-normal">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {after.results.map((r) => {
                      const b = before.results.find((x) => x.id === r.id)
                      const delta = b ? r.value - b.value : 0
                      const better = r.better === 'lower' ? delta < 0 : delta > 0
                      return (
                        <tr key={r.id} className="border-t border-line">
                          <td className="px-3 py-1.5">
                            <span className="block">{r.name}</span>
                            <span className="font-mono text-xs text-muted-foreground">{r.id}</span>
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-xs text-muted-foreground">
                            {r.better === 'lower' ? '≤' : '≥'} {r.limit} {r.unit}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-xs">{b?.value ?? '—'}</td>
                          <td className="px-3 py-1.5 text-right font-mono text-xs">{r.value}</td>
                          <td className={cn('px-3 py-1.5 text-right font-mono text-xs', delta === 0 ? 'text-muted-foreground' : better ? 'text-primary' : 'text-warning')}>
                            {delta === 0 ? '0' : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`}
                          </td>
                          <td className="px-3 py-1.5">
                            <Pill tone={r.pass ? 'ok' : 'error'}>{r.pass ? 'pass' : 'fail'}</Pill>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="rounded-md border border-dashed border-border p-4 text-sm leading-relaxed text-muted-foreground">
                A comparison appears once there is a campaign for the reference configuration and one for a modified configuration. The demo records both automatically at steps 1 and 16.
              </p>
            )}
          </section>

          <section aria-labelledby="demo-camps" className="flex flex-col gap-2">
            <h2 id="demo-camps" className="label-caps">
              Campaigns
            </h2>
            {state.campaigns.length === 0 ? (
              <p className="text-sm text-muted-foreground">No campaigns run yet.</p>
            ) : (
              <ul className="flex flex-col rounded-md border border-line">
                {state.campaigns.map((c) => {
                  const fails = c.results.filter((r) => !r.pass).length
                  return (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2 text-sm first:border-t-0">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">
                          <span className="font-mono text-xs text-muted-foreground">{c.id} · </span>
                          {c.label}
                        </span>
                        <span className="font-mono text-xs text-muted-foreground">config {c.digest}</span>
                      </span>
                      <Pill tone={fails ? 'warn' : 'ok'}>
                        {c.results.length - fails}/{c.results.length} passed
                      </Pill>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="demo-act" className="flex flex-col gap-2">
            <SectionLabel>
              <span id="demo-act">Activity</span>
            </SectionLabel>
            {state.activity.length === 0 ? (
              <p className="text-sm text-muted-foreground">Actions you take in any view are recorded here.</p>
            ) : (
              <ol className="flex flex-col text-sm">
                {state.activity.slice(0, 12).map((a) => (
                  <li key={a.id} className={cn('border-t border-line py-1.5 first:border-t-0', a.tone === 'error' && 'text-destructive', a.tone === 'warn' && 'text-warning', a.tone === 'info' && 'text-muted-foreground')}>
                    {a.text}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
