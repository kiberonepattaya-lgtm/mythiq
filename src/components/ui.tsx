import { memo, type ComponentProps, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Link } from '../lib/router'
import { useCalm } from '../lib/fx'
import type { Fact } from '../data/types'
import { STATUS_LABEL } from '../data/facts'

type Variant = 'primary' | 'ghost' | 'outline' | 'orange'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-onaccent shadow-[0_1px_0_rgb(255_255_255/0.18)_inset,0_2px_6px_rgb(0_0_0/0.25)] hover:brightness-110',
  orange: 'bg-orange text-[#1a0d02] shadow-[0_2px_6px_rgb(0_0_0/0.25)] hover:brightness-105',
  ghost: 'text-fg hover:bg-fg/10',
  outline: 'border border-fg/25 bg-transparent text-fg hover:bg-fg/10 hover:border-fg/45',
}
const SIZE = { sm: 'px-3.5 py-2 text-sm', md: 'px-5 py-2.5 text-sm', lg: 'px-6 py-3 text-base' }

interface BtnProps extends ComponentProps<'button'> {
  variant?: Variant
  size?: keyof typeof SIZE
  icon?: ReactNode
  loading?: boolean
}

export function Button({ variant = 'primary', size = 'md', icon, loading = false, className = '', children, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-display font-semibold transition-[color,background-color,border-color,filter,scale] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none ${VARIANT[variant]} ${SIZE[size]} ${className}`}
    >
      {loading ? <span className="spinner" aria-hidden /> : icon}
      {children}
    </button>
  )
}

export function LinkButton({ to, variant = 'primary', size = 'md', icon, className = '', children }: { to: string; variant?: Variant; size?: keyof typeof SIZE; icon?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-display font-semibold transition-[color,background-color,border-color,filter,scale] duration-150 active:scale-[0.97] ${VARIANT[variant]} ${SIZE[size]} ${className}`}
    >
      {icon}
      {children}
    </Link>
  )
}

export function Chip({ active, onClick, children, className = '' }: { active?: boolean; onClick?: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`chip inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-[color,background-color,border-color,scale] duration-150 active:scale-95 ${
        active ? 'border-accent bg-accent/20 text-fg' : 'border-line text-muted hover:border-fg/30 hover:text-fg'
      } ${className}`}
    >
      {children}
    </button>
  )
}

const STATUS_STYLE: Record<Fact['status'], string> = {
  established: 'border-good/40 bg-good/10 text-good',
  theory: 'border-cyan/40 bg-cyan/10 text-cyan',
  uncertain: 'border-orange/40 bg-orange/10 text-orange',
  myth: 'border-bad/40 bg-bad/10 text-bad',
}

export const StatusBadge = memo(function StatusBadge({ status }: { status: Fact['status'] }) {
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  )
})

export function ProgressBar({ value, className = '' }: { value: number; className?: string }) {
  const calm = useCalm()
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-fg/10 ${className}`} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div className="h-full rounded-full bg-accent" initial={false} animate={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} transition={calm ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 20 }} />
    </div>
  )
}

export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`font-display text-sm font-semibold text-accent2 ${className}`}>{children}</p>
}

export function SectionHead({ eyebrow, title, action }: { eyebrow?: string; title: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {eyebrow && <Eyebrow className="mb-2">{eyebrow}</Eyebrow>}
        <h2 className="display-l !text-3xl sm:!text-5xl">{title}</h2>
      </div>
      {action}
    </div>
  )
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="surface flex flex-col items-center gap-3 rounded-3xl px-5 py-10 text-center sm:px-6 sm:py-14">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent2">{icon}</div>
      <h3 className="text-xl font-semibold">{title}</h3>
      <p className="max-w-sm text-muted">{text}</p>
      {action}
    </div>
  )
}

export function PageLoader() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-32" role="status" aria-label="Loading">
      <div className="mb-6 flex items-center gap-3 text-sm text-muted"><span className="spinner" aria-hidden /> Loading…</div>
      <div className="skeleton mb-6 h-12 w-2/3" />
      <div className="skeleton mb-3 h-5 w-1/2" />
      <div className="grid gap-4 pt-8 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-48" />
        ))}
      </div>
    </div>
  )
}

export function Page({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <main className={`page mx-auto w-full max-w-6xl px-4 pb-24 pt-28 sm:px-6 ${className}`}>
      {children}
    </main>
  )
}
