// Readable extraction with a small, linear-time HTML tokenizer (no regex backtracking, no eval, no DOM).
// It is deliberately forgiving and deliberately dumb: it never runs scripts, never loads sub-resources.

export interface FormField { name: string | null; type: string }
export interface FormInfo { action: string | null; method: string | null; fields: FormField[] }
export interface Extracted {
  lang: string | null
  title: string | null
  description: string | null
  canonical: string | null
  headings: { level: number; text: string }[]
  mainText: string
  mainTextTruncated: boolean
  navLinks: { text: string; href: string }[]
  forms: FormInfo[]
  structuredData: string[]
}
export interface ExtractResult { extracted: Extracted; limitations: string[] }

export const LIMITS = { mainText: 12_000, headings: 60, headingText: 200, navLinks: 60, linkText: 120, forms: 10, fields: 30, jsonLd: 5, jsonLdText: 4_000, field: 200, buffer: 250_000 }

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])
const RAW = new Set(['script', 'style', 'textarea', 'title', 'noscript', 'template'])
const SKIP_TEXT = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'head', 'object', 'canvas', 'select', 'option'])
const CHROME = new Set(['nav', 'header', 'footer', 'aside'])
const BLOCK = new Set(['p', 'div', 'li', 'ul', 'ol', 'br', 'section', 'article', 'main', 'tr', 'table', 'blockquote', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'dd', 'dt', 'dl', 'figure', 'figcaption', 'form', 'fieldset', 'hr', 'details', 'summary'])

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', mdash: '—', ndash: '–', hellip: '…',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', middot: '·', bull: '•', euro: '€', pound: '£', yen: '¥', cent: '¢', times: '×',
  laquo: '«', raquo: '»', deg: '°', sect: '§', para: '¶', larr: '←', rarr: '→', check: '✓',
}

export function decodeEntities(s: string): string {
  if (!s.includes('&')) return s
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,9});/gi, (all, body: string) => {
    if (body[0] === '#') {
      const cp = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return '�'
      return String.fromCodePoint(cp)
    }
    return NAMED[body.toLowerCase()] ?? all
  })
}

const squash = (s: string) => s.replace(/[\s ]+/g, ' ').trim()
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
const stripCtl = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/g, '')
const clean = (s: string, n: number) => cut(squash(stripCtl(decodeEntities(s))), n)

// ---------------------------------------------------------------- tokenizer

type Attrs = Record<string, string>
interface Handlers {
  open(name: string, attrs: Attrs, selfClosing: boolean): void
  close(name: string): void
  text(t: string): void
  raw(name: string, attrs: Attrs, t: string): void
}

const isAlpha = (c: string) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
const isWs = (c: string) => c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f'

export function tokenize(html: string, h: Handlers): void {
  const n = html.length
  let i = 0
  while (i < n) {
    const lt = html.indexOf('<', i)
    if (lt < 0) { h.text(html.slice(i)); return }
    if (lt > i) h.text(html.slice(i, lt))
    const c1 = html[lt + 1] ?? ''
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4)
      i = end < 0 ? n : end + 3
      continue
    }
    if (c1 === '!' || c1 === '?') {
      const end = html.indexOf('>', lt)
      i = end < 0 ? n : end + 1
      continue
    }
    if (c1 === '/') {
      let j = lt + 2
      while (j < n && !isWs(html[j]) && html[j] !== '>' && html[j] !== '/') j++
      const name = html.slice(lt + 2, j).toLowerCase()
      const end = html.indexOf('>', j)
      if (name && isAlpha(name[0])) h.close(name)
      i = end < 0 ? n : end + 1
      continue
    }
    if (!isAlpha(c1)) { h.text('<'); i = lt + 1; continue }
    // opening tag
    let j = lt + 1
    while (j < n && !isWs(html[j]) && html[j] !== '>' && html[j] !== '/') j++
    const name = html.slice(lt + 1, j).toLowerCase()
    const attrs: Attrs = {}
    let count = 0
    let selfClosing = false
    while (j < n) {
      while (j < n && (isWs(html[j]) || html[j] === '/')) { if (html[j] === '/') selfClosing = true; j++ }
      if (j >= n) break
      if (html[j] === '>') { j++; break }
      selfClosing = false
      const ns = j
      while (j < n && !isWs(html[j]) && html[j] !== '=' && html[j] !== '>' && html[j] !== '/') j++
      const an = html.slice(ns, j).toLowerCase()
      while (j < n && isWs(html[j])) j++
      let val = ''
      if (html[j] === '=') {
        j++
        while (j < n && isWs(html[j])) j++
        const q = html[j]
        if (q === '"' || q === "'") {
          const e = html.indexOf(q, j + 1)
          const stop = e < 0 ? n : e
          val = html.slice(j + 1, stop)
          j = e < 0 ? n : e + 1
        } else {
          const vs = j
          while (j < n && !isWs(html[j]) && html[j] !== '>') j++
          val = html.slice(vs, j)
        }
      }
      if (an && count < 40 && !(an in attrs)) { attrs[an] = val.length > 2000 ? val.slice(0, 2000) : val; count++ }
    }
    h.open(name, attrs, selfClosing)
    i = j
    if (RAW.has(name) && !selfClosing) {
      const re = new RegExp(`</${name}[\\s/>]`, 'ig')
      re.lastIndex = i
      const m = re.exec(html)
      const stop = m ? m.index : n
      h.raw(name, attrs, html.slice(i, stop))
      if (m) { h.close(name); const end = html.indexOf('>', stop); i = end < 0 ? n : end + 1 } else i = n
    }
  }
}

// ---------------------------------------------------------------- extraction

function safeHttp(href: string | undefined, base: URL, keepQuery = true): string | null {
  if (!href) return null
  try {
    const u = new URL(decodeEntities(href).trim(), base)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    u.hash = ''
    if (!keepQuery) u.search = ''
    u.username = ''
    u.password = ''
    return u.href
  } catch {
    return null
  }
}

function limit(text: string, max: number): { text: string; truncated: boolean } {
  if (text.length <= max) return { text, truncated: false }
  const slice = text.slice(0, max)
  const sp = slice.lastIndexOf(' ')
  return { text: `${(sp > max * 0.8 ? slice.slice(0, sp) : slice).trimEnd()}…`, truncated: true }
}

function tidyBlock(s: string): string {
  return s.replace(/[ \t\f\r ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

interface Entry { name: string; nav: boolean; main: boolean }

export function extractHtml(html: string, base: URL): ExtractResult {
  const limitations: string[] = []
  const out: Extracted = { lang: null, title: null, description: null, canonical: null, headings: [], mainText: '', mainTextTruncated: false, navLinks: [], forms: [], structuredData: [] }
  const stack: Entry[] = []
  let bodyBuf = ''
  let mainBuf = ''
  let capped = false
  let heading: { level: number; text: string } | null = null
  let anchor: { href: string; text: string } | null = null
  let form: FormInfo | null = null
  let loose: FormInfo | null = null
  const seenNav = new Set<string>()
  let scripts = 0
  let badJsonLd = 0

  const inside = (pred: (e: Entry) => boolean) => stack.some(pred)

  const addText = (t: string) => {
    if (inside((e) => SKIP_TEXT.has(e.name) || CHROME.has(e.name))) return
    if (bodyBuf.length < LIMITS.buffer) bodyBuf += t
    else capped = true
    if (mainBuf.length < LIMITS.buffer && inside((e) => e.main)) mainBuf += t
  }
  const newline = () => {
    if (bodyBuf.length < LIMITS.buffer) bodyBuf += '\n'
    if (mainBuf.length < LIMITS.buffer) mainBuf += '\n'
  }
  const addField = (f: FormInfo, name: string | null, type: string) => {
    if (f.fields.length < LIMITS.fields) f.fields.push({ name: name ? clean(name, LIMITS.field) : null, type })
  }

  tokenize(html, {
    open(name, a, selfClosing) {
      const role = (a.role ?? '').toLowerCase()
      if (name === 'html') { const l = clean(a.lang ?? '', 35); if (l) out.lang = l }
      if (name === 'body') { const h = stack.findIndex((e) => e.name === 'head'); if (h >= 0) stack.length = h } // </head> is optional in HTML
      if (BLOCK.has(name)) newline()
      if (name === 'meta') {
        const key = (a.name ?? a.property ?? '').toLowerCase()
        if ((key === 'description' || key === 'og:description') && !out.description) out.description = clean(a.content ?? '', 500) || null
      }
      if (name === 'link' && /(^|\s)canonical(\s|$)/i.test(a.rel ?? '') && !out.canonical) out.canonical = safeHttp(a.href, base)
      if (/^h[1-6]$/.test(name)) heading = { level: Number(name[1]), text: '' }
      if (name === 'a') {
        const href = safeHttp(a.href, base)
        anchor = href && (inside((e) => e.nav) || role === 'navigation') ? { href, text: '' } : null
      }
      if (name === 'form') {
        if (out.forms.length < LIMITS.forms) {
          form = { action: safeHttp(a.action, base, false), method: clean(a.method ?? 'get', 10).toLowerCase() || 'get', fields: [] }
          out.forms.push(form)
        } else form = null
      }
      if (name === 'input' || name === 'select' || name === 'textarea') {
        const type = name === 'input' ? clean(a.type ?? 'text', 20).toLowerCase() || 'text' : name
        if (form) addField(form, a.name ?? null, type)
        else {
          if (!loose && out.forms.length < LIMITS.forms) { loose = { action: null, method: null, fields: [] }; out.forms.push(loose) }
          if (loose) addField(loose, a.name ?? null, type)
        }
      }
      if (name === 'button' && form) addField(form, a.name ?? null, `button:${clean(a.type ?? 'submit', 20).toLowerCase() || 'submit'}`)
      if (name === 'script') scripts++
      if (!VOID.has(name) && !selfClosing && stack.length < 512) {
        stack.push({ name, nav: name === 'nav' || name === 'header' || role === 'navigation', main: name === 'main' || name === 'article' || role === 'main' })
      }
    },
    close(name) {
      if (/^h[1-6]$/.test(name) && heading) {
        const t = clean(heading.text, LIMITS.headingText)
        if (t && out.headings.length < LIMITS.headings) out.headings.push({ level: heading.level, text: t })
        heading = null
      }
      if (name === 'a' && anchor) {
        const t = clean(anchor.text, LIMITS.linkText)
        const key = `${anchor.href}|${t}`
        if (t && out.navLinks.length < LIMITS.navLinks && !seenNav.has(key)) { seenNav.add(key); out.navLinks.push({ text: t, href: anchor.href }) }
        anchor = null
      }
      if (name === 'form') form = null
      if (BLOCK.has(name)) newline()
      let idx = -1
      for (let k = stack.length - 1; k >= 0; k--) if (stack[k].name === name) { idx = k; break }
      if (idx >= 0) stack.length = idx
    },
    text(t) {
      if (heading) heading.text += t
      if (anchor) anchor.text += t
      addText(t)
    },
    raw(name, a, t) {
      if (name === 'title' && out.title === null) out.title = clean(t, 300) || null
      if (name === 'script' && /ld\+json/i.test(a.type ?? '')) {
        if (out.structuredData.length >= LIMITS.jsonLd) return
        try {
          out.structuredData.push(cut(stripCtl(JSON.stringify(JSON.parse(t))), LIMITS.jsonLdText))
        } catch { badJsonLd++ }
      }
    },
  })

  const mainClean = tidyBlock(clean2(mainBuf))
  const bodyClean = tidyBlock(clean2(bodyBuf))
  const chosen = mainClean.length >= 200 ? mainClean : bodyClean
  const lim = limit(chosen, LIMITS.mainText)
  out.mainText = lim.text
  out.mainTextTruncated = lim.truncated || capped

  limitations.push('Only the HTML text was read. Colours, fonts, spacing, images, animation and mobile layout cannot be seen from it, so answers about them are guesses at best.')
  if (out.mainTextTruncated) limitations.push(`The page text was shortened to the first ${LIMITS.mainText} characters.`)
  if (out.mainText.length < 200) limitations.push(`Very little text was found (${out.mainText.length} characters). The page is probably built with JavaScript in the browser, which this server does not run, so most of the real content is missing.`)
  else if (scripts > 15 && out.mainText.length < 800) limitations.push('The page loads many scripts and has little text: much of it may only appear after JavaScript runs.')
  if (out.forms.some((f) => f.fields.some((x) => x.type === 'password')) && out.mainText.length < 1500) limitations.push('The page contains a password field. It may be a login page, so it might not show the real site content.')
  if (/captcha|are you a robot|verify you are human|just a moment|attention required|access denied/i.test(`${out.title ?? ''} ${out.mainText.slice(0, 600)}`)) limitations.push('The text looks like a bot check, CAPTCHA or access-denied page. MYTHIQ does not try to get past those, so this is probably not the real page.')
  if (badJsonLd) limitations.push(`${badJsonLd} structured-data block(s) were not valid JSON and were skipped.`)
  if (out.navLinks.length === 0) limitations.push('No links were found inside a nav or header element, so the navigation list is empty.')
  limitations.push('Form fields are listed by name and type only. No values or tokens are read.')
  return { extracted: out, limitations }
}

const clean2 = (s: string) => stripCtl(decodeEntities(s))

export function extractPlain(text: string): ExtractResult {
  const lim = limit(tidyBlock(stripCtl(text)), LIMITS.mainText)
  return {
    extracted: { lang: null, title: null, description: null, canonical: null, headings: [], mainText: lim.text, mainTextTruncated: lim.truncated, navLinks: [], forms: [], structuredData: [] },
    limitations: ['This address returned plain text, not a web page, so there is no title, navigation, form or layout information.', ...(lim.truncated ? [`The text was shortened to the first ${LIMITS.mainText} characters.`] : [])],
  }
}

export function extract(body: string, contentType: string, base: URL): ExtractResult {
  return contentType === 'text/plain' ? extractPlain(body) : extractHtml(body, base)
}
