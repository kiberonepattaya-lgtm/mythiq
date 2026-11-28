// MYTHIQ Pro — plans, perks and the *simulated* payment helpers.
// Nothing here talks to a real payment provider: money is a virtual balance and cards are test cards.

export type PlanId = 'weekly' | 'monthly' | 'yearly' | 'lifetime'

export interface Plan {
  id: PlanId
  name: string
  /** price in cents */
  price: number
  /** access length in days, null = forever */
  days: number | null
  period: string
  blurb: string
  badge?: string
}

export const PLANS: Plan[] = [
  { id: 'weekly', name: 'Weekly', price: 199, days: 7, period: 'week', blurb: 'Try Pro short-term. Turn off renewal anytime.' },
  { id: 'monthly', name: 'Monthly', price: 499, days: 30, period: 'month', blurb: 'Full Pro, renews every 30 days from your play-money wallet.' },
  { id: 'yearly', name: 'Yearly', price: 3999, days: 365, period: 'year', blurb: 'Best value — two months free.', badge: 'Save 33%' },
  { id: 'lifetime', name: 'Lifetime', price: 9999, days: null, period: 'once', blurb: 'Pay once. Pro forever.', badge: 'One-time' },
]

export const PLAN_BY_ID = Object.fromEntries(PLANS.map((p) => [p.id, p])) as Record<PlanId, Plan>

export const TRIAL_DAYS = 7
export const DAY_MS = 24 * 60 * 60 * 1000

/** Free accounts can save this many favorites; Pro is unlimited. */
export const FREE_FAVORITES = 10
/** Free flashcard rounds use at most this many cards; Pro rounds use up to PRO_DECK. */
export const FREE_DECK = 10
export const PRO_DECK = 30
export const FREE_CUSTOM_FACTS = 0

/** Creatures: daily XP allowance and Luck Surge, free vs Pro. Used by Critters.tsx. */
export const CRITTER_CAP = { free: 30, pro: 60 } as const
export const SURGE = { free: { ms: 30_000, mult: 3 }, pro: { ms: 60_000, mult: 5 } } as const
/** Pro members catch a lucky clover a little more often (gap after a surge, in ms: base + random span). */
export const SURGE_GAP = { free: { base: 40_000, span: 40_000 }, pro: { base: 25_000, span: 25_000 } } as const

export type PerkGroup = 'look' | 'play' | 'progress' | 'noads'

export const PERK_GROUPS: { id: PerkGroup; title: string; blurb: string }[] = [
  { id: 'look', title: 'Look', blurb: 'Make MYTHIQ and your profile feel like yours.' },
  { id: 'play', title: 'Play', blurb: 'More modes, more facts, bigger rewards.' },
  { id: 'progress', title: 'Progress', blurb: 'Keep your streak alive and see how you are doing.' },
  { id: 'noads', title: 'No ads', blurb: 'Nothing sponsored, nothing interrupting.' },
]

export const PRO_PERKS = [
  { id: 'themes', group: 'look', title: 'Scenes, Christmas & music', text: 'Cosmos, Deep Sea, Arcade and Forest scenes with their own layouts and music, plus Christmas mode.' },
  { id: 'palettes', group: 'look', title: '16 premium palettes', text: 'Sixteen extra accent colors on top of the free ones.' },
  { id: 'avatars', group: 'look', title: 'Avatars & frames', text: 'Twelve extra profile avatars and six frame styles.' },
  { id: 'title', group: 'look', title: 'Custom profile title & badge', text: 'Replace “Explorer” with a title of your own and show a Pro badge.' },
  { id: 'deep', group: 'play', title: 'Deep dives on every fact', text: 'Full stories, what almost nobody knows, key numbers and related facts.' },
  { id: 'vault', group: 'play', title: 'The Vault', text: 'Rare Pro-only facts with full stories and deep dives.' },
  { id: 'trivia', group: 'play', title: 'Advanced trivia', text: 'Marathon, Expert and Boss round, plus a bigger Pro question bank.' },
  { id: 'surge', group: 'play', title: 'Stronger Luck Surge', text: `Surges last ${SURGE.pro.ms / 1000}s instead of ${SURGE.free.ms / 1000}s, pay ×${SURGE.pro.mult} instead of ×${SURGE.free.mult}, and the clover shows up more often.` },
  { id: 'cap', group: 'play', title: 'Double creature XP cap', text: `Pop up to ${CRITTER_CAP.pro} XP of creatures a day (free: ${CRITTER_CAP.free}).` },
  { id: 'facts', group: 'play', title: 'Create your own facts', text: 'Write, edit, keep and export your personal collection.' },
  { id: 'daily', group: 'progress', title: 'Three facts a day + archive', text: 'Pro+ daily facts and the last 7 days to catch up on.' },
  { id: 'freeze', group: 'progress', title: 'Streak freeze', text: 'One missed day a week will not break your Daily Challenge streak.' },
  { id: 'study', group: 'progress', title: 'Smart study', text: 'Spaced-repetition flashcards that bring back what you forget.' },
  { id: 'stats', group: 'progress', title: 'Stats, milestones & export', text: 'Charts, accuracy, topic coverage and a JSON / Markdown data export.' },
  { id: 'unlimited', group: 'progress', title: 'Unlimited saves & cards', text: `Save everything; study up to ${PRO_DECK} flashcards a round (free: ${FREE_DECK}).` },
  { id: 'ads', group: 'noads', title: 'No ads, no upgrade popups', text: 'Banners and “go Pro” popups never appear for Pro members.' },
] as const

export type PerkId = (typeof PRO_PERKS)[number]['id']

/** Perks shown in the short upsell popup, in order. */
export const UPSELL_PERKS: PerkId[] = ['ads', 'vault', 'surge', 'avatars', 'freeze']

export const PREMIUM_PRESETS = [
  { id: 'aurora', name: 'Aurora', accent: '#2EE6C5' },
  { id: 'sunset', name: 'Sunset', accent: '#FF5E7E' },
  { id: 'ultraviolet', name: 'Ultraviolet', accent: '#7A3CFF' },
  { id: 'lime', name: 'Acid Lime', accent: '#B6F23B' },
  { id: 'ice', name: 'Glacier', accent: '#8FD3FF' },
  { id: 'crimson', name: 'Crimson', accent: '#E5334B' },
  { id: 'amber', name: 'Amber', accent: '#FFB020' },
  { id: 'mono', name: 'Graphite', accent: '#9AA4B2' },
  { id: 'coral', name: 'Coral', accent: '#FF7F6B' },
  { id: 'mint', name: 'Mint', accent: '#7CE3B5' },
  { id: 'indigo', name: 'Indigo', accent: '#5B6CFF' },
  { id: 'peach', name: 'Peach', accent: '#FFB38A' },
  { id: 'teal', name: 'Deep Teal', accent: '#1FA3A3' },
  { id: 'magenta', name: 'Magenta', accent: '#D63AA8' },
  { id: 'sand', name: 'Dune', accent: '#D8B98A' },
  { id: 'steel', name: 'Steel Blue', accent: '#5E88B8' },
]

/* ---------- profile identity: avatars, frames, titles ---------- */

export interface AvatarOpt { id: string; glyph: string; name: string; pro: boolean }
export const AVATARS: AvatarOpt[] = [
  { id: 'spark', glyph: '✨', name: 'Spark', pro: false },
  { id: 'book', glyph: '📚', name: 'Bookworm', pro: false },
  { id: 'scope', glyph: '🔭', name: 'Stargazer', pro: false },
  { id: 'bulb', glyph: '💡', name: 'Bright idea', pro: false },
  { id: 'compass', glyph: '🧭', name: 'Compass', pro: false },
  { id: 'puzzle', glyph: '🧩', name: 'Puzzler', pro: false },
  { id: 'fox', glyph: '🦊', name: 'Fox', pro: true },
  { id: 'owl', glyph: '🦉', name: 'Owl', pro: true },
  { id: 'octo', glyph: '🐙', name: 'Octopus', pro: true },
  { id: 'dragon', glyph: '🐉', name: 'Dragon', pro: true },
  { id: 'rocket', glyph: '🚀', name: 'Rocket', pro: true },
  { id: 'planet', glyph: '🪐', name: 'Ringed planet', pro: true },
  { id: 'dna', glyph: '🧬', name: 'Helix', pro: true },
  { id: 'atom', glyph: '⚛️', name: 'Atom', pro: true },
  { id: 'crystal', glyph: '🔮', name: 'Crystal ball', pro: true },
  { id: 'mask', glyph: '🎭', name: 'Masks', pro: true },
  { id: 'crown', glyph: '👑', name: 'Crown', pro: true },
  { id: 'comet', glyph: '☄️', name: 'Comet', pro: true },
]
export const AVATAR_BY_ID = Object.fromEntries(AVATARS.map((a) => [a.id, a])) as Record<string, AvatarOpt>

export interface FrameOpt { id: string; name: string; pro: boolean }
export const FRAMES: FrameOpt[] = [
  { id: 'plain', name: 'Plain', pro: false },
  { id: 'ring', name: 'Accent ring', pro: true },
  { id: 'double', name: 'Double line', pro: true },
  { id: 'dashed', name: 'Dashed', pro: true },
  { id: 'square', name: 'Square', pro: true },
  { id: 'notch', name: 'Notched', pro: true },
  { id: 'gold', name: 'Gold', pro: true },
]
export const FRAME_BY_ID = Object.fromEntries(FRAMES.map((f) => [f.id, f])) as Record<string, FrameOpt>

export const TITLE_MAX = 24
export const DEFAULT_TITLE = 'Explorer'

export const money = (cents: number) => `$${(cents / 100).toFixed(2)}`

/* ---------- simulated card handling ---------- */

export type Brand = 'Visa' | 'Mastercard' | 'Amex' | 'Card'

export function brandOf(digits: string): Brand {
  if (/^4/.test(digits)) return 'Visa'
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard'
  if (/^3[47]/.test(digits)) return 'Amex'
  return 'Card'
}

export function luhn(digits: string): boolean {
  let sum = 0
  let alt = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48
    if (alt) { n *= 2; if (n > 9) n -= 9 }
    sum += n
    alt = !alt
  }
  return digits.length > 0 && sum % 10 === 0
}

/** Well-known payment-provider *test* numbers. */
export const TEST_CARDS = {
  visa: '4242424242424242',
  mastercard: '5555555555554444',
  amex: '378282246310005',
  decline: '4000000000000002',
} as const

const KNOWN_TEST = new Set<string>(Object.values(TEST_CARDS))

/**
 * Safety rail: this is a demo, so only test numbers and obviously-fake numbers are accepted.
 * A number that passes the Luhn check but isn't a known test card could be a real card — reject it.
 */
export function cardNumberError(digits: string): string | null {
  if (digits.length < 13 || digits.length > 19) return 'Enter a card number (13–19 digits).'
  if (KNOWN_TEST.has(digits)) return null
  if (luhn(digits)) return 'This is a demo — please don’t use a real card. Tap “Fill test card” or type any made-up number.'
  return null
}

export function expiryError(v: string): string | null {
  const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(v.trim())
  if (!m) return 'Use MM/YY.'
  const mm = Number(m[1])
  const yy = 2000 + Number(m[2])
  if (mm < 1 || mm > 12) return 'Month must be 01–12.'
  const now = new Date()
  if (yy < now.getFullYear() || (yy === now.getFullYear() && mm < now.getMonth() + 1)) return 'That card is expired.'
  return null
}

export function formatCardInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 19).replace(/(.{4})/g, '$1 ').trim()
}
