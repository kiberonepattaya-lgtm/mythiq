import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, BookOpen, Check, Flame, Lightbulb, RotateCcw, ThumbsDown, ThumbsUp, Trophy, X } from 'lucide-react'
import { REAL_FAKE } from '../data/realfake'
import { CATEGORIES, CAT_BY_ID } from '../data/categories'
import type { CategoryId, Difficulty, RealFakeItem } from '../data/types'
import { shuffle } from '../lib/random'
import { Burst } from '../components/Burst'
import { CatIcon } from '../components/CatIcon'
import { Button, Chip, Eyebrow, LinkButton, Page, ProgressBar } from '../components/ui'
import { useDispatch, useProgress } from '../state/progress'
import { celebrate } from '../lib/fx'
import { roast } from '../lib/aprilfools'
import { useToast } from '../state/toast'
import { CountUp } from '../components/Reveal'

const seenThisSession = new Set<string>()
const ROUND = 10

function buildRound(cat: CategoryId | 'all', diff: Difficulty | 'mixed'): RealFakeItem[] {
  let pool = REAL_FAKE.filter((r) => (cat === 'all' || r.cat === cat) && (diff === 'mixed' || r.diff === diff))
  if (pool.length < 5) pool = REAL_FAKE.filter((r) => cat === 'all' || r.cat === cat)
  if (pool.length < 5) pool = REAL_FAKE
  const fresh = shuffle(pool.filter((r) => !seenThisSession.has(r.id)))
  const stale = shuffle(pool.filter((r) => seenThisSession.has(r.id)))
  const picked = [...fresh, ...stale].slice(0, ROUND)
  // Keep real/fake balanced so a pattern can't be guessed.
  return shuffle(picked)
}

type Phase = 'setup' | 'play' | 'done'

export default function RealFake() {
  const { stats } = useProgress()
  const dispatch = useDispatch()
  const toast = useToast()
  const [phase, setPhase] = useState<Phase>('setup')
  const [cat, setCat] = useState<CategoryId | 'all'>('all')
  const [diff, setDiff] = useState<Difficulty | 'mixed'>('mixed')
  const [round, setRound] = useState<RealFakeItem[]>([])
  const [i, setI] = useState(0)
  const [choice, setChoice] = useState<boolean | null>(null)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [bestStreak, setBestStreak] = useState(0)
  const nextRef = useRef<HTMLButtonElement>(null)

  const item = round[i]
  const answered = choice !== null
  const correct = answered && item && choice === item.real

  const start = () => {
    setRound(buildRound(cat, diff))
    setI(0); setScore(0); setStreak(0); setBestStreak(0); setChoice(null)
    setPhase('play')
  }

  const answer = useCallback((v: boolean) => {
    if (!item || choice !== null) return
    const ok = v === item.real
    const ns = ok ? streak + 1 : 0
    setChoice(v)
    seenThisSession.add(item.id)
    setStreak(ns)
    setBestStreak((b) => Math.max(b, ns))
    if (ok) setScore((s) => s + 1)
    dispatch({ t: 'rf', correct: ok, streak: ns })
    roast(toast, ok)
    if (ok && ns >= 3 && (ns === 3 || ns % 5 === 0)) celebrate({ kind: 'streak' })
  }, [item, choice, streak, dispatch, toast])

  const next = useCallback(() => {
    if (i + 1 >= round.length) {
      const total = round.length
      dispatch({
        t: 'quiz',
        rec: { ts: Date.now(), kind: 'realfake', label: `Real or Fake · ${cat === 'all' ? 'All' : CAT_BY_ID[cat].name}`, score, total },
        xp: 10 + (score === total ? 15 : 0),
        bestKey: `rf:${cat}:${diff}`,
      })
      if (score === total) celebrate({ kind: 'perfect' })
      else if (score / Math.max(1, total) >= 0.5) celebrate({ kind: 'finish' })
      setPhase('done')
    } else {
      setI((x) => x + 1)
      setChoice(null)
    }
  }, [i, round.length, dispatch, score, cat, diff])

  useEffect(() => {
    if (phase !== 'play') return
    const on = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      if (!answered) {
        if (k === 'r' || k === 'arrowleft') answer(true)
        if (k === 'f' || k === 'arrowright') answer(false)
      } else if ((k === 'enter' || k === ' ') && (e.target as HTMLElement)?.tagName !== 'BUTTON') {
        e.preventDefault()
        next()
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [phase, answered, answer, next])

  useEffect(() => { if (answered) nextRef.current?.focus() }, [answered])

  const accuracy = stats.rfTotal ? Math.round((stats.rfCorrect / stats.rfTotal) * 100) : null
  const poolSize = useMemo(() => REAL_FAKE.filter((r) => (cat === 'all' || r.cat === cat) && (diff === 'mixed' || r.diff === diff)).length, [cat, diff])

  /* ---------- SETUP ---------- */
  if (phase === 'setup') {
    return (
      <Page>
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <Eyebrow className="mb-3">Signature game</Eyebrow>
            <h1 className="display-xl !text-6xl sm:!text-8xl">Real<br /><span className="text-fg/25">or</span> <span className="text-gradient">Fake?</span></h1>
            <p className="mt-6 max-w-md text-lg text-muted">One unbelievable statement. One split-second decision. Then the truth, with receipts.</p>
            <div className="mt-6 flex gap-6 text-sm text-muted">
              <span><b className="block font-display text-2xl text-fg">{stats.rfBestStreak}</b>best streak</span>
              <span><b className="block font-display text-2xl text-fg">{accuracy === null ? '—' : accuracy + '%'}</b>accuracy</span>
              <span><b className="block font-display text-2xl text-fg">{stats.rfTotal}</b>answered</span>
            </div>
          </div>
          <div className="surface rounded-[2rem] p-6 sm:p-8">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted">Category</h2>
            <div className="mb-6 flex flex-wrap gap-2">
              <Chip active={cat === 'all'} onClick={() => setCat('all')}>All</Chip>
              {CATEGORIES.map((c) => <Chip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)}><CatIcon cat={c.id} size={14} /> {c.name.split(' ')[0]}</Chip>)}
            </div>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted">Difficulty</h2>
            <div className="mb-8 flex flex-wrap gap-2">
              {(['mixed', 'easy', 'medium', 'hard'] as const).map((d) => <Chip key={d} active={diff === d} onClick={() => setDiff(d)}><span className="capitalize">{d}</span></Chip>)}
            </div>
            <Button size="lg" className="w-full" onClick={start} icon={<ArrowRight size={18} />}>Start · {Math.min(ROUND, Math.max(poolSize, 5))} statements</Button>
            <p className="mt-4 text-center text-xs text-muted">Keys: <kbd className="rounded border border-line px-1.5">R</kbd> real · <kbd className="rounded border border-line px-1.5">F</kbd> fake · <kbd className="rounded border border-line px-1.5">Enter</kbd> next</p>
          </div>
        </div>
      </Page>
    )
  }

  /* ---------- RESULTS ---------- */
  if (phase === 'done') {
    const pct = Math.round((score / round.length) * 100)
    const title = pct === 100 ? 'Reality-proof.' : pct >= 70 ? 'Sharp instincts.' : pct >= 40 ? 'Reality is tricky.' : 'The truth is weirder than that.'
    return (
      <Page>
        <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} className="surface glow relative mx-auto max-w-xl overflow-hidden rounded-[2.5rem] p-8 text-center sm:p-12">
          <Trophy size={40} className="mx-auto mb-4 text-orange" />
          <Eyebrow className="mb-2">Round complete</Eyebrow>
          <h1 className="display-l mb-6">{title}</h1>
          <p className="font-display text-7xl font-bold text-gradient"><CountUp value={score} duration={0.7} /><span className="text-3xl text-muted">/{round.length}</span></p>
          <div className="mt-6 flex justify-center gap-8 text-sm text-muted">
            <span><b className="block text-xl text-fg">{bestStreak}</b>best streak this round</span>
            <span><b className="block text-xl text-fg">{stats.rfBestStreak}</b>all-time best streak</span>
          </div>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button onClick={start} icon={<RotateCcw size={16} />}>Play again</Button>
            <Button variant="outline" onClick={() => setPhase('setup')}>Change settings</Button>
            <LinkButton to="/trivia" variant="ghost">Try Trivia Arena</LinkButton>
          </div>
        </motion.div>
      </Page>
    )
  }

  /* ---------- PLAY ---------- */
  return (
    <Page>
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex items-center justify-between text-sm">
          <span className="font-display font-semibold text-muted">Statement <span className="text-fg">{i + 1}</span> / {round.length}</span>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-display font-semibold ${streak >= 3 ? 'border-orange/60 bg-orange/15 text-orange' : 'border-line text-muted'}`}>
            <Flame size={15} /> <span key={streak} className={streak > 0 ? 'num-pop' : ''}>{streak}</span> streak
          </span>
        </div>
        <ProgressBar value={i / round.length} className="mb-8" />

        <AnimatePresence mode="wait">
          <motion.div key={item.id} initial={{ opacity: 0, y: 30, rotateX: -12 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} exit={{ opacity: 0, y: -24 }} transition={{ duration: 0.3 }}>
            <div className="surface relative overflow-hidden rounded-[2rem] p-7 sm:p-12">
              <span aria-hidden className="pointer-events-none absolute -right-4 -top-10 select-none font-serif text-[14rem] leading-none text-fg/[0.04]">“</span>
              <p className="mb-5 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-accent2">
                <CatIcon cat={item.cat} size={15} /> {CAT_BY_ID[item.cat].name} · {item.diff}
              </p>
              <h1 className="relative font-display text-2xl font-bold leading-tight sm:text-4xl">{item.statement}</h1>
            </div>

            <div className="relative mt-5 grid grid-cols-2 gap-4">
              {([true, false] as const).map((v) => {
                const isAnswer = item.real === v
                const picked = choice === v
                return (
                  <motion.button
                    key={String(v)}
                    type="button"
                    disabled={answered}
                    onClick={() => answer(v)}
                    whileHover={!answered ? { scale: 1.03, y: -3 } : undefined}
                    whileTap={!answered ? { scale: 0.97 } : undefined}
                    className={`relative flex flex-col items-center gap-2 rounded-3xl border-2 px-4 py-8 font-display text-2xl font-bold tracking-[0.15em] transition-colors sm:py-10 sm:text-3xl ${
                      !answered
                        ? v ? 'border-good/50 bg-good/5 text-good hover:bg-good/15' : 'border-bad/50 bg-bad/5 text-bad hover:bg-bad/15'
                        : isAnswer ? 'border-good bg-good/20 text-good' : picked ? 'animate-shake border-bad bg-bad/20 text-bad' : 'border-line opacity-30'
                    }`}
                  >
                    {v ? <ThumbsUp size={28} /> : <ThumbsDown size={28} />}
                    {v ? 'REAL' : 'FAKE'}
                    {!answered && <kbd className="absolute bottom-2 right-3 hidden text-[10px] font-normal tracking-normal text-muted sm:block">{v ? 'R' : 'F'}</kbd>}
                    {picked && correct && <Burst count={18} radius={110} />}
                  </motion.button>
                )
              })}
            </div>

            <AnimatePresence>
              {answered && (
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="mt-6" aria-live="polite">
                  <div className={`relative overflow-hidden rounded-[2rem] border p-6 sm:p-8 ${correct ? 'border-good/40 bg-good/10' : 'border-bad/40 bg-bad/10'}`}>
                    <motion.div initial={{ scale: 2.4, rotate: -14, opacity: 0 }} animate={{ scale: 1, rotate: -6, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 16 }} className={`mb-4 inline-flex items-center gap-2 rounded-xl border-4 px-4 py-1.5 font-display text-2xl font-bold tracking-widest ${correct ? 'border-good text-good' : 'border-bad text-bad'}`}>
                      {correct ? <Check size={26} strokeWidth={3} /> : <X size={26} strokeWidth={3} />}
                      {correct ? 'CORRECT' : 'WRONG'} · IT'S {item.real ? 'REAL' : 'FAKE'}
                    </motion.div>
                    <p className="text-lg leading-relaxed">{item.explanation}</p>
                    <div className="mt-4 flex gap-3 rounded-2xl bg-bg/40 p-4 text-sm">
                      <Lightbulb size={18} className="mt-0.5 shrink-0 text-orange" />
                      <p className="text-fg/90"><b className="text-orange">Extra detail · </b>{item.extra}</p>
                    </div>
                    <p className="mt-4 flex items-center gap-2 text-xs text-muted"><BookOpen size={13} /> Source: {item.source}</p>
                  </div>
                  <div className="mt-5 flex items-center justify-between">
                    <span className="hidden text-xs text-muted sm:block">Press Enter for the next one</span>
                    <Button ref={nextRef} onClick={next} size="lg" className="ml-auto" icon={<ArrowRight size={18} />}>{i + 1 >= round.length ? 'See results' : 'Next statement'}</Button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </AnimatePresence>
      </div>
    </Page>
  )
}
