import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { load, questsKey, save } from '../lib/storage'
import { todayKey } from '../lib/random'
import { celebrate } from '../lib/fx'
import { submitScore } from '../lib/leaderboard'
import { useAuth } from './auth'
import { usePro } from './pro'
import { useDispatch, useProgress } from './progress'
import { useToast } from './toast'
import { money } from '../data/pro'
import {
  CHEST, QUEST_EVENT, allDailyDone, applyEvent, chestReady, claimChest, claimQuest, doneIds, isDone, longestRun,
  normalizeQuests, progressOf, questDef, questStreak, rerollQuest, rewardOf, rollQuests, syncXp, weekKey, weeklyXpOf,
  type QuestDef, type QuestEvent, type QuestState,
} from '../data/quests'

export interface QuestView {
  def: QuestDef
  progress: number
  done: boolean
  claimed: boolean
  /** reward you would get now (includes the Pro bonus) */
  xp: number
  cents: number
}

export interface QuestsApi {
  today: string
  week: string
  daily: QuestView[]
  weekly: QuestView[]
  chest: { ready: boolean; opened: boolean; xp: number; cents: number }
  /** days in a row with all three daily quests done */
  streak: number
  doneToday: number
  /** finished quests waiting to be collected (daily, weekly and the chest) */
  waiting: number
  canReroll: boolean
  rerollUsed: boolean
  weeklyXp: number
  bestStreak: number
  /** best 1-lap, 1-player race in ms */
  bestRaceMs: number | null
  claim: (id: string, at?: { x: number; y: number }) => boolean
  claimChest: () => boolean
  reroll: (id: string) => boolean
}

const Ctx = createContext<QuestsApi | null>(null)

export function QuestsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return <QuestsInner key={user?.id ?? 'guest'} userId={user?.id ?? null} username={user?.username ?? null}>{children}</QuestsInner>
}

function QuestsInner({ userId, username, children }: { userId: string | null; username: string | null; children: ReactNode }) {
  const key = questsKey(userId)
  const progress = useProgress()
  const dispatchProgress = useDispatch()
  const pro = usePro()
  const toast = useToast()
  const [state, setState] = useState<QuestState>(() => {
    const today = todayKey()
    return rollQuests(normalizeQuests(load<unknown>(key, null), today, progress.xp), today)
  })
  const ref = useRef(state)
  const live = useRef({ pro, toast, dispatchProgress, xp: progress.xp })
  live.current = { pro, toast, dispatchProgress, xp: progress.xp }

  const commit = useCallback((next: QuestState) => {
    if (next === ref.current) return
    ref.current = next
    setState(next)
    save(key, next) // saved at once, so a second tab never sees a stale "not collected yet"
  }, [key])

  // Another tab of this account changed the board: take its copy before doing anything else.
  const adoptStored = useCallback(() => {
    const today = todayKey()
    const stored = rollQuests(normalizeQuests(load<unknown>(key, null), today, live.current.xp), today)
    ref.current = stored
    setState(stored)
    return stored
  }, [key])

  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === key) adoptStored() }
    window.addEventListener('storage', on)
    return () => window.removeEventListener('storage', on)
  }, [key, adoptStored])

  // Real events from the rest of the site.
  useEffect(() => {
    const on = (e: Event) => {
      const ev = (e as CustomEvent<QuestEvent>).detail
      if (!ev || typeof ev.type !== 'string') return
      const before = ref.current
      const next = applyEvent(before, ev, todayKey())
      if (next === before) return
      commit(next)
      const was = new Set(doneIds(before))
      const fresh = doneIds(next).filter((id) => !was.has(id))
      for (const id of fresh) {
        const def = questDef(id)
        if (def) live.current.toast({ kind: 'success', title: 'Quest complete', text: `${def.title}. Collect your reward in Quests.` })
      }
      if (!allDailyDone(before) && allDailyDone(next)) celebrate({ kind: 'daily', title: 'All daily quests done', text: 'Open your bonus chest in Quests.' })
    }
    window.addEventListener(QUEST_EVENT, on)
    return () => window.removeEventListener(QUEST_EVENT, on)
  }, [commit])

  // A new day or week starts by itself (tab left open overnight, or coming back to it).
  useEffect(() => {
    const roll = () => commit(rollQuests(ref.current, todayKey()))
    const id = window.setInterval(roll, 30_000)
    const vis = () => { if (!document.hidden) roll() }
    document.addEventListener('visibilitychange', vis)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', vis) }
  }, [commit])

  // Weekly XP baseline follows the real XP total.
  useEffect(() => { commit(syncXp(ref.current, progress.xp, todayKey())) }, [progress.xp, commit])

  const today = state.daily.key
  const week = weekKey(today)
  const doneDates = useMemo(() => Object.entries(progress.daily).filter(([, d]) => d.done).map(([k]) => k), [progress.daily])
  const bestStreak = useMemo(() => longestRun(doneDates), [doneDates])
  const weeklyXp = weeklyXpOf(state.xpWeek, state.xpBase, progress.xp, today)
  const bestRaceMs = state.race['1'] ?? null

  // Online leaderboard: upload my own numbers (throttled inside submitScore).
  useEffect(() => {
    if (!userId || !username) return
    submitScore({ userId, username, totalXp: progress.xp, weeklyXp, week, bestStreak, bestRaceMs })
  }, [userId, username, progress.xp, weeklyXp, week, bestStreak, bestRaceMs])

  const pay = (xp: number, cents: number, label: string) => {
    const L = live.current
    if (xp > 0) L.dispatchProgress({ t: 'xp', n: xp })
    if (cents > 0) L.pro.receiveBonus(cents, label)
  }

  const claim = useCallback<QuestsApi['claim']>((id, at) => {
    const fresh = adoptStored()
    const r = claimQuest(fresh, id, todayKey())
    if (!r) return false
    commit(r.state)
    const rw = rewardOf(r, live.current.pro.isPro)
    pay(rw.xp, rw.cents, `Quest reward: ${r.def.title}`)
    live.current.toast({ kind: 'success', title: 'Reward collected', text: `+${rw.xp} XP and +${money(rw.cents)} play-money${live.current.pro.isPro ? ' (Pro +50%)' : ''}` })
    celebrate({ kind: 'streak', x: at?.x, y: at?.y })
    return true
  }, [adoptStored, commit])

  const openChest = useCallback<QuestsApi['claimChest']>(() => {
    const fresh = adoptStored()
    const r = claimChest(fresh, todayKey())
    if (!r) return false
    commit(r.state)
    const rw = rewardOf(r, live.current.pro.isPro)
    pay(rw.xp, rw.cents, 'Quest reward: daily bonus chest')
    live.current.toast({ kind: 'success', title: 'Bonus chest opened', text: `+${rw.xp} XP and +${money(rw.cents)} play-money${live.current.pro.isPro ? ' (Pro +50%)' : ''}` })
    celebrate({ kind: 'daily', title: 'Bonus chest opened', text: `+${rw.xp} XP, +${money(rw.cents)}` })
    return true
  }, [adoptStored, commit])

  const reroll = useCallback<QuestsApi['reroll']>((id) => {
    if (!live.current.pro.isPro) return false
    const fresh = adoptStored()
    const next = rerollQuest(fresh, id, todayKey())
    if (!next) return false
    commit(next)
    return true
  }, [adoptStored, commit])

  const isPro = pro.isPro
  const api = useMemo<QuestsApi>(() => {
    const view = (p: QuestState['daily'] | QuestState['weekly'], id: string): QuestView => {
      const def = questDef(id) as QuestDef
      const rw = rewardOf(def, isPro)
      return { def, progress: progressOf(p, id), done: isDone(p, id), claimed: p.claimed.includes(id), xp: rw.xp, cents: rw.cents }
    }
    const daily = state.daily.ids.map((id) => view(state.daily, id))
    const weekly = state.weekly.ids.map((id) => view(state.weekly, id))
    const crw = rewardOf(CHEST, isPro)
    const ready = chestReady(state)
    return {
      today, week, daily, weekly,
      chest: { ready, opened: state.daily.chest, xp: crw.xp, cents: crw.cents },
      streak: questStreak(state.doneDays, today),
      doneToday: daily.filter((q) => q.done).length,
      waiting: [...daily, ...weekly].filter((q) => q.done && !q.claimed).length + (ready ? 1 : 0),
      canReroll: isPro && !state.daily.rerolled,
      rerollUsed: state.daily.rerolled,
      weeklyXp, bestStreak, bestRaceMs, claim, claimChest: openChest, reroll,
    }
  }, [state, today, week, isPro, weeklyXp, bestStreak, bestRaceMs, claim, openChest, reroll])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function useQuests() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useQuests outside provider')
  return c
}
