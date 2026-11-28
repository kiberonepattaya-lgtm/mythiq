import { FACTS, STATUS_LABEL } from '../data/facts'
import { PRO_FACTS } from '../data/proFacts'
import { TRIVIA } from '../data/trivia'
import { CATEGORIES } from '../data/categories'
import { ACHIEVEMENTS } from '../data/achievements'
import { PLANS, TRIAL_DAYS, SURGE, CRITTER_CAP, FREE_FAVORITES, FREE_DECK, PRO_DECK, money } from '../data/pro'
import type { Fact, TriviaItem } from '../data/types'

// MYTHIQ "knowledge engine": a small, fully offline intent matcher + answer book.
//
// It is NOT an AI model and it never calls the network. It normalises the text, scores keyword groups with
// typo tolerance (prefix + edit distance), uses the last few messages as context, and answers from the
// site's real data (plans, perks, facts, trivia). Only the Guide's free-text box uses it (the community chat is players only).
// Pro-locked fact bodies are never read here: Pro facts are answered with their hook (teaser) only.

export interface Link { to: string; label: string }

export interface Memory {
  quiz: { item: TriviaItem; opts: string[]; correct: number } | null
  seenFacts: Set<string>
  seenQuiz: Set<string>
  lastKind: 'fact' | 'quiz' | null
  lastTopic: string | null
  lastAt: number
  rest: string[]
  restLink?: Link
}
export const newMemory = (): Memory => ({ quiz: null, seenFacts: new Set(), seenQuiz: new Set(), lastKind: null, lastTopic: null, lastAt: 0, rest: [] })

export interface Options {
  /** earlier questions from the same person, oldest first (the current one is NOT included) */
  history?: string[]
  mem: Memory
}
export interface Reply {
  intent: string
  /** every line of the answer */
  lines: string[]
  link?: Link
  /** when set, the UI should go to this route right away (e.g. "play a game" -> /game) */
  nav?: string
  /** extra quick-action buttons shown under the answer */
  actions?: Link[]
}

/* ---------------------------------------------------------------- text helpers */

interface Tok { raw: string; stem: string; alts: string[] }

/** The plain stem plus spelling variants ("saved" -> sav / save), so inflected words meet their base word. */
function variants(w: string): string[] {
  const out = new Set<string>([w])
  if (w.length > 4 && w.endsWith('ies')) out.add(w.slice(0, -3) + 'y')
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) out.add(w.slice(0, -1))
  if (w.length > 5 && w.endsWith('ing')) { out.add(w.slice(0, -3)); out.add(w.slice(0, -3) + 'e') }
  if (w.length > 4 && w.endsWith('ed')) { out.add(w.slice(0, -2)); out.add(w.slice(0, -1)) }
  return [...out]
}
const mkTok = (raw: string): Tok => { const alts = variants(raw); return { raw, stem: alts[alts.length > 1 ? 1 : 0], alts } }

const CONTRACTIONS: [RegExp, string][] = [
  [/\bwhat'?s\b/g, 'what is'], [/\bwhere'?s\b/g, 'where is'], [/\bhow'?s\b/g, 'how is'], [/\bwho'?s\b/g, 'who is'], [/\bthat'?s\b/g, 'that is'],
  [/\bit'?s\b/g, 'it is'], [/\bi'?m\b/g, 'i am'], [/\bi'?ve\b/g, 'i have'], [/\bi'?ll\b/g, 'i will'], [/\byou'?re\b/g, 'you are'],
  [/\bdon'?t\b/g, 'do not'], [/\bdoesn'?t\b/g, 'does not'], [/\bdidn'?t\b/g, 'did not'], [/\bcan'?t\b/g, 'can not'], [/\bcannot\b/g, 'can not'],
  [/\bwon'?t\b/g, 'will not'], [/\bisn'?t\b/g, 'is not'], [/\bwanna\b/g, 'want to'], [/\blet'?s (play|go|fly|drive|race)\b/g, 'let us $1'], [/\bgonna\b/g, 'going to'], [/\bgotta\b/g, 'got to'],
  [/\bu\b/g, 'you'], [/\bur\b/g, 'your'], [/\br\b/g, 'are'], [/\bpls\b|\bplz\b|\bplease\b/g, ' '], [/\bthx\b|\btnx\b|\bthanx\b|\bty\b/g, 'thanks'],
  [/\bidk\b/g, 'i do not know'], [/\bwat\b/g, 'what'], [/\bprem\b/g, 'premium'], [/\bhw\b/g, 'how'],[/\bpremuim\b|\bprimium\b|\bpremim\b/g, 'premium'], [/\bauto-?renew\b/g, 'autorenew'], [/\bjump scare/g, 'jumpscare'],
  [/\bcheck ?out\b/g, 'checkout'], [/\bx([35])\b/g, 'x$1'],
]

function normalize(text: string): string {
  let t = text.toLowerCase().replace(/[‘’´`]/g, "'").normalize('NFD').replace(/[̀-ͯ]/g, '')
  for (const [re, to] of CONTRACTIONS) t = t.replace(re, to)
  return t.replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
}
const tokenize = (norm: string): Tok[] => (norm ? norm.split(' ').map(mkTok) : [])

/** Damerau-style edit distance (adjacent swaps count as one edit). */
function osa(a: string, b: string): number {
  const m = a.length, n = b.length
  if (Math.abs(m - n) > 2) return 3
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)])
  for (let j = 0; j <= n; j++) d[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[m][n]
}

/** Words that are never "fixed" by fuzzy matching (they are real words that merely look like keywords). */
const NOFUZZY = new Set('plane planes airplane airplanes flying driving racing hard card cart care cars game same plan play real read head heal hear that than then them they this what when with have here hers home hope hour just like line list live look made make many more most much must name need next nice only over page part pick plus rule safe save seen send show side some soon star stay stop sure take talk tell time turn used user very want warm week well went were will wish wood word work year your zero fact face fake fast file fill find fire fish food form free from full gift give goal good gold grab grow half hand hate help high hold hurt idea join keep kind king know lack last late lead left less life lift lost love luck mind miss mode moon move near news none note once open pass past path pray pull push race rank rate rest rich ride rise road rock role room rose rush seem sell sent ship shop sign sing skip slow soft song sort spot step swim tale team tell tent test tiny told tool tour tree true type unit upon vote wait wake walk wall wave wear weird wild wind wing wise wolf wore yard zone'.split(' '))

function sim(a: Tok, b: Tok, fuzzy: boolean): number {
  if (a.raw === b.raw) return 1
  if (a.alts.some((x) => x.length >= 3 && b.alts.includes(x))) return 0.95
  if (!fuzzy) return 0
  const al = a.raw.length, bl = b.raw.length
  if (al < 4 || bl < 4 || /\d/.test(a.raw)) return 0
  if (al >= 5 && al < bl && b.raw.startsWith(a.raw)) return 0.8
  if (a.raw[0] !== b.raw[0]) return 0
  const d = osa(a.raw, b.raw)
  if (d > (bl >= 8 ? 2 : 1)) return 0
  if (d === 1) {
    const sorted = (x: string) => [...x].sort().join('')
    const swap = al === bl && sorted(a.raw) === sorted(b.raw)
    // short words are easy to confuse (plane/plans): allow swaps, or a missing letter only from 5 letters up
    if (!swap && (al === bl ? Math.min(al, bl) < 7 : Math.min(al, bl) < 5)) return 0
  }
  return d === 1 ? 0.82 : 0.68
}

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]
const shuffled = <T,>(a: T[]): T[] => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]] } return r }

/* ---------------------------------------------------------------- the answer book */

interface Intent { id: string; kw: string[]; lines?: string[]; link?: Link }

const PLAN_LINE = PLANS.map((p) => `${p.name} ${money(p.price)}${p.id === 'yearly' ? ' (save 33%)' : p.id === 'lifetime' ? ' once' : ''}`).join(', ')
const CAT_COUNT = CATEGORIES.length
const LEVEL_LINE = [2, 3, 4, 5].map((l) => `Lv${l} at ${60 * (l - 1) ** 2} XP`).join(', ')
const L = {
  pro: { to: '/pro', label: 'Open Pro' },
  wallet: { to: '/wallet', label: 'Open Wallet' },
}

const INTENTS: Intent[] = [
  /* ---- Pro ---- */
  {
    id: 'pro.perks', link: L.pro,
    kw: ['what is pro^5', 'what is premium^5', 'what does pro^4', 'what does premium^5', 'pro give^4', 'premium give^4', 'what do you get^3', 'what you get^4', 'perks^4', 'perk^4', 'benefits^4', 'benefit^3', 'features^3', 'included^3', 'includes^3', 'worth it^4', 'is it worth^4', 'advantages^4', 'why pro^4', 'why premium^4', 'pro members^4', 'members get^4', 'pro^2', 'premium^2', 'pro plus^2'],
    lines: ['Pro (header crown) removes ads and adds Deep dives, the Vault, 3 facts a day, your own facts, Marathon/Expert/Boss trivia, Smart review, Stats and scenes.', 'Also Christmas mode, 16 palettes, avatars and frames, a streak freeze, a stronger Luck Surge and a double creature XP cap.', 'Open Pro to see it all or start the free trial.'],
  },
  {
    id: 'pro.get', link: L.pro,
    kw: ['get premium^4', 'get pro^4', 'buy^2.5', 'purchase^3', 'upgrade^3', 'subscribe^3', 'subscription^2.5', 'unlock^1.5', 'become pro^4', 'join pro^4', 'go pro^4', 'activate^3', 'how to get^1.5', 'get^1.2', 'crown^2', 'premium^2', 'pro^2', 'want pro^4', 'want premium^4', 'sign up for pro^3', 'checkout^3', 'pay for pro^4', 'pay for premium^4', 'how do i get^1'],
    lines: [`Open Pro (header crown, “Go Pro”) and pick a plan, or start the free ${TRIAL_DAYS}-day trial, no card needed.`, 'Plans are paid from your play-money wallet, so add a test card first. Nothing real is charged.'],
  },
  {
    id: 'pro.price', link: L.pro,
    kw: ['price^3', 'prices^3', 'pricing^3', 'cost^3', 'costs^3', 'how much^2', 'how much is^3', 'cheap^2', 'expensive^2', 'afford^2', 'dollar^2', 'weekly^2', 'monthly^2', 'yearly^2', 'annual^2', 'lifetime^2', 'per month^3', 'per year^3', 'per week^3', 'plans^2.5', 'plan^2.5', 'fee^2', 'is pro free^6', 'is premium free^6', 'free pro^3', 'pro for free^5', 'pro^1', 'premium^1', 'month^1', 'year^1', 'week^1'],
    lines: [`Pro plans (play-money): ${PLAN_LINE}.`, `There is also a free ${TRIAL_DAYS}-day trial. Nothing real is charged: it is a simulated wallet.`, 'See them on Pro (header crown).'],
  },
  {
    id: 'pro.trial', link: L.pro,
    kw: ['trial^5', 'free trial^6', 'try pro^4', 'try premium^4', 'test pro^3', 'try out^2', 'free week^4', '7 day^4', 'seven day^4', 'free days^4'],
    lines: [`Each account gets one free ${TRIAL_DAYS}-day Pro trial with every Pro feature, no card needed.`, 'Start it on the Pro page (header crown). When it ends, pick a plan to keep Pro.'],
  },
  {
    id: 'pro.cancel', link: L.wallet,
    kw: ['cancel^5', 'unsubscribe^5', 'stop paying^5', 'autorenew^5', 'renew^3', 'renewal^3', 'refund^4', 'end pro^4', 'turn off pro^4', 'stop pro^4', 'expire^3', 'expires^3', 'end date^2', 'lose pro^3'],
    lines: ['Paid plans renew from your wallet. Turn off auto-renew on the Wallet page and Pro just ends on its end date.', 'Lifetime never expires. It is all play-money, so there is nothing real to refund.'],
  },
  {
    id: 'pro.free', link: { to: '/library', label: 'Open Library' },
    kw: ['what is free^5', 'free version^4', 'free plan^4', 'without pro^4', 'what can i do for free^6', 'free features^4', 'free stuff^3', 'without paying^4', 'do i need pro^5', 'do i need to pay^5', 'not pro^3', 'free account^3', 'free users^3', 'free^1.5'],
    lines: [`Free: ${FACTS.length} facts in ${CAT_COUNT} topics with sources, Trivia (Classic/Timed/Blitz), Real or Fake, Mystery Lab, the Daily Challenge, ${FREE_FAVORITES} saved facts and Halloween mode.`, 'Pro adds Deep dives, the Vault, advanced trivia, scenes and more.'],
  },
  {
    id: 'pro.ads', link: L.pro,
    kw: ['ads^4', 'ad^2', 'advert^4', 'advertisement^4', 'popup^4', 'popups^4', 'remove ads^6', 'ad free^5', 'no ads^6', 'banner^3', 'sponsored^3', 'annoying popup^5'],
    lines: ['Pro removes ads and the “go Pro” popups completely.', 'Open Pro (header crown) to unlock it, or start the free trial.'],
  },
  /* ---- wallet ---- */
  {
    id: 'wallet.card', link: L.wallet,
    kw: ['card^3', 'add card^5', 'test card^5', 'credit card^4', 'debit card^4', '4242^5', 'payment method^4', 'visa^3', 'mastercard^3', 'amex^3', 'cvv^3', 'expiry^3', 'card number^4', 'link card^4', 'quick fill^4', 'fill card^4', 'declined^3', 'decline^3'],
    lines: ['Open Wallet (tap the balance in the top bar), add a card and use the quick-fill test card, e.g. 4242 4242 4242 4242.', 'It is a simulation: never type a real card number, real-looking ones are rejected.'],
  },
  {
    id: 'wallet.add', link: L.wallet,
    kw: ['add money^5', 'add funds^5', 'top up^5', 'topup^5', 'deposit^4', 'load money^4', 'more money^3', 'money^3', 'funds^3', 'withdraw^4', 'withdrawal^4', 'cash out^4', 'limit^2', 'maximum^2', 'minimum^2', 'how to pay^3', 'payment^2', 'pay^2', 'wallet^3.5', 'earn money^3', 'free money^3', 'coins^2', 'credits^2'],
    lines: ['The Wallet (balance in the top bar) holds play-money. Add a test card, then top up $1 up to $5,000 at a time (it holds up to $10,000).', 'You can withdraw back to the card, and gifts from other players add to it. Nothing is real.'],
  },
  {
    id: 'wallet.about', link: L.wallet,
    kw: ['real money^5', 'is it real^4', 'is this real^3', 'scam^4', 'legit^4', 'charged^3', 'charge^3', 'real card^5', 'steal^3', 'secure^2', 'safe^2', 'simulated^4', 'simulation^3', 'fake money^4', 'play money^6', 'virtual^3', 'real life money^5', 'actually pay^4'],
    lines: ['No real money anywhere: the wallet, cards and plans are a simulation with play-money.', 'Never type a real card number. Everything stays in this browser.'],
  },
  {
    id: 'wallet.balance', link: L.wallet,
    kw: ['balance^4', 'my balance^5', 'how much money^4', 'how much do i have^5', 'transactions^3', 'transaction^3', 'spent^2', 'history^2', 'activity^1.5'],
    lines: ['Your play-money balance is in the top bar (wallet icon). The Wallet page, and your Cabinet, show it with your recent activity.'],
  },
  /* ---- progress ---- */
  {
    id: 'xp.levels', link: { to: '/cabinet', label: 'Open your Cabinet' },
    kw: ['xp^4', 'level^3', 'levels^3', 'level up^5', 'experience^3', 'points^2', 'lv^2', 'rank^2', 'progress^1.5', 'how to get xp^5', 'earn xp^5', 'get xp^4', 'gain xp^4', 'farm xp^4', 'leveling^3', 'levelling^3', 'exp^3', 'how much xp^4'],
    lines: ['XP comes from reading new facts (+5 each), Real or Fake (+4 right), the Daily, trivia, mysteries, achievements (+15) and popping creatures (+1).', `Level = floor(sqrt(XP/60)) + 1, so ${LEVEL_LINE}. Your level is in the top bar.`],
  },
  {
    id: 'streak', link: { to: '/daily', label: 'Open Daily' },
    kw: ['streak^5', 'freeze^5', 'streak freeze^6', 'lose streak^5', 'keep streak^5', 'missed day^4', 'miss a day^5', 'consecutive^3', 'in a row^4', 'break streak^5'],
    lines: ['Your streak grows each day you finish the Daily Challenge. Skip a whole day and it resets.', 'Pro has a streak freeze: one missed day a week will not break it.'],
  },
  {
    id: 'daily', link: { to: '/daily', label: 'Open Daily' },
    kw: ['daily^4', 'daily challenge^6', 'today^2', 'every day^2', 'fact of the day^6', 'facts of the day^6', 'daily fact^5', 'archive^3', 'practice^2', 'practice mode^4', 'three facts^4', '3 facts a day^5'],
    lines: ['The Daily Challenge is 5 questions (trivia + Real or Fake), the same for everyone and new every day.', 'Rewards: 10 XP + 8 per right answer, +20 for a perfect score. Practice mode lets you train freely.', 'Pro shows 3 facts of the day and a 7-day archive.'],
  },
  {
    id: 'achievements', link: { to: '/profile', label: 'Open Profile' },
    kw: ['achievement^5', 'achievements^5', 'badge^3', 'badges^3', 'trophy^4', 'trophies^4', 'medal^3', 'first spark^5', 'night owl^5'],
    lines: [`There are ${ACHIEVEMENTS.length} achievements, each worth +15 XP, e.g. First Spark, Detective, Hot Streak and Night Owl.`, 'See them on your Profile or in your Cabinet (header, “Cabinet · Lv”).'],
  },
  /* ---- games & facts ---- */
  {
    id: 'trivia', link: { to: '/trivia', label: 'Play Trivia' },
    kw: ['trivia^3', 'trivia arena^6', 'arena^3', 'blitz^4', 'marathon^4', 'expert^3', 'boss^3', 'boss round^5', 'timed^3', 'classic^2', 'modes^2', 'difficulty^2', 'questions^1.2', 'quiz^2.2'],
    lines: ['Trivia Arena modes: Classic (10 questions, no clock), Timed (15 s each) and Blitz (60 s total).', 'Pro adds Marathon (25 questions), Expert (hard, 10 s) and a Boss round (15 questions, 12 s).', 'Pick a topic and difficulty, then press Start.'],
  },
  {
    id: 'realfake', link: { to: '/real-or-fake', label: 'Play Real or Fake' },
    kw: ['real or fake^6', 'fake^2.5', 'fakes^2.5', 'real^1.5', 'statement^2', 'true or false^5', 'spot the fake^5'],
    lines: ['Real or Fake shows a surprising statement: decide if it is real or fake.', 'You get the explanation and source after each answer: +4 XP when right, +1 when wrong.'],
  },
  {
    id: 'mystery', link: { to: '/mystery', label: 'Open Mystery Lab' },
    kw: ['mystery^4', 'mysteries^4', 'mystery lab^6', 'lab^3', 'clue^3', 'clues^3', 'case^2', 'detective^3', 'solve^3', 'solved^2', 'whodunit^3', 'puzzle^2'],
    lines: ['Mystery Lab: read the clues and work out what the mystery is. Fewer clues used means more XP.', 'Solved cases are saved to your progress.'],
  },
  {
    id: 'library', link: { to: '/library', label: 'Open Library' },
    kw: ['library^4', 'discover^4', 'browse^3', 'categories^3', 'category^3', 'topics^2', 'topic^1.5', 'filter^3', 'explore^2', 'all facts^3', 'read facts^3', 'where are the facts^5', 'find facts^3'],
    lines: [`Discover shows random facts; the Library lets you browse all ${FACTS.length} and filter by topic (${CAT_COUNT} topics).`, 'Open a fact for the full story. Press / to search.'],
  },
  {
    id: 'vault', link: { to: '/vault', label: 'Open the Vault' },
    kw: ['vault^5', 'rare facts^5', 'exclusive^3', 'secret facts^5', 'pro facts^5', 'premium facts^5', 'locked^3', 'locked facts^5', 'deep dive^4', 'deep dives^4', 'deep^2', 'full story^3', 'teaser^3'],
    lines: [`The Vault (Pro) holds ${PRO_FACTS.length} rare facts that are not in the free library.`, 'Everyone can browse titles and teasers; full stories and Deep dives need Pro.'],
  },
  {
    id: 'labels', link: { to: '/library', label: 'Open Library' },
    kw: ['source^3', 'sources^3', 'label^3', 'labels^3', 'confidence^3', 'established^4', 'leading theory^5', 'still debated^5', 'myth busted^5', 'reliable^3', 'trust^2', 'accurate^3', 'accuracy^2', 'evidence^2', 'how do you know^4', 'is it true^2', 'verified^2', 'checked^2'],
    lines: ['Every fact shows its source and a confidence label: Established, Leading theory, Still debated or Myth busted.', 'So you can tell solid science from theory and from myth.'],
  },
  {
    id: 'flashcards', link: { to: '/flashcards', label: 'Open Flashcards' },
    kw: ['flashcard^5', 'flashcards^5', 'cards^1.5', 'study^3', 'save^3', 'saved^3', 'favorite^4', 'favorites^4', 'favourite^4', 'favourites^4', 'heart^3', 'bookmark^4', 'collection^3', 'collections^3', 'spaced repetition^6', 'smart review^5', 'memorize^4', 'revise^3', 'deck^3'],
    lines: [`Tap the heart on a fact to save it (free: ${FREE_FAVORITES} saves, Pro: unlimited). Flashcards turn saved facts into a study deck.`, `Free rounds use up to ${FREE_DECK} cards, Pro up to ${PRO_DECK} plus Smart review.`],
  },
  {
    id: 'myfacts', link: { to: '/my-facts', label: 'Open My facts' },
    kw: ['my facts^5', 'own facts^4', 'create fact^4', 'write fact^4', 'add fact^4', 'custom fact^4', 'make my own fact^6', 'own fact^4'],
    lines: ['My facts (Pro) lets you write, edit and keep your own facts, and export them as Markdown or JSON.'],
  },
  {
    id: 'stats', link: { to: '/stats', label: 'Open Stats' },
    kw: ['stats^5', 'statistics^5', 'charts^4', 'chart^4', 'accuracy^3', 'milestone^4', 'milestones^4', 'export^5', 'download^3', 'json^4', 'markdown^4', 'graph^3'],
    lines: ['Stats (Pro) shows charts, accuracy per game, topic coverage and milestones, and you can export your progress.'],
  },
  /* ---- look, settings, fun ---- */
  {
    id: 'themes', link: undefined,
    kw: ['theme^3', 'themes^3', 'scene^3', 'scenes^3', 'color^2', 'colour^2', 'colors^2', 'accent^3', 'dark mode^5', 'light mode^5', 'dark^2', 'cosmos^4', 'deep sea^4', 'forest^3', 'arcade^3', 'ocean^2', 'palette^3', 'palettes^3', 'appearance^3', 'background^2', 'layout^3', 'customise^3', 'customize^3', 'hex^3', 'look^1'],
    lines: ['Open Settings (header gear): Look has dark/light, accent colors and Scenes; Seasonal has Halloween and Christmas.', 'Free: dark/light, accents and Halloween. Pro: Scenes (Cosmos, Deep Sea, Arcade, Forest), Christmas and 16 palettes.'],
  },
  {
    id: 'halloween', link: undefined,
    kw: ['halloween^5', 'spooky^3', 'haunted^2', 'pumpkin^2', 'bats^1.5', 'october^2', 'scary^2', 'crypt^3', 'creepy^1.5', 'spiders^2'],
    lines: ['Halloween mode is free: Settings (header gear) > Seasonal. Gothic purple, fog, bats, plus haunted history and creepy science facts.', 'Jumpscares are off by default and have their own setting.'],
  },
  {
    id: 'christmas', link: undefined,
    kw: ['christmas^5', 'xmas^5', 'snow^3', 'santa^3', 'holiday^3', 'holidays^3', 'jingle^3', 'winter^2', 'december^2'],
    lines: ['Christmas mode is a Pro theme: Settings (header gear) > Seasonal. Red and green, snow, lights, jingly music and holiday facts.', 'It also opens Gifts in Community.'],
  },
  {
    id: 'scares', link: undefined,
    kw: ['jumpscare^6', 'jumpscares^6', 'scare^3', 'scares^3', 'scary^2', 'loud^2', 'flash^2', 'extreme^3', 'mild^3', 'strong^1.5', 'frightening^3', 'turn off scares^6', 'scares off^5'],
    lines: ['Halloween jumpscares are off by default. Settings (header gear) > Seasonal > Jumpscares: Off, Mild, Strong or Extreme (Extreme asks you to confirm).', 'They only appear on their own while Halloween mode is on, and you can preview one.'],
  },
  {
    id: 'settings', link: undefined,
    kw: ['settings^5', 'setting^4', 'gear^4', 'preferences^4', 'config^3', 'configure^3', 'where are settings^6', 'control panel^3', 'reset theme^4', 'reset^2'],
    lines: ['The gear in the header opens Settings with four tabs: Look, Seasonal, Sound and Effects.', 'Reset theme is at the bottom. Your settings are saved on this device.'],
  },
  {
    id: 'focus', link: undefined,
    kw: ['focus^5', 'focus mode^7', 'distraction^4', 'distractions^4', 'calm^3', 'quiet mode^4', 'minimal^3', 'simple mode^4', 'hide effects^5', 'turn off effects^5', 'no effects^4', 'reduce motion^5', 'motion^3', 'animations^3', 'animation^3', 'too busy^3', 'concentrate^4', 'reading mode^4', 'study mode^4', 'effects^2.5', 'laggy^3', 'lag^3', 'performance^3'],
    lines: ['Focus mode (the Focus switch in the header, or Settings > Effects) gives a plain background with no effects, no creatures and no sound.', 'Your settings come back when you switch it off.'],
  },
  {
    id: 'creatures', link: undefined,
    kw: ['creature^5', 'creatures^5', 'critter^4', 'critters^4', 'clickable^3', 'click them^3', 'pop^3', 'ghost^2', 'fish^2', 'butterfly^3', 'butterflies^3', 'roaming^3', 'floating^2', 'things on screen^4', 'xp cap^5', 'xp limit^5', 'maxed^4', 'daily cap^5'],
    lines: [`Creatures roam the page. Click one to pop it for +1 XP, up to ${CRITTER_CAP.free} XP a day (Pro: ${CRITTER_CAP.pro}).`, 'You can turn them off in Settings > Effects, or with Focus mode.'],
  },
  {
    id: 'luck', link: undefined,
    kw: ['luck^5', 'lucky^4', 'clover^6', 'surge^6', 'luck surge^8', 'shamrock^5', 'four leaf^6', 'x3^3', 'x5^3', 'bonus xp^3', 'multiplier^4', 'double xp^4', 'triple^3'],
    lines: [`Catch the lucky clover that drifts by to start a Luck Surge: for ${SURGE.free.ms / 1000} s every creature you pop is worth ×${SURGE.free.mult} XP.`, `Pro: ${SURGE.pro.ms / 1000} s at ×${SURGE.pro.mult}, and the clover shows up more often. Surge XP still counts toward the daily creature cap.`],
  },
  {
    id: 'sound', link: undefined,
    kw: ['music^4', 'sound^4', 'sounds^4', 'volume^4', 'mute^4', 'audio^3', 'loud^1.5', 'quiet^2', 'song^3', 'songs^3', 'track^3', 'playlist^4', 'sfx^4', 'noise^2', 'no sound^5', 'cant hear^5', 'can not hear^5', 'next track^5', 'visualizer^3', 'equalizer^3'],
    lines: ['The music-note icon in the header toggles background music. Settings > Sound has sound effects, volume and the playlist player (Previous / Play / Next).', 'Browsers only play sound after you click something, and Focus mode mutes everything.'],
  },
  {
    id: 'search', link: undefined,
    kw: ['search^5', 'find^2', 'look up^3', 'lookup^3', 'shortcut^4', 'shortcuts^4', 'keyboard^4', 'hotkey^4', 'ctrl k^6', 'ctrl^3', 'slash^3', 'quick search^6', 'magnifier^4', 'find a fact^5', 'search for^4'],
    lines: ['Press / or Ctrl+K anywhere, or tap the magnifier in the top bar, to search every fact.'],
  },
  {
    id: 'cabinet', link: { to: '/cabinet', label: 'Open your Cabinet' },
    kw: ['cabinet^6', 'my cabinet^7', 'my stuff^4', 'personal page^5', 'my page^3', 'dashboard^4', 'avatar^4', 'avatars^4', 'frame^3', 'frames^3', 'profile picture^5', 'profile title^5', 'custom title^4', 'pfp^4'],
    lines: ['Your Cabinet (route /cabinet, header “Cabinet · Lv”) is your personal dashboard: progress, streak, achievements, saved facts, wallet, subscription and settings.', 'Pro avatars, frames and your custom title are chosen under Settings & account there.'],
  },
  {
    id: 'profile', link: { to: '/profile', label: 'Open Profile' },
    kw: ['profile^4', 'my profile^5', 'my progress^5', 'recent^1.5'],
    lines: ['Profile and your Cabinet show your level, XP, achievements, saved facts and collections.'],
  },
  /* ---- community ---- */
  {
    id: 'community', link: { to: '/community', label: 'Open Community' },
    kw: ['community^5', 'chat^4', 'chat room^5', 'room^2', 'rooms^2', 'message^2', 'friends^2', 'friend^2', 'players^2', 'multiplayer^3', 'forum^3', 'report^3', 'block^3', 'blocked^3', 'safe chat^4', 'personal info^3', 'moderation^3'],
    lines: ['Community (speech-bubble icon in the header) has Chat, Reviews and Gifts. You need to log in to post.', 'Chat rooms: General, Trivia talk, Halloween, Christmas. Only real players talk there: invite a friend to chat, no one is faked. Never share personal info, links or phone numbers (they are blocked); use Report or Block on any message.', 'Without an online server the chat connects players using this same browser; with one configured it connects players across devices.'],
  },
  {
    id: 'reviews', link: { to: '/community', label: 'Open Community' },
    kw: ['review^4', 'reviews^4', 'rate^3', 'rating^3', 'ratings^3', 'stars^3', 'star^2', 'feedback^3'],
    lines: ['Reviews are in Community: give 1 to 5 stars to the site, each game mode and each theme. Open any fact and scroll down to rate that fact.'],
  },
  {
    id: 'gifts', link: { to: '/community', label: 'Open Community' },
    kw: ['gift^4', 'gifts^4', 'present^2.5', 'presents^3', 'send money^4', 'give money^4', 'send gift^6', 'gift a friend^6', 'holiday gift^5', 'receive gift^4', 'open present^5'],
    lines: ['Gifts need Christmas mode (Pro). Then Community > Gifts lets you send $1 to $100 of play-money, with a note, to another real player.', 'Presents sent to you wait there to be opened.'],
  },
  {
    id: 'login', link: { to: '/login', label: 'Open Log in' },
    kw: ['login^5', 'log in^5', 'sign in^5', 'signin^5', 'sign up^4', 'signup^5', 'register^5', 'account^4', 'accounts^4', 'username^4', 'password^5', 'guest^4', 'logout^4', 'log out^4', 'create account^6', 'forgot password^6'],
    lines: ['Open Log in, then Sign Up with a username and a password of 6+ characters, or just continue as a guest.', 'Guest progress carries into your account when you sign up. Accounts live in this browser.'],
  },
  /* ---- meta ---- */
  {
    id: 'about', link: { to: '/', label: 'Go to Home' },
    kw: ['what is mythiq^6', 'mythiq^3', 'about^1.5', 'this site^3', 'this website^3', 'what is this^4', 'website^2', 'site^1.5'],
    lines: ['MYTHIQ is a library of true, surprising facts (each with a source) plus games to test yourself: Trivia, Real or Fake, Mystery Lab and a Daily Challenge.'],
  },
  {
    id: 'start', link: { to: '/discover', label: 'Open Discover' },
    kw: ['start^3', 'begin^3', 'new here^5', 'first time^5', 'where do i start^6', 'getting started^6', 'tutorial^4', 'tour^4', 'guide^2', 'how does this work^5', 'how to use^4', 'how do i use^5', 'beginner^4', 'newbie^4', 'what should i do first^6'],
    lines: ['Start with Discover or the Library and read a few facts, save the ones you like, then test yourself in Trivia, Real or Fake or the Daily.', 'You earn XP, level up and unlock achievements as you go.'],
  },
  {
    id: 'trouble', link: undefined,
    kw: ['broken^3', 'bug^3', 'error^3', 'not working^4', 'does not work^4', 'crash^3', 'stuck^2', 'glitch^3', 'problem^2', 'issue^2'],
    lines: ['Sorry about that. Try refreshing the page; your progress is saved on this device. If a chat message looks wrong, use Report.'],
  },
  {
    id: 'offline', link: undefined,
    kw: ['internet^3', 'offline^4', 'wifi^3', 'install^3', 'app^1.5'],
    lines: ['MYTHIQ is a single standalone page that runs in your browser, and your progress is saved on this device.'],
  },
]

/* small-talk intents (greetings, thanks, ...) */
const SPECIAL: Intent[] = [
  { id: 'greet', kw: ['hi^3', 'hello^3', 'hey^3', 'hiya^3', 'howdy^3', 'hola^3', 'yo^2', 'sup^2', 'greetings^3', 'good morning^3', 'good evening^3', 'good afternoon^3'] },
  { id: 'thanks', kw: ['thanks^4', 'thank you^4', 'thank^3', 'cheers^2', 'appreciate^3', 'great answer^3', 'helpful^2'] },
  { id: 'bye', kw: ['bye^4', 'goodbye^4', 'cya^4', 'see you^3', 'see ya^3', 'later^2', 'gtg^4', 'goodnight^4', 'good night^4'] },
  { id: 'how', kw: ['how are you^5', 'how do you do^4', 'how is it going^4', 'what is up^3', 'how you doing^4', 'how is your day^4'] },
  { id: 'who', kw: ['who are you^5', 'are you real^5', 'are you human^5', 'are you a bot^5', 'are you ai^5', 'are you a robot^5', 'are you a person^5', 'real person^4', 'what are you^4', 'your name^3', 'who made you^4', 'who built you^4', 'chatgpt^3', 'bot^2', 'robot^2', 'human^2', 'ai^1.5', 'scripted^3'] },
  { id: 'help', kw: ['what can you do^5', 'help^2', 'help me^3', 'commands^3', 'what do you know^4', 'what can i ask^5', 'how do you work^3', 'assist^2', 'menu^1.5'] },
  { id: 'compliment', kw: ['you are great^4', 'you are cool^4', 'you are awesome^4', 'you are smart^4', 'love you^3', 'good bot^4', 'good job^3', 'nice bot^4', 'you rock^4', 'you are the best^4', 'you are funny^3'] },
  { id: 'rude', kw: ['stupid^3', 'dumb^3', 'idiot^3', 'useless^3', 'hate you^4', 'shut up^4', 'you suck^4', 'sucks^3'] },
  { id: 'joke', kw: ['joke^4', 'make me laugh^4', 'riddle^3', 'tell me a joke^5', 'pun^3'] },
  { id: 'bored', kw: ['bored^4', 'boring^2', 'nothing to do^4', 'what should i do^3', 'what to do^2', 'suggest^2', 'recommend^3', 'recommendation^3'] },
  { id: 'ack', kw: ['ok^2', 'okay^2', 'lol^2', 'haha^2', 'cool^1.5', 'nice^1.5', 'wow^2', 'omg^1.5', 'hmm^1'] },
  { id: 'fact', kw: ['did you know^5', 'tell me about^2.2', 'tell me a fact^5', 'fact^2.5', 'facts^2.5', 'random fact^5', 'interesting^2', 'fun fact^5', 'something cool^3', 'surprise me^4', 'tell me something^4', 'what do you know about^3', 'know anything about^3', 'information about^2.5', 'info about^2.5', 'curious^2', 'learn something^4', 'teach me^4', 'weird^1.5'] },
  { id: 'quiz', kw: ['quiz me^6', 'quiz^2.2', 'test me^6', 'ask me a question^6', 'ask me^3', 'question^1', 'trivia question^5', 'give me a question^6', 'challenge me^5', 'question me^5', 'one question^4', 'test my knowledge^6', 'another question^3'] },
  { id: 'again', kw: ['another^3', 'again^2', 'next^1.5', 'one more^3', 'more facts^3', 'another one^4', 'give me another^5'] },
  { id: 'more', kw: ['tell me more^4', 'more info^3', 'more details^3', 'elaborate^3', 'explain^1.5', 'details^1.5', 'go on^3', 'continue^1.5'] },
]

/* ---------------------------------------------------------------- compile + score */

interface CKw { toks: Tok[]; w: number }
interface Compiled { id: string; topic: string; kw: CKw[]; lines?: string[]; link?: Link; special: boolean }

const parseKw = (s: string): CKw => {
  const [t, w] = s.split('^')
  return { toks: tokenize(normalize(t)), w: w ? Number(w) : 1 }
}
const compile = (i: Intent, special: boolean): Compiled => ({ id: i.id, topic: special ? 'social' : i.id.split('.')[0], kw: i.kw.map(parseKw), lines: i.lines, link: i.link, special })
const BOOK: Compiled[] = [...INTENTS.map((i) => compile(i, false)), ...SPECIAL.map((i) => compile(i, true))]
const VOCAB = new Set<string>()
for (const c of BOOK) for (const k of c.kw) for (const t of k.toks) VOCAB.add(t.raw)

interface Ranked { id: string; score: number; own: number }

function scoreOf(c: Compiled, toks: Tok[]): number {
  let s = 0
  for (const k of c.kw) {
    let m = 1
    for (const kt of k.toks) {
      let best = 0
      for (const t of toks) {
        const fuzzy = !VOCAB.has(t.raw) && !NOFUZZY.has(t.raw)
        const v = sim(t, kt, fuzzy)
        if (v > best) best = v
      }
      if (best < 0.6) { m = 0; break }
      m = Math.min(m, best)
    }
    if (m > 0) s += k.w * m * (k.toks.length > 1 ? 1.15 : 1)
  }
  return s
}

const FOLLOW = /^(and|also|what about|how about|then|so|but|or|why|how much|how many|where|when)\b|\b(it|that|this|those|there|them|one)\b/
const CTX_W = [1, 0.6, 0.35]

interface Ctx { topic: string; w: number }

function rank(norm: string, ctx: Ctx[], factBoost = 0): Ranked[] {
  const toks = tokenize(norm)
  const follow = toks.length <= 4 || FOLLOW.test(norm)
  const out: Ranked[] = []
  for (const c of BOOK) {
    const own = scoreOf(c, toks)
    let s = own
    if (own > 0 && !c.special) {
      for (const x of ctx) if (x.topic === c.topic) s += x.w * (follow ? 3 : 1.8)
    }
    if (c.id === 'fact') s += factBoost
    if (s > 0) out.push({ id: c.id, score: s, own })
  }
  return out.sort((a, b) => b.score - a.score)
}

const MIN = 2
const BY_ID = new Map(BOOK.map((c) => [c.id, c]))

function ctxFrom(history: string[]): { ctx: Ctx[]; lastId: string | null } {
  const ctx: Ctx[] = []
  let lastId: string | null = null
  const recent = history.slice(-3).reverse()
  recent.forEach((h, i) => {
    const r = rank(normalize(h), [])[0]
    if (!r || r.score < 3) return
    const c = BY_ID.get(r.id)
    if (!c) return
    if (i === 0 || !lastId) lastId = r.id
    if (!c.special) ctx.push({ topic: c.topic, w: CTX_W[i] })
    else if (c.id === 'fact' || c.id === 'quiz') ctx.push({ topic: c.id, w: CTX_W[i] })
  })
  return { ctx, lastId }
}

/* ---------------------------------------------------------------- fact search */

const STOP = new Set('a an the of is are was were do does did i me my you your we it in on at to for and or but so if with about what which who whom how why when where can could would should will tell know fact facts please more some any something anything there this that these those be been am have has had give show want like really just very much many true interesting cool fun random another one learn teach explain say talk curious info information thing things stuff yes no not its im ok okay hey hi hello yo did didnt dont'.split(' '))

interface FEntry { f: Fact; pro: boolean; title: Set<string>; hook: Set<string>; meta: Set<string>; body: Set<string> }
let FIDX: { entries: FEntry[]; df: Map<string, number> } | null = null

const stems = (text: string): string[] => tokenize(normalize(text)).filter((t) => t.raw.length > 2 && !STOP.has(t.raw)).flatMap((t) => t.alts)

function factIndex() {
  if (FIDX) return FIDX
  const df = new Map<string, number>()
  const entries: FEntry[] = [...FACTS.map((f) => [f, false] as const), ...PRO_FACTS.map((f) => [f, true] as const)].map(([f, pro]) => {
    const cat = CATEGORIES.find((c) => c.id === f.cat)
    const e: FEntry = {
      f, pro,
      title: new Set(stems(f.title)), hook: new Set(stems(f.hook)),
      meta: new Set(stems(`${cat?.name ?? ''} ${f.cat} ${(f.tags ?? []).join(' ').replace(/-/g, ' ')}`)),
      // Pro bodies are never indexed: Pro facts are found by title / hook / topic only.
      body: new Set(pro ? [] : stems(f.body)),
    }
    for (const s of new Set([...e.title, ...e.hook, ...e.meta, ...e.body])) df.set(s, (df.get(s) ?? 0) + 1)
    return e
  })
  FIDX = { entries, df }
  return FIDX
}

interface FactHit { f: Fact; pro: boolean; score: number; strong: boolean }

function searchFacts(norm: string, loose: boolean): FactHit[] {
  const { entries, df } = factIndex()
  const q = tokenize(norm).filter((t) => t.raw.length > 2 && !STOP.has(t.raw) && !VOCAB_ONLY_SITE.has(t.raw))
  if (!q.length) return []
  const N = entries.length
  const idf = (s: string) => Math.log((N + 1) / ((df.get(s) ?? 0) + 0.5))
  const resolved: string[] = []
  for (const t of q) {
    const known = t.alts.find((x) => df.has(x))
    if (known) { resolved.push(known); continue }
    if (t.raw.length < 5 || /\d/.test(t.raw)) continue
    let best: string | null = null, bd = 3
    for (const k of df.keys()) {
      if (k[0] !== t.stem[0] || Math.abs(k.length - t.stem.length) > 1) continue
      const d = osa(t.stem, k)
      if (d < bd && d <= (t.raw.length >= 9 ? 2 : 1)) { bd = d; best = k }
    }
    if (best) resolved.push(best)
  }
  if (!resolved.length || resolved.length / q.length < (loose ? 0.5 : 0.67)) return []
  const hits: FactHit[] = []
  for (const e of entries) {
    let strongPart = 0, total = 0, matched = 0
    for (const s of resolved) {
      const w = idf(s)
      const a = e.title.has(s) ? 1 : e.hook.has(s) ? 0.75 : e.meta.has(s) ? 0.6 : 0
      const b = e.body.has(s) ? 0.3 : 0
      if (a || b) matched++
      strongPart += w * a
      total += w * Math.max(a, b)
    }
    if (matched / resolved.length < 0.5) continue
    hits.push({ f: e.f, pro: e.pro, score: total, strong: strongPart >= 2.2 })
  }
  hits.sort((x, y) => y.score - x.score)
  const top = hits[0]
  if (!top || top.score < (loose ? 1.2 : 2.2)) return []
  return hits.filter((h) => h.score >= top.score * 0.8).slice(0, 5)
}
/** Words that name site features (so "vault" or "wallet" never searches the fact base on their own). */
const VOCAB_ONLY_SITE = new Set(['vault', 'wallet', 'premium', 'trivia', 'daily', 'quiz', 'mystery', 'library', 'discover', 'cabinet', 'settings', 'theme', 'themes', 'streak', 'level', 'levels', 'achievement', 'achievements', 'pro', 'mythiq', 'xp', 'focus', 'music', 'sound', 'search', 'login', 'gift', 'gifts', 'community'])

function factLines(h: FactHit): { lines: string[]; link: Link } {
  const label = STATUS_LABEL[h.f.status]
  if (h.pro) {
    return {
      lines: [`${h.f.title}: ${h.f.hook}`, `${label}. This is a Vault fact: the full story is in Pro.`],
      link: { to: '/vault', label: 'Open the Vault' },
    }
  }
  return {
    lines: [`${h.f.title}: ${h.f.hook}`, `${label} · Source: ${h.f.source}`],
    link: { to: `/fact/${h.f.id}`, label: 'Open this fact' },
  }
}

/* ---------------------------------------------------------------- games: "play", "fly", "f1" ... -> /game */

export const GAME_ACTIONS: Link[] = [
  { to: '/trivia', label: 'Trivia' },
  { to: '/real-or-fake', label: 'Real or Fake' },
  { to: '/mystery', label: 'Mystery Lab' },
  { to: '/daily', label: 'Daily' },
]
/** Words that point at the Fly & Drive game (typos allowed for 5+ letters). */
const GAME_WORDS = ['game', 'games', 'gaming', 'play', 'playing', 'fly', 'flying', 'drive', 'driving', 'plane', 'planes', 'airplane', 'aeroplane', 'jet', 'pilot', 'f1', 'formula', 'racing', 'race', 'racer', 'car', 'cars'].map(mkTok)
/** Clear "I want to play" signals: these win even in longer sentences. */
const PLAY_CUE = /\b(play|playing|game|games|gaming|let us (go )?(fly|drive|race)|(want to|i will|lets) (fly|drive|race|go racing))\b|^(open|start|launch|take me to|go to|show me) /
/** A specific game is named: its own intent (with a button) answers instead. */
const OTHER_GAME = /\b(trivia|quiz|real or fake|true or false|mystery|mysteries|lab|daily|quests?|flashcards?)\b/
const QUESTION = /^(how|what|why|when|where|who|which|is|are|was|were|does|do|did|can|could|would|should|tell me|did you know)\b/
const FACT_CUE = /\b(did you know|tell me about|fact|facts|what do you know about|know anything about|info about|information about)\b/

/**
 * True when the message asks to play the games (the Fly & Drive game) rather than asking a question.
 * Short messages ("plane", "f1 racing", "play") navigate; longer factual questions ("how do planes fly?") do not,
 * unless they say "play" / "game" explicitly. A stronger site intent ("play music", "xp from games") wins.
 */
function wantsGames(norm: string, ranked: Ranked[]): boolean {
  const toks = tokenize(norm)
  if (!toks.length || toks.length > 12) return false
  const hit = toks.some((t) => GAME_WORDS.some((g) => sim(t, g, t.raw.length >= 5 && !VOCAB.has(t.raw) && !NOFUZZY.has(t.raw)) >= 0.8))
  if (!hit || OTHER_GAME.test(norm)) return false
  if (ranked.some((r) => { const c = BY_ID.get(r.id); return !!c && !c.special && r.own >= 4 })) return false
  if (PLAY_CUE.test(norm)) return !FACT_CUE.test(norm) || /\b(play|game|games)\b/.test(norm)
  if (FACT_CUE.test(norm)) return false
  return QUESTION.test(norm) ? false : toks.length <= 4
}

/* ---------------------------------------------------------------- quiz */

const optsOf = (t: TriviaItem) => { const o = shuffled([...t.options]); return { opts: o, correct: o.indexOf(t.options[0]) } }
const LET = ['A', 'B', 'C', 'D']

function newQuiz(mem: Memory): { lines: string[] } {
  let pool = TRIVIA.filter((t) => !mem.seenQuiz.has(t.id))
  if (!pool.length) { mem.seenQuiz.clear(); pool = TRIVIA }
  const chosen = pick(pool)
  mem.quiz = { item: chosen, ...optsOf(chosen) }
  mem.seenQuiz.add(chosen.id)
  mem.lastKind = 'quiz'
  const q = mem.quiz
  return { lines: [`Quiz: ${chosen.q}`, ...q.opts.map((x, i) => `${LET[i]}) ${x}`), 'Reply with A, B, C or D (or the answer).'] }
}

const GIVE_UP = /\b(idk|do not know|dont know|no idea|skip|give up|reveal|pass|tell me the answer|what is the answer)\b/

function parseAttempt(norm: string, q: NonNullable<Memory['quiz']>): number | 'giveup' | null {
  if (GIVE_UP.test(norm)) return 'giveup'
  const m = /^(?:option |answer |it is |i think |maybe |i say |letter )?([abcd])$/.exec(norm)
  if (m) return 'abcd'.indexOf(m[1])
  const t = tokenize(norm).filter((x) => !STOP.has(x.raw) || x.raw.length > 2)
  let best = -1, bs = 0
  q.opts.forEach((o, i) => {
    const on = normalize(o)
    if (on && norm.includes(on)) { if (on.length + 5 > bs) { bs = on.length + 5; best = i } return }
    const ot = tokenize(on)
    let hit = 0
    for (const x of t) if (ot.some((y) => sim(x, y, true) >= 0.8)) hit++
    if (hit && hit >= Math.min(ot.length, t.length) * 0.6 && hit > bs) { bs = hit; best = i }
  })
  return best >= 0 ? best : null
}

/* ---------------------------------------------------------------- voices */

interface Voice {
  greet: string[]; thanks: string[]; bye: string[]; how: string[]; who: string; help: string[]; compliment: string[]; rude: string[]
  joke: string[]; bored: string[]; ack: string[]; unknownQ: string[]; unknownS: string[]; noFact: string[]
}
const HELP_LINE = 'Ask me about Pro, the wallet, games, themes or settings, say “did you know” for a fact, or “quiz me”.'
const VOICE: Voice = {
  greet: ['Hi! I’m the MYTHIQ guide. Ask me how anything works, or say “did you know” for a fact.'],
  thanks: ['You’re welcome! Ask me anything else.'],
  bye: ['Bye! Open me any time with the ? button.'],
  how: ['I’m a built-in guide, not a person, but ready to help. What would you like to know?'],
  who: 'I’m the MYTHIQ guide: a built-in help system with a keyword engine. I am not an AI model and I never go online.',
  help: [HELP_LINE],
  compliment: ['Thank you! Ask me anything about MYTHIQ.'],
  rude: ['Sorry I could not help better. Try one of the topic buttons below.'],
  joke: ['I do not do jokes, but I know true weird facts. Say “did you know”.'],
  bored: ['Try “quiz me”, “did you know” or the Daily Challenge.'],
  ack: ['Ask me anything about MYTHIQ, or say “quiz me”.'],
  unknownQ: ['I do not know that one. Try a topic button below, or use different words, for example “card”, “trivia”, “theme”, “music” or “Pro”.'],
  unknownS: ['Ask me a question, for example “how do I get Pro?”, or say “did you know”.'],
  noFact: ['I do not have a fact on that yet. Say “did you know” for a random one, or press / to search every fact.'],
}

/* ---------------------------------------------------------------- the main entry point */

export function respond(input: string, o: Options): Reply {
  const mem = o.mem
  const norm = normalize(input)
  const { ctx, lastId } = ctxFrom(o.history ?? [])
  const now = Date.now()

  const finish = (intent: string, lines: string[], link?: Link, opt: { keepRest?: boolean; topic?: string } = {}): Reply => {
    if (!opt.keepRest) { mem.rest = []; mem.restLink = link }
    mem.lastTopic = opt.topic ?? intent.split('.')[0]
    mem.lastAt = now
    return { intent, lines, link }
  }

  /* 1. a quiz question is waiting: this message is the answer */
  if (mem.quiz) {
    const q = mem.quiz
    const attempt = parseAttempt(norm, q)
    if (attempt === null) {
      const all = rank(norm, ctx)
      const top = all[0]
      if ((top && top.score >= 4) || wantsGames(norm, all)) mem.quiz = null // a different question: drop the quiz
      else {
        mem.quiz = null
        const ans = q.opts[q.correct]
        return finish('quiz.reveal', [`The answer was ${ans}.`, q.item.explanation], { to: '/trivia', label: 'Play Trivia' })
      }
    } else {
      mem.quiz = null
      const ans = q.opts[q.correct]
      const head = attempt === 'giveup' ? `The answer is ${ans}.` : attempt === q.correct ? `Correct! It is ${ans}.` : `Not quite, it is ${ans}.`
      return finish(attempt === q.correct ? 'quiz.right' : 'quiz.wrong', [head, q.item.explanation, 'Say “quiz me” for another.'], { to: '/trivia', label: 'Play Trivia' })
    }
  }

  /* 2. classify (keywords + context + facts) */
  const cue = /\b(did you know|tell me about|fact|facts|what do you know about|know anything about|info about|information about|surprise me|tell me something)\b/.test(norm)
  const hits = searchFacts(norm, cue)
  const strongHit = hits.length > 0 && (hits[0].strong || cue)
  const ranked = rank(norm, ctx, strongHit ? 3 + (cue ? 2 : 0) : 0)
  const top = ranked[0]

  const topId = top && top.score >= MIN ? top.id : null

  if (wantsGames(norm, ranked)) {
    const r = finish('games', ['Taking you to the games! 🎮', 'Fly & Drive is opening. Want something else? Pick a game below.'], undefined, { topic: 'games' })
    return { ...r, nav: '/game', actions: GAME_ACTIONS }
  }

  /* fact / again / quiz handlers share the same "facts" path */
  const serveFact = (): Reply => {
    const h = hits.length ? hits.find((x) => !mem.seenFacts.has(x.f.id)) ?? hits[0] : null
    let hit: FactHit | null = h
    if (!hit) {
      // a plain "tell me a fact": any free fact not seen yet; "fact about X" with no match: say so honestly
      const content = tokenize(norm).filter((t) => t.raw.length > 2 && !STOP.has(t.raw) && !/^(fact|facts|know|random|another)$/.test(t.raw))
      if (content.length && !/^(random|another|interesting|fun|cool)$/.test(content[0].raw) && cue && !/\bsomething\b|\bsurprise\b|\brandom\b/.test(norm)) {
        return finish('fact.none', VOICE.noFact, { to: '/library', label: 'Open Library' })
      }
      let pool = FACTS.filter((f) => !mem.seenFacts.has(f.id))
      if (!pool.length) { mem.seenFacts.clear(); pool = FACTS }
      const f = pick(pool)
      hit = { f, pro: false, score: 1, strong: false }
    }
    mem.seenFacts.add(hit.f.id)
    mem.lastKind = 'fact'
    const fl = factLines(hit)
    return finish(hit.pro ? 'fact.pro' : 'fact', fl.lines, fl.link, { topic: 'fact' })
  }
  const serveQuiz = (): Reply => {
    const qz = newQuiz(mem)
    return finish('quiz', qz.lines, { to: '/trivia', label: 'Play Trivia' }, { topic: 'quiz' })
  }

  if (topId === 'fact') return serveFact()
  if (!topId && strongHit) return serveFact()
  if (topId === 'quiz') return serveQuiz()
  if (topId === 'again') return mem.lastKind === 'quiz' ? serveQuiz() : serveFact()

  if (topId === 'more') {
    if (mem.rest.length) {
      const rest = mem.rest
      const link = mem.restLink
      return finish('more', rest, link, { topic: mem.lastTopic ?? 'more' })
    }
    const c = lastId ? BY_ID.get(lastId) : null
    return finish('more', ['That is all I have on it. The Guide (? button) or the page itself has the full details.'], c?.link, { topic: c?.topic })
  }

  if (topId) {
    const c = BY_ID.get(topId)!
    if (c.special) {
      const v = VOICE
      const one = (a: string[]) => [pick(a)]
      switch (c.id) {
        case 'greet': return finish('greet', one(v.greet))
        case 'thanks': return finish('thanks', one(v.thanks))
        case 'bye': return finish('bye', one(v.bye))
        case 'how': return finish('how', one(v.how))
        case 'who': return finish('who', [v.who])
        case 'help': return finish('help', one(v.help))
        case 'compliment': return finish('compliment', one(v.compliment))
        case 'rude': return finish('rude', one(v.rude))
        case 'joke': return finish('joke', one(v.joke))
        case 'bored': return finish('bored', one(v.bored))
        case 'ack': return finish('ack', one(v.ack))
      }
    }
    let lines = c.lines ?? []
    if (c.id === 'xp.levels') {
      const m = /\b(?:level|lv|lvl)\s*(\d{1,3})\b/.exec(norm)
      if (m && +m[1] >= 1) lines = [`Level ${+m[1]} starts at ${60 * (+m[1] - 1) ** 2} XP (level = floor(sqrt(XP/60)) + 1).`, ...lines]
    }
    return finish(c.id, lines, c.link)
  }

  /* 3. nothing matched: be honest, point somewhere useful */
  const v = VOICE
  const isQuestion = /\?|^(how|what|where|why|when|who|can|do|does|is|are|which)\b/.test(norm)
  return finish('unknown', [pick(isQuestion ? v.unknownQ : v.unknownS)], isQuestion ? { to: '/library', label: 'Search the Library' } : undefined)
}

/** Exposed for the offline self-check only. */
export const __BOOK = INTENTS
