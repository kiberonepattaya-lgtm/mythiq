import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CornerDownLeft, Egg, History, Search, X } from 'lucide-react'
import { FACTS } from '../data/facts'
import { ALL_FACTS, isProFact } from '../data/allFacts'
import { usePro } from '../state/pro'
import { CAT_BY_ID } from '../data/categories'
import { normalize } from '../lib/text'
import { load, save } from '../lib/storage'
import { useNavigate } from '../lib/router'
import { FavButton } from './FactActions'
import { fireEgg, matchSearchEgg } from './EasterEggs'

const RECENT_KEY = 'mythiq:recent-searches'
const INDEX = ALL_FACTS.map((f) => ({ f, title: normalize(f.title), text: normalize(`${f.title} ${f.hook} ${f.cat} ${(f.tags ?? []).join(' ')}`) }))

function search(q: string, pro: boolean) {
  const terms = normalize(q).split(' ').filter(Boolean)
  if (!terms.length) return []
  return INDEX
    .filter(({ f }) => pro || !isProFact(f.id))
    .filter(({ text }) => terms.every((t) => text.includes(t)))
    .map(({ f, title }) => ({ f, score: terms.reduce((s, t) => s + (title.includes(t) ? 2 : 0), 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 7)
    .map((r) => r.f)
}

export function QuickSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [recent, setRecent] = useState<string[]>(() => load<string[]>(RECENT_KEY, []))
  const { isPro } = usePro()
  const results = useMemo(() => search(q, isPro), [q, isPro])
  const egg = useMemo(() => matchSearchEgg(q), [q])
  const runEgg = () => { if (!egg) return; onClose(); fireEgg(egg.effect, true) }

  useEffect(() => {
    if (open) { setQ(''); setSel(0); setTimeout(() => inputRef.current?.focus(), 30) }
  }, [open])
  useEffect(() => setSel(0), [q])

  const remember = (term: string) => {
    const t = term.trim()
    if (!t) return
    const next = [t, ...recent.filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 5)
    setRecent(next)
    save(RECENT_KEY, next)
  }
  const go = (id: string) => { remember(q); onClose(); navigate(`/fact/${id}`) }
  const seeAll = () => { remember(q); onClose(); navigate(`/library?q=${encodeURIComponent(q.trim())}`) }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, Math.max(results.length - 1, 0))) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (egg) runEgg(); else if (results[sel]) go(results[sel].id); else if (q.trim()) seeAll() }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[80] flex items-start justify-center bg-black/60 px-4 pt-[12vh] backdrop-blur-sm"
          onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }} role="dialog" aria-modal="true" aria-label="Quick search">
          <motion.div initial={{ opacity: 0, y: -14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }} transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className="surface w-full max-w-xl overflow-hidden rounded-3xl bg-bg shadow-2xl" onKeyDown={onKey}>
            <div className="flex items-center gap-3 border-b border-line px-5 py-4">
              <Search size={18} className="text-muted" />
              <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search facts, topics, tags…" aria-label="Search facts"
                className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted" />
              <button onClick={onClose} aria-label="Close search" className="rounded-full p-1.5 text-muted transition-colors hover:bg-fg/10 hover:text-fg"><X size={17} /></button>
            </div>

            <div className="max-h-[55vh] overflow-y-auto p-2">
              {egg && (
                <button onClick={runEgg} className="mb-1 flex w-full items-center gap-3 rounded-2xl bg-accent/15 px-3 py-2.5 text-left ring-1 ring-accent/40">
                  <Egg size={16} className="text-accent2" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{egg.label}</span>
                    <span className="block text-xs text-muted">That is not a fact… but press Enter anyway.</span>
                  </span>
                  <CornerDownLeft size={14} className="text-muted" />
                </button>
              )}
              {q.trim() === '' ? (
                recent.length > 0 ? (
                  <>
                    <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-widest text-muted">Recent</p>
                    {recent.map((r) => (
                      <button key={r} onClick={() => setQ(r)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-fg/10">
                        <History size={15} className="text-muted" /> {r}
                      </button>
                    ))}
                  </>
                ) : (
                  <p className="px-3 py-8 text-center text-sm text-muted">Type to search {isPro ? ALL_FACTS.length : FACTS.length} discoveries. Tip: press <kbd className="rounded border border-line px-1.5">/</kbd> anywhere.</p>
                )
              ) : results.length === 0 ? (
                egg ? null :
                <p className="px-3 py-8 text-center text-sm text-muted">Nothing found for “{q}”. Try a shorter word.</p>
              ) : (
                <>
                  {results.map((f, i) => (
                    <div key={f.id} onMouseEnter={() => setSel(i)} className={`flex items-center gap-2 rounded-2xl pr-2 transition-colors ${i === sel ? 'bg-accent/15 ring-1 ring-accent/40' : ''}`}>
                      <button onClick={() => go(f.id)} className="min-w-0 flex-1 px-3 py-2.5 text-left">
                        <span className="block truncate font-medium">{f.title}</span>
                        <span className="block truncate text-xs text-muted">{CAT_BY_ID[f.cat]?.name} · {f.hook}</span>
                      </button>
                      <FavButton id={f.id} className="!border-transparent !px-2 !py-1.5" />
                    </div>
                  ))}
                  <button onClick={seeAll} className="mt-1 flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-sm text-muted transition-colors hover:bg-fg/10 hover:text-fg">
                    See all results in Library <CornerDownLeft size={14} />
                  </button>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
