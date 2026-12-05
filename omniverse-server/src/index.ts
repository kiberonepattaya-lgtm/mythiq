// MYTHIQ Research Lab server (Cloudflare Worker). WRITTEN, NOT DEPLOYED, NOT RUN AGAINST REAL SERVICES.
import { analyse, estimateTokens, parseExtracted } from './analyse'
import { VERSION, readConfig, MIN_SERVICE_KEY_LENGTH, type Env, type ExecutionContextLike } from './config'
import { extract } from './extract'
import { fetchPage, type RobotsCache } from './fetcher'
import { HttpError, errorResponse, isObj, json, readJson } from './http'
import { QUESTION_IDS, QUESTIONS } from './questions'
import { CostTracker, RateLimiter, checkServiceKey, costUsd, evaluateCors } from './security'
import { validateTargetUrl } from './urlguard'

export interface AppDeps {
  fetchFn?: typeof fetch
  now?: () => number
  log?: (line: Record<string, unknown>) => void
}

const ROUTES: Record<string, string> = { '/api/health': 'GET', '/api/fetch': 'POST', '/api/analyse': 'POST' }
const COST: Record<string, number> = { '/api/health': 1, '/api/fetch': 2, '/api/analyse': 4 }

export function createApp(deps: AppDeps = {}) {
  const now = deps.now ?? Date.now
  const log = deps.log ?? ((l: Record<string, unknown>) => console.log(JSON.stringify(l)))
  const robotsCache: RobotsCache = new Map()
  const costs = new CostTracker(now)
  let limiter: RateLimiter | null = null
  let limiterKey = ''

  async function handle(request: Request, env: Env): Promise<Response> {
    const started = now()
    const requestId = crypto.randomUUID()
    const cfg = readConfig(env)
    const fetchFn: typeof fetch = deps.fetchFn ?? ((...a) => fetch(...a))
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'
    const cors = evaluateCors(request.headers.get('Origin'), cfg.allowedOrigins)
    let status = 500
    let code = 'internal_error'

    const finish = (res: Response): Response => {
      const h = new Headers(res.headers)
      h.set('X-Request-Id', requestId)
      for (const [k, v] of Object.entries(cors.headers)) h.set(k, v)
      status = res.status
      log({ requestId, method: request.method, path, status, code, ms: now() - started })
      return new Response(res.body, { status: res.status, headers: h })
    }

    try {
      // ---- CORS gate
      if (!cors.originAllowed) throw new HttpError(403, 'origin_not_allowed', 'This website is not allowed to use this server.')
      if (request.method === 'OPTIONS') {
        code = 'preflight'
        if (!cors.hasOrigin) throw new HttpError(403, 'origin_not_allowed', 'Cross-origin requests need an Origin header.')
        return finish(new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } }))
      }
      const expectedMethod = ROUTES[path]
      if (!expectedMethod) throw new HttpError(404, 'not_found', 'Unknown endpoint.')
      if (request.method !== expectedMethod) throw new HttpError(405, 'method_not_allowed', `Use ${expectedMethod} for this endpoint.`, {}, { Allow: expectedMethod })

      // ---- configuration
      const keyOk = !!env.SERVICE_KEY && env.SERVICE_KEY.length >= MIN_SERVICE_KEY_LENGTH
      const configured = keyOk && !cfg.originMisconfigured

      // ---- rate limit (before auth, so wrong keys cannot be tried quickly)
      const sig = `${cfg.rateBurst}/${cfg.ratePerMin}`
      if (!limiter || limiterKey !== sig) { limiter = new RateLimiter(cfg.rateBurst, cfg.ratePerMin, now); limiterKey = sig }
      const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
      const rl = limiter.take(ip, COST[path])
      if (!rl.ok) throw new HttpError(429, 'rate_limited', 'Too many requests from your address. Wait a moment and try again.', { retryAfterSec: rl.retryAfterSec }, { 'Retry-After': String(rl.retryAfterSec) })

      // ---- auth
      const presented = request.headers.get('X-Mythiq-Key')
      const authed = configured && (await checkServiceKey(presented, env.SERVICE_KEY))

      if (path === '/api/health') {
        code = 'health'
        return finish(json({
          requestId, ok: true, service: 'omniverse-server', version: VERSION, time: new Date(now()).toISOString(),
          authenticated: authed,
          ...(authed ? { model: cfg.model, anthropicConfigured: !!env.ANTHROPIC_API_KEY, limits: { maxFetchBytes: cfg.maxFetchBytes, fetchTimeoutMs: cfg.fetchTimeoutMs, dailyCostCapUsd: cfg.dailyCostCapUsd, spentTodayUsd: Number(costs.spentToday.toFixed(4)) } } : {}),
          ...(!configured ? { configured: false, hint: 'The server is not fully configured (SERVICE_KEY of at least 24 characters and a valid ALLOWED_ORIGIN are required).' } : {}),
          disclaimer: 'Written, not deployed by the author, not tested against real services.',
        }))
      }

      if (!configured) throw new HttpError(503, 'not_configured', 'The server is not configured: set SERVICE_KEY (at least 24 characters) and ALLOWED_ORIGIN.')
      if (!authed) {
        limiter.penalise(ip, 5)
        throw new HttpError(401, 'unauthorized', presented ? 'The service key was not accepted.' : 'The X-Mythiq-Key header is missing.')
      }

      // ---- routes
      if (path === '/api/fetch') {
        code = 'fetch'
        const body = await readJson(request, 8 * 1024)
        if (!isObj(body)) throw new HttpError(400, 'bad_request', 'Send an object like {"url":"https://example.com"}.')
        const v = validateTargetUrl(body.url)
        if (!v.ok) throw new HttpError(400, v.code, v.message)
        const out = await fetchPage(v.url, { fetchFn, maxBytes: cfg.maxFetchBytes, timeoutMs: cfg.fetchTimeoutMs, now, robotsCache })
        const fetchedAt = new Date(now()).toISOString()
        if (!out.ok) {
          code = out.kind
          const policy = out.kind === 'blocked_by_robots' || out.kind === 'access_restricted' || out.kind === 'robots_unavailable'
          if (policy) {
            // A refusal to fetch is a normal result, not a server error: the page was deliberately NOT retrieved.
            return finish(json({ requestId, url: v.url.href, finalUrl: out.finalUrl ?? v.url.href, fetchedAt, status: out.status ?? null, outcome: out.kind, message: out.message, extracted: null, limitations: [out.message, 'Nothing was fetched or stored. Open the page yourself in a browser and write down what you see.'], redirects: out.redirects }))
          }
          const http = out.kind === 'timeout' ? 504 : out.kind === 'too_large' ? 413 : out.kind === 'unsupported_content_type' ? 415 : out.kind === 'invalid_url' ? 400 : out.kind === 'not_found' ? 404 : 502
          throw new HttpError(http, out.kind, out.message, { upstreamStatus: out.status ?? null, finalUrl: out.finalUrl ?? null, redirects: out.redirects })
        }
        const { extracted, limitations } = extract(out.body, out.contentType, new URL(out.finalUrl))
        if (out.redirects.length) limitations.push(`The address redirected ${out.redirects.length} time(s) before the page was found.`)
        code = 'ok'
        return finish(json({ requestId, url: v.url.href, finalUrl: out.finalUrl, fetchedAt, status: out.status, outcome: 'ok', contentType: out.contentType, bytes: out.bytes, redirects: out.redirects, extracted, limitations }))
      }

      // /api/analyse
      code = 'analyse'
      if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'analysis_not_configured', 'ANTHROPIC_API_KEY is not set on the server.')
      const body = await readJson(request, 120 * 1024)
      if (!isObj(body)) throw new HttpError(400, 'bad_request', 'Send an object with "extracted" and "checklistQuestionIds".')
      const ids = body.checklistQuestionIds
      if (!Array.isArray(ids) || ids.length === 0 || ids.length > QUESTIONS.length || ids.some((x) => typeof x !== 'string')) throw new HttpError(400, 'bad_request', `"checklistQuestionIds" must be a list of 1 to ${QUESTIONS.length} question ids.`)
      const unique = [...new Set(ids as string[])]
      const unknown = unique.filter((x) => !QUESTION_IDS.has(x))
      if (unknown.length) throw new HttpError(400, 'unknown_question', `Unknown question id: ${unknown.slice(0, 3).join(', ')}.`)
      const parsed = parseExtracted(body.extracted)
      if (!parsed.ok) throw new HttpError(400, 'bad_extracted', parsed.error)
      // Budget: worst case = (rough input estimate + full output) for two attempts.
      const inputEst = estimateTokens(JSON.stringify(parsed.value).length) + 1500
      const worst = 2 * costUsd(cfg, inputEst, 0) + 2 * costUsd(cfg, 0, cfg.maxOutputTokens)
      if (!costs.canSpend(worst, cfg.dailyCostCapUsd)) throw new HttpError(429, 'daily_cap_reached', 'The daily spending cap for analysis has been reached. Try again tomorrow, or raise DAILY_COST_CAP_USD.', { spentTodayUsd: Number(costs.spentToday.toFixed(4)), capUsd: cfg.dailyCostCapUsd })
      const out = await analyse({ fetchFn, apiKey: env.ANTHROPIC_API_KEY, model: cfg.model, maxOutputTokens: cfg.maxOutputTokens, timeoutMs: cfg.analyseTimeoutMs, extracted: parsed.value, questionIds: unique })
      const cost = costUsd(cfg, out.usage.inputTokens, out.usage.outputTokens)
      costs.add(cost)
      const usage = { ...out.usage, estimatedCostUsd: Number(cost.toFixed(6)), spentTodayUsd: Number(costs.spentToday.toFixed(4)) }
      if (!out.ok) {
        code = out.code
        const http = out.code === 'timeout' ? 504 : out.code === 'upstream_busy' ? 503 : 502
        throw new HttpError(http, out.code, out.message, { usage })
      }
      code = 'ok'
      return finish(json({
        requestId, model: out.model, analysedAt: new Date(now()).toISOString(), answers: out.answers, repairs: out.repairs, usage,
        limitations: [
          'Answers come from an AI model reading only the extracted text of the page. It cannot see colours, fonts, images, animation or how the page behaves.',
          'A status of "observed" means the quoted evidence was found verbatim in the extracted text. It does not mean anyone looked at the real page. Check it yourself before relying on it.',
          'The evidence is checked against the extracted text sent to this endpoint, not against the live website.',
        ],
      }))
    } catch (e) {
      if (e instanceof HttpError) { code = e.code; return finish(errorResponse(requestId, e)) }
      code = 'internal_error'
      log({ requestId, level: 'error', message: e instanceof Error ? e.message : 'unknown error' })
      return finish(errorResponse(requestId, new HttpError(500, 'internal_error', 'Something went wrong on the server.')))
    }
  }

  return { handle }
}

const app = createApp()

export default {
  fetch(request: Request, env: Env, _ctx: ExecutionContextLike): Promise<Response> {
    return app.handle(request, env)
  },
}
