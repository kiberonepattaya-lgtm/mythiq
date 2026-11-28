import { useSyncExternalStore } from 'react'
import { ApiError, authEnabled, request } from './supabase'
import { getAccessToken } from '../state/auth'

// Community store: chat, reviews and gifts. Only REAL players take part: there are no bots and no made-up data.
//
// Two modes, picked automatically (same switch as accounts):
//  - Online  (VITE_SUPABASE_* set): chat messages live in the Supabase table `messages` (see supabase/schema.sql)
//    and are polled every few seconds, so players on different devices talk to each other.
//  - Local   (no keys): everything lives in this browser's localStorage and is shared by every account on this
//    computer; other tabs update live through the `storage` event.
// Reviews and gifts are always stored on this device. Invite rewards (`referrals`) use the same switch: online they
// live in the Supabase table `referrals`, in local mode in this browser's store. The functions below are the only place that touches
// storage, so the UI does not care which mode is active.

export interface Msg { id: string; room: string; uid: string; user: string; text: string; ts: number }
export interface Review { id: string; target: string; uid: string; user: string; stars: number; text: string; ts: number }
export interface Gift { id: string; fromId: string; from: string; toId: string; to: string; amount: number; note: string; ts: number; claimed: boolean }
/** An invite that paid out: `inviter` shared the link, `invited` opened it. `claimed` = the inviter already got the bucks. */
export interface Referral { id: string; inviter: string; invited: string; invitedName: string; ts: number; claimed: boolean }
export interface Store { messages: Msg[]; reviews: Review[]; gifts: Gift[]; reports: string[]; referrals: Referral[] }
export interface Player { id: string; name: string }
export interface View extends Store {
  /** every real player we know about (accounts on this device; online: also everyone who has posted) */
  players: Player[]
  /** last network problem in online mode, or null */
  netError: string | null
}

export const ROOMS = [
  { id: 'general', name: 'General' },
  { id: 'trivia', name: 'Trivia talk' },
  { id: 'halloween', name: 'Halloween' },
  { id: 'christmas', name: 'Christmas' },
] as const

/** true = chat goes through the server (players on any device); false = players on this device only */
export const CHAT_ONLINE = authEnabled
export const MAX_MSG = 200

const KEY = 'mythiq:social:v1'
const ACCOUNTS_KEY = 'mythiq:accounts'
const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2))
const EMPTY = (): Store => ({ messages: [], reviews: [], gifts: [], reports: [], referrals: [] })

/** Reads the stored data (null if missing or broken). Drops anything left behind by the old demo bots. */
function read(): Store | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Store
    if (!Array.isArray(s.messages) || !Array.isArray(s.reviews) || !Array.isArray(s.gifts)) return null
    const real = (id: unknown) => typeof id === 'string' && !id.startsWith('bot-')
    return {
      messages: s.messages.filter((m) => real(m.uid)),
      reviews: s.reviews.filter((r) => real(r.uid)),
      gifts: s.gifts.filter((g) => real(g.fromId) && real(g.toId)),
      reports: Array.isArray(s.reports) ? s.reports : [],
      referrals: Array.isArray(s.referrals) ? s.referrals : [],
    }
  } catch { return null }
}

let state: Store = typeof window === 'undefined' ? EMPTY() : read() ?? EMPTY()
let remote: Msg[] = []
let netError: string | null = null
let view: View
const listeners = new Set<() => void>()

function localPlayers(): Player[] {
  try {
    const raw = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '{}') as Record<string, { id: string; username: string }>
    return Object.values(raw).filter((a) => a && a.id && a.username).map((a) => ({ id: a.id, name: a.username }))
  } catch { return [] }
}

function rebuild() {
  const players = new Map<string, Player>()
  for (const p of localPlayers()) players.set(p.id, p)
  if (CHAT_ONLINE) for (const m of remote) if (!players.has(m.uid)) players.set(m.uid, { id: m.uid, name: m.user })
  view = { ...state, messages: CHAT_ONLINE ? remote : state.messages, players: [...players.values()], netError }
}
const emit = () => { rebuild(); listeners.forEach((l) => l()) }
rebuild()

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* storage full: keep in memory */ }
}

/** Applies a change on top of the freshest stored data (another tab may have written since we last looked). */
function update(fn: (s: Store) => Store) {
  const next = fn(read() ?? state)
  state = { ...next, messages: next.messages.slice(-300), reviews: next.reviews.slice(-1000), gifts: next.gifts.slice(-500), reports: next.reports.slice(-500), referrals: next.referrals.slice(-1000) }
  persist()
  emit()
}

if (typeof window !== 'undefined') {
  // Clean old demo data once.
  try { const raw = localStorage.getItem(KEY); if (raw && raw.includes('"bot-')) persist() } catch { /* ignore */ }
  // Another tab of this browser changed something: pick it up.
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === KEY) { state = read() ?? EMPTY(); emit() }
    else if (e.key === ACCOUNTS_KEY || e.key.startsWith('mythiq:blocked:')) emit()
  })
}

export function useSocial(): View {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => view, () => view)
}

/* ---------------------------------- online sync ---------------------------------- */

interface Row { id: string; room: string; user_id: string; username: string; text: string; created_at: string }
const fromRow = (r: Row): Msg => ({ id: String(r.id), room: r.room, uid: r.user_id, user: r.username, text: r.text, ts: Date.parse(r.created_at) || Date.now() })

let pulling = false
/** Online mode: fetch the newest messages. Safe to call often. */
export async function refreshChat(): Promise<void> {
  if (!CHAT_ONLINE || pulling) return
  pulling = true
  try {
    const token = await getAccessToken()
    if (!token) return
    const rows = await request<Row[]>('/rest/v1/messages?select=id,room,user_id,username,text,created_at&order=created_at.desc&limit=200', { token })
    const next = (rows ?? []).map(fromRow).reverse()
    const changed = next.length !== remote.length || next[next.length - 1]?.id !== remote[remote.length - 1]?.id || netError !== null
    remote = next
    netError = null
    if (changed) emit()
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Could not reach the chat server.'
    if (msg !== netError) { netError = msg; emit() }
  } finally {
    pulling = false
  }
}

/* ---------------------------------- safety ---------------------------------- */

const BAD = ['fuck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'cunt', 'slut', 'whore', 'nigg', 'fag']
const BAD_RE = new RegExp(`(${BAD.join('|')})\\w*`, 'gi')
// control characters and invisible direction/zero-width marks (used to disguise or flip text)
const INVISIBLE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g

export function moderate(raw: string, max = MAX_MSG): { ok: true; text: string } | { ok: false; reason: string } {
  const text = raw.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim()
  if (!text) return { ok: false, reason: 'Write something first.' }
  if (text.length > max) return { ok: false, reason: `Keep it under ${max} characters.` }
  if (/(https?:\/\/|www\.|\b[\w-]+\.(com|net|org|io|gg|me|ru|xyz|tv|ly)\b)/i.test(text)) return { ok: false, reason: 'For safety, links are not allowed.' }
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) return { ok: false, reason: 'For safety, don’t share email addresses.' }
  if (/(\+?\d[\s().-]?){8,}/.test(text)) return { ok: false, reason: 'For safety, don’t swap phone numbers.' }
  if (/\b(snapchat|instagram|whatsapp|telegram|discord|tiktok)\b/i.test(text)) return { ok: false, reason: 'For safety, don’t swap other accounts here.' }
  return { ok: true, text: text.replace(BAD_RE, (m) => '*'.repeat(m.length)) }
}

/* ------------------------------------ chat ------------------------------------ */

const sentAt = new Map<string, number[]>()
/** Simple rate limit: at most one message per 1.5 s and 8 per 30 s for each player. */
function tooFast(id: string): string | null {
  const now = Date.now()
  const recent = (sentAt.get(id) ?? []).filter((t) => now - t < 30_000)
  sentAt.set(id, recent)
  if (recent.length && now - recent[recent.length - 1] < 1500) return 'Slow down a little.'
  if (recent.length >= 8) return 'You are sending a lot of messages. Wait a few seconds.'
  return null
}

export async function sendMessage(room: string, from: Player, raw: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!ROOMS.some((r) => r.id === room)) return { ok: false, reason: 'Pick a chat room.' }
  const m = moderate(raw)
  if (!m.ok) return m
  return post(room, from, m.text)
}

/** "Host a game": posts an invite to the Fly & Drive lobby. The text is built here (never typed by the user), so it
 *  may hold the same-site link that normal messages are not allowed to contain. The link is a relative `#/game?...`
 *  route, so it works on whatever address the site is opened from. */
export async function sendGameInvite(room: string, from: Player, mode: 'race' | 'free', players: 1 | 2): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!ROOMS.some((r) => r.id === room)) return { ok: false, reason: 'Pick a chat room.' }
  const who = players === 2 ? '2 players, same keyboard' : '1 player'
  return post(room, from, `I am hosting Fly & Drive (${who}). Open it: #/game?mode=${mode}&players=${players}`)
}

async function post(room: string, from: Player, text: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  const fast = tooFast(from.id)
  if (fast) return { ok: false, reason: fast }
  sentAt.set(from.id, [...(sentAt.get(from.id) ?? []), Date.now()])
  const m = { text }

  if (!CHAT_ONLINE) {
    const msg: Msg = { id: uid(), room, uid: from.id, user: from.name, text: m.text, ts: Date.now() }
    update((s) => ({ ...s, messages: [...s.messages, msg] }))
    return { ok: true }
  }

  try {
    const token = await getAccessToken()
    if (!token) return { ok: false, reason: 'Your session ended. Log in again to chat.' }
    const rows = await request<Row[]>('/rest/v1/messages', {
      method: 'POST', token,
      headers: { Prefer: 'return=representation' },
      body: { room, user_id: from.id, username: from.name, text: m.text },
    })
    const row = rows?.[0]
    if (row) { remote = [...remote.filter((x) => x.id !== String(row.id)), fromRow(row)].slice(-200); netError = null; emit() }
    else void refreshChat()
    return { ok: true }
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'Could not send. Try again.' }
  }
}

export function reportMessage(id: string) {
  if (!state.reports.includes(id)) update((s) => ({ ...s, reports: s.reports.includes(id) ? s.reports : [...s.reports, id] }))
}

const blockKey = (uidv: string) => `mythiq:blocked:${uidv}`
export function getBlocked(uidv: string): string[] {
  try { return JSON.parse(localStorage.getItem(blockKey(uidv)) || '[]') } catch { return [] }
}
export function toggleBlock(uidv: string, otherId: string) {
  const b = getBlocked(uidv)
  const next = b.includes(otherId) ? b.filter((x) => x !== otherId) : [...b, otherId]
  try { localStorage.setItem(blockKey(uidv), JSON.stringify(next)) } catch { /* ignore */ }
  emit()
}

/* ----------------------------------- reviews ----------------------------------- */

export function submitReview(target: string, from: Player, stars: number, raw: string): { ok: true } | { ok: false; reason: string } {
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { ok: false, reason: 'Pick 1 to 5 stars.' }
  let text = ''
  if (raw.trim()) {
    const m = moderate(raw, 280)
    if (!m.ok) return m
    text = m.text
  }
  const review: Review = { id: uid(), target, uid: from.id, user: from.name, stars, text, ts: Date.now() }
  update((s) => ({ ...s, reviews: [...s.reviews.filter((r) => !(r.target === target && r.uid === from.id)), review] }))
  return { ok: true }
}

export function deleteReview(id: string) {
  update((s) => ({ ...s, reviews: s.reviews.filter((r) => r.id !== id) }))
}

export function ratingOf(reviews: Review[], target: string) {
  const list = reviews.filter((r) => r.target === target)
  const count = list.length
  const avg = count ? list.reduce((n, r) => n + r.stars, 0) / count : 0
  const dist = [5, 4, 3, 2, 1].map((s) => list.filter((r) => r.stars === s).length)
  return { list: [...list].sort((a, b) => b.ts - a.ts), count, avg, dist }
}

/* ------------------------------------ gifts ------------------------------------ */

export const MAX_GIFT = 10_000 // $100

/** Real accounts on this device (gifts are delivered on this device), without yourself. */
export function giftPlayers(selfId: string | null): Player[] {
  return localPlayers().filter((p) => p.id !== selfId)
}

export function createGift(from: Player, to: Player, amount: number, rawNote: string): { ok: true; gift: Gift } | { ok: false; reason: string } {
  if (!Number.isInteger(amount) || amount < 100) return { ok: false, reason: 'The minimum gift is $1.00.' }
  if (amount > MAX_GIFT) return { ok: false, reason: 'The maximum gift is $100.00.' }
  if (to.id === from.id) return { ok: false, reason: 'You can’t gift yourself.' }
  let note = ''
  if (rawNote.trim()) {
    const m = moderate(rawNote, 80)
    if (!m.ok) return m
    note = m.text
  }
  const gift: Gift = { id: uid(), fromId: from.id, from: from.name, toId: to.id, to: to.name, amount, note, ts: Date.now(), claimed: false }
  update((s) => ({ ...s, gifts: [...s.gifts, gift] }))
  return { ok: true, gift }
}

/* ---------------------------------- invite rewards ---------------------------------- */

export const REFERRAL_CENTS = 5000 // "50 bucks" of play money (the wallet counts in cents)
export const REFERRAL_DAILY_CAP = 20 // rewards one inviter can collect per 24 hours

export type ReferralResult = { ok: true } | { ok: false; reason: 'duplicate' | 'cap' | 'invalid' | 'network' }

/** Name of a player we know about (accounts on this device; online: everyone who has chatted), if any. */
export const knownName = (id: string): string | undefined => view.players.find((p) => p.id === id)?.name

/** Records that `invited` joined through `inviterId`'s link. Pays out once per invited account. */
export async function recordReferral(inviterId: string, invited: Player): Promise<ReferralResult> {
  if (inviterId === invited.id) return { ok: false, reason: 'invalid' }
  if (!CHAT_ONLINE) {
    const s = read() ?? state
    if (s.referrals.some((r) => r.invited === invited.id)) return { ok: false, reason: 'duplicate' }
    const since = Date.now() - 864e5
    if (s.referrals.filter((r) => r.inviter === inviterId && r.ts > since).length >= REFERRAL_DAILY_CAP) return { ok: false, reason: 'cap' }
    const ref: Referral = { id: uid(), inviter: inviterId, invited: invited.id, invitedName: invited.name, ts: Date.now(), claimed: false }
    update((x) => ({ ...x, referrals: [...x.referrals, ref] }))
    return { ok: true }
  }
  try {
    const token = await getAccessToken()
    if (!token) return { ok: false, reason: 'network' }
    await request('/rest/v1/referrals', {
      method: 'POST', token,
      headers: { Prefer: 'return=minimal' },
      body: { inviter: inviterId, invited: invited.id, invited_name: invited.name },
    })
    return { ok: true }
  } catch (e) {
    if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429) {
      const m = e.message.toLowerCase()
      if (m.includes('duplicate') || m.includes('unique')) return { ok: false, reason: 'duplicate' }
      if (m.includes('limit')) return { ok: false, reason: 'cap' }
      return { ok: false, reason: 'invalid' }
    }
    return { ok: false, reason: 'network' }
  }
}

/** Collects the rewards waiting for `userId` (the inviter). Each reward is returned once, so it is paid once. */
export async function claimReferrals(userId: string): Promise<Referral[]> {
  if (!CHAT_ONLINE) {
    const fresh = (read() ?? state).referrals.filter((r) => r.inviter === userId && !r.claimed)
    if (!fresh.length) return []
    const ids = new Set(fresh.map((r) => r.id))
    update((s) => ({ ...s, referrals: s.referrals.map((r) => (ids.has(r.id) ? { ...r, claimed: true } : r)) }))
    return fresh
  }
  try {
    const token = await getAccessToken()
    if (!token) return []
    const rows = await request<{ id: string; invited: string; invited_name: string; created_at: string }[]>(
      `/rest/v1/referrals?select=id,invited,invited_name,created_at&inviter=eq.${encodeURIComponent(userId)}&claimed=eq.false&limit=50`, { token })
    const paid: Referral[] = []
    for (const r of rows ?? []) {
      // The filter claimed=eq.false makes this atomic: only the call that flips it gets the row back.
      const won = await request<{ id: string }[]>(`/rest/v1/referrals?id=eq.${encodeURIComponent(r.id)}&claimed=eq.false`, {
        method: 'PATCH', token, headers: { Prefer: 'return=representation' }, body: { claimed: true },
      })
      if (won?.length) paid.push({ id: r.id, inviter: userId, invited: r.invited, invitedName: r.invited_name, ts: Date.parse(r.created_at) || Date.now(), claimed: true })
    }
    return paid
  } catch { return [] }
}

/** Marks a gift as opened. Returns false if it was already opened (e.g. in another tab), so it is paid out once. */
export function markClaimed(id: string): boolean {
  const fresh = (read() ?? state).gifts.find((g) => g.id === id)
  if (!fresh || fresh.claimed) return false
  update((s) => ({ ...s, gifts: s.gifts.map((g) => (g.id === id ? { ...g, claimed: true } : g)) }))
  return true
}
