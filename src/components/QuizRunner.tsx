import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, BookOpen, Check, Clock, X } from 'lucide-react'
import type { Question } from '../lib/daily'
import { CAT_BY_ID } from '../data/categories'
import { Burst } from './Burst'
import { CatIcon } from './CatIcon'
import { Button, ProgressBar } from './ui'
import { audio } from '../lib/audio'
import { celebrate, useCalm } from '../lib/fx'
import { roast } from '../lib/aprilfools'
import { useToast } from '../state/toast'

interface Props {
  questions: Question[]
  /** Seconds allowed for each question (timed challenge). */
  perQuestionSeconds?: number
  /** Seconds for the whole round (blitz). */
  totalSeconds?: number
  initialAnswers?: (number | null)[]
  onAnswer?: (answers: (number | null)[]) => void
  onFinish: (answers: (number | null)[], correct: number) => void
  /** 'daily' swaps the finish confetti for the "Daily complete" banner. */
  finishKind?: 'daily'
}

const LETTERS = ['A', 'B', 'C', 'D']

export function QuizRunner({ questions, perQuestionSeconds, totalSeconds, initialAnswers = [], onAnswer, onFinish, finishKind }: Props) {
  const calm = useCalm()
  const toast = useToast()
  const [answers, setAnswers] = useState<(number | null)[]>(initialAnswers)
  const [revealed, setRevealed] = useState(false)
  const [timeLeft, setTimeLeft] = useState(perQuestionSeconds ?? totalSeconds ?? 0)
  const idx = Math.min(answers.length, questions.length - 1)
  const q = questions[idx]
  const finished = useRef(false)

  const correctCount = useMemo(() => answers.reduce<number>((n, a, i) => n + (a !== null && a === questions[i]?.correct ? 1 : 0), 0), [answers, questions])

  const finish = useCallback(
    (final: (number | null)[]) => {
      if (finished.current) return
      finished.current = true
      const c = final.reduce<number>((n, a, i) => n + (a !== null && a === questions[i]?.correct ? 1 : 0), 0)
      const total = questions.length
      if (finishKind === 'daily') celebrate({ kind: 'daily', title: c === total ? 'Perfect daily!' : 'Daily complete', text: `${c}/${total} correct` })
      else if (c === total && total > 1) celebrate({ kind: 'perfect' })
      else if (c / Math.max(1, total) >= 0.5) celebrate({ kind: 'finish' })
      onFinish(final, c)
    },
    [onFinish, questions, finishKind],
  )

  // `revealedAnswer` holds the learner's choice for the current question while feedback shows.
  const [pending, setPending] = useState<number | null | undefined>(undefined)
  const showing = pending !== undefined

  const choose = useCallback(
    (i: number | null) => {
      if (showing) return
      setPending(i)
      setRevealed(true)
      const ok = i !== null && i === q?.correct
      audio.sfx(ok ? 'correct' : 'wrong')
      roast(toast, ok)
      if (ok) {
        // consecutive correct answers ending with this one
        let run = 1
        for (let k = answers.length - 1; k >= 0 && answers[k] === questions[k]?.correct; k--) run++
        if (run >= 3 && (run === 3 || run % 5 === 0)) celebrate({ kind: 'streak' })
      }
    },
    [showing, q, answers, questions, toast],
  )

  const next = useCallback(() => {
    if (!showing) return
    const updated = [...answers, pending ?? null]
    setAnswers(updated)
    onAnswer?.(updated)
    setPending(undefined)
    setRevealed(false)
    if (perQuestionSeconds) setTimeLeft(perQuestionSeconds)
    if (updated.length >= questions.length) finish(updated)
  }, [showing, answers, pending, onAnswer, perQuestionSeconds, questions.length, finish])

  // Timers
  useEffect(() => {
    if (!perQuestionSeconds && !totalSeconds) return
    if (perQuestionSeconds && showing) return
    const t = window.setInterval(() => {
      setTimeLeft((s) => Math.max(0, +(s - 0.1).toFixed(2)))
    }, 100)
    return () => window.clearInterval(t)
  }, [perQuestionSeconds, totalSeconds, showing, idx])

  useEffect(() => {
    if (timeLeft > 0) return
    if (perQuestionSeconds && !showing) choose(null)
    if (totalSeconds) {
      // Blitz over: count a question being answered at the buzzer, drop the rest.
      const final = showing ? [...answers, pending ?? null] : answers
      finish(final)
    }
  }, [timeLeft, perQuestionSeconds, totalSeconds, showing, choose, answers, pending, finish])

  // Keyboard: 1-4 / A-D choose, Enter or Space continues. R/F for real-or-fake style questions.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      const k = e.key.toLowerCase()
      if (showing) {
        if ((k === 'enter' || k === ' ' || k === 'arrowright') && (e.target as HTMLElement)?.tagName !== 'BUTTON') {
          e.preventDefault()
          next()
        }
        return
      }
      if (q.type === 'tf') {
        if (k === 'r' || k === '1' || k === 'arrowleft') choose(0)
        else if (k === 'f' || k === '2' || k === 'arrowright') choose(1)
      } else {
        const n = ['1', '2', '3', '4'].indexOf(k)
        const l = ['a', 'b', 'c', 'd'].indexOf(k)
        const v = n >= 0 ? n : l
        if (v >= 0 && v < q.options.length) choose(v)
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [showing, next, choose, q])

  if (!q) return null
  const cat = CAT_BY_ID[q.cat]
  const total = perQuestionSeconds ?? totalSeconds ?? 1
  const wasCorrect = pending === q.correct
  const isLast = answers.length + 1 >= questions.length

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="mb-5 flex items-center justify-between gap-4 text-sm">
        <span className="font-display font-semibold text-muted">
          Question <span className="text-fg">{Math.min(answers.length + 1, questions.length)}</span> / {questions.length}
        </span>
        <span className="rounded-full border border-line px-3 py-1 text-muted">Score <span key={correctCount} className={`font-semibold text-fg ${correctCount > 0 ? 'num-pop' : ''}`}>{correctCount}</span></span>
      </div>
      <ProgressBar value={answers.length / questions.length} className="mb-4" />
      {(perQuestionSeconds || totalSeconds) && (
        <div className="mb-5 flex items-center gap-3" aria-label={`${Math.ceil(timeLeft)} seconds left`}>
          <Clock size={16} className={timeLeft <= 5 ? 'text-bad' : 'text-muted'} />
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-fg/10">
            <div className="h-full rounded-full transition-[width] duration-100 ease-linear" style={{ width: `${(timeLeft / total) * 100}%`, background: timeLeft <= 5 ? 'var(--bad)' : 'linear-gradient(90deg,var(--accent),var(--cyan))' }} />
          </div>
          <span className={`w-10 text-right font-mono text-sm tabular-nums ${timeLeft <= 5 ? 'text-bad' : ''}`}>{Math.ceil(timeLeft)}s</span>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div key={q.id + idx} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} transition={{ duration: 0.25 }}>
          <div className={`surface relative rounded-3xl p-6 sm:p-8 ${showing && !wasCorrect ? 'animate-shake' : ''}`}>
            <p className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-accent2">
              <CatIcon cat={q.cat} size={15} /> {cat.name} · {q.diff}
            </p>
            <h2 className="font-display text-2xl font-bold leading-tight sm:text-3xl">{q.prompt}</h2>
          </div>

          <div className={`mt-4 grid gap-3 ${q.type === 'tf' ? 'grid-cols-2' : 'grid-cols-1'}`} role="group" aria-label="Answer options">
            {q.options.map((opt, i) => {
              const isCorrect = i === q.correct
              const isPicked = pending === i
              const state = !showing ? 'idle' : isCorrect ? 'correct' : isPicked ? 'wrong' : 'dim'
              return (
                <motion.button
                  key={opt}
                  type="button"
                  disabled={showing}
                  onClick={() => choose(i)}
                  initial={calm ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.2, 0.7, 0.2, 1], delay: i * 0.05 } }}
                  whileHover={!showing ? { scale: 1.015 } : undefined}
                  whileTap={!showing ? { scale: 0.98 } : undefined}
                  className={`relative flex items-center gap-4 rounded-2xl border px-5 py-4 text-left font-display text-lg font-semibold transition-colors ${q.type === 'tf' ? 'justify-center py-7 text-2xl' : ''} ${
                    state === 'idle' ? 'surface hover:border-accent/70'
                    : state === 'correct' ? 'border-good bg-good/15 text-fg'
                    : state === 'wrong' ? 'animate-shake border-bad bg-bad/15 text-fg'
                    : 'border-line opacity-45'
                  }`}
                >
                  {q.type === 'mc' && (
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm ${state === 'correct' ? 'bg-good text-black' : state === 'wrong' ? 'bg-bad text-white' : 'bg-fg/10'}`}>
                      {state === 'correct' ? <Check size={16} /> : state === 'wrong' ? <X size={16} /> : LETTERS[i]}
                    </span>
                  )}
                  <span className="flex-1">{opt}</span>
                  {q.type === 'tf' && !showing && <kbd className="absolute bottom-2 right-3 hidden text-[10px] font-normal text-muted sm:block">{i === 0 ? 'R' : 'F'}</kbd>}
                  {isPicked && wasCorrect && <Burst />}
                </motion.button>
              )
            })}
          </div>

          <AnimatePresence>
            {revealed && (
              <motion.div initial={{ opacity: 0, y: 12, height: 0 }} animate={{ opacity: 1, y: 0, height: 'auto' }} className="overflow-hidden" aria-live="polite">
                <div className={`mt-4 rounded-2xl border p-5 ${wasCorrect ? 'border-good/40 bg-good/10' : 'border-bad/40 bg-bad/10'}`}>
                  <p className="mb-1 font-display text-lg font-bold">
                    {pending === null ? "Time's up!" : wasCorrect ? 'Correct!' : 'Not quite.'}
                  </p>
                  <p className="text-sm leading-relaxed text-fg/90">{q.explanation}</p>
                  {q.extra && <p className="mt-2 text-sm leading-relaxed text-muted">{q.extra}</p>}
                  {q.source && <p className="mt-2 flex items-center gap-1.5 text-xs text-muted"><BookOpen size={13} /> {q.source}</p>}
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <span className="hidden text-xs text-muted sm:block">Press Enter to continue</span>
                  <Button onClick={next} size="lg" className="ml-auto" icon={<ArrowRight size={18} />} autoFocus>
                    {isLast ? 'See results' : 'Next question'}
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
