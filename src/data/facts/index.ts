import type { Fact } from '../types'
import { SPACE, SCIENCE, ANIMALS, PSYCHOLOGY } from './a'
import { HISTORY, ANCIENT, GEOGRAPHY } from './b'
import { TECHNOLOGY, OCEAN, MYSTERIES, WEIRD, SPOOKY } from './c'
import { D_FACTS } from './d'
import { E_FACTS } from './e'

export const FACTS: Fact[] = [
  ...SPACE, ...SCIENCE, ...ANIMALS, ...PSYCHOLOGY, ...HISTORY, ...ANCIENT,
  ...GEOGRAPHY, ...TECHNOLOGY, ...OCEAN, ...MYSTERIES, ...WEIRD, ...SPOOKY,
  ...D_FACTS, ...E_FACTS,
]

export const FACT_BY_ID: Record<string, Fact> = Object.fromEntries(FACTS.map((x) => [x.id, x]))

export const STATUS_LABEL: Record<Fact['status'], string> = {
  established: 'Established',
  theory: 'Leading theory',
  uncertain: 'Still debated',
  myth: 'Myth busted',
}

/** Related = same category first, then shared tags, deterministic per fact. */
export function relatedFacts(fact: Fact, n = 4): Fact[] {
  const same = FACTS.filter((x) => x.id !== fact.id && x.cat === fact.cat)
  const tagged = FACTS.filter(
    (x) => x.id !== fact.id && x.cat !== fact.cat && x.tags?.some((t) => fact.tags?.includes(t)),
  )
  const idx = FACTS.findIndex((x) => x.id === fact.id)
  const others = [1, 7, 13, 29].map((o) => FACTS[(idx + o) % FACTS.length]).filter((x) => x.id !== fact.id)
  const seen = new Set<string>()
  return [...same.slice(0, 3), ...tagged.slice(0, 2), ...others].filter((x) => !seen.has(x.id) && !!seen.add(x.id)).slice(0, n)
}
