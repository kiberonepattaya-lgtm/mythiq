import { FACTS } from '../data/facts'
import type { Fact } from '../data/types'
import { shuffle } from './random'

/** Facts shown this browser session. Lives in module memory so it resets on reload. */
const seen = new Set<string>()

export function markSeen(id: string) {
  seen.add(id)
}

export function isSeen(id: string) {
  return seen.has(id)
}

export function seenCount() {
  return seen.size
}

export function resetSeen() {
  seen.clear()
}

/** Random fact not yet seen this session (falls back to any fact once everything has been seen). */
export function randomUnseen(pool: Fact[] = FACTS, avoid?: string): Fact {
  const fresh = pool.filter((f) => !seen.has(f.id) && f.id !== avoid)
  const source = fresh.length ? fresh : pool.filter((f) => f.id !== avoid)
  return shuffle(source)[0]
}
