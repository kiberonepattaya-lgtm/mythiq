import { CHAT_ONLINE, knownName, recordReferral, type Player } from './social'

// Invite links look like  <site>#/?ref=<inviter id>&from=<inviter name>.
// The ref is saved in this browser the moment the page opens, so it is not lost when the visitor goes to
// log in or sign up first. It is paid out once per browser (DONE_KEY) and never for your own account.

const PENDING_KEY = 'mythiq:ref:pending'
const DONE_KEY = 'mythiq:ref:claimed'
export const REF_EVENT = 'mythiq:ref'
const REF_RE = /^[A-Za-z0-9-]{6,64}$/
const NAME_RE = /^[a-z0-9_]{3,20}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface PendingRef { id: string; from: string }

/** The address to send to a friend. Carries your account id when you are logged in; otherwise the plain site address. */
export function inviteLink(user: { id: string; username: string } | null): string {
  const base = window.location.href.split('#')[0]
  if (!user) return base
  return `${base}#/?ref=${encodeURIComponent(user.id)}&from=${encodeURIComponent(user.username)}`
}

const hasClaimed = () => { try { return localStorage.getItem(DONE_KEY) === '1' } catch { return false } }
const markClaimed = () => { try { localStorage.setItem(DONE_KEY, '1') } catch { /* ignore */ } }
const clearPending = () => { try { localStorage.removeItem(PENDING_KEY) } catch { /* ignore */ } }

export function getPending(): PendingRef | null {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null')
    return p && typeof p.id === 'string' && REF_RE.test(p.id) ? { id: p.id, from: typeof p.from === 'string' && NAME_RE.test(p.from) ? p.from : '' } : null
  } catch { return null }
}

/** Reads ?ref= from the address, keeps it for later and removes it from the visible address. */
function capture() {
  if (typeof window === 'undefined') return
  try {
    const raw = window.location.hash.replace(/^#/, '')
    const i = raw.indexOf('?')
    if (i < 0) return
    const q = new URLSearchParams(raw.slice(i + 1))
    const id = q.get('ref')
    if (id === null) return
    const from = (q.get('from') ?? '').toLowerCase()
    if (REF_RE.test(id) && !hasClaimed()) {
      localStorage.setItem(PENDING_KEY, JSON.stringify({ id, from: NAME_RE.test(from) ? from : '' }))
      window.dispatchEvent(new Event(REF_EVENT))
    }
    q.delete('ref'); q.delete('from')
    const rest = q.toString()
    window.history.replaceState(null, '', window.location.pathname + window.location.search + '#' + raw.slice(0, i) + (rest ? '?' + rest : ''))
  } catch { /* ignore */ }
}
capture()
if (typeof window !== 'undefined') window.addEventListener('hashchange', capture)

export type ClaimResult = { kind: 'paid'; inviter: string } | { kind: 'cap' } | { kind: 'none' } | { kind: 'retry' }

let busy = false
/** Pays the visitor's side of a saved invite. Safe to call often: it can only succeed once per browser. */
export async function claimInvite(me: Player): Promise<ClaimResult> {
  const p = getPending()
  if (!p) return { kind: 'none' }
  if (hasClaimed() || p.id === me.id || (CHAT_ONLINE ? !UUID_RE.test(p.id) : !p.id.startsWith('local-'))) { clearPending(); return { kind: 'none' } }
  if (busy) return { kind: 'none' }
  busy = true
  try {
    const res = await recordReferral(p.id, me)
    if (res.ok) { markClaimed(); clearPending(); return { kind: 'paid', inviter: knownName(p.id) ?? (p.from || 'your friend') } }
    if (res.reason === 'network') return { kind: 'retry' }
    if (res.reason === 'cap') { clearPending(); return { kind: 'cap' } }
    if (res.reason === 'duplicate') markClaimed() // this account was already paid for an invite
    clearPending()
    return { kind: 'none' }
  } finally {
    busy = false
  }
}
