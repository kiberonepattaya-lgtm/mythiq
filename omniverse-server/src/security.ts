// Auth, CORS, rate limit, daily cost cap. All state is in memory: BEST EFFORT only (see README "Security model").
import type { Config } from './config'

/** Constant-time string comparison (compares SHA-256 digests so lengths do not leak either). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [da, db] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))])
  const x = new Uint8Array(da)
  const y = new Uint8Array(db)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

export async function checkServiceKey(presented: string | null, expected: string | undefined): Promise<boolean> {
  if (!expected || !presented) return false
  return safeEqual(presented, expected)
}

// ---------------------------------------------------------------- rate limit

export class RateLimiter {
  private buckets = new Map<string, { tokens: number; at: number }>()
  constructor(private burst: number, private perMin: number, private now: () => number = Date.now, private maxKeys = 5000) {}

  /** Takes `cost` tokens. Returns ok=false and the seconds to wait when the bucket is empty. */
  take(key: string, cost = 1): { ok: boolean; retryAfterSec: number } {
    const t = this.now()
    let b = this.buckets.get(key)
    if (!b) {
      if (this.buckets.size >= this.maxKeys) this.buckets.delete(this.buckets.keys().next().value as string) // evict the oldest key
      b = { tokens: this.burst, at: t }
    } else {
      b.tokens = Math.min(this.burst, b.tokens + ((t - b.at) / 60_000) * this.perMin)
      b.at = t
      this.buckets.delete(key) // re-insert so the Map keeps least recently used first
    }
    this.buckets.set(key, b)
    if (b.tokens >= cost) { b.tokens -= cost; return { ok: true, retryAfterSec: 0 } }
    const missing = cost - b.tokens
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((missing / this.perMin) * 60)) }
  }

  /** Extra cost applied after the fact (for example a wrong key). Can drive the bucket negative. */
  penalise(key: string, cost: number): void {
    const b = this.buckets.get(key)
    if (b) b.tokens -= cost
  }
}

// ---------------------------------------------------------------- daily cost cap

const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export class CostTracker {
  private day = ''
  private spent = 0
  constructor(private now: () => number = Date.now) {}
  private roll() { const d = dayKey(this.now()); if (d !== this.day) { this.day = d; this.spent = 0 } }
  get spentToday(): number { this.roll(); return this.spent }
  /** True when spending `worstCase` more would stay inside the cap. A cap of 0 means "analysis disabled". */
  canSpend(worstCase: number, cap: number): boolean { this.roll(); return cap > 0 && this.spent + worstCase <= cap }
  add(cost: number): void { this.roll(); this.spent += cost }
}

export function costUsd(cfg: Pick<Config, 'priceInPerMTok' | 'priceOutPerMTok'>, inputTokens: number, outputTokens: number): number {
  return (inputTokens / 1e6) * cfg.priceInPerMTok + (outputTokens / 1e6) * cfg.priceOutPerMTok
}

// ---------------------------------------------------------------- CORS

export interface Cors { originAllowed: boolean; hasOrigin: boolean; headers: Record<string, string> }

export function evaluateCors(origin: string | null, allowed: string[]): Cors {
  if (!origin) return { originAllowed: true, hasOrigin: false, headers: {} }
  if (!allowed.includes(origin)) return { originAllowed: false, hasOrigin: true, headers: { Vary: 'Origin' } }
  return {
    originAllowed: true,
    hasOrigin: true,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Mythiq-Key',
      'Access-Control-Expose-Headers': 'X-Request-Id, Retry-After',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    },
  }
}
