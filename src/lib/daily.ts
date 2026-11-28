import type { DailyEntry } from '../state/progress'
import { dayDiff, seededFor, shuffle, todayKey } from './random'
import { TRIVIA } from '../data/trivia'
import { REAL_FAKE } from '../data/realfake'
import { FACTS } from '../data/facts'
import { MYSTERIES_LAB } from '../data/mystery'
import type { CategoryId, Difficulty } from '../data/types'

export interface Question {
  id: string
  type: 'mc' | 'tf'
  cat: CategoryId
  diff: Difficulty
  prompt: string
  options: string[]
  correct: number
  explanation: string
  extra?: string
  source?: string
}

export function triviaToQuestion(t: (typeof TRIVIA)[number], rand: () => number = Math.random): Question {
  const order = shuffle([0, 1, 2, 3], rand)
  return {
    id: t.id, type: 'mc', cat: t.cat, diff: t.diff, prompt: t.q,
    options: order.map((i) => t.options[i]),
    correct: order.indexOf(0),
    explanation: t.explanation,
  }
}

export function rfToQuestion(r: (typeof REAL_FAKE)[number]): Question {
  return {
    id: r.id, type: 'tf', cat: r.cat, diff: r.diff, prompt: r.statement,
    options: ['Real', 'Fake'], correct: r.real ? 0 : 1,
    explanation: r.explanation, extra: r.extra, source: r.source,
  }
}

/** Five questions that depend only on the calendar date — stable all day, different tomorrow. */
export function dailyQuestions(date = todayKey()): Question[] {
  const rand = seededFor(date, 'daily-q')
  const pickBy = <T extends { diff: Difficulty }>(pool: T[], diff: Difficulty, n: number) => shuffle(pool.filter((x) => x.diff === diff), rand).slice(0, n)
  const trivia = [...pickBy(TRIVIA, 'easy', 1), ...pickBy(TRIVIA, 'medium', 1), ...pickBy(TRIVIA, 'hard', 1)]
  const rf = [...pickBy(REAL_FAKE, 'easy', 1), ...pickBy(REAL_FAKE, 'hard', 1)]
  const tq = trivia.map((t) => triviaToQuestion(t, seededFor(date, t.id)))
  const rq = rf.map(rfToQuestion)
  return shuffle([...tq, ...rq], rand)
}

export function dailyFact(date = todayKey()) {
  return FACTS[Math.floor(seededFor(date, 'fact')() * FACTS.length)]
}

export function dailyMystery(date = todayKey()) {
  return MYSTERIES_LAB[Math.floor(seededFor(date, 'mystery')() * MYSTERIES_LAB.length)]
}

export function dailyRealFake(date = todayKey()) {
  return REAL_FAKE[Math.floor(seededFor(date, 'rf-preview')() * REAL_FAKE.length)]
}

/** A date-seeded ordering used for the "Trending" rail. */
export function trendingFacts(n = 6, date = todayKey()) {
  return shuffle(FACTS, seededFor(date, 'trend')).slice(0, n)
}

// Pro "streak freeze": one single missed day is forgiven, at most once in any 7 days.
// ProProvider switches this on/off; every caller of dailyStreak then picks it up.
let streakFreeze = false
export function setStreakFreeze(on: boolean) { streakFreeze = on }

export function dailyStreak(daily: Record<string, DailyEntry>, today = todayKey(), freeze = streakFreeze): number {
  const days = Object.entries(daily).filter(([, d]) => d.done).map(([k]) => k).sort().reverse()
  if (!days.length) return 0
  const gap0 = dayDiff(days[0], today)
  if (gap0 > 2 || (gap0 === 2 && !freeze)) return 0
  let streak = 1
  let frozenAt: string[] = gap0 === 2 ? [yesterdayOf(today)] : [] // forgiven (missed) days so far
  for (let i = 1; i < days.length; i++) {
    const gap = dayDiff(days[i], days[i - 1])
    if (gap === 1) { streak++; continue }
    if (freeze && gap === 2) {
      const missed = yesterdayOf(days[i - 1])
      const recent = frozenAt.some((f) => Math.abs(dayDiff(missed, f)) < 7)
      if (!recent) { frozenAt = [...frozenAt, missed]; streak++; continue }
    }
    break
  }
  return streak
}

function yesterdayOf(key: string): string {
  const d = new Date(key + 'T00:00:00')
  d.setDate(d.getDate() - 1)
  return todayKey(d)
}
