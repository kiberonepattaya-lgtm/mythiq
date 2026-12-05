// Safe page fetching: manual redirects re-validated at every hop, robots.txt first, size cap while streaming,
// content-type allowlist, one overall deadline, no cookies or credentials, no bypassing of restrictions.
import { ALLOWED_CONTENT_TYPES, MAX_REDIRECTS, ROBOTS_MAX_BYTES, USER_AGENT } from './config'
import { isAllowed, parseRobots, type RobotsRules } from './robots'
import { validateTargetUrl } from './urlguard'

export type FailKind =
  | 'invalid_url' | 'blocked_by_robots' | 'robots_unavailable' | 'access_restricted' | 'too_large' | 'unsupported_content_type'
  | 'timeout' | 'too_many_redirects' | 'insecure_redirect' | 'not_found' | 'upstream_error' | 'network_error'

export interface Fail { ok: false; kind: FailKind; message: string; status?: number; finalUrl?: string; redirects: string[] }
export interface Fetched { ok: true; status: number; finalUrl: string; contentType: string; body: string; bytes: number; redirects: string[] }
export type FetchOutcome = Fetched | Fail

export interface FetchOptions {
  fetchFn: typeof fetch
  maxBytes: number
  timeoutMs: number
  now?: () => number
  robotsCache?: RobotsCache
}

export type RobotsCache = Map<string, { at: number; ttl: number; result: RobotsResult }>

type RobotsResult = { kind: 'rules'; rules: RobotsRules } | { kind: 'restricted'; status: number } | { kind: 'unavailable'; reason: string }

const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308])
const RESTRICTED_STATUS = new Set([401, 403, 407, 429, 451])
const ROBOTS_TTL_MS = 10 * 60_000
const ROBOTS_FAIL_TTL_MS = 60_000
const ROBOTS_CACHE_MAX = 200

type Hop = { ok: true; res: Response; url: URL; redirects: string[] } | Fail

class Deadline {
  readonly controller = new AbortController()
  private timer: ReturnType<typeof setTimeout>
  constructor(ms: number) { this.timer = setTimeout(() => this.controller.abort(), ms) }
  get signal() { return this.controller.signal }
  get expired() { return this.controller.signal.aborted }
  done() { clearTimeout(this.timer) }
  /** Settles with the promise, or rejects as soon as the deadline passes (even if the underlying source ignores the abort signal). */
  race<T>(p: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (this.expired) { reject(new Error('deadline')); return }
      const onAbort = () => reject(new Error('deadline'))
      this.signal.addEventListener('abort', onAbort, { once: true })
      p.then(
        (v) => { this.signal.removeEventListener('abort', onAbort); resolve(v) },
        (e) => { this.signal.removeEventListener('abort', onAbort); reject(e) },
      )
    })
  }
}

const mediaType = (h: string | null) => (h ?? '').split(';')[0].trim().toLowerCase()

function requestInit(signal: AbortSignal, accept: string): RequestInit {
  return {
    method: 'GET',
    redirect: 'manual',
    credentials: 'omit',
    signal,
    // Honest identification. No Cookie, no Authorization, no Referer.
    headers: { 'User-Agent': USER_AGENT, Accept: accept, 'Accept-Language': 'en' },
  }
}

const dropBody = (res: Response) => { void res.body?.cancel().catch(() => {}) }

/** Fetches one URL and follows redirects by hand (max 4), validating every hop. Optionally checks robots.txt before each hop. */
async function follow(start: URL, o: FetchOptions, dl: Deadline, withRobots: boolean, accept: string): Promise<Hop> {
  const redirects: string[] = []
  let url = start
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const check = validateTargetUrl(url.href)
    if (!check.ok) return { ok: false, kind: 'invalid_url', message: hop === 0 ? check.message : `A redirect led to an address that is not allowed (${check.message})`, redirects, finalUrl: url.href }
    url = check.url
    if (withRobots) {
      const blocked = await robotsGate(url, o, dl)
      if (blocked) return { ...blocked, redirects, finalUrl: url.href }
    }
    let res: Response
    try {
      res = await dl.race(o.fetchFn(url.href, requestInit(dl.signal, accept)))
    } catch (e) {
      if (dl.expired) return { ok: false, kind: 'timeout', message: 'The website took too long to answer, so the request was stopped.', redirects, finalUrl: url.href }
      return { ok: false, kind: 'network_error', message: `Could not connect to the website (${e instanceof Error ? e.name : 'error'}).`, redirects, finalUrl: url.href }
    }
    if (REDIRECT_STATUS.has(res.status)) {
      const loc = res.headers.get('location')
      dropBody(res)
      if (!loc) return { ok: false, kind: 'upstream_error', message: `The website redirected (status ${res.status}) without saying where.`, status: res.status, redirects, finalUrl: url.href }
      if (hop === MAX_REDIRECTS) return { ok: false, kind: 'too_many_redirects', message: `The website redirected more than ${MAX_REDIRECTS} times. Stopped.`, redirects, finalUrl: url.href }
      let next: URL
      try { next = new URL(loc, url) } catch { return { ok: false, kind: 'invalid_url', message: 'The website sent a redirect address that is not valid.', redirects, finalUrl: url.href } }
      if (url.protocol === 'https:' && next.protocol === 'http:') return { ok: false, kind: 'insecure_redirect', message: 'The website tried to redirect from https to plain http. Stopped.', redirects, finalUrl: url.href }
      redirects.push(next.href)
      url = next
      continue
    }
    return { ok: true, res, url, redirects }
  }
  return { ok: false, kind: 'too_many_redirects', message: `The website redirected more than ${MAX_REDIRECTS} times. Stopped.`, redirects, finalUrl: url.href }
}

/** Reads a response body as bytes with a hard cap. Returns null (after cancelling the stream) when the cap is exceeded. */
async function readCapped(res: Response, maxBytes: number, dl: Deadline): Promise<{ bytes: Uint8Array } | { error: 'too_large' | 'timeout' | 'network_error' }> {
  const declared = Number(res.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > maxBytes) { dropBody(res); return { error: 'too_large' } }
  if (!res.body) return { bytes: new Uint8Array(0) }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await dl.race(reader.read())
      if (done) break
      total += value.byteLength
      if (total > maxBytes) { await reader.cancel().catch(() => {}); return { error: 'too_large' } }
      chunks.push(value)
    }
  } catch {
    void reader.cancel().catch(() => {})
    return { error: dl.expired ? 'timeout' : 'network_error' }
  }
  const out = new Uint8Array(total)
  let o = 0
  for (const c of chunks) { out.set(c, o); o += c.byteLength }
  return { bytes: out }
}

function decode(bytes: Uint8Array, contentType: string | null): string {
  const m = /charset\s*=\s*"?([\w.:-]+)"?/i.exec(contentType ?? '')
  try {
    return new TextDecoder(m ? m[1] : 'utf-8').decode(bytes)
  } catch {
    return new TextDecoder('utf-8').decode(bytes)
  }
}

// ---------------------------------------------------------------- robots.txt

async function getRobots(origin: string, o: FetchOptions, dl: Deadline): Promise<RobotsResult> {
  const now = (o.now ?? Date.now)()
  const cache = o.robotsCache
  const hit = cache?.get(origin)
  if (hit && now - hit.at < hit.ttl) return hit.result
  const result = await loadRobots(origin, o, dl)
  if (cache) {
    if (cache.size >= ROBOTS_CACHE_MAX) cache.delete(cache.keys().next().value as string)
    cache.set(origin, { at: now, ttl: result.kind === 'rules' ? ROBOTS_TTL_MS : ROBOTS_FAIL_TTL_MS, result })
  }
  return result
}

async function loadRobots(origin: string, o: FetchOptions, dl: Deadline): Promise<RobotsResult> {
  const hop = await follow(new URL('/robots.txt', origin), o, dl, false, 'text/plain,*/*;q=0.1')
  if (!hop.ok) return { kind: 'unavailable', reason: hop.message }
  const { res } = hop
  if (RESTRICTED_STATUS.has(res.status)) { dropBody(res); return { kind: 'restricted', status: res.status } }
  if (res.status >= 500) { dropBody(res); return { kind: 'unavailable', reason: `robots.txt answered with status ${res.status}` } }
  if (res.status >= 400) { dropBody(res); return { kind: 'rules', rules: { rules: [], matchedGroup: 'none' } } } // no robots.txt: nothing is disallowed
  if (res.status !== 200) { dropBody(res); return { kind: 'unavailable', reason: `robots.txt answered with status ${res.status}` } }
  const body = await readCapped(res, ROBOTS_MAX_BYTES, dl)
  if ('error' in body) return { kind: 'unavailable', reason: body.error === 'too_large' ? 'robots.txt is larger than 256 KB' : 'robots.txt could not be read' }
  return { kind: 'rules', rules: parseRobots(decode(body.bytes, res.headers.get('content-type'))) }
}

/** Returns a Fail when the URL must not be fetched, or null when robots.txt allows it. */
async function robotsGate(url: URL, o: FetchOptions, dl: Deadline): Promise<Omit<Fail, 'redirects'> | null> {
  const r = await getRobots(url.origin, o, dl)
  if (r.kind === 'restricted') return { ok: false, kind: 'access_restricted', status: r.status, message: `Access restricted: robots.txt of ${url.host} answered with status ${r.status}. Nothing was fetched.` }
  if (r.kind === 'unavailable') return { ok: false, kind: 'robots_unavailable', message: `Could not read robots.txt of ${url.host} (${r.reason}), so the page was not fetched.` }
  const d = isAllowed(r.rules, url.pathname + url.search)
  if (!d.allowed) return { ok: false, kind: 'blocked_by_robots', message: `Blocked by robots.txt: ${url.host} does not allow automated access to this page (${d.rule}). Nothing was fetched.` }
  return null
}

// ---------------------------------------------------------------- public entry

export async function fetchPage(start: URL, o: FetchOptions): Promise<FetchOutcome> {
  const dl = new Deadline(o.timeoutMs)
  try {
    const hop = await follow(start, o, dl, true, 'text/html,application/xhtml+xml,text/plain;q=0.9')
    if (!hop.ok) return hop
    const { res, url, redirects } = hop
    const finalUrl = url.href
    if (RESTRICTED_STATUS.has(res.status)) {
      dropBody(res)
      return { ok: false, kind: 'access_restricted', status: res.status, finalUrl, redirects, message: `Access restricted: the website answered with status ${res.status} (login, permission, paywall, bot check or rate limit). MYTHIQ does not try to get around that, so it stopped.` }
    }
    if (res.status === 404 || res.status === 410) { dropBody(res); return { ok: false, kind: 'not_found', status: res.status, finalUrl, redirects, message: `The page was not found (status ${res.status}).` } }
    if (res.status < 200 || res.status > 299) { dropBody(res); return { ok: false, kind: 'upstream_error', status: res.status, finalUrl, redirects, message: `The website answered with status ${res.status}.` } }
    const type = mediaType(res.headers.get('content-type'))
    if (!(ALLOWED_CONTENT_TYPES as readonly string[]).includes(type)) {
      dropBody(res)
      return { ok: false, kind: 'unsupported_content_type', status: res.status, finalUrl, redirects, message: `Only web pages and plain text can be read. This address returned "${type || 'no content type'}".` }
    }
    const body = await readCapped(res, o.maxBytes, dl)
    if ('error' in body) {
      const message = body.error === 'too_large' ? `The page is larger than ${(o.maxBytes / 1_000_000).toFixed(1)} MB, so it was not read.` : body.error === 'timeout' ? 'The website took too long to send the page, so the request was stopped.' : 'The connection broke while reading the page.'
      return { ok: false, kind: body.error, status: res.status, finalUrl, redirects, message }
    }
    return { ok: true, status: res.status, finalUrl, contentType: type, body: decode(body.bytes, res.headers.get('content-type')), bytes: body.bytes.byteLength, redirects }
  } finally {
    dl.done()
  }
}
