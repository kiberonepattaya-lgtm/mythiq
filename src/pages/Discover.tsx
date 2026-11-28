import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion, useMotionValue, useTransform, type PanInfo } from 'framer-motion'
import { ArrowLeft, ArrowRight, Heart, RefreshCcw, Sparkles, X } from 'lucide-react'
import { FACT_BY_ID, FACTS, relatedFacts } from '../data/facts'
import { CATEGORIES, CAT_BY_ID } from '../data/categories'
import type { CategoryId, Fact } from '../data/types'
import { Link } from '../lib/router'
import { shuffle } from '../lib/random'
import { isSeen, markSeen, resetSeen, seenCount } from '../lib/session'
import { trendingFacts } from '../lib/daily'
import { Artwork } from '../components/Artwork'
import { CatIcon } from '../components/CatIcon'
import { CollectionMenu, FavButton, ShareButton } from '../components/FactActions'
import { FactRow } from '../components/FactCards'
import { Button, Chip, EmptyState, Eyebrow, LinkButton, Page, ProgressBar, SectionHead, StatusBadge } from '../components/ui'
import { useDispatch, useProgress } from '../state/progress'
import { useToast } from '../state/toast'
import { Reveal } from '../components/Reveal'

function SwipeCard({ fact, onSkip, onSave }: { fact: Fact; onSkip: () => void; onSave: () => void }) {
  const x = useMotionValue(0)
  const rotate = useTransform(x, [-220, 220], [-9, 9])
  const saveOpacity = useTransform(x, [30, 140], [0, 1])
  const skipOpacity = useTransform(x, [-140, -30], [1, 0])
  const cat = CAT_BY_ID[fact.cat]

  const end = (_: unknown, info: PanInfo) => {
    if (info.offset.x > 110 || info.velocity.x > 700) onSave()
    else if (info.offset.x < -110 || info.velocity.x < -700) onSkip()
  }

  return (
    <motion.article
      style={{ x, rotate }}
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.85}
      onDragEnd={end}
      initial={{ opacity: 0, y: 30, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 320, damping: 26 } }}
      exit={{ opacity: 0, x: x.get() > 0 ? 360 : -360, rotate: x.get() > 0 ? 14 : -14, transition: { duration: 0.28 } }}
      whileTap={{ cursor: 'grabbing' }}
      className="surface glow relative z-10 cursor-grab select-none overflow-hidden rounded-[2rem] bg-bg2/80"
      aria-label={`Discovery: ${fact.title}`}
    >
      <motion.span style={{ opacity: saveOpacity }} className="pointer-events-none absolute left-5 top-5 z-20 -rotate-12 rounded-xl border-2 border-good px-3 py-1 font-display text-xl font-bold tracking-widest text-good">SAVE</motion.span>
      <motion.span style={{ opacity: skipOpacity }} className="pointer-events-none absolute right-5 top-5 z-20 rotate-12 rounded-xl border-2 border-orange px-3 py-1 font-display text-xl font-bold tracking-widest text-orange">NEXT</motion.span>
      <div className="relative h-52 sm:h-64">
        <Artwork cat={fact.cat} seed={fact.id} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-t from-bg2 to-transparent" />
        <span className="absolute bottom-4 left-5 flex items-center gap-2 rounded-full bg-black/45 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-white backdrop-blur">
          <CatIcon cat={fact.cat} size={14} /> {cat.name}
        </span>
      </div>
      <div className="space-y-4 p-6 sm:p-8">
        <StatusBadge status={fact.status} />
        <h2 className="font-display text-2xl font-bold leading-tight sm:text-4xl">{fact.title}</h2>
        <p className="font-serif text-xl italic text-accent2 sm:text-2xl">{fact.hook}</p>
        <p className="text-base leading-relaxed text-fg/85">{fact.body}</p>
        <p className="text-xs text-muted">Source: {fact.source}</p>
      </div>
    </motion.article>
  )
}

export default function Discover() {
  const [cat, setCat] = useState<CategoryId | 'all'>('all')
  const [round, setRound] = useState(0)
  const [pos, setPos] = useState(0)
  const [savedNow, setSavedNow] = useState(0)
  const { favorites } = useProgress()
  const dispatch = useDispatch()
  const toast = useToast()

  // The deck only contains facts not yet seen this session, so nothing repeats until you reshuffle.
  const deck = useMemo(() => {
    void round
    return shuffle(FACTS.filter((f) => (cat === 'all' || f.cat === cat) && !isSeen(f.id)))
  }, [cat, round])
  const fact: Fact | undefined = deck[pos]
  const remaining = deck.length - pos

  useEffect(() => {
    if (fact) {
      markSeen(fact.id)
      dispatch({ t: 'view', id: fact.id })
    }
  }, [fact, dispatch])

  const next = useCallback(() => setPos((p) => p + 1), [])
  const prev = useCallback(() => setPos((p) => Math.max(0, p - 1)), [])
  const save = useCallback(() => {
    if (!fact) return
    if (!favorites.includes(fact.id)) {
      dispatch({ t: 'fav', id: fact.id })
      setSavedNow((n) => n + 1)
      toast({ kind: 'success', title: 'Saved to favorites', text: fact.title })
    }
    setPos((p) => p + 1)
  }, [fact, favorites, dispatch, toast])

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === 'ArrowRight') next()
      if (e.key === 'ArrowLeft') prev()
      if (e.key.toLowerCase() === 's') save()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [next, prev, save])

  const changeCat = (c: CategoryId | 'all') => { setCat(c); setPos(0); setRound((r) => r + 1) }
  const restart = () => { resetSeen(); setPos(0); setRound((r) => r + 1) }

  const related = fact ? relatedFacts(fact, 3) : []
  const trending = useMemo(() => trendingFacts(4), [])

  return (
    <Page>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow className="mb-3">Discovery feed</Eyebrow>
          <h1 className="display-l">Swipe through <span className="text-gradient">the strange</span></h1>
        </div>
        <p className="text-sm text-muted" aria-live="polite">{seenCount()} seen this session · {savedNow} saved</p>
      </div>

      <div className="hide-scrollbar -mx-4 mb-8 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <Chip active={cat === 'all'} onClick={() => changeCat('all')}>Everything</Chip>
        {CATEGORIES.map((c) => <Chip key={c.id} active={cat === c.id} onClick={() => changeCat(c.id)}><CatIcon cat={c.id} size={14} /> {c.name}</Chip>)}
      </div>

      <div className="mx-auto max-w-2xl">
        <ProgressBar value={deck.length ? pos / deck.length : 0} className="mb-6" />
        <div className="relative">
          {remaining > 1 && <div aria-hidden className="absolute inset-x-6 -bottom-3 top-6 rounded-[2rem] border border-line bg-fg/[0.03]" />}
          {remaining > 2 && <div aria-hidden className="absolute inset-x-12 -bottom-6 top-10 rounded-[2rem] border border-line bg-fg/[0.02]" />}
          <AnimatePresence mode="wait">
            {fact ? (
              <SwipeCard key={fact.id} fact={fact} onSkip={next} onSave={save} />
            ) : (
              <motion.div key="end" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <EmptyState icon={<Sparkles size={26} />} title="You've seen them all" text={`You've explored every ${cat === 'all' ? '' : CAT_BY_ID[cat].name + ' '}discovery this session. Reshuffle to go again, or try another category.`} action={<Button onClick={restart} icon={<RefreshCcw size={16} />}>Reshuffle the deck</Button>} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {fact && (
          <div className="mt-10 space-y-4">
            <div className="flex items-center justify-center gap-4">
              <button onClick={prev} disabled={pos === 0} aria-label="Previous discovery" className="flex h-12 w-12 items-center justify-center rounded-full border border-line text-muted transition-colors hover:bg-fg/10 disabled:opacity-30"><ArrowLeft size={20} /></button>
              <button onClick={next} aria-label="Skip" className="flex h-14 w-14 items-center justify-center rounded-full border border-orange/50 text-orange transition-all hover:scale-110 hover:bg-orange/15"><X size={24} /></button>
              <button onClick={save} aria-label="Save and continue" className="flex h-14 w-14 items-center justify-center rounded-full border border-good/50 text-good transition-all hover:scale-110 hover:bg-good/15"><Heart size={24} /></button>
              <LinkButton to={`/fact/${fact.id}`} variant="outline" size="md" icon={<ArrowRight size={16} />}>Full story</LinkButton>
            </div>
            <div className="flex justify-center gap-2">
              <FavButton id={fact.id} label />
              <ShareButton fact={fact} label />
              <CollectionMenu factId={fact.id} />
            </div>
            <div className="pt-2 text-center">
              <Button size="lg" onClick={next} icon={<Sparkles size={18} />}>Discover another</Button>
              <p className="mt-3 text-xs text-muted">Swipe right to save, left to skip · or use ← → and S</p>
            </div>
          </div>
        )}
      </div>

      {fact && (
        <div className="mt-24 grid gap-12 lg:grid-cols-2">
          <section>
            <SectionHead eyebrow="Related" title="Down the rabbit hole" />
            <div className="space-y-3">{related.map((f, i) => <Reveal key={f.id} index={i}><FactRow fact={f} /></Reveal>)}</div>
          </section>
          <section>
            <SectionHead eyebrow="Trending today" title="Everyone's reading" />
            <div className="space-y-3">{trending.map((f, i) => <Reveal key={f.id} index={i}><FactRow fact={FACT_BY_ID[f.id]} /></Reveal>)}</div>
            <div className="mt-6"><Link to="/library" className="text-sm font-semibold text-accent2 hover:underline">Browse the full library →</Link></div>
          </section>
        </div>
      )}
    </Page>
  )
}
