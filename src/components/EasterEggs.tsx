import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Egg, X } from 'lucide-react'
import { FACTS } from '../data/facts'
import type { Fact } from '../data/types'
import { celebrate, fxOn } from '../lib/fx'
import { normalize } from '../lib/text'
import { useNavigate } from '../lib/router'
import { useDispatch, useProgress } from '../state/progress'
import { useToast } from '../state/toast'
import { Button } from './ui'

/*
 * MYTHIQ easter eggs. Spoilers below!
 * 1. Konami code (↑ ↑ ↓ ↓ ← → ← → B A) anywhere: rainbow mode + barrel roll + confetti.
 * 2. Click the MYTHIQ logo 7 times quickly: a secret fact pops up.
 * 3. Magic words in Quick Search (see SEARCH_EGGS).
 * 4. The browser console has a message, and #/secret is a page that no menu links to (pages/Secret.tsx).
 * Each one unlocks a hidden achievement (data/achievements.ts).
 */

export type EggEffect = 'roll' | 'flip' | 'party' | 'cats' | 'mythiq' | 'konami-hint'

export const SECRET_IDS = ['konami', 'logo', 'search', 'page'] as const

const SEARCH_EGGS: { words: string[]; effect: EggEffect; label: string }[] = [
  { words: ['do barrel roll', 'barrel roll'], effect: 'roll', label: 'Do a barrel roll' },
  { words: ['upside down', 'australia'], effect: 'flip', label: 'Turn everything upside down' },
  { words: ['party', 'confetti'], effect: 'party', label: 'Start the party' },
  { words: ['meow', 'kitty', 'cats please'], effect: 'cats', label: 'Release the cats' },
  { words: ['mythiq'], effect: 'mythiq', label: 'Meet the makers' },
  { words: ['konami', 'cheat code', 'cheats'], effect: 'konami-hint', label: 'Get a hint' },
]

/** The secret action for a search query, or null for a normal search. */
export function matchSearchEgg(q: string) {
  const n = normalize(q)
  return n ? SEARCH_EGGS.find((e) => e.words.includes(n)) ?? null : null
}

/** Fire an easter egg from anywhere (Quick Search uses this). */
export function fireEgg(effect: EggEffect, fromSearch = false) {
  window.dispatchEvent(new CustomEvent('mythiq:egg', { detail: { effect, fromSearch } }))
}

const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA']
const LOGO_CLICKS = 7
const LOGO_WINDOW_MS = 3000

/** Spin or flip the whole page around the middle of the screen (not the middle of the document). */
function spinPage(kind: 'roll' | 'flip') {
  const html = document.documentElement
  const body = document.body
  if (html.classList.contains('egg-busy')) return
  body.style.transformOrigin = `50% ${window.scrollY + window.innerHeight / 2}px`
  html.classList.add('egg-busy')
  const done = () => { html.classList.remove('egg-busy'); body.classList.remove('egg-roll', 'egg-flip'); body.style.transformOrigin = '' }
  if (kind === 'roll') {
    body.classList.add('egg-roll')
    window.setTimeout(done, 1300)
  } else {
    body.classList.add('egg-flip')
    window.setTimeout(() => body.classList.remove('egg-flip'), 4000)
    window.setTimeout(done, 4900)
  }
}

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

export function EasterEggs() {
  const dispatch = useDispatch()
  const toast = useToast()
  const navigate = useNavigate()
  const progress = useProgress()
  const [rainbow, setRainbow] = useState(false)
  const [cats, setCats] = useState(false)
  const [secretFact, setSecretFact] = useState<Fact | null>(null)
  const discoveredRef = useRef(progress.discovered)
  discoveredRef.current = progress.discovered

  const found = (id: (typeof SECRET_IDS)[number]) => dispatch({ t: 'secret', id })

  const run = useCallback((effect: EggEffect) => {
    const motionOk = fxOn()
    switch (effect) {
      case 'roll':
        if (motionOk) spinPage('roll')
        toast({ kind: 'info', title: 'Wheee!', text: motionOk ? 'Barrel roll complete.' : 'A barrel roll would happen here, but motion is turned off.' })
        break
      case 'flip':
        if (motionOk) spinPage('flip')
        toast({ kind: 'info', title: 'G’day!', text: motionOk ? 'Everything is upside down for a few seconds.' : 'Imagine the page upside down. Motion is turned off.' })
        break
      case 'party':
        celebrate({ kind: 'finish' })
        window.setTimeout(() => celebrate({ kind: 'perfect' }), 500)
        toast({ kind: 'success', title: 'Party time 🎉', text: 'You deserve it.' })
        break
      case 'cats':
        if (motionOk) { setCats(true); window.setTimeout(() => setCats(false), 7000) }
        toast({ kind: 'info', title: 'Meow.', text: 'Fun fact: a group of cats is called a clowder.' })
        break
      case 'mythiq':
        toast({ kind: 'info', title: 'That’s us! ✨', text: `${FACTS.length} free facts, each with a source. Made with a lot of curiosity.` })
        break
      case 'konami-hint':
        toast({ kind: 'info', title: 'Psst…', text: 'Close this box and press ↑ ↑ ↓ ↓ ← → ← → B A on your keyboard.' })
        break
    }
  }, [toast])

  // Search eggs and other code can fire effects through a window event.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ effect: EggEffect; fromSearch?: boolean }>).detail
      if (d.fromSearch) found('search')
      run(d.effect)
    }
    window.addEventListener('mythiq:egg', on)
    return () => window.removeEventListener('mythiq:egg', on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run])

  // 1. Konami code. Uses e.code so it also works on non-English keyboard layouts.
  useEffect(() => {
    let pos = 0
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const want = KONAMI[pos]
      const got = want.startsWith('Key') ? e.code : e.key
      pos = got === want ? pos + 1 : got === KONAMI[0] ? 1 : 0
      if (pos < KONAMI.length) return
      pos = 0
      found('konami')
      if (fxOn()) {
        setRainbow(true)
        window.setTimeout(() => setRainbow(false), 8000)
        spinPage('roll')
        celebrate({ kind: 'finish' })
      }
      toast({ kind: 'success', title: 'Cheat code accepted 🎮', text: 'Rainbow mode on for 8 seconds. +30 lives (not really).' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast])

  // 2. Click the logo 7 times within 3 seconds.
  useEffect(() => {
    let clicks: number[] = []
    const onClick = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('a[aria-label="MYTHIQ home"]')) return
      const now = Date.now()
      clicks = [...clicks.filter((t) => now - t < LOGO_WINDOW_MS), now]
      if (clicks.length < LOGO_CLICKS) return
      clicks = []
      const unseen = FACTS.filter((f) => !discoveredRef.current.includes(f.id))
      const pool = unseen.length ? unseen : FACTS
      setSecretFact(pool[Math.floor(Math.random() * pool.length)])
      found('logo')
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!secretFact) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSecretFact(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [secretFact])

  const left = SECRET_IDS.filter((id) => !progress.stats.secrets.includes(id)).length

  return (
    <>
      {rainbow && <div aria-hidden className="egg-rainbow" />}

      {cats && (
        <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-2 z-[96] h-16 overflow-hidden">
          {['🐈', '🐈‍⬛', '🐈', '🐈‍⬛', '🐈'].map((c, i) => (
            <motion.span key={i} className="absolute bottom-0 text-4xl" style={{ scaleX: -1 }}
              initial={{ x: '-12vw', y: 0 }} animate={{ x: '112vw', y: [0, -14, 0, -10, 0] }}
              transition={{ x: { duration: 5, delay: i * 0.45, ease: 'linear' }, y: { duration: 0.6, repeat: 8, delay: i * 0.45 } }}>
              {c}
            </motion.span>
          ))}
        </div>
      )}

      <AnimatePresence>
        {secretFact && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[85] flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm"
            onMouseDown={(e) => { if (e.target === e.currentTarget) setSecretFact(null) }}
            role="dialog" aria-modal="true" aria-labelledby="egg-title">
            <motion.div initial={{ opacity: 0, y: 20, scale: 0.94, rotate: -2 }} animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }} exit={{ opacity: 0, y: 10 }}
              transition={{ type: 'spring', stiffness: 380, damping: 24 }}
              className="surface relative w-full max-w-md rounded-3xl bg-bg p-6 shadow-2xl">
              <button onClick={() => setSecretFact(null)} aria-label="Close" className="absolute right-4 top-4 rounded-full p-1.5 text-muted hover:bg-fg/10 hover:text-fg"><X size={17} /></button>
              <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.25em] text-accent2"><Egg size={15} /> Secret found</p>
              <h2 id="egg-title" className="font-display text-2xl font-bold">Okay, okay, the logo talks.</h2>
              <p className="mt-2 text-sm text-muted">Since you asked so nicely, here is a fact you have not seen yet:</p>
              <div className="mt-4 rounded-2xl border border-line bg-fg/5 p-4">
                <p className="font-display font-semibold">{secretFact.title}</p>
                <p className="mt-1 text-sm text-muted">{secretFact.hook}</p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button onClick={() => { const id = secretFact.id; setSecretFact(null); navigate(`/fact/${id}`) }}>Read the full fact</Button>
                <Button variant="ghost" onClick={() => setSecretFact(null)}>Close</Button>
              </div>
              <p className="mt-4 text-xs text-muted">{left === 0 ? 'You have found every secret. Respect. 🥚' : `${left} more secret${left === 1 ? ' is' : 's are'} hidden somewhere on MYTHIQ.`}</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
