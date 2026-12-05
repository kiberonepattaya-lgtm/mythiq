import { useEffect } from 'react'
import { usePrefs } from '../state/prefs'
import { useToast } from '../state/toast'
import { load, save } from './storage'

// April Fools mode. ON automatically on 1 April, or whenever the player switches it on in Settings.
// Everything here is a harmless joke: it only ever adds a message. It never changes a score, a price, a balance or a purchase.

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
  if (now - lastAt < 3500) return
  if (wasCorrect) {
    if (Math.random() > 0.08) return
    lastCorrect = pickIndex(CORRECT_ROASTS.length, lastCorrect)
    toast({ kind: 'info', title: CORRECT_ROASTS[lastCorrect] })
  } else {
    lastRoast = pickIndex(ROASTS.length, lastRoast)
    toast({ kind: 'info', title: ROASTS[lastRoast], text: 'April Fools mode · turn it off in Settings › Effects.' })
  }
  lastAt = now
}

/* ------------------------------------ purchases ------------------------------------ */

/**
 * Shows the success toast for a purchase that has ALREADY gone through for real.
 * In April Fools mode it first says nothing was bought, then admits it was.
 */
export function purchaseToast(toast: ToastFn, real: { title: string; text?: string }) {
  if (!active) { toast({ kind: 'success', ...real }); return }
  toast({ kind: 'info', title: 'Uh… you didn’t buy anything.', text: 'Nothing happened. Please move along.' })
  window.setTimeout(() => {
    toast({ kind: 'success', title: '…okay fine, you did buy it. Gotcha!', text: [real.title, real.text].filter(Boolean).join(' — ') })
  }, 2000)
}

/** Fake "loading" lines for the home page. */
export const LOADING_LINES = [
  'Loading your potential… failed.',
  'Calculating how wrong you’ll be today… 97%.',
  'Warming up your brain… it’s still cold.',
]
