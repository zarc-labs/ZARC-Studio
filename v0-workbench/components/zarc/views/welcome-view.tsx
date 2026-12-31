'use client'

import { cn } from '@/lib/utils'
import { useSession, useStudio } from '@/lib/zarc/store'
import { ArrowRight } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { Btn, SectionLabel, SyntheticBadge, Tag } from '../primitives'
import { VehicleCutaway } from '../vehicle-cutaway'

const PLATFORMS = ['Sedan · 4-zone', 'SUV · 4-zone', 'Light commercial · 4-zone']
const BACKBONES = ['1000BASE-T1 ring', '1000BASE-T1 star', '100BASE-T1 ring']

export function WelcomeView() {
  const { state, dispatch } = useStudio()
  const { project } = useSession()

  return (
    <div className="thin-scroll min-h-0 flex-1 overflow-auto">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-10 lg:grid-cols-[1.15fr_1fr] lg:gap-14 lg:py-16">
        <section aria-labelledby="welcome-title" className="flex flex-col gap-8">
          <div className="flex flex-col gap-4">
            <span className="label-caps">ZARC Studio · zonal architecture workspace</span>
            <h1 id="welcome-title" className="text-balance text-3xl font-light leading-tight tracking-tight md:text-4xl">
              Design, simulate and evidence a zonal vehicle network.
            </h1>
            <p className="max-w-xl text-pretty leading-relaxed text-muted-foreground">
              Model four zones around central compute, edit signal contracts, run a synthetic drive cycle, inject faults and compare evidence between runs. Everything here runs in your browser on generated demo data.
            </p>
            <SyntheticBadge className="self-start" />
          </div>
          <div className="pointer-events-none select-none opacity-90">
            <VehicleCutaway faults={[]} t={0} flowing={false} selection={null} interactive={false} perspective />
          </div>
          <div>
            <SectionLabel className="mb-3">Recent projects</SectionLabel>
            <ul className="flex flex-col border-y border-line">
              {state.projects.map((p) => (
                <li key={p.id} className="border-t border-line first:border-t-0">
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'openProject', id: p.id })}
                    className="group flex w-full items-center justify-between gap-4 py-3 text-left"
                  >
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="flex items-center gap-2 text-sm">
                        {p.name}
                        {p.id === project.id ? <Tag>open</Tag> : null}
                        {p.demo ? <Tag>demo</Tag> : <Tag>new</Tag>}
                      </span>
                      <span className="truncate font-mono text-xs text-muted-foreground">
                        {p.platform} · {p.backbone} · {p.createdAt}
                      </span>
                    </span>
                    <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
                    <span className="sr-only">Open project</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <CreateProject />
      </div>
    </div>
  )
}

function CreateProject() {
  const { state, dispatch } = useStudio()
  const id = useId()
  const [name, setName] = useState('')
  const [platform, setPlatform] = useState(PLATFORMS[0])
  const [backbone, setBackbone] = useState(BACKBONES[0])
  const [touched, setTouched] = useState(false)
  const trimmed = name.trim()
  const error = !trimmed
    ? 'Enter a project name.'
    : trimmed.length < 3
      ? 'Use at least 3 characters.'
      : trimmed.length > 48
        ? 'Use 48 characters or fewer.'
        : state.projects.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())
          ? 'A project with this name already exists.'
          : null
  const showError = touched && error

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (error) {
      document.getElementById(`${id}-name`)?.focus()
      return
    }
    dispatch({ type: 'createProject', project: { name: trimmed, platform, backbone } })
  }

  const field = 'h-9 w-full rounded-md border border-border bg-surface px-3 text-sm outline-none focus-visible:border-primary'
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-6 self-start rounded-lg border border-line bg-surface/60 p-6 lg:sticky lg:top-6">
      <div className="flex flex-col gap-2">
        <span className="label-caps">New project</span>
        <h2 id={`${id}-title`} className="text-lg font-medium">
          Create from reference template
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">Starts with the 4-zone reference topology and five signal contracts. Projects live in this browser session only.</p>
      </div>
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-name`} className="text-sm">
            Project name
          </label>
          <input
            id={`${id}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => setTouched(true)}
            aria-invalid={!!showError}
            aria-describedby={`${id}-name-msg`}
            placeholder="e.g. ZX-8 Thermal Study"
            className={cn(field, showError && 'border-destructive')}
            autoComplete="off"
          />
          <p id={`${id}-name-msg`} className={cn('text-xs', showError ? 'text-destructive' : 'text-muted-foreground')}>
            {showError ? error : '3–48 characters, unique within your workspace.'}
          </p>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm">Platform</legend>
          {PLATFORMS.map((p) => (
            <label key={p} className={cn('flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm', platform === p ? 'border-primary/60 bg-primary/5' : 'border-border')}>
              <input type="radio" name="platform" value={p} checked={platform === p} onChange={() => setPlatform(p)} className="accent-[var(--primary)]" />
              {p}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-bb`} className="text-sm">
            Backbone
          </label>
          <select id={`${id}-bb`} value={backbone} onChange={(e) => setBackbone(e.target.value)} className={field}>
            {BACKBONES.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </div>
        <Btn type="submit" variant="primary" className="self-start">
          Create project
          <ArrowRight className="size-4" aria-hidden />
        </Btn>
      </form>
    </section>
  )
}
