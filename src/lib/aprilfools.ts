import { useEffect, useSyncExternalStore } from 'react'
import { usePrefs } from '../state/prefs'
import { useToast } from '../state/toast'
import { load, save } from './storage'

// April Fools mode. ON automatically on 1 April, or whenever the player switches it on in Settings.
// Everything here is a harmless joke. It never changes a score, a price, a balance or a purchase; the only trick is that the
// wallet DISPLAY can stay frozen for a few seconds after a purchase (the real balance is never touched).

type ToastFn = ReturnType<typeof useToast>

/** pref: true = forced on, false = forced off, null = automatic (on only on 1 April) */
export const isAprilFirst = (d: Date = new Date()) => d.getMonth() === 3 && d.getDate() === 1
export const aprilActive = (pref: boolean | null, focus: boolean, d: Date = new Date()) => !focus && (pref ?? isAprilFirst(d))

// kept in a module variable so non-React code (timers, state reducers) can ask without a hook
let active = false
export const isAprilOn = () => active

/** Reactive: true while April Fools mode is on. Focus mode always turns the jokes off. */
export function useAprilFools(): boolean {
  const { prefs } = usePrefs()
  return aprilActive(prefs.aprilFools, prefs.focus)
}

/** Mount once, inside the prefs + toast providers: keeps the module flag in step and does the one-off "achievement". */
export function AprilFoolsSync(): null {
  const on = useAprilFools()
  const toast = useToast()
  useEffect(() => {
    active = on
    if (!on) return
    const day = new Date().toDateString()
    const seen = load<{ day: string }>('mythiq:april:v1', { day: '' })
    if (seen.day === day) return
    const id = window.setTimeout(() => {
      save('mythiq:april:v1', { day })
      toast({ kind: 'achievement', title: 'Achievement unlocked: Existing', text: 'You opened a website. Truly, a historic day.' })
    }, 5000)
    return () => window.clearTimeout(id)
  }, [on, toast])
  // random fake pop-ups every 40-80 seconds
  useEffect(() => {
    if (!on) return
    let id = 0
    const next = () => {
      id = window.setTimeout(() => {
        if (!document.hidden) {
          lastAmbient = pickIndex(AMBIENT.length, lastAmbient)
          const a = AMBIENT[lastAmbient]
          toast({ kind: 'info', title: a[0], text: a[1] })
        }
        next()
      }, 40000 + Math.random() * 40000)
    }
    next()
    return () => window.clearTimeout(id)
  }, [on, toast])
  useEffect(() => () => { active = false }, [])
  return null
}

/* ------------------------------------ roasts ------------------------------------ */

export const ROASTS = [
  'Oh wow, you’re such a disappointment, you can’t even get a fact correct.',
  'Bold choice. Wrong, but bold.',
  'The correct answer was literally right there. Waving at you.',
  'Even a coin flip would have beaten that.',
  'I’d say “nice try”, but I’d be lying.',
  'A goldfish just got that one right. Think about that.',
  'That answer was so wrong, the fact filed a complaint.',
  'Wow. Just wow. I have no more words. (I have many more words.)',
  'Did you pick that on purpose? Please say yes.',
  'Your brain called. It wants a refund.',
  'Not even close. Not even in the same postcode.',
  'Somewhere, a textbook just sighed.',
  'Confidence: 100%. Accuracy: 0%. Impressive combination.',
  'I’ve seen toasters make better guesses.',
  'That was a fact. You walked right past it.',
  'Plot twist: the right answer was the other one.',
  'I’m not mad, I’m just disappointed. Mostly disappointed.',
  'You were so close! (You were not close.)',
  'The fact is crying in a corner now. Happy?',
  'Maybe the real facts were the friends we made along the way.',
  'That guess belongs in a museum. Of mistakes.',
  'Scientists have named that wrong answer after you.',
  'Quick, blame the keyboard. Or the Moon.',
  'Even the loading spinner is embarrassed for you.',
  'Wrong again! At this rate you’ll set a record.',
  'Have you tried reading the question? Just a suggestion.',
  'Never mind. Failure builds character. You must have a LOT of character by now.',
  'A for effort. F for everything else.',
  'The universe is 13.8 billion years old and still didn’t see that coming.',
  'Oof. Want me to pretend I didn’t see that? Too late.',
  'Fun fact: that was not the fact.',
  'You’re really out here making wrong look easy.',
]

export const CORRECT_ROASTS = [
  'Correct?? …must have been a typo on our side.',
  'Right. Lucky guess. We’re counting it as luck.',
  'Hm. Correct. Suspiciously correct. Did you peek?',
  'Fine, you got one. Don’t let it go to your head.',
  'Correct! Even a broken clock, and so on.',
  'We’ll allow it. This time.',
  'Okay okay, calm down, genius.',
]

let lastRoast = -1
let lastCorrect = -1
let lastAt = 0

/** a random index that is never the same as the previous one */
export function pickIndex(len: number, last: number, rnd: () => number = Math.random): number {
  if (len <= 1) return 0
  let i = Math.floor(rnd() * len)
  if (i === last) i = (i + 1) % len
  return i
}

/**
 * Call after an answer is judged. Wrong answers get roasted; a right one is only (rarely) teased.
 * Rate-limited so fast rounds (blitz) don't bury the screen in toasts.
 */
export function roast(toast: ToastFn, wasCorrect: boolean) {
  if (!active) return
  const now = Date.now()
  if (now - lastAt < 2000) return
  if (wasCorrect) {
    if (Math.random() > 0.2) return
    lastCorrect = pickIndex(CORRECT_ROASTS.length, lastCorrect)
    toast({ kind: 'info', title: CORRECT_ROASTS[lastCorrect] })
  } else {
    lastRoast = pickIndex(ROASTS.length, lastRoast)
    toast({ kind: 'info', title: ROASTS[lastRoast], text: 'April Fools mode · turn it off in Settings › Effects.' })
  }
  lastAt = now
}

/* ------------------------------------ game results ------------------------------------ */

const GAME_ROASTS = {
  win: [
    'You won! The other cars have filed a formal complaint.',
    'First place! Suspiciously good. We are checking for cheats. (We are not.)',
    'Winner! Your mum has been notified. She is not surprised.',
    'You crossed the line first. The line was very impressed.',
    'A win! Quick, act natural.',
    'The trophy is yours. It is made of pure imagination.',
    'Victory! The computer opponents will need a moment.',
    'You won. Somewhere a pit crew is crying happy tears.',
  ],
  lose: [
    'The computer cars waved at you as they passed.',
    'You were not last. You were just very, very early to the back.',
    'Everyone else finished. You finished eventually, spiritually.',
    'The finish line left already. It had other plans.',
    'Even the traffic cones overtook you.',
    'Good news: you were consistent. Bad news: consistently behind.',
    'A snail on the track says hi. It was ahead of you.',
    'The AI drivers are sending you a sympathy card.',
  ],
  crash: [
    'That wall came out of nowhere. It has been there the whole time.',
    'Crash! The car says it needs a lie-down.',
    'Bold new technique: steering into things.',
    'The barrier is fine, thanks for asking.',
    'Physics 1, you 0.',
    'That was less of a turn and more of a suggestion to the wall.',
    'The car is fine. The car is just disappointed.',
    'Somewhere an insurance form just sighed.',
  ],
  dnf: [
    'Did Not Finish. Did Not Try Very Hard, either.',
    'The race ended. You were not invited to the ending.',
    'DNF: Dramatically Not Finishing.',
    'You left the race early. The race noticed.',
    'The finish line waited for you. Then it went home.',
    'Maybe next time bring the rest of the lap.',
    'Officially recorded as: a very short race.',
    'Retired after bravely finding the exit.',
  ],
} as const

const lastGame: Record<string, number> = {}

/** A funny line for the game result screen, or null when April Fools mode is off. Plain text only; never affects scoring. */
export function gameRoast(kind: 'win' | 'lose' | 'crash' | 'dnf'): string | null {
  if (!active) return null
  const lines = GAME_ROASTS[kind]
  lastGame[kind] = pickIndex(lines.length, lastGame[kind] ?? -1)
  return lines[lastGame[kind]]
}

/* ------------------------------------ purchases ------------------------------------ */

/* the wallet display can stay frozen for a few seconds after a purchase; the real balance never changes because of it */
let frozen: number | null = null
let frozenUntil = 0
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
function freezeBalance(cents: number, ms: number) {
  frozen = cents
  frozenUntil = Date.now() + ms
  emit()
  window.setTimeout(() => { if (Date.now() >= frozenUntil) { frozen = null; emit() } }, ms + 60)
}
/** the balance to show: the real one, unless a purchase joke is hiding the change for a moment */
export function useShownBalance(real: number): number {
  const f = useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb) } }, () => frozen)
  return f ?? real
}

/**
 * Shows the success toasts for a purchase that has ALREADY gone through for real.
 * In April Fools mode: "you didn't buy anything", "okay you did", a charity thank-you, and a joke receipt.
 * `balanceBefore` keeps the wallet display at the old number for ~15 s.
 */
export function purchaseToast(toast: ToastFn, real: { title: string; text?: string }, balanceBefore?: number) {
  if (!active) { toast({ kind: 'success', ...real }); return }
  if (balanceBefore !== undefined) freezeBalance(balanceBefore, 15000)
  toast({ kind: 'info', title: 'Uh… you didn’t buy anything.', text: 'Nothing happened. Please move along.' })
  window.setTimeout(() => toast({ kind: 'success', title: '…okay fine, you did buy it. Gotcha!', text: [real.title, real.text].filter(Boolean).join(' — ') }), 2000)
  window.setTimeout(() => toast({ kind: 'achievement', title: 'Thanks for donating to the Make-a-Home charity for home owners!', text: 'Every penny goes to a very nice doorbell. 🏠' }), 4300)
  window.setTimeout(() => toast({ kind: 'info', title: 'Receipt: 1 × nothing', text: 'Your balance looks the same, so nothing to see here.' }), 6800)
}

/** random fake pop-ups: [title, text] */
export const AMBIENT: [string, string][] = [
  ['Breaking: you are still here.', 'Studies show that is a choice.'],
  ['Your streak is in danger!', 'Of what? Nobody knows.'],
  ['Reminder', 'You were wrong about that one fact earlier. We remember.'],
  ['Congratulations!', 'You are our 1,000,000th visitor. Prize: this message.'],
  ['Pro tip', 'Reading the question first is a legal move.'],
  ['Server status', 'All systems fine. The server is judging you quietly.'],
  ['Your brain called again', 'It wants to talk about your answers.'],
  ['Update available', 'A newer, slightly less wrong version of you.'],
  ['Cookie notice', 'We only collect your mistakes.'],
  ['New message from a fact', '“Please stop ignoring me.”'],
  ['Achievement unlocked: Scrolling', 'You moved a thing with your finger. Wow.'],
  ['Weather report', 'Cloudy with a 100% chance of wrong answers.'],
]
let lastAmbient = -1

/** Fake "loading" lines for the home page. */
export const LOADING_LINES = [
  'Loading your potential… failed.',
  'Calculating how wrong you’ll be today… 97%.',
  'Warming up your brain… it’s still cold.',
]
