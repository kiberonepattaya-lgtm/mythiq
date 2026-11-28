import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, Crown, Lock, Search } from 'lucide-react'
import { Button, Chip, Eyebrow, LinkButton, Page, StatusBadge } from '../components/ui'
import { CatIcon } from '../components/CatIcon'
import { DeepDiveBlock, GatedBody, ImageShareButton } from '../components/DeepDive'
import { openUpsell } from '../components/Ads'
import { CATEGORIES } from '../data/categories'
import { PRO_FACTS } from '../data/proFacts'
import type { CategoryId } from '../data/types'
import { usePro } from '../state/pro'

/** The Pro Vault: rare facts that are not in the free library. */
export default function Vault() {
  const { isPro } = usePro()
  const [cat, setCat] = useState<CategoryId | 'all'>('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  const cats = useMemo(() => CATEGORIES.filter((c) => PRO_FACTS.some((f) => f.cat === c.id)), [])
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return PRO_FACTS.filter((f) => (cat === 'all' || f.cat === cat) && (!s || (f.title + ' ' + f.hook + ' ' + f.body).toLowerCase().includes(s)))
  }, [cat, q])

  return (
    <Page>
      <div className="mb-8">
        <Eyebrow className="mb-3">Pro · Vault</Eyebrow>
        <h1 className="display-l">The <span className="text-gradient">Vault</span></h1>
        <p className="mt-3 max-w-xl text-muted">{PRO_FACTS.length} rare, hand-checked facts with full stories and deep dives. None of them are in the free library.</p>
      </div>

      {!isPro && (
        <div className="surface glow mb-8 flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/20 text-accent2"><Lock size={22} /></div>
            <div><p className="font-display text-lg font-bold">You’re previewing the Vault</p><p className="text-sm text-muted">Hooks are free to browse. Full stories and deep dives need Pro.</p></div>
          </div>
          <LinkButton to="/pro" icon={<Crown size={16} />}>Unlock with Pro</LinkButton>
        </div>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <label className="surface mr-2 flex items-center gap-2 rounded-full px-4 py-2 text-sm">
          <Search size={15} className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the Vault" aria-label="Search the Vault" className="w-40 bg-transparent outline-none placeholder:text-muted" />
        </label>
        <Chip active={cat === 'all'} onClick={() => setCat('all')}>All</Chip>
        {cats.map((c) => <Chip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)}><CatIcon cat={c.id} size={14} /> {c.name}</Chip>)}
      </div>

      {list.length === 0 && <p className="py-10 text-center text-muted">Nothing matches that search.</p>}

      <ul className="grid gap-4 md:grid-cols-2">
        {list.map((f, i) => {
          const isOpen = open === f.id
          return (
            <motion.li layout key={f.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.2, 0.7, 0.2, 1], delay: Math.min(i, 8) * 0.05 } }} className={`surface rounded-3xl p-5 ${isOpen ? 'md:col-span-2' : ''}`}>
              <button onClick={() => setOpen(isOpen ? null : f.id)} aria-expanded={isOpen} className="flex w-full items-start gap-3 text-left">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent2"><CatIcon cat={f.cat} size={17} /></span>
                <span className="min-w-0 flex-1">
                  <span className="mb-1.5 flex flex-wrap items-center gap-2"><StatusBadge status={f.status} /><span className="inline-flex items-center gap-1 rounded-full bg-orange px-2 py-0.5 text-[10px] font-bold text-[#1a0d02]"><Crown size={10} /> Pro</span></span>
                  <span className="block font-display text-lg font-bold">{f.title}</span>
                  <span className="mt-0.5 block text-sm text-muted">{f.hook}</span>
                </span>
                <ChevronDown size={18} className={`mt-1 shrink-0 text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <div className="pt-5">
                      {isPro ? (
                        <>
                          <GatedBody text={f.body} className="mb-5 text-base leading-relaxed text-fg/90" />
                          <p className="mb-5 text-xs text-muted">Source: {f.source}</p>
                          <DeepDiveBlock id={f.id} />
                          <div className="flex flex-wrap gap-2"><ImageShareButton fact={f} /><LinkButton to={`/fact/${f.id}`} size="sm" variant="outline">Open page</LinkButton></div>
                        </>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line p-4">
                          <p className="flex items-center gap-2 text-sm text-muted"><Lock size={15} aria-hidden /> The full story and deep dive are for Pro members.</p>
                          <Button size="sm" onClick={() => openUpsell('the Vault')} icon={<Crown size={14} />}>Unlock with Pro</Button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.li>
          )
        })}
      </ul>
    </Page>
  )
}
