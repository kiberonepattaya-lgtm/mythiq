import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError, authEnabled, request } from '../lib/supabase'
import { progressKey } from '../lib/storage'

// Username + password accounts. Two backends, picked automatically:
//  • Supabase (when VITE_SUPABASE_* are set): Supabase hashes passwords (bcrypt), issues/refreshes
//    JWTs, and progress syncs across devices. A username maps to a private placeholder email.
//    -> In Supabase: Authentication → Providers → Email → turn OFF "Confirm email".
//  • Local (no keys): accounts live in this browser only; passwords are salted PBKDF2-SHA256 hashes.

export interface AuthUser { id: string; username: string }
interface Session { access_token: string; refresh_token: string; expires_at: number; user: AuthUser; local?: boolean }

const KEY = 'mythiq:auth'
const ACCOUNTS_KEY = 'mythiq:accounts'
const USERNAME_RE = /^[a-z0-9_]{3,20}$/
const toEmail = (name: string) => `${name}@mythiq.example.com`

function readSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!s?.access_token || !s?.refresh_token || !s?.user?.id) return null
    return Boolean(s.local) === !authEnabled ? s : null // a session from the other backend isn't valid here
  } catch {
    return null
  }
}

// ---- local backend -------------------------------------------------------------------------
// `alg` records how the hash was made: 'pbkdf2' (WebCrypto, secure pages only) or 'js' (salted, iterated
// SHA-256 in plain JavaScript — used on plain-http pages such as http://192.168.x.x where WebCrypto is blocked).
interface LocalAccount { id: string; username: string; salt: string; hash: string; iterations: number; alg?: 'pbkdf2' | 'js' }
const ITERATIONS = 210_000
const JS_ITERATIONS = 20_000

const K = Uint32Array.from([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

/** Minimal SHA-256 (FIPS 180-4) for environments without crypto.subtle. */
function sha256(data: Uint8Array): Uint8Array {
  const h = Uint32Array.from([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19])
  const len = data.length
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6)
  padded.set(data)
  padded[len] = 0x80
  const dv = new DataView(padded.buffer)
  dv.setUint32(padded.length - 8, Math.floor((len * 8) / 0x100000000))
  dv.setUint32(padded.length - 4, (len * 8) >>> 0)
  const w = new Uint32Array(64)
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n))
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4)
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, hh] = h
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh
  }
  const out = new Uint8Array(32)
  const odv = new DataView(out.buffer)
  for (let i = 0; i < 8; i++) odv.setUint32(i * 4, h[i])
  return out
}

function jsHash(password: string, salt: Uint8Array, iterations: number): string {
  const pw = new TextEncoder().encode(password)
  let cur = sha256(Uint8Array.from([...salt, ...pw]))
  for (let i = 0; i < iterations; i++) cur = sha256(Uint8Array.from([...cur, ...salt, ...pw]))
  return toHex(cur)
}
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
const fromHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16))
const randomHex = (n: number) => toHex(crypto.getRandomValues(new Uint8Array(n)))

function loadAccounts(): Record<string, LocalAccount> {
  // No prototype, so a username such as "constructor" or "__proto__" can never match a built-in property.
  const out: Record<string, LocalAccount> = Object.create(null)
  try {
    const parsed = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) if (v && typeof v === 'object') out[k] = v as LocalAccount
    }
  } catch { /* unreadable: treated as no accounts */ }
  return out
}

const canPbkdf2 = () => typeof crypto !== 'undefined' && !!crypto.subtle

async function hashPassword(password: string, salt: Uint8Array, iterations: number, alg: 'pbkdf2' | 'js'): Promise<string> {
  if (alg === 'js') {
    await new Promise((r) => setTimeout(r, 0)) // let the button spinner paint first
    return jsHash(password, salt, iterations)
  }
  if (!canPbkdf2()) throw new Error('This account was created on a secure page. Open the site at http://localhost:5173 on the host computer to log in, or create a new account here.')
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256)
  return toHex(new Uint8Array(bits))
}

function sameHash(a: string, b: string) {
  let d = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  return d === 0
}

function localSession(u: { id: string; username: string }): Session {
  return { access_token: 'local', refresh_token: 'local', expires_at: Date.now() + 10 * 365 * 864e5, user: { id: u.id, username: u.username }, local: true }
}

async function localSignUp(name: string, password: string): Promise<Session> {
  const accounts = loadAccounts()
  if (accounts[name]) throw new Error('That username is taken — try another.')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const alg = canPbkdf2() ? 'pbkdf2' : 'js'
  const iterations = alg === 'pbkdf2' ? ITERATIONS : JS_ITERATIONS
  const acc: LocalAccount = { id: 'local-' + randomHex(8), username: name, salt: toHex(salt), hash: await hashPassword(password, salt, iterations, alg), iterations, alg }
  accounts[name] = acc
  try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts)) } catch { throw new Error('Could not save the account — browser storage is unavailable.') }
  return localSession(acc)
}

async function localSignIn(name: string, password: string): Promise<Session> {
  const acc = loadAccounts()[name]
  // Hash even for unknown users so timing doesn't reveal which usernames exist.
  const alg = acc?.alg ?? 'pbkdf2'
  const hash = await hashPassword(password, acc ? fromHex(acc.salt) : new Uint8Array(16), acc?.iterations ?? (canPbkdf2() ? ITERATIONS : JS_ITERATIONS), acc ? alg : canPbkdf2() ? 'pbkdf2' : 'js')
  if (!acc || !sameHash(hash, acc.hash)) throw new Error('Wrong username or password.')
  return localSession(acc)
}

// Session lives in localStorage, so users stay signed in when they come back.
let current: Session | null = readSession()
const listeners = new Set<(s: Session | null) => void>()

function setSession(s: Session | null) {
  current = s
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s))
    else localStorage.removeItem(KEY)
  } catch { /* storage unavailable — session lasts until reload */ }
  listeners.forEach((l) => l(s))
}

function toSession(b: any): Session {
  const email = String(b.user?.email ?? '')
  return {
    access_token: b.access_token,
    refresh_token: b.refresh_token,
    expires_at: Date.now() + (b.expires_in ?? 3600) * 1000,
    user: { id: b.user.id, username: b.user.user_metadata?.username ?? email.split('@')[0] },
  }
}

let refreshing: Promise<Session | null> | null = null

/** A valid access token for the signed-in user (refreshing it when close to expiry), or null. */
export async function getAccessToken(): Promise<string | null> {
  if (!current) return null
  if (current.expires_at - Date.now() > 60_000) return current.access_token
  refreshing ??= (async () => {
    try {
      const s = toSession(await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: current!.refresh_token } }))
      setSession(s)
    } catch (e) {
      // Refresh token rejected → session is over. Network trouble → keep it and retry later.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) setSession(null)
    } finally {
      refreshing = null
    }
    return current
  })()
  const s = await refreshing
  return s && s.expires_at > Date.now() ? s.access_token : null
}

function friendly(e: unknown, fallback: string): Error {
  if (e instanceof ApiError) {
    const m = e.message.toLowerCase()
    if (m.includes('already registered') || m.includes('already been registered')) return new Error('That username is taken — try another.')
    if (m.includes('invalid login')) return new Error('Wrong username or password.')
    if (m.includes('rate limit') || e.status === 429) return new Error('Too many attempts — wait a minute and try again.')
    if (e.status === 0) return e
  }
  return new Error(fallback)
}

function checkCredentials(username: string, password: string): string {
  const name = username.trim().toLowerCase()
  if (!USERNAME_RE.test(name)) throw new Error('Username: 3–20 characters, letters, numbers or underscore.')
  if (password.length < 6) throw new Error('Password must be at least 6 characters.')
  return name
}

interface AuthApi {
  enabled: boolean
  /** true when accounts sync through Supabase; false = accounts live on this device only */
  cloud: boolean
  user: AuthUser | null
  signUp: (username: string, password: string) => Promise<void>
  signIn: (username: string, password: string) => Promise<void>
  signOut: () => void
}

const Ctx = createContext<AuthApi>({ enabled: true, cloud: authEnabled, user: null, signUp: async () => {}, signIn: async () => {}, signOut: () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setLocal] = useState<Session | null>(current)

  useEffect(() => {
    listeners.add(setLocal)
    setLocal(current)
    return () => { listeners.delete(setLocal) }
  }, [])

  const api = useMemo<AuthApi>(() => ({
    enabled: true,
    cloud: authEnabled,
    user: session?.user ?? null,
    async signUp(username, password) {
      const name = checkCredentials(username, password)
      let s: Session
      if (!authEnabled) {
        s = await localSignUp(name, password)
      } else {
        let body: any
        try {
          body = await request('/auth/v1/signup', { method: 'POST', body: { email: toEmail(name), password, data: { username: name } } })
        } catch (e) {
          throw friendly(e, 'Could not create the account. Please try again.')
        }
        if (!body?.access_token) throw new Error('Sign-up is not set up yet: turn off “Confirm email” in Supabase (Authentication → Providers → Email).')
        s = toSession(body)
      }
      // New accounts start from what this visitor already did as a guest.
      try {
        const guest = localStorage.getItem(progressKey(null))
        if (guest && !localStorage.getItem(progressKey(s.user.id))) localStorage.setItem(progressKey(s.user.id), guest)
      } catch { /* ignore */ }
      setSession(s)
    },
    async signIn(username, password) {
      const name = checkCredentials(username, password)
      if (!authEnabled) {
        setSession(await localSignIn(name, password))
        return
      }
      try {
        setSession(toSession(await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: toEmail(name), password } })))
      } catch (e) {
        throw friendly(e, 'Could not log in. Please try again.')
      }
    },
    signOut() {
      const s = current
      setSession(null)
      if (s && !s.local) request('/auth/v1/logout', { method: 'POST', token: s.access_token }).catch(() => {})
    },
  }), [session])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function useAuth() {
  return useContext(Ctx)
}
