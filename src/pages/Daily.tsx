import { useCallback, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, CalendarCheck, Check, Dumbbell, Flame, RotateCcw, Trophy, X } from 'lucide-react'
import { dailyQuestions, dailyStreak, rfToQuestion, triviaToQuestion, type Question } from '../lib/daily'
import { TRIVIA } from '../data/trivia'
import { REAL_FAKE } from '../data/realfake'
import { shuffle, todayKey } from '../lib/random'
import { QuizRunner } from '../components/QuizRunner'
import { Button, Eyebrow, Page } from '../components/ui'
import { useDispatch, useProgress } from '../state/progress'
import { DailyPlus } from '../components/DailyPlus'
import { CountUp, Reveal } from '../components/Reveal'

function practiceSet(): Question[] {
  return shuffle([
    ...shuffle(TRIVIA).slice(0, 3).map((t) => triviaToQuestion(t)),
    ...shuffle(REAL_FAKE).slice(0, 2).map(rfToQuestion),
  ])
}

function hoursLeft() {
  const now = new Date()
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const mins = Math.max(1, Math.round((end.getTime() - now.getTime()) / 60000))
  return `${Math.floor(mins / 60)}h ${mins % 60}m`
}

function Review({ questions, answers }: { questions: Question[]; answers: (number | null)[] }) {
  return (
    <ol className="space-y-3">
      {questions.map((q, i) => {
        const ok = answers[i] === q.correct
        return (
          <li key={q.id} className="surface rounded-2xl p-5">
            <div className="flex items-start gap-3">
              <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${ok ? 'bg-good text-black' : 'bg-bad text-white'}`}>{ok ? <Check size={14} /> : <X size={14} />}</span>
              <div className="min-w-0">
                <p className="font-display font-semibold">{q.prompt}</p>
                <p className="mt-1 text-sm text-muted">
                  {ok ? 'You answered' : 'You answered'} <b className={ok ? 'text-good' : 'text-bad'}>{answers[i] === null || answers[i] === undefined ? 'nothing' : q.options[answers[i] as number]}</b>
                  {!ok && <> · correct: <b className="text-good">{q.options[q.correct]}</b></>}
                </p>
                <p className="mt-2 text-sm text-fg/80">{q.explanation}</p>
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export default function Daily() {
  const date = todayKey()
  const questions = useMemo(() => dailyQuestions(date), [date])
  const { daily } = useProgress()
  const dispatch = useDispatch()
  const entry = daily[date]
  const [started, setStarted] = useState(false)
  const [practice, setPractice] = useState<Question[] | null>(null)
  const [practiceResult, setPracticeResult] = useState<{ answers: (number | null)[]; correct: number; qs: Question[] } | null>(null)
  const [runKey, setRunKey] = useState(0)

  const streak = dailyStreak(daily)
  const doneEntries = Object.entries(daily).filter(([, d]) => d.done)
  const record = doneEntries.reduce((m, [, d]) => Math.max(m, d.score), 0)
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (6 - i))
    const k = todayKey(d)
    return { k, label: d.toLocaleDateString(undefined, { weekday: 'short' }), e: daily[k] }
  })

  const onAnswer = useCallback((answers: (number | null)[]) => dispatch({ t: 'dailySave', date, answers }), [dispatch, date])
  const onFinish = useCallback((answers: (number | null)[], correct: number) => dispatch({ t: 'dailyDone', date, answers, score: correct }), [dispatch, date])
  const onPracticeFinish = useCallback((answers: (number | null)[], correct: number) => {
    dispatch({ t: 'quiz', rec: { ts: Date.now(), kind: 'practice', label: 'Daily practice', score: correct, total: answers.length }, xp: 3 + correct * 2 })
    setPracticeResult({ answers, correct, qs: practice ?? [] })
    setPractice(null)
  }, [dispatch, practice])

  /* ---- practice mode running ---- */
  if (practice) {
    return (
      <Page>
        <p className="mb-6 text-center text-xs font-semibold uppercase tracking-[0.25em] text-accent2">Practice mode · doesn't affect your daily record</p>
        <QuizRunner key={runKey} questions={practice} onFinish={onPracticeFinish} />
      </Page>
    )
  }

  if (practiceResult) {
    return (
      <Page>
        <div className="mx-auto max-w-2xl">
          <Eyebrow className="mb-2">Practice complete</Eyebrow>
          <h1 className="display-l mb-2">{practiceResult.correct}/5 <span className="text-gradient">in practice</span></h1>
          <div className="mb-8 mt-6 flex gap-3">
            <Button onClick={() => { setPracticeResult(null); setRunKey((k) => k + 1); setPractice(practiceSet()) }} icon={<RotateCcw size={16} />}>Another practice round</Button>
            <Button variant="outline" onClick={() => setPracticeResult(null)}>Back to daily</Button>
          </div>
          <Review questions={practiceResult.qs} answers={practiceResult.answers} />
        </div>
      </Page>
    )
  }

  /* ---- today's challenge running ---- */
  if (started && !entry?.done) {
    return (
      <Page>
        <p className="mb-6 text-center text-xs font-semibold uppercase tracking-[0.25em] text-accent2">Daily Challenge · {new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</p>
        <QuizRunner questions={questions} initialAnswers={entry?.answers ?? []} onAnswer={onAnswer} onFinish={onFinish} finishKind="daily" />
      </Page>
    )
  }

  const done = !!entry?.done
  const partial = !done && (entry?.answers.length ?? 0) > 0

  return (
    <Page>
      <div className="grid gap-12 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <Eyebrow className="mb-3">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Eyebrow>
          <h1 className="display-xl !text-6xl sm:!text-8xl">Daily<br /><span className="text-gradient">Challenge</span></h1>
          <p className="mt-6 max-w-md text-lg text-muted">Five questions, the same for everyone, fresh every day. A mix of trivia and Real or Fake — easy to hard.</p>

          {done ? (
            <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="surface glow-sm mt-8 rounded-3xl p-7">
              <p className="mb-1 flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-widest text-good"><Check size={16} /> Completed today</p>
              <p className="font-display text-6xl font-bold"><CountUp value={entry.score} duration={0.6} /><span className="text-3xl text-muted">/5</span></p>
              <p className="mt-2 text-sm text-muted">{entry.score === 5 ? 'A perfect run. Impressive.' : 'Come back tomorrow for a new set.'} New challenge in {hoursLeft()}.</p>
            </motion.div>
          ) : (
            <Button size="lg" className="mt-8" onClick={() => setStarted(true)} icon={<ArrowRight size={18} />}>{partial ? `Resume (${entry!.answers.length}/5 done)` : "Start today's challenge"}</Button>
          )}
          <div className="mt-4">
            <Button variant="outline" onClick={() => { setRunKey((k) => k + 1); setPractice(practiceSet()) }} icon={<Dumbbell size={16} />}>Practice mode · unlimited</Button>
          </div>
        </div>

        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            {[{ icon: Flame, v: streak, l: 'day streak', c: 'text-orange' }, { icon: Trophy, v: `${record}/5`, l: 'best score', c: 'text-accent2' }, { icon: CalendarCheck, v: doneEntries.length, l: 'completed', c: 'text-cyan' }].map((s, i) => (
              <Reveal key={s.l} index={i}>
                <div className="surface rounded-2xl p-4 text-center">
                  <s.icon size={20} className={`mx-auto mb-2 ${s.c}`} />
                  <p className="font-display text-2xl font-bold">{typeof s.v === 'number' ? <CountUp value={s.v} /> : s.v}</p>
                  <p className="text-xs text-muted">{s.l}</p>
                </div>
              </Reveal>
            ))}
          </div>
          <div className="surface rounded-3xl p-5">
            <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-muted">Last 7 days</p>
            <div className="flex justify-between">
              {last7.map((d) => (
                <div key={d.k} className="flex flex-col items-center gap-2">
                  <span className={`flex h-10 w-10 items-center justify-center rounded-full border text-sm font-semibold ${d.e?.done ? 'border-accent bg-accent/25' : d.k === date ? 'border-dashed border-accent2' : 'border-line text-muted'}`}>{d.e?.done ? d.e.score : ''}</span>
                  <span className="text-[11px] text-muted">{d.label}</span>
                </div>
              ))}
            </div>
          </div>
          {done && (
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted">Today's answers</p>
              <Review questions={questions} answers={entry.answers} />
            </div>
          )}
        </div>
      </div>
      <DailyPlus />
    </Page>
  )
}
