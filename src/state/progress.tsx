import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type Dispatch, type ReactNode } from 'react'
import { emitQuest } from '../data/quests'
import { todayKey } from '../lib/random'
import { load, progressKey, save } from '../lib/storage'
import { authEnabled, pullProgress, pushProgress } from '../lib/supabase'
import { getAccessToken, useAuth } from './auth'
import { ACHIEVEMENTS } from '../data/achievements'
import { useToast } from './toast'
import { celebrate, fxOn } from '../lib/fx'

export interface Collection { id: string; name: string; factIds: string[] }
export type QuizKind = 'trivia' | 'blitz' | 'realfake' | 'daily' | 'practice' | 'category'
export interface QuizRecord { ts: number; kind: QuizKind; label: string; score: number; total: number }
export interface DailyEntry { answers: (number | null)[]; done: boolean; score: number }

export interface Progress {
  discovered: string[]
  recent: string[]
  favorites: string[]
  collections: Collection[]
  xp: number
  history: QuizRecord[]
  bests: Record<string, { score: number; total: number }>
  stats: {
    rfCorrect: number
    rfTotal: number
    rfBestStreak: number
    triviaCorrect: number
    triviaTotal: number
    mysterySolved: string[]
    halloweenUsed: boolean
    cardsStudied: number
    /** Easter eggs found: 'konami' | 'logo' | 'search' | 'page'. */
    secrets: string[]
  }
  daily: Record<string, DailyEntry>
  achievements: string[]
}

export const EMPTY_PROGRESS: Progress = {
  discovered: [],
  recent: [],
  favorites: [],
  collections: [],
  xp: 0,
  history: [],
  bests: {},
  stats: { rfCorrect: 0, rfTotal: 0, rfBestStreak: 0, triviaCorrect: 0, triviaTotal: 0, mysterySolved: [], halloweenUsed: false, cardsStudied: 0, secrets: [] },
  daily: {},
  achievements: [],
}

export type Action =
  | { t: 'view'; id: string }
  | { t: 'fav'; id: string }
  | { t: 'colCreate'; id: string; name: string }
  | { t: 'colDelete'; id: string }
  | { t: 'colToggle'; id: string; factId: string }
  | { t: 'quiz'; rec: QuizRecord; xp: number; bestKey?: string; trivia?: { correct: number; total: number } }
  | { t: 'rf'; correct: boolean; streak: number }
  | { t: 'mystery'; id: string; xp: number }
  | { t: 'dailySave'; date: string; answers: (number | null)[] }
  | { t: 'dailyDone'; date: string; answers: (number | null)[]; score: number }
  | { t: 'halloween' }
  | { t: 'secret'; id: string }
  | { t: 'cards'; n: number }
  | { t: 'xp'; n: number }
  | { t: 'unlock'; ids: string[] }
  | { t: 'reset' }
  | { t: 'replace'; state: Progress }

function reducer(s: Progress, a: Action): Progress {
  switch (a.t) {
    case 'view': {
      const discovered = s.discovered.includes(a.id) ? s.discovered : [...s.discovered, a.id]
      const recent = [a.id, ...s.recent.filter((x) => x !== a.id)].slice(0, 12)
      const xp = s.discovered.includes(a.id) ? s.xp : s.xp + 5
      return { ...s, discovered, recent, xp }
    }
    case 'fav':
      return { ...s, favorites: s.favorites.includes(a.id) ? s.favorites.filter((x) => x !== a.id) : [...s.favorites, a.id] }
    case 'colCreate':
      return { ...s, collections: [...s.collections, { id: a.id, name: a.name, factIds: [] }] }
    case 'colDelete':
      return { ...s, collections: s.collections.filter((c) => c.id !== a.id) }
    case 'colToggle':
      return {
        ...s,
        collections: s.collections.map((c) =>
          c.id !== a.id ? c : { ...c, factIds: c.factIds.includes(a.factId) ? c.factIds.filter((x) => x !== a.factId) : [...c.factIds, a.factId] },
        ),
      }
    case 'quiz': {
      const bests = { ...s.bests }
      if (a.bestKey) {
        const prev = bests[a.bestKey]
        const better = !prev || a.rec.score / Math.max(1, a.rec.total) > prev.score / Math.max(1, prev.total) ||
          (a.rec.score === prev.score && a.rec.total > prev.total)
        if (better) bests[a.bestKey] = { score: a.rec.score, total: a.rec.total }
      }
      return {
        ...s,
        xp: s.xp + a.xp,
        history: [a.rec, ...s.history].slice(0, 60),
        bests,
        stats: a.trivia
          ? { ...s.stats, triviaCorrect: s.stats.triviaCorrect + a.trivia.correct, triviaTotal: s.stats.triviaTotal + a.trivia.total }
          : s.stats,
      }
    }
    case 'rf':
      return {
        ...s,
        xp: s.xp + (a.correct ? 4 : 1),
        stats: {
          ...s.stats,
          rfCorrect: s.stats.rfCorrect + (a.correct ? 1 : 0),
          rfTotal: s.stats.rfTotal + 1,
          rfBestStreak: Math.max(s.stats.rfBestStreak, a.streak),
        },
      }
    case 'mystery':
      if (s.stats.mysterySolved.includes(a.id)) return s
      return { ...s, xp: s.xp + a.xp, stats: { ...s.stats, mysterySolved: [...s.stats.mysterySolved, a.id] } }
    case 'dailySave':
      return { ...s, daily: { ...s.daily, [a.date]: { answers: a.answers, done: false, score: 0 } } }
    case 'dailyDone':
      return {
        ...s,
        xp: s.xp + 10 + a.score * 8 + (a.score === a.answers.length ? 20 : 0),
        daily: { ...s.daily, [a.date]: { answers: a.answers, done: true, score: a.score } },
        history: [{ ts: Date.now(), kind: 'daily' as const, label: 'Daily Challenge', score: a.score, total: a.answers.length }, ...s.history].slice(0, 60),
      }
    case 'halloween':
      return s.stats.halloweenUsed ? s : { ...s, stats: { ...s.stats, halloweenUsed: true } }
    case 'secret':
      return s.stats.secrets.includes(a.id) ? s : { ...s, stats: { ...s.stats, secrets: [...s.stats.secrets, a.id] } }
    case 'xp':
      return { ...s, xp: s.xp + a.n }
    case 'cards':
      return { ...s, xp: s.xp + a.n, stats: { ...s.stats, cardsStudied: s.stats.cardsStudied + a.n } }
    case 'unlock':
      return { ...s, achievements: [...s.achievements, ...a.ids.filter((i) => !s.achievements.includes(i))], xp: s.xp + 15 * a.ids.length }
    case 'reset':
      return EMPTY_PROGRESS
    case 'replace':
      return a.state
  }
}

const StateCtx = createContext<Progress>(EMPTY_PROGRESS)
const DispatchCtx = createContext<Dispatch<Action>>(() => {})

const normalize = (p: Partial<Progress>): Progress => ({ ...EMPTY_PROGRESS, ...p, stats: { ...EMPTY_PROGRESS.stats, ...p.stats } })

// Each account (and the signed-out guest) gets its own progress. Switching user remounts
// the inner provider via `key`, so state can never leak from one account into another.
export function ProgressProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return <ProgressInner key={user?.id ?? 'guest'} userId={user?.id ?? null}>{children}</ProgressInner>
}

function ProgressInner({ userId, children }: { userId: string | null; children: ReactNode }) {
  const key = progressKey(userId)
  const [state, rawDispatch] = useReducer(reducer, null, () => normalize(load<Progress>(key, EMPTY_PROGRESS)))
  const toast = useToast()
  const toastRef = useRef(toast)
  toastRef.current = toast

  const synced = useRef(false)    // true once the cloud copy has been pulled (never push before that)
  const skipPush = useRef(false)  // the state we just pulled doesn't need pushing back
  const dirty = useRef(false)
  const latest = useRef(state)
  latest.current = state

  // Every real player action also tells the quest board (see data/quests.ts). The reducer stays pure: events are sent here.
  const dispatch = useCallback((a: Action) => {
    rawDispatch(a)
    const s = latest.current
    switch (a.t) {
      case 'view': emitQuest({ type: 'fact-read', id: a.id }); break
      case 'fav': if (!s.favorites.includes(a.id)) emitQuest({ type: 'fact-save', id: a.id }); break
      case 'quiz': if (a.trivia && a.trivia.correct > 0) emitQuest({ type: 'trivia-correct', n: a.trivia.correct }); break
      case 'rf': if (a.correct) { emitQuest({ type: 'rf-correct' }); emitQuest({ type: 'rf-streak', streak: a.streak }) } break
      case 'dailyDone': if (a.date === todayKey()) emitQuest({ type: 'daily-done' }); break
      case 'mystery': if (!s.stats.mysterySolved.includes(a.id)) emitQuest({ type: 'mystery' }); break
    }
  }, [])
  const prevLevel = useRef(levelInfo(state.xp).level)
  const lastToken = useRef<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const push = async (cachedToken = false) => {
    if (!userId || !synced.current || !dirty.current) return
    const token = cachedToken ? lastToken.current : await getAccessToken()
    if (!token) return
    lastToken.current = token
    dirty.current = false
    try {
      await pushProgress(token, userId, latest.current)
    } catch {
      dirty.current = true // retried on the next change
    }
  }

  // Signed in: load the cloud copy once. Cloud wins; if there is none yet, upload the local one.
  useEffect(() => {
    if (!userId || !authEnabled) return
    let cancelled = false
    ;(async () => {
      const token = await getAccessToken()
      if (!token || cancelled) return
      lastToken.current = token
      try {
        const remote = await pullProgress(token, userId)
        if (cancelled) return
        synced.current = true
        if (remote) {
          skipPush.current = true
          rawDispatch({ t: 'replace', state: normalize(remote as Partial<Progress>) })
        } else {
          dirty.current = true
          void push()
        }
      } catch { /* offline: keep working locally, sync on the next visit */ }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  useEffect(() => {
    save(key, state)
    const fresh = ACHIEVEMENTS.filter((a) => !state.achievements.includes(a.id) && a.test(state))
    if (fresh.length) {
      rawDispatch({ t: 'unlock', ids: fresh.map((a) => a.id) })
      fresh.forEach((a) => toastRef.current({ kind: 'achievement', title: `Achievement: ${a.name}`, text: a.desc }))
      const a = fresh[0]
      celebrate({ kind: 'achievement', title: fresh.length > 1 ? `${fresh.length} achievements unlocked` : `Achievement: ${a.name}`, text: fresh.length > 1 ? fresh.map((f) => f.name).join(' · ') : a.desc })
    }
    // Level-up: confetti + banner (or a plain toast when motion is off). A cloud pull is not a level-up.
    const lv = levelInfo(state.xp).level
    if (lv > prevLevel.current && !skipPush.current) {
      if (fxOn()) celebrate({ kind: 'level', title: `Level ${lv}!`, text: 'You levelled up.' })
      else toastRef.current({ kind: 'success', title: `Level ${lv}`, text: 'You levelled up.' })
    }
    prevLevel.current = lv
    if (!userId || !synced.current) return
    if (skipPush.current) { skipPush.current = false; return }
    dirty.current = true
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void push(), 1200)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  // Don't lose the last change when the tab is hidden/closed or the user logs out.
  useEffect(() => {
    if (!userId) return
    const flush = () => { window.clearTimeout(timer.current); void push(true) }
    const onHide = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  return (
    <DispatchCtx.Provider value={dispatch}>
      <StateCtx.Provider value={state}>{children}</StateCtx.Provider>
    </DispatchCtx.Provider>
  )
}

export function useProgress() {
  return useContext(StateCtx)
}
export function useDispatch() {
  return useContext(DispatchCtx)
}

export function useLevel() {
  const { xp } = useProgress()
  return useMemo(() => levelInfo(xp), [xp])
}

export function levelInfo(xp: number) {
  const level = Math.floor(Math.sqrt(xp / 60)) + 1
  const base = 60 * (level - 1) ** 2
  const next = 60 * level ** 2
  return { level, xp, base, next, pct: Math.min(1, (xp - base) / (next - base)) }
}
