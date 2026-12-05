// Environment and constants. No secrets are ever hard-coded: SERVICE_KEY and ANTHROPIC_API_KEY come from Worker secrets.

export interface Env {
  ALLOWED_ORIGIN?: string
  SERVICE_KEY?: string
  ANTHROPIC_API_KEY?: string
  MODEL?: string
  MAX_FETCH_BYTES?: string
  FETCH_TIMEOUT_MS?: string
  ANALYSE_TIMEOUT_MS?: string
  MAX_OUTPUT_TOKENS?: string
  RATE_LIMIT_BURST?: string
  RATE_LIMIT_PER_MIN?: string
  DAILY_COST_CAP_USD?: string
  PRICE_INPUT_PER_MTOK?: string
  PRICE_OUTPUT_PER_MTOK?: string
}

/** Minimal shape of the Workers execution context (we only declare what we could use). */
export interface ExecutionContextLike { waitUntil(p: Promise<unknown>): void }

export const VERSION = '0.1.0'
export const BOT_NAME = 'MythiqResearchBot'
export const USER_AGENT = `${BOT_NAME}/1.0 (+https://kiberonepattaya-lgtm.github.io/mythiq/; research tool that honours robots.txt)`
export const ALLOWED_CONTENT_TYPES = ['text/html', 'text/plain', 'application/xhtml+xml'] as const
export const ROBOTS_MAX_BYTES = 256 * 1024
export const MAX_REDIRECTS = 4
export const MIN_SERVICE_KEY_LENGTH = 24

export interface Config {
  allowedOrigins: string[]
  originMisconfigured: boolean
  model: string
  maxFetchBytes: number
  fetchTimeoutMs: number
  analyseTimeoutMs: number
  maxOutputTokens: number
  rateBurst: number
  ratePerMin: number
  dailyCostCapUsd: number
  priceInPerMTok: number
  priceOutPerMTok: number
}

function num(raw: string | undefined, def: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === '') return def
  const n = Number(raw)
  if (!Number.isFinite(n)) return def
  return Math.min(max, Math.max(min, n))
}

export function readConfig(env: Env): Config {
  const rawOrigins = (env.ALLOWED_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  // Only plain origins are accepted. "*" and anything with a path are refused so a typo can never open the server to every site.
  const allowedOrigins = rawOrigins.filter((o) => {
    try {
      const u = new URL(o)
      return (u.protocol === 'https:' || u.protocol === 'http:') && u.origin === o.replace(/\/$/, '') && o !== '*'
    } catch {
      return false
    }
  }).map((o) => o.replace(/\/$/, ''))
  return {
    allowedOrigins,
    originMisconfigured: allowedOrigins.length === 0 || allowedOrigins.length !== rawOrigins.length,
    model: (env.MODEL ?? '').trim() || 'claude-sonnet-5-5',
    maxFetchBytes: num(env.MAX_FETCH_BYTES, 1_500_000, 10_000, 5_000_000),
    fetchTimeoutMs: num(env.FETCH_TIMEOUT_MS, 15_000, 500, 30_000),
    analyseTimeoutMs: num(env.ANALYSE_TIMEOUT_MS, 45_000, 1_000, 120_000),
    maxOutputTokens: num(env.MAX_OUTPUT_TOKENS, 2_500, 200, 8_000),
    rateBurst: num(env.RATE_LIMIT_BURST, 10, 1, 1000),
    ratePerMin: num(env.RATE_LIMIT_PER_MIN, 10, 1, 6000),
    dailyCostCapUsd: num(env.DAILY_COST_CAP_USD, 2, 0, 1000),
    priceInPerMTok: num(env.PRICE_INPUT_PER_MTOK, 3, 0, 1000),
    priceOutPerMTok: num(env.PRICE_OUTPUT_PER_MTOK, 15, 0, 1000),
  }
}
