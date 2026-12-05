import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Check, Crown, GraduationCap, RefreshCcw, RotateCcw } from 'lucide-react'
import { FACTS, FACT_BY_ID } from '../data/facts'
import { CATEGORIES, CAT_BY_ID } from '../data/categories'
import type { Fact } from '../data/types'
import { shuffle } from '../lib/random'
import { useNavigate, useRoute } from '../lib/router'
import { Artwork } from '../components/Artwork'
import { CatIcon } from '../components/CatIcon'
import { Button, Chip, EmptyState, Eyebrow, LinkButton, Page, ProgressBar, StatusBadge } from '../components/ui'
import { useDispatch, useProgress } from '../state/progress'
import { usePro } from '../state/pro'
import { openUpsell } from '../components/Ads'
import { FREE_DECK, PRO_DECK } from '../data/pro'
import { roast } from '../lib/aprilfools'
import { useToast } from '../state/toast'

export default function Flashcards() {
  const { query } = useRoute()
  const nav = useNavigate()
  const { favorites, collections } = useProgress()
  const { isPro, srs, gradeCard } = usePro()
  const srsRef = useRef(srs)
  srsRef.current = srs
  const dispatch = useDispatch()
  const toast = useToast()
  const src = query.get('src')
  const colId = query.get('col')
  const catId = query.get('cat')

  const { deckFacts, label } = useMemo(() => {
    let list: Fact[] = []
    let label = ''
    if (colId) {
      const c = collections.find((x) => x.id === colId)
      list = (c?.factIds ?? []).map((id) => FACT_BY_ID[id]).filter(Boolean)
      label = c?.name ?? 'Collection'
    } else if (src === 'smart') {
      const now = Date.now()
      list = isPro ? FACTS.filter((f) => !srsRef.current[f.id] || srsRef.current[f.id].due <= now).sort((a, b) => (srsRef.current[a.id]?.box ?? -1) - (srsRef.current[b.id]?.box ?? -1)) : []
      label = 'Smart review'
    } else if (src === 'fav') {
      list = favorites.map((id) => FACT_BY_ID[id]).filter(Boolean)
      label = 'Favorites'
    } else if (catId && CAT_BY_ID[catId as keyof typeof CAT_BY_ID]) {
      list = FACTS.filter((f) => f.cat === catId)
      label = CAT_BY_ID[catId as keyof typeof CAT_BY_ID].name
    } else if (src === 'all') {
      list = FACTS
      label = 'Everything'
    }
    return { deckFacts: list, label }
  }, [colId, src, catId, collections, favorites, isPro])

  const [round, setRound] = useState(0)
  const [queue, setQueue] = useState<Fact[]>([])
  const [flipped, setFlipped] = useState(false)
  const [known, setKnown] = useState(0)
  const [total, setTotal] = useState(0)

  useEffect(() => {
    const d = shuffle(deckFacts).slice(0, isPro ? PRO_DECK : FREE_DECK)
    setQueue(d); setTotal(d.length); setKnown(0); setFlipped(false)
  }, [deckFacts, round, isPro])

  const card = queue[0]
  const finished = total > 0 && queue.length === 0

  useEffect(() => {
    if (finished) dispatch({ t: 'cards', n: total })
  }, [finished, total, dispatch])

  const grade = (gotIt: boolean) => {
    if (!card) return
    setFlipped(false)
    if (isPro) gradeCard(card.id, gotIt)
    if (!gotIt && Math.random() < 0.5) roast(toast, false)
    if (gotIt) { setKnown((k) => k + 1); setQueue((q) => q.slice(1)) }
    else setQueue((q) => [...q.slice(1), q[0]])
  }

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!card) return
      if (e.key === ' ' || e.key === 'Enter') { if ((e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); setFlipped((f) => !f) } }
      if (flipped && e.key === 'ArrowRight') grade(true)
      if (flipped && e.key === 'ArrowLeft') grade(false)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })

  if (!colId && !src && !catId) {
    return (
      <Page>
        <Eyebrow className="mb-3">Flashcards</Eyebrow>
        <h1 className="display-l mb-8">Study what <span className="text-gradient">you've found</span></h1>
        <div className="mb-6 flex flex-wrap gap-2">
          <Chip onClick={() => (isPro ? nav('/flashcards?src=smart') : openUpsell('Smart review'))} className="!border-orange/60"><Crown size={13} className="text-orange" /> Smart review</Chip>
          <Chip onClick={() => nav('/flashcards?src=fav')}>Favorites ({favorites.length})</Chip>
          <Chip onClick={() => nav('/flashcards?src=all')}>Everything</Chip>
          {collections.map((c) => <Chip key={c.id} onClick={() => nav(`/flashcards?col=${c.id}`)}>{c.name} ({c.factIds.length})</Chip>)}
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => <Chip key={c.id} onClick={() => nav(`/flashcards?cat=${c.id}`)}><CatIcon cat={c.id} size={14} /> {c.name}</Chip>)}
        </div>
      </Page>
    )
  }

  if (deckFacts.length === 0) {
    return <Page><EmptyState icon={<GraduationCap size={26} />} title="Nothing to study yet" text="Save a few favorites or add facts to a collection, then come back to turn them into flashcards." action={<LinkButton to="/discover">Find something to save</LinkButton>} /></Page>
  }

  if (finished) {
    return (
      <Page>
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="surface glow mx-auto max-w-lg rounded-[2.5rem] p-10 text-center">
          <Check size={40} className="mx-auto mb-4 text-good" />
          <h1 className="display-l mb-3">Deck complete</h1>
          <p className="mb-6 text-muted">You went through {total} cards from “{label}”.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button onClick={() => setRound((r) => r + 1)} icon={<RotateCcw size={16} />}>Study again</Button>
            <LinkButton to="/profile" variant="outline">Back to profile</LinkButton>
          </div>
        </motion.div>
      </Page>
    )
  }

  if (!card) return null
  return (
    <Page>
      <div className="mx-auto max-w-xl">
        <div className="mb-2 flex items-center justify-between text-sm text-muted"><span>{label}</span><span>{known} / {total} learned</span></div>
        <ProgressBar value={total ? known / total : 0} className="mb-8" />
        <div style={{ perspective: 1400 }}>
          <AnimatePresence mode="wait">
            <motion.div key={card.id + known + queue.length} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -40 }}>
              <motion.button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                animate={{ rotateY: flipped ? 180 : 0 }}
                transition={{ type: 'spring', stiffness: 160, damping: 18 }}
                style={{ transformStyle: 'preserve-3d' }}
                className="relative block h-[26rem] w-full text-left sm:h-[28rem]"
                aria-label={flipped ? 'Flip card to see the question' : 'Flip card to reveal the answer'}
              >
                <div style={{ backfaceVisibility: 'hidden' }} className="surface absolute inset-0 flex flex-col overflow-hidden rounded-[2rem]">
                  <div className="relative h-40"><Artwork cat={card.cat} seed={card.id} className="h-full w-full" /></div>
                  <div className="flex flex-1 flex-col justify-center p-7 text-center">
                    <p className="mb-3 flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-widest text-accent2"><CatIcon cat={card.cat} size={14} /> {CAT_BY_ID[card.cat].name}</p>
                    <h2 className="font-display text-2xl font-bold leading-tight sm:text-3xl">{card.title}</h2>
                    <p className="mt-4 text-sm text-muted">What's the story? Tap to flip.</p>
                  </div>
                </div>
                <div style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }} className="surface absolute inset-0 flex flex-col justify-center gap-3 overflow-auto rounded-[2rem] bg-bg2 p-7">
                  <StatusBadge status={card.status} />
                  <p className="font-serif text-xl italic text-accent2">{card.hook}</p>
                  <p className="text-sm leading-relaxed text-fg/90">{card.body}</p>
                  <p className="text-xs text-muted">Source: {card.source}</p>
                </div>
              </motion.button>
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="mt-8 flex justify-center gap-3">
          {flipped ? (
            <>
              <Button variant="outline" size="lg" onClick={() => grade(false)} icon={<RefreshCcw size={16} />}>Study again</Button>
              <Button size="lg" onClick={() => grade(true)} icon={<Check size={18} />}>Got it</Button>
            </>
          ) : (
            <Button size="lg" onClick={() => setFlipped(true)} icon={<ArrowRight size={18} />}>Reveal</Button>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-muted">Space flips · ← study again · → got it</p>
      </div>
    </Page>
  )
}
