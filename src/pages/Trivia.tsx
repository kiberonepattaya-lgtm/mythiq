import { useCallback, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, Crown, Flame, Ghost, Snowflake, Hourglass, ListChecks, Mountain, RotateCcw, Shuffle, Timer, Trophy, Zap } from 'lucide-react'
import { usePro } from '../state/pro'
import { openUpsell } from '../components/Ads'
import { TRIVIA } from '../data/trivia'
import { CHRISTMAS_TRIVIA } from '../data/christmas'
import { PRO_TRIVIA } from '../data/proFacts'
import { CATEGORIES } from '../data/categories'
import type { CategoryId, Difficulty } from '../data/types'
import { triviaToQuestion, type Question } from '../lib/daily'
import { shuffle } from '../lib/random'
import { useRoute } from '../lib/router'
import { CatIcon } from '../components/CatIcon'
import { QuizRunner } from '../components/QuizRunner'
import { Button, Chip, Eyebrow, LinkButton, Page } from '../components/ui'
import { useDispatch, useProgress } from '../state/progress'
import { usePrefs } from '../state/prefs'

type Mode = 'classic' | 'timed' | 'blitz' | 'marathon' | 'expert' | 'boss'
const MODES: { id: Mode; name: string; desc: string; icon: typeof Zap; pro?: boolean }[] = [
  { id: 'classic', name: 'Classic', desc: '10 questions, no clock. Learn at your pace.', icon: ListChecks },
  { id: 'timed', name: 'Timed', desc: '10 questions, 15 seconds each.', icon: Timer },
  { id: 'blitz', name: 'Blitz', desc: '60 seconds total — answer as many as you can.', icon: Zap },
  { id: 'marathon', name: 'Marathon', desc: '25 questions, no clock. Endurance run.', icon: Mountain, pro: true },
  { id: 'boss', name: 'Boss round', desc: '15 brutal questions from the Pro bank, 12 seconds each.', icon: Crown, pro: true },
  { id: 'expert', name: 'Expert', desc: 'Hard questions only, 10 seconds each.', icon: Flame, pro: true },
]
const PRO_MODES: Mode[] = ['marathon', 'expert', 'boss']

/** Every third finished round, free accounts get a gentle upgrade nudge. */
function nudgeAfterRound() {
  try {
    const n = Number(sessionStorage.getItem('mythiq:rounds') || 0) + 1
    sessionStorage.setItem('mythiq:rounds', String(n))
    if (n % 3 === 0) window.setTimeout(() => openUpsell(), 1200)
  } catch { /* ignore */ }
}

function buildPool(cat: CategoryId | 'all' | 'halloween' | 'christmas', diff: Difficulty | 'mixed', pro: boolean) {
  const bank = pro ? [...TRIVIA, ...PRO_TRIVIA] : TRIVIA
  if (cat === 'christmas') return CHRISTMAS_TRIVIA
  if (cat === 'halloween') return bank.filter((t) => t.cat === 'spooky' || t.cat === 'mysteries')
  let pool = bank.filter((t) => (cat === 'all' || t.cat === cat) && (diff === 'mixed' || t.diff === diff))
  if (pool.length < 5) pool = bank.filter((t) => cat === 'all' || t.cat === cat)
  return pool
}

type Phase = 'setup' | 'play' | 'done'

export default function Trivia() {
  const { query } = useRoute()
  const { prefs } = usePrefs()
  const { isPro } = usePro()
  const { bests, stats } = useProgress()
  const dispatch = useDispatch()
  const initialCat = query.get('halloween') ? 'halloween' : query.get('christmas') ? 'christmas' : ((query.get('cat') as CategoryId) || 'all')
  const [mode, setMode] = useState<Mode>('classic')
  const [cat, setCat] = useState<CategoryId | 'all' | 'halloween' | 'christmas'>(initialCat)
  const [diff, setDiff] = useState<Difficulty | 'mixed'>('mixed')
  const [phase, setPhase] = useState<Phase>('setup')
  const [questions, setQuestions] = useState<Question[]>([])
  const [result, setResult] = useState<{ correct: number; answered: number; total: number; isBest: boolean; prev?: { score: number; total: number } } | null>(null)
  const [run, setRun] = useState(0)

  const effDiff: Difficulty | 'mixed' = mode === 'expert' || mode === 'boss' ? 'hard' : diff
  const pool = useMemo(() => buildPool(cat, effDiff, isPro), [cat, effDiff, isPro])
  const bestKey = `trivia:${mode}:${cat}:${effDiff}`
  const best = bests[bestKey]
  const count = mode === 'blitz' ? Math.min(30, pool.length) : mode === 'marathon' ? Math.min(25, pool.length) : mode === 'boss' ? Math.min(15, pool.length) : Math.min(10, pool.length)
  const start = () => {
    if (PRO_MODES.includes(mode) && !isPro) { setMode('classic'); openUpsell('Marathon & Expert modes'); return }
    setQuestions(shuffle(pool).slice(0, count).map((t) => triviaToQuestion(t)))
    setRun((r) => r + 1)
    setResult(null)
    setPhase('play')
  }

  const onFinish = useCallback(
    (answers: (number | null)[], correct: number) => {
      const answered = answers.length
      const total = mode === 'blitz' ? answered : questions.length
      const prev = bests[bestKey]
      const rate = total ? correct / total : 0
      const isBest = correct > 0 && (!prev || rate > prev.score / Math.max(1, prev.total) || (rate === prev.score / Math.max(1, prev.total) && correct > prev.score))
      dispatch({
        t: 'quiz',
        rec: { ts: Date.now(), kind: mode === 'blitz' ? 'blitz' : cat === 'all' ? 'trivia' : 'category', label: `Trivia · ${mode} · ${cat === 'all' ? 'All topics' : cat === 'halloween' ? 'Halloween' : cat === 'christmas' ? 'Christmas' : CATEGORIES.find((c) => c.id === cat)?.name}`, score: correct, total },
        xp: correct * 6 + (total >= 5 && correct === total ? 20 : 0) + 5,
        bestKey: total > 0 ? bestKey : undefined,
        trivia: { correct, total: answered },
      })
      setResult({ correct, answered, total, isBest, prev })
      setPhase('done')
      if (!isPro) nudgeAfterRound()
    },
    [mode, questions.length, dispatch, cat, bests, bestKey, isPro],
  )

  /* ---------- PLAY ---------- */
  if (phase === 'play') {
    return (
      <Page>
        <QuizRunner
          key={run}
          questions={questions}
          perQuestionSeconds={mode === 'timed' ? 15 : mode === 'expert' ? 10 : mode === 'boss' ? 12 : undefined}
          totalSeconds={mode === 'blitz' ? 60 : undefined}
          onFinish={onFinish}
        />
      </Page>
    )
  }

  /* ---------- RESULTS ---------- */
  if (phase === 'done' && result) {
    const pct = result.total ? Math.round((result.correct / result.total) * 100) : 0
    return (
      <Page>
        <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} className="surface glow mx-auto max-w-xl rounded-[2.5rem] p-8 text-center sm:p-12">
          <Trophy size={42} className="mx-auto mb-4 text-orange" />
          <Eyebrow className="mb-2">{mode === 'blitz' ? "Time's up" : 'Round complete'}</Eyebrow>
          <h1 className="display-l mb-5">{pct === 100 ? 'Flawless.' : pct >= 70 ? 'Impressive.' : pct >= 40 ? 'Not bad at all.' : 'Now you know more.'}</h1>
          <p className="font-display text-7xl font-bold text-gradient">{result.correct}<span className="text-3xl text-muted">/{result.total}</span></p>
          <p className="mt-2 text-muted">{pct}% correct{mode === 'blitz' && result.answered ? ` · ${result.answered} answered in 60s` : ''}</p>
          {result.isBest && <motion.p initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.3 }} className="mx-auto mt-5 inline-block rounded-full bg-orange/20 px-4 py-1.5 font-display text-sm font-bold text-orange">★ New personal best</motion.p>}
          {!result.isBest && result.prev && <p className="mt-5 text-sm text-muted">Personal best for this setup: {result.prev.score}/{result.prev.total}</p>}
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button onClick={start} icon={<RotateCcw size={16} />}>Play again</Button>
            <Button variant="outline" onClick={() => setPhase('setup')}>Change setup</Button>
            <LinkButton to="/real-or-fake" variant="ghost">Real or Fake</LinkButton>
          </div>
        </motion.div>
      </Page>
    )
  }

  /* ---------- SETUP ---------- */
  const accuracy = stats.triviaTotal ? Math.round((stats.triviaCorrect / stats.triviaTotal) * 100) : null
  return (
    <Page>
      <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
        <div>
          <Eyebrow className="mb-3">Trivia Arena</Eyebrow>
          <h1 className="display-l">Pick your <span className="text-gradient">challenge</span></h1>
        </div>
        <div className="flex gap-6 text-sm text-muted">
          <span><b className="block font-display text-2xl text-fg">{stats.triviaCorrect}</b>correct</span>
          <span><b className="block font-display text-2xl text-fg">{accuracy === null ? '—' : accuracy + '%'}</b>accuracy</span>
        </div>
      </div>

      <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted">Mode</h2>
      <div className="mb-10 grid gap-4 sm:grid-cols-3">
        {MODES.map((m) => (
          <button key={m.id} onClick={() => (m.pro && !isPro ? openUpsell(`${m.name} mode`) : setMode(m.id))} aria-pressed={mode === m.id} className={`surface group relative rounded-3xl p-6 text-left transition-all ${mode === m.id ? 'border-accent glow-sm' : 'hover:border-fg/30'}`}>
            {m.pro && <span className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-full bg-orange px-2.5 py-0.5 font-display text-[11px] font-bold text-[#1a0d02]"><Crown size={11} /> Pro</span>}
            <m.icon size={26} className={mode === m.id ? 'text-accent2' : 'text-muted'} />
            <h3 className="mt-4 font-display text-2xl font-bold">{m.name}</h3>
            <p className="mt-1 text-sm text-muted">{m.desc}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-10 lg:grid-cols-[1fr_auto]">
        <div>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted">Topic</h2>
          <div className="mb-8 flex flex-wrap gap-2">
            <Chip active={cat === 'all'} onClick={() => setCat('all')}><Shuffle size={14} /> Random mix</Chip>
            {prefs.halloween && <Chip active={cat === 'halloween'} onClick={() => setCat('halloween')} className="!border-orange/60"><Ghost size={14} className="text-orange" /> Halloween night</Chip>}
            {prefs.christmas && <Chip active={cat === 'christmas'} onClick={() => setCat('christmas')} className="!border-good/60"><Snowflake size={14} className="text-cyan" /> Christmas night</Chip>}
            {CATEGORIES.map((c) => <Chip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)}><CatIcon cat={c.id} size={14} /> {c.name}</Chip>)}
          </div>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted">Difficulty</h2>
          <div className="flex flex-wrap gap-2">
            {(['mixed', 'easy', 'medium', 'hard'] as const).map((d) => <Chip key={d} active={effDiff === d && cat !== 'halloween' && cat !== 'christmas'} onClick={() => setDiff(d)}><span className="capitalize">{d}</span></Chip>)}
          </div>
        </div>

        <div className="surface w-full rounded-3xl p-6 lg:w-80">
          <p className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted"><Hourglass size={14} /> Ready?</p>
          <p className="font-display text-2xl font-bold">{count} questions</p>
          <p className="mb-5 text-sm text-muted">{best ? `Personal best: ${best.score}/${best.total}` : 'No personal best yet — set one.'}</p>
          <Button size="lg" className="w-full" onClick={start} disabled={count === 0} icon={<ArrowRight size={18} />}>Start</Button>
        </div>
      </div>
    </Page>
  )
}
