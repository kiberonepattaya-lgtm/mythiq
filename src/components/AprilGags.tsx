import { useCallback, useEffect, useRef, useState } from 'react'
import { Cookie, ShieldAlert, X } from 'lucide-react'
import { useAprilFools } from '../lib/aprilfools'
import { Button } from './ui'

// Extra April Fools gags. Every one is purely cosmetic, only runs while April Fools mode is on (Focus mode turns it off),
// is easy to dismiss, never touches a score / XP / balance / progress, and all timers are cleaned up on unmount.

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** the live game screens are never interrupted */
const inGame = () => window.location.hash.startsWith('#/game')
const rnd = (a: number, b: number) => a + Math.random() * (b - a)

/**
 * Calls `fire` after `first` ms, then again after each `gap()` ms. If `fire` returns false (not a good moment: tab hidden,
 * in a game...) it simply tries again in 30 s.
 */
function useGagTimer(enabled: boolean, first: number, gap: () => number, fire: () => boolean) {
  const fireRef = useRef(fire)
  fireRef.current = fire
  const gapRef = useRef(gap)
  gapRef.current = gap
  useEffect(() => {
    if (!enabled) return
    let id = 0
    const arm = (ms: number) => {
      id = window.setTimeout(() => arm(!document.hidden && !inGame() && fireRef.current() ? gapRef.current() : 30000), ms)
    }
    arm(first)
    return () => window.clearTimeout(id)
  }, [enabled, first])
}

/* ------------------------------ 1. fake "Virus detected!" ------------------------------ */

function VirusPopup({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-4" onClick={onClose}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="virus-title" aria-describedby="virus-text" className="surface relative w-full max-w-sm rounded-2xl border border-bad/50 p-6 text-center" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-2 top-2 rounded-md p-1 text-muted hover:text-fg"><X size={14} /></button>
        <ShieldAlert size={34} className="mx-auto mb-2 text-bad" aria-hidden />
        <h2 id="virus-title" className="font-display text-xl font-bold text-bad">Virus detected!</h2>
        <p id="virus-text" className="mt-2 text-sm text-muted">Found: 1 × very suspicious amount of curiosity. Recommended action: keep reading facts. (This is a joke. Your device is fine.)</p>
        <Button autoFocus size="sm" className="mt-5" onClick={onClose}>Just kidding</Button>
      </div>
    </div>
  )
}

/* ------------------------------ 3. fake "404 fact not found" ------------------------------ */

function Fact404({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const id = window.setTimeout(onClose, 2000)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { window.clearTimeout(id); window.removeEventListener('keydown', onKey) }
  }, [onClose])
  return (
    <div role="status" className="fixed inset-0 z-[90] flex cursor-pointer items-center justify-center bg-bg/95 p-4 text-center" onClick={onClose}>
      <div>
        <p className="font-display text-7xl font-bold text-accent2">404</p>
        <p className="mt-2 font-display text-xl font-semibold">Fact not found.</p>
        <p className="mt-1 text-sm text-muted">We looked everywhere. Wait, here it is. (Click to skip.)</p>
      </div>
    </div>
  )
}

/* ------------------------------ 5. loading bar that never finishes ------------------------------ */

function FakeLoading({ onClose }: { onClose: () => void }) {
  const still = reduceMotion()
  const [pct, setPct] = useState(still ? 99 : 0)
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (still) {
      const id = window.setTimeout(onClose, 4500)
      return () => window.clearTimeout(id)
    }
    let resets = 0
    let hold = 0
    const id = window.setInterval(() => {
      if (hold > 0) {
        hold -= 1
        if (hold === 0) {
          if (resets >= 2) { setDone(true); return }
          resets += 1
          setPct(0)
        }
        return
      }
      setPct((p) => {
        const n = Math.min(99, p + rnd(4, 14))
        if (n >= 99) hold = 7
        return n
      })
    }, 150)
    return () => window.clearInterval(id)
  }, [still, onClose])
  useEffect(() => {
    if (!done) return
    const id = window.setTimeout(onClose, 2500)
    return () => window.clearTimeout(id)
  }, [done, onClose])
  return (
    <div role="status" className="surface fixed bottom-4 left-4 z-[90] w-64 rounded-xl p-3 shadow-lg">
      <button type="button" onClick={onClose} aria-label="Close" className="absolute right-1.5 top-1.5 rounded p-0.5 text-muted hover:text-fg"><X size={12} /></button>
      <p className="pr-4 text-xs font-semibold">{done ? 'Done! (It was never loading anything.)' : 'Loading your potential…'}</p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-fg/10">
        <div className="h-full rounded-full bg-accent" style={{ width: `${done ? 100 : pct}%`, transition: pct === 0 ? 'none' : 'width 150ms linear' }} />
      </div>
      <p className="mt-1 text-[11px] text-muted">{done ? '100%' : `${Math.floor(pct)}%`}</p>
    </div>
  )
}

/* ------------------------------ mounted once from App ------------------------------ */

export function AprilGags() {
  const on = useAprilFools()
  const [virus, setVirus] = useState(false)
  const [fact404, setFact404] = useState(false)
  const [loading, setLoading] = useState(false)
  const closeVirus = useCallback(() => setVirus(false), [])
  const closeFact404 = useCallback(() => setFact404(false), [])
  const closeLoading = useCallback(() => setLoading(false), [])

  // everything disappears the moment the mode goes off
  useEffect(() => { if (!on) { setVirus(false); setFact404(false); setLoading(false) } }, [on])

  // 1. virus: first after ~2 min, then not again for 10-15 min
  useGagTimer(on, 120000, () => rnd(600000, 900000), () => { setVirus(true); return true })

  // 5. fake loading card: every 3-6 min (first after ~90 s)
  useGagTimer(on, 90000, () => rnd(180000, 360000), () => { setLoading(true); return true })

  // 4. upside-down heading for 3 s, about once per 5 min
  const flipped = useRef<{ el: HTMLElement; t: string; tr: string; d: string } | null>(null)
  const unflip = useCallback(() => {
    const f = flipped.current
    if (!f) return
    f.el.style.transform = f.t
    f.el.style.transition = f.tr
    f.el.style.display = f.d
    flipped.current = null
  }, [])
  const flipTimer = useRef(0)
  useGagTimer(on, 180000, () => rnd(240000, 360000), () => {
    if (reduceMotion() || flipped.current) return false
    const el = (document.querySelector('main h1, h1') as HTMLElement | null)
    if (!el) return false
    flipped.current = { el, t: el.style.transform, tr: el.style.transition, d: el.style.display }
    el.style.transition = 'transform 0.6s ease'
    if (getComputedStyle(el).display === 'inline') el.style.display = 'inline-block'
    el.style.transform = 'rotate(180deg)'
    window.clearTimeout(flipTimer.current)
    flipTimer.current = window.setTimeout(unflip, 3000)
    return true
  })
  useEffect(() => () => { window.clearTimeout(flipTimer.current); unflip() }, [unflip])
  useEffect(() => { if (!on) { window.clearTimeout(flipTimer.current); unflip() } }, [on, unflip])

  // 3. "404 fact not found": ~10 % of fact pages opened, at most once a minute
  useEffect(() => {
    if (!on) return
    let last = 0
    const onHash = () => {
      if (!/^#\/fact\//.test(window.location.hash) || Date.now() - last < 60000 || Math.random() > 0.1) return
      last = Date.now()
      setFact404(true)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [on])

  if (!on) return null
  return (
    <>
      {virus && <VirusPopup onClose={closeVirus} />}
      {fact404 && <Fact404 onClose={closeFact404} />}
      {loading && <FakeLoading onClose={closeLoading} />}
    </>
  )
}

/* ------------------------------ 2. run-away "Claim free Pro!" button (mounted in Home) ------------------------------ */

const DODGES = 4

export function RunawayPromo() {
  const on = useAprilFools()
  const [show] = useState(() => Math.random() < 0.5)
  const [state, setState] = useState<'idle' | 'won' | 'gone'>('idle')
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const dodges = useRef(0)
  const still = useRef(reduceMotion())

  const dodge = () => {
    dodges.current += 1
    const w = Math.min(130, window.innerWidth / 4)
    const sign = (v: number) => (v >= 0 ? 1 : -1)
    // always jump to the other side of where it was, a good distance away
    setPos((p) => ({ x: -sign(p.x || 1) * rnd(w * 0.6, w), y: rnd(-28, 28) }))
  }

  if (!on || !show || state === 'gone') return null
  return (
    <div className="surface relative mt-5 flex max-w-md flex-wrap items-center gap-3 rounded-2xl p-3 pr-8">
      <button type="button" onClick={() => setState('gone')} aria-label="Dismiss" className="absolute right-2 top-2 rounded p-0.5 text-muted hover:text-fg"><X size={13} /></button>
      {state === 'won' ? (
        <p role="status" className="flex items-center gap-2 text-sm"><Cookie size={18} className="shrink-0 text-orange" aria-hidden /> Nice try. Pro is not free. Here, have a cookie 🍪</p>
      ) : (
        <>
          <p className="text-sm text-muted">Limited offer. Probably.</p>
          <span
            className="inline-block"
            style={{ transform: `translate(${pos.x}px, ${pos.y}px)`, transition: still.current ? 'none' : 'transform 0.18s ease-out' }}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse' && !still.current && dodges.current < DODGES) dodge() }}
          >
            <Button
              size="sm"
              variant="orange"
              onClick={() => {
                if (!still.current && dodges.current < DODGES) { dodge(); return }
                setPos({ x: 0, y: 0 })
                setState('won')
              }}
            >
              Claim free Pro!
            </Button>
          </span>
        </>
      )}
    </div>
  )
}
