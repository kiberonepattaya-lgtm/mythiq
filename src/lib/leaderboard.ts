import { authEnabled, request } from './supabase'
import { getAccessToken } from '../state/auth'
import { load, progressKey, questsKey } from './storage'
import { giftPlayers } from './social'
import { longestRun, normalizeQuests, weeklyXpOf, weekKey } from '../data/quests'
import { todayKey } from './random'
import type { Progress } from '../state/progress'

// Leaderboards. Only REAL players appear: there are no bots and no made-up scores.
//  - Local (no Supabase keys): every account on this device, read from this browser's saved data.
//  - Online (VITE_SUPABASE_* set): the `scores` table (supabase/schema.sql). Each player uploads only their own row.

export type BoardId = 'weekly' | 'total' | 'streak' | 'race'

export interface Entry {
  id: string
  name: string
  weeklyXp: number
  totalXp: number
  bestStreak: number
  /** best 1-lap, 1-player ring race in ms, or null */
  bestRaceMs: number | null
}

export const BOARDS: { id: BoardId; label: string; short: string }[] = [
  { id: 'weekly', label: 'Weekly XP', short: 'XP this week' },
  { id: 'total', label: 'Total XP', short: 'XP' },
  { id: 'streak', label: 'Longest streak', short: 'days' },
  { id: 'race', label: 'Best race time', short: '1-lap race' },
]

export const BOARD_ONLINE = authEnabled
export const LOCAL_NOTE = 'Local leaderboard: players on this device. Online leaderboards need the Supabase setup.'

export function valueOf(e: Entry, board: BoardId): number | null {
  switch (board) {
    case 'weekly': return e.weeklyXp
    case 'total': return e.totalXp
    case 'streak': return e.bestStreak
    case 'race': return e.bestRaceMs
  }
}

export function formatValue(v: number, board: BoardId): string {
  if (board === 'race') {
    const s = v / 1000
    const m = Math.floor(s / 60)
    const r = s - m * 60
    return `${m}:${r < 10 ? '0' : ''}${r.toFixed(2)}`
  }
  return v.toLocaleString()
}

/** Players with a score on this board, best first. Players with nothing to show are left out. Ties keep a stable order. */
export function rankEntries(entries: Entry[], board: BoardId): Entry[] {
  const withScore = entries.filter((e) => { const v = valueOf(e, board); return v !== null && v > 0 })
  const dir = board === 'race' ? 1 : -1
  return withScore.sort((a, b) => dir * ((valueOf(a, board) as number) - (valueOf(b, board) as number)) || a.name.localeCompare(b.name))
}

/** Rank numbers with ties sharing a place (1, 2, 2, 4). */
export function placeNumbers(sorted: Entry[], board: BoardId): number[] {
  return sorted.map((e, i) => {
    let p = i
    while (p > 0 && valueOf(sorted[p - 1], board) === valueOf(e, board)) p--
    return p + 1
  })
}

/** Everything we can read about the current player, to replace the saved copy with live numbers. */
export interface Live { id: string; name: string; totalXp: number; weeklyXp: number; bestStreak: number; bestRaceMs: number | null }

/** Real accounts on this device (the local account list), with the numbers saved for each. */
export function localEntries(live?: Live | null, today = todayKey()): Entry[] {
  const out: Entry[] = []
  for (const p of giftPlayers(null)) {
    if (live && p.id === live.id) continue
    const prog = load<Partial<Progress>>(progressKey(p.id), {})
    const xp = typeof prog.xp === 'number' ? prog.xp : 0
    const q = normalizeQuests(load<unknown>(questsKey(p.id), null), today, xp)
    const done = Object.entries(prog.daily ?? {}).filter(([, d]) => d?.done).map(([k]) => k)
    const race = q.race['1']
    out.push({ id: p.id, name: p.name, totalXp: xp, weeklyXp: weeklyXpOf(q.xpWeek, q.xpBase, xp, today), bestStreak: longestRun(done), bestRaceMs: race ?? null })
  }
  if (live) out.push({ id: live.id, name: live.name, totalXp: live.totalXp, weeklyXp: live.weeklyXp, bestStreak: live.bestStreak, bestRaceMs: live.bestRaceMs })
  return out
}

/* ------------------------------------- online ------------------------------------- */

interface Row { user_id: string; username: string; total_xp: number; weekly_xp: number; week: string; best_streak: number; best_race_ms: number | null }
const COLUMN: Record<BoardId, string> = { weekly: 'weekly_xp.desc', total: 'total_xp.desc', streak: 'best_streak.desc', race: 'best_race_ms.asc' }

const fromRow = (r: Row, week: string): Entry => ({
  id: r.user_id, name: r.username, totalXp: r.total_xp, bestStreak: r.best_streak, bestRaceMs: r.best_race_ms,
  weeklyXp: r.week === week ? r.weekly_xp : 0,
})

/** Top 20 for a board, from the server. Throws on network trouble. */
export async function fetchTop(board: BoardId, today = todayKey()): Promise<Entry[]> {
  const token = await getAccessToken()
  if (!token) throw new Error('Log in to see the online leaderboard.')
  const week = weekKey(today)
  const filter = board === 'weekly' ? `&week=eq.${encodeURIComponent(week)}&weekly_xp=gt.0` : board === 'total' ? '&total_xp=gt.0' : board === 'streak' ? '&best_streak=gt.0' : '&best_race_ms=not.is.null'
  const rows = await request<Row[]>(`/rest/v1/scores?select=user_id,username,total_xp,weekly_xp,week,best_streak,best_race_ms&order=${COLUMN[board]}${filter}&limit=20`, { token })
  return (rows ?? []).map((r) => fromRow(r, week))
}

export interface ScorePayload { userId: string; username: string; totalXp: number; weeklyXp: number; week: string; bestStreak: number; bestRaceMs: number | null }

const MIN_GAP = 30_000
let lastSent = 0
let lastJson = ''
let timer: number | undefined
let pending: ScorePayload | null = null

async function send(p: ScorePayload) {
  const json = JSON.stringify([p.totalXp, p.weeklyXp, p.week, p.bestStreak, p.bestRaceMs])
  if (json === lastJson) return
  const token = await getAccessToken()
  if (!token) return
  try {
    await request('/rest/v1/scores?on_conflict=user_id', {
      method: 'POST', token,
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: { user_id: p.userId, username: p.username, total_xp: p.totalXp, weekly_xp: p.weeklyXp, week: p.week, best_streak: p.bestStreak, best_race_ms: p.bestRaceMs, updated_at: new Date().toISOString() },
    })
    lastJson = json
    lastSent = Date.now()
  } catch { /* offline or the table is not set up: try again on the next change */ }
}

/** Online mode only: uploads the player's own numbers. Throttled (at most once every 30 s, the latest numbers win). */
export function submitScore(p: ScorePayload) {
  if (!authEnabled || p.totalXp <= 0) return
  pending = p
  if (timer !== undefined) return
  const wait = Math.max(1500, MIN_GAP - (Date.now() - lastSent))
  timer = window.setTimeout(() => {
    timer = undefined
    const next = pending
    pending = null
    if (next) void send(next)
  }, wait)
}
