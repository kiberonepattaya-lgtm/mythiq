import { useEffect, useMemo, useRef, useState } from 'react'
import { usePrefs } from '../state/prefs'
import { useDispatch } from '../state/progress'
import { emitQuest } from '../data/quests'
import { activeTheme, type ThemeKey } from '../data/themes'
import { audio, type Sfx } from '../lib/audio'
import { mulberry32 } from '../lib/random'
import { useToast } from '../state/toast'
import { useRoute } from '../lib/router'
import { usePro } from '../state/pro'
import { CRITTER_CAP, SURGE, SURGE_GAP } from '../data/pro'

// Little creatures that roam the page. They react to the cursor (some come close, some run away),
// and clicking one pops it, plays a sound and gives 1 XP (max 30 XP a day from this).

type Mood = 'follow' | 'flee' | 'wander'
interface Kind { icons: string[]; mood: Mood; sfx: string; burst: string[]; label: string }

const KINDS: Record<ThemeKey, Kind> = {
  default: { icons: ['💡', '✨', '❓', '📚', '🔭'], mood: 'wander', sfx: 'pop', burst: ['✦', '✧', '★'], label: 'idea' },
  halloween: { icons: ['👻', '🦇', '🕷️', '💀', '🎃'], mood: 'flee', sfx: 'poof', burst: ['💨', '☠', '✶'], label: 'spooky thing' },
  christmas: { icons: ['🎁', '⭐', '🔔', '⛄', '🎄'], mood: 'wander', sfx: 'achieve', burst: ['❄', '✦', '❅'], label: 'present' },
  space: { icons: ['🛸', '☄️', '🪐', '🚀', '🌟'], mood: 'flee', sfx: 'pop', burst: ['✦', '★', '✧'], label: 'space object' },
  ocean: { icons: ['🐟', '🐠', '🐙', '🐡', '🦀'], mood: 'follow', sfx: 'pop', burst: ['○', '◌', '°'], label: 'sea creature' },
  arcade: { icons: ['👾', '🍒', '🪙', '🕹️', '⭐'], mood: 'wander', sfx: 'coin', burst: ['■', '▪', '◆'], label: 'pickup' },
  forest: { icons: ['🦋', '🐦', '🐿️', '🍄', '🦊'], mood: 'follow', sfx: 'pop', burst: ['✿', '❀', '🍃'], label: 'forest friend' },
}

const capKey = 'mythiq:critter-xp'
/** Takes up to n XP from today's allowance (30 a day, 60 for Pro). Returns how much was actually granted. */
function takeXp(n: number, CAP: number): number {
  try {
    const today = new Date().toISOString().slice(0, 10)
    const raw = JSON.parse(localStorage.getItem(capKey) || '{}') as { d?: string; n?: number }
    const used = raw.d === today ? raw.n ?? 0 : 0
    const give = Math.max(0, Math.min(n, CAP - used))
    if (give) localStorage.setItem(capKey, JSON.stringify({ d: today, n: used + give }))
    return give
  } catch { return 0 }
}

interface Pop { id: number; x: number; y: number; glyphs: string[]; label: string; gold?: boolean }

const CHEERS = ['Nice!', 'Got it!', 'Pop!', 'Sweet!', 'Yes!']
const firstLuckyDelay = () => 25_000 + Math.random() * 25_000

export function Critters() {
  const { prefs } = usePrefs()
  const dispatch = useDispatch()
  const toast = useToast()
  const { isPro } = usePro()
  const CAP = isPro ? CRITTER_CAP.pro : CRITTER_CAP.free
  const SURGE_MS = isPro ? SURGE.pro.ms : SURGE.free.ms
  const SURGE_MULT = isPro ? SURGE.pro.mult : SURGE.free.mult
  const gap = isPro ? SURGE_GAP.pro : SURGE_GAP.free
  const key = activeTheme(prefs)
  const kind = KINDS[key]
  const [gone, setGone] = useState<Record<number, number>>({})
  const [pops, setPops] = useState<Pop[]>([])
  const [now, setNow] = useState(() => Date.now())
  const [surgeUntil, setSurgeUntil] = useState(0)
  const [luckyAt, setLuckyAt] = useState(() => Date.now() + firstLuckyDelay())
  const popId = useRef(0)
  const luckyY = useRef(20 + Math.random() * 55)
  const { path } = useRoute()
  const enabled = !prefs.focus && prefs.fx.critters && path !== '/game'

  const specs = useMemo(() => {
    const r = mulberry32(key.length * 97 + 11)
    // slow, gentle drift: roughly three to four minutes to cross the screen
    return kind.icons.map((icon, i) => ({ icon, y: 14 + (i * 70) / kind.icons.length + r() * 8, dur: 170 + r() * 90, delay: -r() * 200, bob: 6 + r() * 4, rev: i % 2 === 1 }))
  }, [key, kind])

  useEffect(() => { setGone({}); }, [key])
  useEffect(() => {
    if (!enabled) return
    const id = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [enabled])

  if (!enabled) return null

  const surge = surgeUntil > now
  const mult = surge ? SURGE_MULT : 1
  const luckyShown = !surge && now >= luckyAt

  const addPop = (e: React.MouseEvent, label: string, glyphs: string[], gold?: boolean) => {
    const id = ++popId.current
    setPops((p) => [...p.slice(-5), { id, x: e.clientX, y: e.clientY, glyphs, label, gold }])
    window.setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1100)
  }

  const hit = (i: number, e: React.MouseEvent) => {
    e.stopPropagation()
    const got = takeXp(mult, CAP)
    if (got) dispatch({ t: 'xp', n: got })
    emitQuest({ type: 'critter-pop' })
    audio.sfx(kind.sfx as Sfx)
    addPop(e, got ? `+${got} XP` : 'Maxed for today', kind.burst)
    setGone((g) => ({ ...g, [i]: Date.now() }))
    window.setTimeout(() => setGone((g) => { const n = { ...g }; delete n[i]; return n }), 8000)
  }

  const lucky = (e: React.MouseEvent) => {
    e.stopPropagation()
    const t = Date.now()
    const bonus = takeXp(isPro ? 10 : 5, CAP)
    if (bonus) dispatch({ t: 'xp', n: bonus })
    audio.sfx('achieve')
    addPop(e, bonus ? `Luck Surge! +${bonus} XP` : 'Luck Surge!', ['✦', '★', '✧', '🍀'], true)
    setSurgeUntil(t + SURGE_MS)
    setLuckyAt(t + SURGE_MS + gap.base + Math.random() * gap.span)
    luckyY.current = 20 + Math.random() * 55
    toast({ kind: 'success', title: 'Luck Surge!', text: `For ${SURGE_MS / 1000} seconds every creature you pop is worth ${SURGE_MULT} XP${isPro ? ' (Pro surge)' : ''}.` })
  }

  const left = Math.max(0, surgeUntil - now)

  return (
    <div className="pointer-events-none fixed inset-0 z-[35] overflow-hidden" aria-hidden={false}>
      {specs.map((s, i) => (
        <div key={`${key}-${i}`} className="critter-lane pointer-events-none absolute left-0" style={{ top: `${s.y}%`, animation: `critter-x ${s.dur}s linear ${s.delay}s infinite ${s.rev ? 'reverse' : 'normal'}`, willChange: 'transform' }}>
          <button
            onClick={(e) => hit(i, e)}
            tabIndex={-1}
            aria-label={`Pop the ${kind.label} (+${mult} XP)`}
            className="select-none p-4 text-[2.2rem] leading-none transition-opacity duration-300"
            style={{ opacity: gone[i] ? 0 : 0.95, pointerEvents: gone[i] ? 'none' : 'auto', animation: `critter-bob ${s.bob}s ease-in-out infinite` }}
          >
            <span className="critter-emoji block" style={surge ? { filter: 'drop-shadow(0 0 10px #ffd24a)' } : undefined}>{s.icon}</span>
          </button>
        </div>
      ))}
      {luckyShown && (
        <div className="critter-lane pointer-events-none absolute left-0" style={{ top: `${luckyY.current}%`, animation: 'critter-x 120s linear infinite', willChange: 'transform' }}>
          <button onClick={lucky} tabIndex={-1} aria-label="Catch the lucky clover for a Luck Surge" title="Lucky clover!" className="select-none p-5 text-[2.6rem] leading-none" style={{ pointerEvents: 'auto', animation: 'critter-bob 4s ease-in-out infinite' }}>
            <span className="critter-emoji block" style={{ animation: 'luck-glow 1.6s ease-in-out infinite' }}>🍀</span>
          </button>
        </div>
      )}
      {surge && (
        <div className="pointer-events-none fixed bottom-24 left-4 w-56 rounded-xl border border-[#ffd24a]/60 bg-bg2/95 px-3 py-2 shadow-lg" role="status" aria-live="polite">
          <p className="flex items-center justify-between font-display text-sm font-semibold"><span>🍀 Luck Surge ×{SURGE_MULT}</span><span className="font-mono text-xs text-muted">{Math.ceil(left / 1000)}s</span></p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fg/10"><div className="h-full rounded-full bg-[#ffd24a]" style={{ width: `${(left / SURGE_MS) * 100}%`, transition: 'width 0.5s linear' }} /></div>
        </div>
      )}
      {pops.map((p) => (
        <div key={p.id} className="pointer-events-none fixed" style={{ left: p.x, top: p.y }}>
          {p.glyphs.concat(p.glyphs).map((g, j) => (
            <span key={j} className="absolute text-lg" style={{ color: p.gold ? '#ffd24a' : 'var(--accent2)', ['--a' as string]: `${(j / (p.glyphs.length * 2)) * 360}deg`, animation: 'burst 0.9s ease-out forwards' }}>{g}</span>
          ))}
          <span className="absolute -top-2 left-0 whitespace-nowrap font-display text-sm font-bold" style={{ color: p.gold ? '#ffd24a' : 'var(--orange)', textShadow: '0 1px 4px rgb(0 0 0 / .6)', animation: 'xp-rise 1.1s ease-out forwards' }}>{p.gold ? p.label : `${CHEERS[p.id % CHEERS.length]} ${p.label}`}</span>
        </div>
      ))}
    </div>
  )
}
