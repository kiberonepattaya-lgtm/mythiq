import { describe, expect, test } from 'bun:test'
import { validateTargetUrl } from '../src/urlguard'
import { parseRobots, isAllowed, patternMatches } from '../src/robots'
import { RateLimiter, CostTracker, costUsd, evaluateCors, checkServiceKey } from '../src/security'
import { readConfig } from '../src/config'

describe('validateTargetUrl', () => {
  test('accepts a normal public address and drops the hash', () => {
    const r = validateTargetUrl('https://example.com/page?a=1#top')
    // example.com is a normal host (only the .example TLD is reserved)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.url.hash).toBe('')
  })
  test.each([
    'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://0177.0.0.1/', 'http://[::1]/',
    'http://localhost/', 'http://intranet/', 'http://printer.local/', 'http://169.254.169.254/',
    'http://a.nip.io/', 'http://metadata.google.internal/', 'http://10-0-0-1.example.org/',
    'https://user:pw@example.com/', 'https://example.com:8080/', 'ftp://example.com/', 'file:///etc/passwd',
    'https://example.com\@evil.com', 'https://exa mple.com/', '',
  ])('refuses %p', (u) => { expect(validateTargetUrl(u).ok).toBe(false) })
  test('refuses non-strings', () => { expect(validateTargetUrl(42).ok).toBe(false) })
})

describe('robots', () => {
  test('longest rule wins and Allow wins ties', () => {
    const r = parseRobots('User-agent: *\nDisallow: /private\nAllow: /private/open\nDisallow: /tie\nAllow: /tie')
    expect(isAllowed(r, '/private/x').allowed).toBe(false)
    expect(isAllowed(r, '/private/open/x').allowed).toBe(true)
    expect(isAllowed(r, '/tie').allowed).toBe(true)
    expect(isAllowed(r, '/public').allowed).toBe(true)
  })
  test('specific group beats wildcard; empty Disallow allows all', () => {
    const r = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: MythiqResearchBot\nDisallow:')
    expect(r.matchedGroup).toBe('specific')
    expect(isAllowed(r, '/anything').allowed).toBe(true)
  })
  test('wildcard and anchor patterns', () => {
    expect(patternMatches('/*.pdf$', '/a/b.pdf')).toBe(true)
    expect(patternMatches('/*.pdf$', '/a/b.pdf?x')).toBe(false)
    expect(patternMatches('/a', '/abc')).toBe(true)
  })
  test('robots.txt itself is always allowed', () => {
    expect(isAllowed(parseRobots('User-agent: *\nDisallow: /'), '/robots.txt').allowed).toBe(true)
  })
})

describe('security', () => {
  test('rate limiter empties then refills over time', () => {
    let t = 0
    const rl = new RateLimiter(2, 60, () => t)
    expect(rl.take('a').ok).toBe(true)
    expect(rl.take('a').ok).toBe(true)
    const blocked = rl.take('a')
    expect(blocked.ok).toBe(false)
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1)
    t += 1000
    expect(rl.take('a').ok).toBe(true)
    expect(rl.take('b').ok).toBe(true) // separate key
  })
  test('cost tracker enforces the cap and rolls over at midnight UTC', () => {
    let t = Date.UTC(2026, 0, 1, 12)
    const c = new CostTracker(() => t)
    expect(c.canSpend(1, 2)).toBe(true)
    c.add(1.5)
    expect(c.canSpend(1, 2)).toBe(false)
    expect(c.canSpend(1, 0)).toBe(false) // cap 0 disables analysis
    t = Date.UTC(2026, 0, 2, 1)
    expect(c.spentToday).toBe(0)
  })
  test('costUsd', () => { expect(costUsd({ priceInPerMTok: 3, priceOutPerMTok: 15 }, 1_000_000, 1_000_000)).toBe(18) })
  test('CORS only echoes allowed origins', () => {
    expect(evaluateCors('https://evil.com', ['https://ok.com']).originAllowed).toBe(false)
    expect(evaluateCors('https://ok.com', ['https://ok.com']).headers['Access-Control-Allow-Origin']).toBe('https://ok.com')
    expect(evaluateCors(null, ['https://ok.com']).hasOrigin).toBe(false)
  })
  test('service key check', async () => {
    expect(await checkServiceKey('k'.repeat(30), 'k'.repeat(30))).toBe(true)
    expect(await checkServiceKey('wrong', 'k'.repeat(30))).toBe(false)
    expect(await checkServiceKey(null, 'k'.repeat(30))).toBe(false)
    expect(await checkServiceKey('x', undefined)).toBe(false)
  })
})

describe('config', () => {
  test('refuses * and paths in ALLOWED_ORIGIN', () => {
    expect(readConfig({ ALLOWED_ORIGIN: '*' }).allowedOrigins).toEqual([])
    expect(readConfig({ ALLOWED_ORIGIN: '*' }).originMisconfigured).toBe(true)
    expect(readConfig({ ALLOWED_ORIGIN: 'https://a.github.io/x' }).allowedOrigins).toEqual([])
    const ok = readConfig({ ALLOWED_ORIGIN: 'https://a.github.io/' })
    expect(ok.allowedOrigins).toEqual(['https://a.github.io'])
    expect(ok.originMisconfigured).toBe(false)
  })
  test('clamps out-of-range numbers', () => {
    expect(readConfig({ MAX_FETCH_BYTES: '999999999999' }).maxFetchBytes).toBe(5_000_000)
    expect(readConfig({ MAX_FETCH_BYTES: 'abc' }).maxFetchBytes).toBe(1_500_000)
  })
})
