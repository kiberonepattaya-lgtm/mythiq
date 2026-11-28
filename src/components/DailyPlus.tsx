import { useMemo } from 'react'
import { Crown, Lock } from 'lucide-react'
import { FACTS } from '../data/facts'
import { PRO_FACTS } from '../data/proFacts'
import type { Fact } from '../data/types'
import { mulberry32 } from '../lib/random'
import { usePro } from '../state/pro'
import { openUpsell } from './Ads'
import { GatedBody } from './DeepDive'
import { StatusBadge } from './ui'

const POOL: Fact[] = [...FACTS, ...PRO_FACTS]
const key = (d: Date) => d.toISOString().slice(0, 10)
const seedOf = (k: string) => [...k].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

/** Three distinct facts for a date, deterministic per day. */
function pickThree(k: string): Fact[] {
  const r = mulberry32(seedOf(k))
  const out: Fact[] = []
  while (out.length < 3) {
    const f = POOL[Math.floor(r() * POOL.length)]
    if (!out.includes(f)) out.push(f)
  }
  return out
}

/** Pro+: three facts every day plus a 7-day archive. Free accounts see a teaser. */
export function DailyPlus() {
  const { isPro } = usePro()
  const today = useMemo(() => key(new Date()), [])
  const todays = useMemo(() => pickThree(today), [today])
  const archive = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (i + 1)); return { k: key(d), facts: pickThree(key(d)) } }), [])

  return (
    <section className="mt-12" aria-label="Facts of the day, Pro plus">
      <p className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.28em] text-accent2">Pro+ <Crown size={13} className="text-orange" /></p>
      <h2 className="display-l mb-5 !text-3xl sm:!text-4xl">Three facts <span className="text-gradient">today</span></h2>
      <div className="grid gap-4 md:grid-cols-3">
        {todays.map((f, i) => {
          const locked = !isPro && i > 0
          return (
            <article key={f.id} className="surface relative flex flex-col rounded-3xl p-5">
              <div className="mb-2 flex items-center gap-2"><StatusBadge status={f.status} />{f.id.startsWith('pf-') && <span className="rounded-full bg-orange px-2 py-0.5 text-[10px] font-bold text-[#1a0d02]">Vault</span>}</div>
              <h3 className="font-display text-lg font-bold">{f.title}</h3>
              <p className="mt-1 text-sm font-medium text-accent2">{f.hook}</p>
              {locked ? (
                <button onClick={() => openUpsell('3 facts a day')} className="mt-3 flex items-center gap-2 text-sm text-muted hover:text-fg"><Lock size={14} /> Unlock with Pro</button>
              ) : (
                <GatedBody text={f.body} className="mt-3 text-sm text-muted" />
              )}
            </article>
          )
        })}
      </div>

      <details className="surface mt-6 rounded-3xl p-5">
        <summary className="cursor-pointer font-display font-semibold">Archive · last 7 days {!isPro && <Crown size={13} className="ml-1 inline text-orange" />}</summary>
        {isPro ? (
          <ul className="mt-4 space-y-3">
            {archive.map((day) => (
              <li key={day.k} className="text-sm">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted">{new Date(day.k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</p>
                <p>{day.facts.map((f) => f.title).join(' · ')}</p>
              </li>
            ))}
          </ul>
        ) : (
          <button onClick={() => openUpsell('the daily archive')} className="mt-3 flex items-center gap-2 text-sm text-muted hover:text-fg"><Lock size={14} /> The archive is a Pro feature</button>
        )}
      </details>
    </section>
  )
}
