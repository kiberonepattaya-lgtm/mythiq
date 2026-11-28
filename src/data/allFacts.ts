import { FACTS, FACT_BY_ID } from './facts'
import { PRO_FACTS } from './proFacts'
import type { Fact } from './types'

// One place that knows about every fact on the site: the free library plus every Pro fact
// (PRO_FACTS already includes the batch in proFacts2.ts).

export const PRO_BY_ID: Record<string, Fact> = Object.fromEntries(PRO_FACTS.map((f) => [f.id, f]))

/** Free facts first, then Pro facts. */
export const ALL_FACTS: Fact[] = [...FACTS, ...PRO_FACTS]

export const ANY_FACT_BY_ID = (id: string): Fact | undefined => FACT_BY_ID[id] ?? PRO_BY_ID[id]

export const isProFact = (id: string): boolean => id in PRO_BY_ID
