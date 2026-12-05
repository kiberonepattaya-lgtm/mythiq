import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, BookOpen, Check, Eye, Flag, Lock, Search, Shuffle } from 'lucide-react'
import { MYSTERIES_LAB } from '../data/mystery'
import type { MysteryItem, MysteryKind } from '../data/types'
import { useNavigate, useRoute } from '../lib/router'
import { matchesAnswer } from '../lib/text'
import { shuffle } from '../lib/random'
import { Burst } from '../components/Burst'
import { Button, Eyebrow, Page } from '../components/ui'
import { useDispatch, useProgress } from '../state/progress'
import { roast } from '../lib/aprilfools'
import { useToast } from '../state/toast'

const KINDS: MysteryKind[] = ['Animal', 'Historical event', 'Scientific discovery', 'Famous place', 'Object', 'Natural phenomenon']
const KIND_HUE: Record<MysteryKind, string> = {
  Animal: 'from-orange/30', 'Historical event': 'from-accent/30', 'Scientific discovery': 'from-cyan/30',
  'Famous place': 'from-good/30', Object: 'from-accent2/30', 'Natural phenomenon': 'from-bad/25',
}

function Case({ item }: { item: MysteryItem }) {
  const nav = useNavigate()
  const dispatch = useDispatch()
  const toast = useToast()
  const { stats } = useProgress()
  const [shown, setShown] = useState(1)
  const [guess, setGuess] = useState('')
  const [wrong, setWrong] = useState<string[]>([])
  const [shake, setShake] = useState(0)
  const [outcome, setOutcome] = useState<'solved' | 'gaveup' | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const points = 10 + (item.clues.length - shown + 1) * 5

  useEffect(() => { inputRef.current?.focus() }, [])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!guess.trim() || outcome) return
    if (matchesAnswer(guess, [item.answer, ...item.aliases])) {
      setOutcome('solved')
      dispatch({ t: 'mystery', id: item.id, xp: points })
    } else {
      roast(toast, false)
      setWrong((w) => (w.includes(guess.trim()) ? w : [...w, guess.trim()]))
      setShake((s) => s + 1)
    }
    setGuess('')
  }

  const nextCase = () => {
    const unsolved = MYSTERIES_LAB.filter((m) => m.id !== item.id && !stats.mysterySolved.includes(m.id))
    const pool = unsolved.length ? unsolved : MYSTERIES_LAB.filter((m) => m.id !== item.id)
    nav(`/mystery?id=${shuffle(pool)[0].id}`)
  }

  return (
    <Page>
      <div className="mx-auto max-w-2xl">
        <button onClick={() => nav('/mystery')} className="mb-6 inline-flex items-center gap-2 text-sm text-muted hover:text-fg"><ArrowLeft size={15} /> All cases</button>
        <Eyebrow className="mb-2">Case file · {item.kind}</Eyebrow>
        <h1 className="display-l mb-8">{outcome ? item.answer : <>Who — or what — <span className="text-gradient">am I?</span></>}</h1>

        <ol className="space-y-3" aria-label="Clues">
          {item.clues.map((c, i) => {
            const open = i < shown || !!outcome
            return (
              <motion.li key={i} layout initial={false} animate={{ opacity: open ? 1 : 0.55 }} className={`relative overflow-hidden rounded-2xl border p-5 ${open ? 'surface' : 'border-dashed border-line'}`}>
                <div className="flex items-start gap-4">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold ${open ? 'bg-accent text-onaccent' : 'bg-fg/10 text-muted'}`}>{open ? i + 1 : <Lock size={13} />}</span>
                  <AnimatePresence initial={false} mode="wait">
                    {open ? (
                      <motion.p key="t" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="pt-0.5 font-serif text-xl italic leading-snug">{c}</motion.p>
                    ) : (
                      <p key="l" className="pt-1 text-sm text-muted">Clue {i + 1} is locked</p>
                    )}
                  </AnimatePresence>
                </div>
              </motion.li>
            )
          })}
        </ol>

        {!outcome ? (
          <>
            <motion.form key={shake} animate={shake ? { x: [0, -10, 10, -6, 6, 0] } : undefined} transition={{ duration: 0.4 }} onSubmit={submit} className="mt-6 flex gap-2">
              <input
                ref={inputRef}
                value={guess}
                onChange={(e) => setGuess(e.target.value)}
                placeholder="Type your guess…"
                aria-label="Your guess"
                autoComplete="off"
                className={`surface min-w-0 flex-1 rounded-full px-6 py-4 text-lg outline-none placeholder:text-muted focus:border-accent ${shake ? 'border-bad' : ''}`}
              />
              <Button type="submit" size="lg" icon={<Search size={18} />} disabled={!guess.trim()}>Guess</Button>
            </motion.form>
            {wrong.length > 0 && (
              <p className="mt-3 text-sm text-muted" aria-live="polite">Not it: {wrong.map((w, i) => <span key={i} className="mr-2 rounded-full border border-bad/40 px-2.5 py-0.5 text-bad line-through">{w}</span>)}</p>
            )}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-muted">Solve now for <b className="text-orange">+{points} XP</b> · fewer clues = more XP</span>
              <div className="flex gap-2">
                {shown < item.clues.length && <Button variant="outline" onClick={() => setShown((s) => s + 1)} icon={<Eye size={16} />}>Reveal clue {shown + 1}</Button>}
                <Button variant="ghost" onClick={() => setOutcome('gaveup')} icon={<Flag size={16} />}>Give up</Button>
              </div>
            </div>
          </>
        ) : (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="relative mt-8" aria-live="polite">
            {outcome === 'solved' && <Burst count={22} radius={140} />}
            <div className={`rounded-[2rem] border p-7 ${outcome === 'solved' ? 'border-good/40 bg-good/10' : 'border-line bg-fg/5'}`}>
              <p className={`mb-3 flex items-center gap-2 font-display text-xl font-bold ${outcome === 'solved' ? 'text-good' : 'text-muted'}`}>
                {outcome === 'solved' ? <><Check size={20} /> Case solved with {shown} {shown === 1 ? 'clue' : 'clues'} · +{points} XP</> : 'Case closed — here’s the answer'}
              </p>
              <p className="text-lg leading-relaxed">{item.reveal}</p>
              <p className="mt-4 flex items-center gap-2 text-xs text-muted"><BookOpen size={13} /> Source: {item.source}</p>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <Button variant="outline" onClick={() => nav('/mystery')}>All cases</Button>
              <Button onClick={nextCase} icon={<ArrowRight size={16} />}>Next case</Button>
            </div>
          </motion.div>
        )}
      </div>
    </Page>
  )
}

export default function Mystery() {
  const { query } = useRoute()
  const nav = useNavigate()
  const { stats } = useProgress()
  const id = query.get('id')
  const item = id ? MYSTERIES_LAB.find((m) => m.id === id) : undefined
  if (item) return <Case key={item.id} item={item} />

  const solved = stats.mysterySolved
  const unsolved = MYSTERIES_LAB.filter((m) => !solved.includes(m.id))

  return (
    <Page>
      <div className="mb-10 flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow className="mb-3">Mystery Lab</Eyebrow>
          <h1 className="display-l">Clues first. <span className="text-gradient">Answers later.</span></h1>
          <p className="mt-4 max-w-lg text-muted">Each case starts with one clue. Guess early for more XP — or reveal more clues if you’re stuck.</p>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-muted"><b className="font-display text-2xl text-fg">{solved.length}</b> / {MYSTERIES_LAB.length} solved</span>
          <Button onClick={() => nav(`/mystery?id=${shuffle(unsolved.length ? unsolved : MYSTERIES_LAB)[0].id}`)} icon={<Shuffle size={16} />}>Random case</Button>
        </div>
      </div>

      <div className="space-y-10">
        {KINDS.map((k) => (
          <section key={k}>
            <h2 className="mb-4 font-display text-sm font-semibold uppercase tracking-[0.25em] text-accent2">{k}s</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              {MYSTERIES_LAB.filter((m) => m.kind === k).map((m, i) => {
                const done = solved.includes(m.id)
                return (
                  <motion.button key={m.id} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.06 }} whileHover={{ y: -4 }} onClick={() => nav(`/mystery?id=${m.id}`)} className={`surface group relative overflow-hidden rounded-3xl bg-gradient-to-br ${KIND_HUE[k]} to-transparent p-6 text-left`}>
                    <span className="mb-6 flex h-11 w-11 items-center justify-center rounded-2xl bg-bg/50 font-display text-xl font-bold">{done ? <Check size={20} className="text-good" /> : '?'}</span>
                    <p className="font-display text-lg font-bold">{done ? m.answer : `Case ${MYSTERIES_LAB.indexOf(m) + 1}`}</p>
                    <p className="text-sm text-muted">{done ? 'Solved' : `${m.clues.length} clues · ${k}`}</p>
                  </motion.button>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </Page>
  )
}
