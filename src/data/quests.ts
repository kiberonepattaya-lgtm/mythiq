import { dayDiff, seededFor, shuffle, todayKey } from '../lib/random'

// Daily and weekly quests. Everything in this file is pure (no React, no storage), so it is easy to test.
// Quests are chosen from the calendar date only, so every player gets the same ones on the same day.
// Progress comes from REAL events that the rest of the site fires with emitQuest().

export const QUEST_EVENT = 'mythiq:event'

export type QuestEvent =
  | { type: 'trivia-correct'; n: number }
  | { type: 'fact-read'; id: string }
  | { type: 'fact-save'; id: string }
  | { type: 'daily-done' }
  | { type: 'critter-pop' }
  | { type: 'race-finish'; ms: number; laps: number; players: number }
  | { type: 'rf-correct' }
  | { type: 'rf-streak'; streak: number }
  | { type: 'mystery' }

export type QuestEventType = QuestEvent['type'] | 'quest-day'

/** Fire a quest event from anywhere in the app. Safe outside the browser. */
export function emitQuest(detail: QuestEvent) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(QUEST_EVENT, { detail }))
}

/** sum: adds up; distinct: counts different ids; max: keeps the highest value (streaks). */
export type QuestMode = 'sum' | 'distinct' | 'max'

export interface QuestDef {
  id: string
  scope: 'daily' | 'weekly'
  ev: QuestEventType
  mode: QuestMode
  goal: number
  title: string
  /** short line under the title */
  hint: string
  xp: number
  /** play-money reward in cents (the wallet counts in cents) */
  cents: number
}

export const DAILY_POOL: QuestDef[] = [
  { id: 'd-trivia', scope: 'daily', ev: 'trivia-correct', mode: 'sum', goal: 5, title: 'Answer 5 trivia questions correctly', hint: 'Trivia Arena rounds count when you finish them.', xp: 30, cents: 40 },
  { id: 'd-facts', scope: 'daily', ev: 'fact-read', mode: 'distinct', goal: 3, title: 'Read 3 facts', hint: 'Open three different facts.', xp: 20, cents: 25 },
  { id: 'd-daily', scope: 'daily', ev: 'daily-done', mode: 'sum', goal: 1, title: 'Finish the Daily Challenge', hint: 'Answer all of today’s questions.', xp: 35, cents: 50 },
  { id: 'd-pop', scope: 'daily', ev: 'critter-pop', mode: 'sum', goal: 5, title: 'Pop 5 creatures', hint: 'Click the little creatures that roam the page. Needs creatures on and Focus mode off.', xp: 15, cents: 25 },
  { id: 'd-race', scope: 'daily', ev: 'race-finish', mode: 'sum', goal: 1, title: 'Finish a Fly & Drive race', hint: 'Any ring race counts.', xp: 25, cents: 40 },
  { id: 'd-save', scope: 'daily', ev: 'fact-save', mode: 'distinct', goal: 1, title: 'Save a fact', hint: 'Tap the heart on any fact.', xp: 15, cents: 25 },
  { id: 'd-rf3', scope: 'daily', ev: 'rf-streak', mode: 'max', goal: 3, title: 'Get a Real or Fake streak of 3', hint: 'Three correct answers in a row.', xp: 30, cents: 40 },
  { id: 'd-mystery', scope: 'daily', ev: 'mystery', mode: 'sum', goal: 1, title: 'Solve a Mystery Lab case', hint: 'Pick the right explanation.', xp: 30, cents: 40 },
]

export const WEEKLY_POOL: QuestDef[] = [
  { id: 'w-trivia', scope: 'weekly', ev: 'trivia-correct', mode: 'sum', goal: 25, title: 'Answer 25 trivia questions correctly', hint: 'Across the whole week.', xp: 120, cents: 150 },
  { id: 'w-facts', scope: 'weekly', ev: 'fact-read', mode: 'distinct', goal: 15, title: 'Read 15 different facts', hint: 'Discover or Library, any facts.', xp: 100, cents: 125 },
  { id: 'w-daily', scope: 'weekly', ev: 'daily-done', mode: 'distinct', goal: 3, title: 'Finish the Daily Challenge on 3 days', hint: 'Three different days this week.', xp: 120, cents: 150 },
  { id: 'w-race', scope: 'weekly', ev: 'race-finish', mode: 'sum', goal: 3, title: 'Finish 3 Fly & Drive races', hint: 'Plane or car, any laps.', xp: 90, cents: 125 },
  { id: 'w-pop', scope: 'weekly', ev: 'critter-pop', mode: 'sum', goal: 30, title: 'Pop 30 creatures', hint: 'Needs creatures on and Focus mode off.', xp: 80, cents: 100 },
  { id: 'w-rf', scope: 'weekly', ev: 'rf-correct', mode: 'sum', goal: 15, title: 'Get 15 Real or Fake answers right', hint: 'Across the whole week.', xp: 100, cents: 125 },
  { id: 'w-quests', scope: 'weekly', ev: 'quest-day', mode: 'distinct', goal: 2, title: 'Complete all 3 daily quests on 2 days', hint: 'Finish every daily quest, twice this week.', xp: 150, cents: 200 },
]

export const CHEST = { xp: 60, cents: 100 }
export const PRO_BONUS = 1.5
const KEEP_DAYS = 120

const DEF_BY_ID: Record<string, QuestDef> = Object.fromEntries([...DAILY_POOL, ...WEEKLY_POOL].map((d) => [d.id, d]))
export const questDef = (id: string): QuestDef | undefined => DEF_BY_ID[id]

/** Reward after the Pro bonus (+50%, rounded). */
export function rewardOf(def: { xp: number; cents: number }, pro: boolean) {
  return pro ? { xp: Math.round(def.xp * PRO_BONUS), cents: Math.round(def.cents * PRO_BONUS) } : { xp: def.xp, cents: def.cents }
}

/* ---------------------------------- picking ---------------------------------- */

/** Monday of the week that holds `date`, as YYYY-MM-DD. This is the week's id. */
export function weekKey(date: string): string {
  const d = new Date(date + 'T00:00:00')
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return todayKey(d)
}

/** Picks `n` quests that react to different events (so one action never fills two slots). */
function pickDistinct(pool: QuestDef[], n: number, rand: () => number, avoid: QuestEventType[] = [], skip: string[] = []): QuestDef[] {
  const out: QuestDef[] = []
  const used = new Set<QuestEventType>(avoid)
  for (const q of shuffle(pool, rand)) {
    if (out.length >= n) break
    if (skip.includes(q.id) || used.has(q.ev)) continue
    used.add(q.ev)
    out.push(q)
  }
  return out
}

export const pickDaily = (date: string): string[] => pickDistinct(DAILY_POOL, 3, seededFor(date, 'quests-daily')).map((q) => q.id)
export const pickWeekly = (week: string): string[] => pickDistinct(WEEKLY_POOL, 2, seededFor(week, 'quests-weekly')).map((q) => q.id)

/** The replacement for one daily quest (never one already on the board). */
export function pickReroll(date: string, ids: string[], replacing: string): string | null {
  const others = ids.filter((i) => i !== replacing)
  const evs = others.map((i) => DEF_BY_ID[i]?.ev).filter(Boolean) as QuestEventType[]
  const [q] = pickDistinct(DAILY_POOL, 1, seededFor(date, 'quests-reroll|' + replacing), evs, ids)
  return q?.id ?? null
}

/* ----------------------------------- state ----------------------------------- */

export interface PeriodState {
  key: string
  ids: string[]
  prog: Record<string, number>
  /** ids already counted, for the 'distinct' quests */
  seen: Record<string, string[]>
  claimed: string[]
}
export interface QuestState {
  daily: PeriodState & { rerolled: boolean; chest: boolean }
  weekly: PeriodState
  /** days on which all three daily quests were completed */
  doneDays: string[]
  /** weekly XP = total XP now minus xpBase, valid while xpWeek is the current week */
  xpWeek: string
  xpBase: number
  /** best 1-player race time in ms, by number of laps */
  race: Record<string, number>
}

const freshPeriod = (key: string, ids: string[]): PeriodState => ({ key, ids, prog: {}, seen: {}, claimed: [] })

export function emptyQuests(today = todayKey(), xp = 0): QuestState {
  const week = weekKey(today)
  return {
    daily: { ...freshPeriod(today, pickDaily(today)), rerolled: false, chest: false },
    weekly: freshPeriod(week, pickWeekly(week)),
    doneDays: [],
    xpWeek: week,
    xpBase: xp,
    race: {},
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const nums = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {}
  if (v && typeof v === 'object') for (const [k, n] of Object.entries(v as Record<string, unknown>)) if (isNum(n) && n >= 0) out[k] = n
  return out
}

function cleanPeriod(raw: unknown, scope: 'daily' | 'weekly'): PeriodState | null {
  const r = raw as Partial<PeriodState> | null
  if (!r || typeof r.key !== 'string') return null
  const ids = strs(r.ids)
  if (ids.length !== (scope === 'daily' ? 3 : 2) || ids.some((i) => DEF_BY_ID[i]?.scope !== scope)) return null
  const seen: Record<string, string[]> = {}
  if (r.seen && typeof r.seen === 'object') for (const [k, v] of Object.entries(r.seen)) seen[k] = strs(v)
  return { key: r.key, ids, prog: nums(r.prog), seen, claimed: strs(r.claimed).filter((i) => ids.includes(i)) }
}

/** Reads whatever was stored (could be missing or damaged) into a valid state. */
export function normalizeQuests(raw: unknown, today = todayKey(), xp = 0): QuestState {
  const base = emptyQuests(today, xp)
  const r = raw as Partial<QuestState> | null
  if (!r || typeof r !== 'object') return base
  const d = cleanPeriod(r.daily, 'daily')
  const w = cleanPeriod(r.weekly, 'weekly')
  const rd = r.daily as { rerolled?: unknown; chest?: unknown } | undefined
  return {
    daily: d ? { ...d, rerolled: !!rd?.rerolled, chest: !!rd?.chest } : base.daily,
    weekly: w ?? base.weekly,
    doneDays: strs(r.doneDays).sort().slice(-KEEP_DAYS),
    xpWeek: typeof r.xpWeek === 'string' ? r.xpWeek : base.xpWeek,
    xpBase: isNum(r.xpBase) && r.xpBase >= 0 ? r.xpBase : base.xpBase,
    race: nums(r.race),
  }
}

/** Starts a new day / week when the calendar moved on. Returns the same object when nothing changed. */
export function rollQuests(s: QuestState, today = todayKey()): QuestState {
  const week = weekKey(today)
  let next = s
  if (s.daily.key !== today) next = { ...next, daily: { ...freshPeriod(today, pickDaily(today)), rerolled: false, chest: false } }
  if (s.weekly.key !== week) next = { ...next, weekly: freshPeriod(week, pickWeekly(week)) }
  return next
}

/** Keeps the weekly-XP baseline in step with the real XP total. */
export function syncXp(s: QuestState, xp: number, today = todayKey()): QuestState {
  const week = weekKey(today)
  if (s.xpWeek !== week) return { ...s, xpWeek: week, xpBase: xp }
  if (xp < s.xpBase) return { ...s, xpBase: xp } // progress was reset
  return s
}

export const weeklyXpOf = (xpWeek: string, xpBase: number, xp: number, today = todayKey()) =>
  xpWeek === weekKey(today) ? Math.max(0, xp - xpBase) : 0

/* ---------------------------------- progress ---------------------------------- */

export const goalOf = (id: string) => DEF_BY_ID[id]?.goal ?? Infinity
export const progressOf = (p: PeriodState, id: string) => Math.min(goalOf(id), p.prog[id] ?? 0)
export const isDone = (p: PeriodState, id: string) => (p.prog[id] ?? 0) >= goalOf(id)
export const allDailyDone = (s: QuestState) => s.daily.ids.every((id) => isDone(s.daily, id))

function bump(p: PeriodState, ev: QuestEventType, amount: number, id: string | null): PeriodState {
  let next = p
  for (const qid of p.ids) {
    const def = DEF_BY_ID[qid]
    if (!def || def.ev !== ev || isDone(p, qid)) continue // nothing counts after the goal is reached
    const cur = p.prog[qid] ?? 0
    let value = cur
    let seen = p.seen[qid]
    if (def.mode === 'sum') value = cur + Math.max(0, amount)
    else if (def.mode === 'max') value = Math.max(cur, amount)
    else {
      if (id === null || (seen ?? []).includes(id)) continue
      value = cur + 1
      seen = [...(seen ?? []), id]
    }
    value = Math.min(def.goal, Math.floor(value))
    if (value === cur) continue
    next = { ...next, prog: { ...next.prog, [qid]: value }, seen: seen ? { ...next.seen, [qid]: seen } : next.seen }
  }
  return next
}

/** Applies one event to the quest board. Pure: returns a new state (or the same one if nothing counted). */
export function applyEvent(state: QuestState, ev: QuestEvent, today = todayKey()): QuestState {
  let s = rollQuests(state, today)
  let amount = 1
  let id: string | null = null
  switch (ev.type) {
    case 'trivia-correct': amount = Math.max(0, Math.min(50, Math.floor(ev.n))); break
    case 'fact-read': case 'fact-save': id = ev.id; break
    case 'daily-done': id = today; break
    case 'rf-streak': amount = Math.floor(ev.streak); break
    case 'race-finish': {
      if (ev.players === 1 && ev.ms >= 1000 && ev.laps >= 1 && ev.laps <= 3) {
        const k = String(ev.laps)
        if (s.race[k] === undefined || ev.ms < s.race[k]) s = { ...s, race: { ...s.race, [k]: Math.round(ev.ms) } }
      }
      break
    }
    default: break
  }
  const daily = bump(s.daily, ev.type, amount, id)
  const weekly = bump(s.weekly, ev.type, amount, id)
  if (daily !== s.daily) s = { ...s, daily: { ...s.daily, ...daily } }
  if (weekly !== s.weekly) s = { ...s, weekly }
  // finishing the last daily quest records the day and feeds the weekly "all dailies" quest
  if (allDailyDone(s) && !s.doneDays.includes(today)) {
    s = { ...s, doneDays: [...s.doneDays, today].sort().slice(-KEEP_DAYS) }
    const w2 = bump(s.weekly, 'quest-day', 1, today)
    if (w2 !== s.weekly) s = { ...s, weekly: w2 }
  }
  return s === state ? state : s
}

/** Days in a row (ending today, or yesterday if today is not finished yet) on which all dailies were done. */
export function questStreak(doneDays: string[], today = todayKey()): number {
  const set = new Set(doneDays)
  let day = set.has(today) ? today : prevDay(today)
  let n = 0
  while (set.has(day)) { n++; day = prevDay(day) }
  return n
}

function prevDay(key: string): string {
  const d = new Date(key + 'T00:00:00')
  d.setDate(d.getDate() - 1)
  return todayKey(d)
}

/** Longest run of consecutive dates in a list. */
export function longestRun(dates: string[]): number {
  const days = [...new Set(dates)].sort()
  let best = 0
  let run = 0
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && dayDiff(days[i - 1], days[i]) === 1 ? run + 1 : 1
    if (run > best) best = run
  }
  return best
}

/* ----------------------------------- claiming ----------------------------------- */

export interface ClaimResult { state: QuestState; xp: number; cents: number; def: QuestDef }

/** Marks one finished quest as collected. Returns null when it is not finished or was already collected (so it can never pay twice). */
export function claimQuest(state: QuestState, id: string, today = todayKey()): ClaimResult | null {
  const s = rollQuests(state, today)
  const def = DEF_BY_ID[id]
  if (!def) return null
  const p = def.scope === 'daily' ? s.daily : s.weekly
  if (!p.ids.includes(id) || !isDone(p, id) || p.claimed.includes(id)) return null
  const next = { ...p, claimed: [...p.claimed, id] }
  return { state: def.scope === 'daily' ? { ...s, daily: { ...s.daily, ...next } } : { ...s, weekly: next }, xp: def.xp, cents: def.cents, def }
}

export const chestReady = (s: QuestState) => allDailyDone(s) && !s.daily.chest

/** Opens the bonus chest (all three dailies done). Null if not ready or already opened. */
export function claimChest(state: QuestState, today = todayKey()): { state: QuestState; xp: number; cents: number } | null {
  const s = rollQuests(state, today)
  if (!chestReady(s)) return null
  return { state: { ...s, daily: { ...s.daily, chest: true } }, xp: CHEST.xp, cents: CHEST.cents }
}

/** One reroll a day (Pro). Only a quest with no progress that is not collected can be swapped. */
export function rerollQuest(state: QuestState, id: string, today = todayKey()): QuestState | null {
  const s = rollQuests(state, today)
  const d = s.daily
  if (d.rerolled || !d.ids.includes(id) || (d.prog[id] ?? 0) > 0 || d.claimed.includes(id)) return null
  const repl = pickReroll(today, d.ids, id)
  if (!repl) return null
  const prog = { ...d.prog }
  const seen = { ...d.seen }
  delete prog[id]
  delete seen[id]
  return { ...s, daily: { ...d, ids: d.ids.map((x) => (x === id ? repl : x)), prog, seen, rerolled: true } }
}

export const doneIds = (s: QuestState): string[] => [...s.daily.ids.filter((i) => isDone(s.daily, i)), ...s.weekly.ids.filter((i) => isDone(s.weekly, i))]
