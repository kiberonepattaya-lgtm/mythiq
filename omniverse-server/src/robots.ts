// robots.txt parsing and decisions (RFC 9309 style: most specific group, longest matching rule wins, Allow wins ties).
import { BOT_NAME } from './config'

export interface Rule { allow: boolean; pattern: string }
export interface RobotsRules { rules: Rule[]; matchedGroup: 'specific' | 'wildcard' | 'none' }

interface Group { agents: string[]; rules: Rule[] }

const MAX_LINES = 10_000
const MAX_RULES = 2_000

export function parseRobots(text: string, agent: string = BOT_NAME): RobotsRules {
  const groups: Group[] = []
  let cur: Group | null = null
  let lastWasAgent = false
  const lines = text.replace(/^﻿/, '').split(/\r\n|\n|\r/).slice(0, MAX_LINES)
  for (const lineRaw of lines) {
    const hash = lineRaw.indexOf('#')
    const line = (hash >= 0 ? lineRaw.slice(0, hash) : lineRaw).trim()
    if (!line) continue
    const colon = line.indexOf(':')
    if (colon < 0) continue
    const field = line.slice(0, colon).trim().toLowerCase()
    const value = line.slice(colon + 1).trim()
    if (field === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur) }
      cur.agents.push(value.toLowerCase())
      lastWasAgent = true
    } else if (field === 'allow' || field === 'disallow') {
      lastWasAgent = false
      if (!cur) continue
      if (value === '') continue // "Disallow:" with nothing means "allow everything"
      if (cur.rules.length < MAX_RULES) cur.rules.push({ allow: field === 'allow', pattern: value })
    } else {
      lastWasAgent = false // sitemap, crawl-delay and unknown fields do not end or start a group
    }
  }
  const ours = agent.toLowerCase()
  const specific = groups.filter((g) => g.agents.some((a) => {
    const tok = a.split('/')[0].trim()
    return tok !== '' && tok !== '*' && ours.startsWith(tok)
  }))
  if (specific.length) return { rules: specific.flatMap((g) => g.rules), matchedGroup: 'specific' }
  const star = groups.filter((g) => g.agents.includes('*'))
  if (star.length) return { rules: star.flatMap((g) => g.rules), matchedGroup: 'wildcard' }
  return { rules: [], matchedGroup: 'none' }
}

/** Does a robots pattern (with * and a trailing $) match the start of the path? Linear time, no regular expressions. */
export function patternMatches(pattern: string, path: string): boolean {
  let p = pattern
  let anchored = false
  if (p.endsWith('$')) { anchored = true; p = p.slice(0, -1) }
  const parts = p.split('*')
  if (parts.length === 1) return anchored ? path === p : path.startsWith(p)
  if (!path.startsWith(parts[0])) return false
  let pos = parts[0].length
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i]
    if (i === parts.length - 1 && anchored) return path.length - part.length >= pos && path.endsWith(part)
    const idx = path.indexOf(part, pos)
    if (idx < 0) return false
    pos = idx + part.length
  }
  return true
}

export interface Decision { allowed: boolean; rule?: string }

export function isAllowed(r: RobotsRules, pathAndQuery: string): Decision {
  if (pathAndQuery === '/robots.txt') return { allowed: true }
  let best: Rule | null = null
  for (const rule of r.rules) {
    if (!patternMatches(rule.pattern, pathAndQuery)) continue
    if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow && !best.allow)) best = rule
  }
  if (!best) return { allowed: true }
  return best.allow ? { allowed: true, rule: `Allow: ${best.pattern}` } : { allowed: false, rule: `Disallow: ${best.pattern}` }
}
