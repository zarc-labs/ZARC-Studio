'use client'

import { cn } from '@/lib/utils'
import type { LinkStatus, NodeStatus, Severity, SignalQuality } from '@/lib/zarc/types'
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

export function PanelHeader({ title, meta, children, className }: { title: string; meta?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line px-3', className)}>
      <div className="flex min-w-0 items-baseline gap-2">
        <h2 className="truncate text-sm font-medium">{title}</h2>
        {meta ? <span className="truncate font-mono text-xs text-muted-foreground">{meta}</span> : null}
      </div>
      {children ? <div className="flex items-center gap-1">{children}</div> : null}
    </div>
  )
}

type BtnVariant = 'ghost' | 'outline' | 'primary' | 'danger'

export const Btn = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'icon' }>(
  function Btn({ variant = 'outline', size = 'md', className, ...props }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        className={cn(
          'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
          size === 'md' && 'h-8 px-3',
          size === 'sm' && 'h-7 px-2 text-xs',
          size === 'icon' && 'size-8',
          variant === 'ghost' && 'text-muted-foreground hover:bg-surface-2 hover:text-foreground',
          variant === 'outline' && 'border border-border bg-surface hover:bg-surface-2',
          variant === 'primary' && 'bg-primary text-primary-foreground hover:bg-primary/90',
          variant === 'danger' && 'border border-destructive/50 text-destructive hover:bg-destructive/10',
          className,
        )}
        {...props}
      />
    )
  },
)

const SEV_TEXT: Record<Severity, string> = { info: 'text-muted-foreground', ok: 'text-primary', warn: 'text-warning', error: 'text-destructive' }
const SEV_BG: Record<Severity, string> = { info: 'bg-muted-foreground', ok: 'bg-primary', warn: 'bg-warning', error: 'bg-destructive' }
export const sevText = (s: Severity) => SEV_TEXT[s]
export const sevBg = (s: Severity) => SEV_BG[s]

export function Dot({ className, tone }: { className?: string; tone: Severity }) {
  return <span aria-hidden className={cn('inline-block size-1.5 shrink-0 rounded-full', SEV_BG[tone], className)} />
}

export const QUALITY: Record<SignalQuality, { label: string; tone: Severity; hint: string }> = {
  nominal: { label: 'Fresh', tone: 'ok', hint: 'Updated within 2× period and inside latency budget' },
  degraded: { label: 'Degraded', tone: 'warn', hint: 'Arriving, but latency or plausibility outside budget' },
  stale: { label: 'Stale', tone: 'warn', hint: 'No update for more than 2× period · last value held' },
  invalid: { label: 'Invalid', tone: 'error', hint: 'Rejected by end-to-end protection' },
  'no-data': { label: 'No data', tone: 'info', hint: 'Session stopped · start the simulation or load the replay' },
}

export const NODE_STATUS: Record<NodeStatus, { label: string; tone: Severity }> = {
  nominal: { label: 'Nominal', tone: 'ok' },
  degraded: { label: 'Degraded', tone: 'warn' },
  fault: { label: 'Fault', tone: 'error' },
  offline: { label: 'Offline', tone: 'error' },
}

export const LINK_STATUS: Record<LinkStatus, { label: string; tone: Severity }> = {
  up: { label: 'Up', tone: 'ok' },
  standby: { label: 'Standby', tone: 'info' },
  carrying: { label: 'Carrying reroute', tone: 'ok' },
  degraded: { label: 'Degraded', tone: 'warn' },
  down: { label: 'Down', tone: 'error' },
}

export function Pill({ tone, children, className, title }: { tone: Severity; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border border-line bg-surface-2/60 px-1.5 py-0.5 font-mono text-xs', SEV_TEXT[tone], className)}>
      <Dot tone={tone} />
      {children}
    </span>
  )
}

export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center whitespace-nowrap rounded-sm border border-line px-1.5 py-0.5 font-mono text-xs text-muted-foreground', className)}>{children}</span>
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex min-w-5 items-center justify-center rounded-sm border border-border bg-surface-2 px-1 font-mono text-xs text-muted-foreground">{children}</kbd>
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: T
  options: { value: T; label: string; disabled?: boolean }[]
  onChange: (v: T) => void
  className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex h-8 items-center rounded-md border border-border bg-surface p-0.5', className)}>
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={o.disabled}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
              e.preventDefault()
              const enabled = options.filter((x) => !x.disabled)
              const i = enabled.findIndex((x) => x.value === value)
              const next = enabled[(i + (e.key === 'ArrowRight' ? 1 : enabled.length - 1)) % enabled.length]
              onChange(next.value)
              const group = e.currentTarget.parentElement
              requestAnimationFrame(() => group?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus())
            }}
            className={cn(
              'h-full rounded-sm px-2.5 text-xs font-medium transition-colors disabled:opacity-40',
              active ? 'bg-surface-2 text-foreground shadow-[inset_0_0_0_1px_var(--border)]' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function Switch({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-start justify-between gap-4 rounded-md px-2 py-2 text-left hover:bg-surface-2">
      <span className="flex flex-col gap-0.5">
        <span className="text-sm">{label}</span>
        {description ? <span className="text-xs leading-relaxed text-muted-foreground">{description}</span> : null}
      </span>
      <span aria-hidden className={cn('relative mt-0.5 h-4 w-7 shrink-0 rounded-full border transition-colors', checked ? 'border-primary bg-primary/30' : 'border-border bg-surface')}>
        <span className={cn('absolute top-0.5 size-2.5 rounded-full transition-all', checked ? 'left-3.5 bg-primary' : 'left-0.5 bg-muted-foreground')} />
      </span>
    </button>
  )
}

export function KeyValue({ items, className }: { items: { k: string; v: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-[minmax(0,auto)_1fr] gap-x-4 gap-y-1.5 text-sm', className)}>
      {items.map((it) => (
        <div key={it.k} className="contents">
          <dt className="text-muted-foreground">{it.k}</dt>
          <dd className="min-w-0 truncate text-right font-mono text-xs leading-5">{it.v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Sparkline({ values, min, max, className, label }: { values: (number | null)[]; min?: number; max?: number; className?: string; label: string }) {
  const nums = values.filter((v): v is number => v !== null)
  const lo = min ?? (nums.length ? Math.min(...nums) : 0)
  const hi = max ?? (nums.length ? Math.max(...nums) : 1)
  const span = hi - lo || 1
  const w = 200
  const h = 40
  let d = ''
  values.forEach((v, i) => {
    if (v === null) return
    const x = (i / (values.length - 1)) * w
    const y = h - ((v - lo) / span) * (h - 4) - 2
    d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
  })
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label} className={cn('h-10 w-full', className)}>
      <line x1="0" x2={w} y1={h - 1} y2={h - 1} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      {d ? <path d={d} fill="none" stroke="var(--primary)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" /> : null}
    </svg>
  )
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <h3 className={cn('label-caps', className)}>{children}</h3>
}

export function SyntheticBadge({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border border-dashed border-border px-1.5 py-0.5 font-mono text-xs text-muted-foreground', className)}>
      SYNTHETIC DEMO DATA
    </span>
  )
}
