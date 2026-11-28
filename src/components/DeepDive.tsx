import { Crown, ImageDown, Lightbulb, Lock, Sparkles } from 'lucide-react'
import { Button } from './ui'
import { Link } from '../lib/router'
import { openUpsell } from './Ads'
import { usePro } from '../state/pro'
import { DEEP_DIVES } from '../data/deepDives'
import { PRO_DEEP } from '../data/proFacts'
import { FACT_BY_ID } from '../data/facts'
import type { DeepDive } from '../data/types'
import { downloadFactImage } from '../lib/exportData'
import type { Fact } from '../data/types'

export const deepFor =(id: string): DeepDive | undefined => DEEP_DIVES[id] ?? PRO_DEEP[id]

/** Free accounts read the first two sentences; Pro reads the whole story. */
export function GatedBody({ text, className = '' }: { text: string; className?: string }) {
  const { isPro } = usePro()
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*(\s+|$)/g)
  if (isPro || !sentences || sentences.length <= 2) return <p className={className}>{text}</p>
  const head = sentences.slice(0, 2).join('').trim()
  const rest = sentences.slice(2).join('').trim()
  return (
    <div className={className}>
      <p>{head}</p>
      <div className="relative mt-1">
        <p aria-hidden className="select-none blur-[5px]" style={{ maskImage: 'linear-gradient(to bottom, black, transparent)', WebkitMaskImage: 'linear-gradient(to bottom, black, transparent)' }}>{rest}</p>
        <button onClick={() => openUpsell('the full story')} className="btn-shine absolute inset-x-0 top-1/2 mx-auto flex w-fit -translate-y-1/2 items-center gap-2 rounded-full bg-orange px-5 py-2.5 font-display text-sm font-bold text-[#1a0d02] shadow-xl">
          <Lock size={14} /> Read the full story with Pro
        </button>
      </div>
    </div>
  )
}

/** Pro "Deep dive": context, the surprising part, key numbers and related facts. */
export function DeepDiveBlock({ id }: { id: string }) {
  const { isPro } = usePro()
  const d = deepFor(id)
  if (!d) return null
  const related = (d.related ?? []).map((r) => FACT_BY_ID[r]).filter(Boolean)

  if (!isPro) {
    return (
      <section className="surface relative mb-8 overflow-hidden rounded-3xl p-6" aria-label="Deep dive (Pro)">
        <p className="mb-3 flex items-center gap-2 font-display text-lg font-bold"><Sparkles size={18} className="text-accent2" /> Deep dive <span className="inline-flex items-center gap-1 rounded-full bg-orange px-2 py-0.5 text-[10px] font-bold text-[#1a0d02]"><Crown size={10} /> Pro</span></p>
        <div aria-hidden className="select-none space-y-2 blur-[6px]">
          <p className="text-sm">{d.context}</p>
          <p className="text-sm">{d.surprising}</p>
        </div>
        <div className="absolute inset-0 flex items-center justify-center bg-bg/40">
          <Button onClick={() => openUpsell('Deep dives')} icon={<Lock size={15} />}>Unlock the deep dive</Button>
        </div>
      </section>
    )
  }
  return (
    <section className="surface glow-sm mb-8 rounded-3xl p-6" aria-label="Deep dive">
      <p className="mb-4 flex items-center gap-2 font-display text-lg font-bold"><Sparkles size={18} className="text-accent2" /> Deep dive <span className="inline-flex items-center gap-1 rounded-full bg-orange px-2 py-0.5 text-[10px] font-bold text-[#1a0d02]"><Crown size={10} /> Pro</span></p>
      <p className="leading-relaxed text-fg/90">{d.context}</p>
      <div className="my-4 flex gap-3 rounded-2xl bg-accent/10 p-4">
        <Lightbulb size={20} className="mt-0.5 shrink-0 text-orange" />
        <p className="text-sm leading-relaxed"><b className="font-semibold">What almost nobody knows: </b>{d.surprising}</p>
      </div>
      <ul className="grid gap-2 sm:grid-cols-3">
        {d.keyPoints.map((k) => <li key={k} className="rounded-2xl border border-line p-3 text-sm">{k}</li>)}
      </ul>
      {related.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Related:</span>
          {related.map((r) => <Link key={r.id} to={`/fact/${r.id}`} className="rounded-full border border-line px-3 py-1 hover:border-accent hover:bg-accent/10">{r.title}</Link>)}
        </div>
      )}
    </section>
  )
}

export function ImageShareButton({ fact }: { fact: Fact }) {
  const { isPro } = usePro()
  return (
    <button
      type="button"
      onClick={() => (isPro ? downloadFactImage(fact) : openUpsell('shareable fact images'))}
      className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-2 text-sm transition-colors hover:border-fg/30"
    >
      <ImageDown size={17} /> Image {!isPro && <Crown size={12} className="text-orange" />}
    </button>
  )
}
