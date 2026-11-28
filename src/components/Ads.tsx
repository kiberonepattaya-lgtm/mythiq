import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Crown, Megaphone, X } from 'lucide-react'
import { Link, useRoute } from '../lib/router'
import { usePro } from '../state/pro'
import { useToast } from '../state/toast'
import { PRO_PERKS, TRIAL_DAYS, UPSELL_PERKS } from '../data/pro'
import { PERK_ICONS } from './perkIcons'
import { audio } from '../lib/audio'

/** Open the "go Pro" popup from anywhere. `feature` names what the user just ran into. */
export function openUpsell(feature?: string) {
  window.dispatchEvent(new CustomEvent('mythiq:upsell', { detail: { feature } }))
}

/* ---------------------------------- ads ---------------------------------- */

// Placeholder house ads for fictional brands — shown to free accounts only.
const ADS = [
  { brand: 'Nebula Noodles', line: 'Out-of-this-world instant ramen. Now with 30% more galaxy.', cta: 'Slurp now', hue: ['#FF914D', '#FF6FB5'] },
  { brand: 'OrbitRun Sneakers', line: 'Lightweight shoes for people who think the Moon is a short jog.', cta: 'Shop the drop', hue: ['#55DDF5', '#3A7BFF'] },
  { brand: 'DeepSea Coffee', line: 'Pressure-brewed at 4,000 metres. Tastes like bravery.', cta: 'Order a bag', hue: ['#3DDC97', '#1E8E6E'] },
  { brand: 'Quantum Quilts', line: 'Sleep in a superposition of cozy and cozier.', cta: 'Get cozy', hue: ['#B58AFF', '#6B3DFF'] },
]

/** A small sponsored banner. Renders nothing for Pro members. */
export function AdSlot({ slot = 0, className = '' }: { slot?: number; className?: string }) {
  const { isPro } = usePro()
  const ad = useMemo(() => ADS[(slot + Math.floor(Date.now() / 60000)) % ADS.length], [slot])
  if (isPro) return null
  return (
    <aside aria-label="Advertisement" className={`surface relative overflow-hidden rounded-2xl p-4 ${className}`}>
      <div aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: `linear-gradient(${ad.hue[0]}, ${ad.hue[1]})` }} />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pl-3">
        <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-muted"><Megaphone size={11} /> Ad</span>
        <div className="min-w-0 flex-1">
          <p className="font-display font-semibold">{ad.brand}</p>
          <p className="text-sm text-muted">{ad.line}</p>
        </div>
        <button type="button" onClick={() => openUpsell('an ad-free experience')} className="rounded-full border border-line px-3.5 py-1.5 text-sm font-medium hover:border-fg/30">{ad.cta}</button>
        <Link to="/pro" className="inline-flex items-center gap-1 text-xs font-medium text-accent2 hover:underline"><Crown size={12} /> Remove ads</Link>
      </div>
      <p className="mt-2 pl-3 text-[11px] text-muted/80">Fictional placeholder ad for demonstration.</p>
    </aside>
  )
}

/* -------------------------------- upsell popup ------------------------------- */

const LAST_KEY = 'mythiq:upsell:last'
const FIRST_DELAY = 45_000 // first nudge after 45 s on the site
const COOLDOWN = 4 * 60_000 // then at most one every 4 minutes
const QUIET = ['/pro', '/wallet', '/login']

function readLast(): number {
  try { return Number(sessionStorage.getItem(LAST_KEY)) || 0 } catch { return 0 }
}
function writeLast(t: number) {
  try { sessionStorage.setItem(LAST_KEY, String(t)) } catch { /* ignore */ }
}

export function UpsellPopup() {
  const { isPro, trialAvailable, startTrial } = usePro()
  const toast = useToast()
  const { path } = useRoute()
  const [open, setOpen] = useState(false)
  const [feature, setFeature] = useState<string | null>(null)
  const focus = typeof document !== 'undefined' && document.documentElement.dataset.focus === 'on'
  const born = useRef(Date.now())
  const pathRef = useRef(path)
  pathRef.current = path

  // Timed nudges for free accounts.
  useEffect(() => {
    if (isPro) { setOpen(false); return }
    const id = window.setInterval(() => {
      const t = Date.now()
      if (QUIET.includes(pathRef.current)) return
      if (document.documentElement.dataset.focus === 'on') return // Focus mode: no interruptions
      if (t - born.current < FIRST_DELAY) return
      if (t - readLast() < COOLDOWN) return
      writeLast(t)
      setFeature(null)
      setOpen(true)
    }, 5000)
    return () => window.clearInterval(id)
  }, [isPro])

  // Explicit opens (a locked feature was tapped).
  useEffect(() => {
    const on = (e: Event) => {
      if (isPro) return
      setFeature((e as CustomEvent<{ feature?: string }>).detail?.feature ?? null)
      writeLast(Date.now())
      setOpen(true)
    }
    window.addEventListener('mythiq:upsell', on)
    return () => window.removeEventListener('mythiq:upsell', on)
  }, [isPro])

  useEffect(() => { if (open) audio.sfx('open') }, [open])
  useEffect(() => {
    if (!open) return
    const on = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [open])

  useEffect(() => setOpen(false), [path])

  return (
    <AnimatePresence>
      {open && !isPro && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <motion.div
            role="dialog" aria-modal="true" aria-label="Upgrade to MYTHIQ Pro"
            initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={focus ? { duration: 0 } : { type: 'spring', stiffness: 300, damping: 28 }}
            className="surface fixed left-1/2 top-1/2 z-[85] max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto !bg-bg2 p-6 shadow-2xl sm:p-7"
            style={{ borderRadius: '1.75rem' }}
          >
            <button onClick={() => setOpen(false)} aria-label="Close" className="absolute right-4 top-4 rounded-full p-2 text-muted hover:bg-fg/10 hover:text-fg"><X size={18} /></button>
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/15 text-accent2"><Crown size={22} /></div>
            <h2 className="display-l !text-3xl">{feature ? <>Unlock <span className="text-gradient">{feature}</span></> : <>Go <span className="text-gradient">Pro</span></>}</h2>
            <p className="mt-2 text-sm text-muted">{feature ? 'This is part of MYTHIQ Pro. Here is what else comes with it.' : 'Enjoying MYTHIQ? Get more from every fact.'}</p>
            <ul className="mt-5 space-y-3 text-sm">
              {UPSELL_PERKS.map((id) => {
                const p = PRO_PERKS.find((x) => x.id === id)
                if (!p) return null
                const Icon = PERK_ICONS[id]
                return (
                  <li key={id} className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent2"><Icon size={16} aria-hidden /></span>
                    <span><b className="font-semibold">{p.title}</b><span className="block text-xs text-muted">{p.text}</span></span>
                  </li>
                )
              })}
            </ul>
            <div className="mt-6 flex flex-col gap-2.5">
              {trialAvailable && (
                <button
                  onClick={() => { startTrial(); setOpen(false); toast({ kind: 'success', title: 'Pro trial started', text: `Enjoy ${TRIAL_DAYS} days of MYTHIQ Pro — free.` }) }}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-accent px-6 py-3 font-display font-semibold text-onaccent hover:brightness-110"
                >
                  <Crown size={16} /> Start {TRIAL_DAYS}-day free trial
                </button>
              )}
              <Link to="/pro" onClick={() => setOpen(false)} className={`inline-flex items-center justify-center rounded-full px-6 py-3 font-display font-semibold ${trialAvailable ? 'border border-line hover:border-fg/30' : 'bg-accent text-onaccent hover:brightness-110'}`}>See all perks &amp; plans</Link>
              <button onClick={() => setOpen(false)} className="py-1.5 text-sm text-muted hover:text-fg">Maybe later</button>
            </div>
            <p className="mt-2 text-center text-[11px] text-muted">Play-money demo: payments are simulated and no real money is charged.</p>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
