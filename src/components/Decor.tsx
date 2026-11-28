import { memo, type CSSProperties, type ReactNode } from 'react'
import { usePrefs } from '../state/prefs'
import { activeTheme } from '../data/themes'
import { mulberry32 } from '../lib/random'

// Per-theme scenery (replaces the generic blurred circles). Layers move slightly with the cursor
// (--mx / --my are set by CursorFx) for a little depth.

const k = (px: number): CSSProperties => ({ ['--k' as string]: `${px}px` })
const Layer = ({ depth, className = '', children }: { depth: number; className?: string; children: ReactNode }) => (
  <div className={`px absolute inset-0 ${className}`} style={k(depth)}>{children}</div>
)

const GLYPHS = Array.from({ length: 16 }, (_, i) => {
  const r = mulberry32(i * 37 + 3)
  return { g: ['?', '!', '✦', '◆', '∞', '∑', 'π'][i % 7], x: r() * 96, y: r() * 90, s: 16 + r() * 26, d: 7 + r() * 9, delay: -r() * 12, o: 0.08 + r() * 0.12 }
})
const LEAVES = Array.from({ length: 14 }, (_, i) => {
  const r = mulberry32(i * 19 + 5)
  return { g: ['🍃', '🍂', '🍃'][i % 3], x: r() * 100, s: 16 + r() * 14, d: 12 + r() * 12, delay: -r() * 20, dx: (r() - 0.5) * 160 }
})
const SPRITES = Array.from({ length: 7 }, (_, i) => {
  const r = mulberry32(i * 61 + 2)
  return { k: i % 3, y: 8 + r() * 70, s: 3 + (i % 2), d: 26 + r() * 30, delay: -r() * 40 }
})
const PIXEL_STARS = Array.from({ length: 40 }, (_, i) => {
  const r = mulberry32(i * 13 + 8)
  return { x: r() * 100, y: r() * 60, d: 1.5 + r() * 3, delay: -r() * 4, c: ['#fff', '#00f0ff', '#ff2e93', '#ffe14d'][i % 4] }
})

function Invader({ size }: { size: number }) {
  const rows = ['00100000100', '00010001000', '00111111100', '01101110110', '11111111111', '10111111101', '10100000101', '00011011000']
  return (
    <svg width={11 * size} height={8 * size} viewBox="0 0 11 8" shapeRendering="crispEdges" aria-hidden="true">
      {rows.flatMap((row, y) => [...row].map((c, x) => (c === '1' ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#00f0ff" /> : null)))}
    </svg>
  )
}
const Pac = ({ size }: { size: number }) => <span className="block rounded-full" style={{ width: size * 8, height: size * 8, background: 'conic-gradient(from 30deg, transparent 0 60deg, #ffe14d 60deg 300deg, transparent 300deg)' }} />
const Ghost = ({ size }: { size: number }) => <span className="block" style={{ width: size * 8, height: size * 8, background: '#ff2e93', borderRadius: '50% 50% 0 0', clipPath: 'polygon(0 0,100% 0,100% 100%,80% 80%,60% 100%,40% 80%,20% 100%,0 80%)' }} />

const PINES = Array.from({ length: 16 }, (_, i) => ({ x: i * 6.6 - 2, h: 90 + ((i * 37) % 70), w: 56 + ((i * 23) % 30), back: i % 2 === 0 }))
const XTREES = [5, 22, 47, 71, 90]

/** Scenery behind the page. Rendered only when focus mode is off. */
export const Decor = memo(function Decor() {
  const { prefs } = usePrefs()
  if (prefs.focus || !prefs.fx.decor) return null
  const key = activeTheme(prefs)

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-[9] overflow-hidden">
      {key === 'default' && (
        <Layer depth={-14}>
          <div className="absolute inset-0" style={{ backgroundImage: 'radial-gradient(color-mix(in srgb, var(--fg) 9%, transparent) 1px, transparent 1.5px)', backgroundSize: '30px 30px', maskImage: 'linear-gradient(to bottom, black, transparent 85%)', WebkitMaskImage: 'linear-gradient(to bottom, black, transparent 85%)' }} />
          {GLYPHS.map((g, i) => (
            <span key={i} className="absolute font-display font-bold text-accent2" style={{ left: `${g.x}%`, top: `${g.y}%`, fontSize: g.s, opacity: g.o, animation: `glyph-float ${g.d}s ease-in-out ${g.delay}s infinite` }}>{g.g}</span>
          ))}
        </Layer>
      )}

      {key === 'space' && (
        <>
          <Layer depth={-30}>
            <svg className="absolute -bottom-24 -right-24 h-[34rem] w-[34rem]" viewBox="0 0 200 200">
              <defs>
                <radialGradient id="pl" cx="35%" cy="30%"><stop offset="0" stopColor="#d9c9ff" /><stop offset="0.5" stopColor="#7c8cff" /><stop offset="1" stopColor="#1a1b52" /></radialGradient>
                <radialGradient id="pl-glow"><stop offset="0.55" stopColor="#8d9bff" stopOpacity="0.35" /><stop offset="1" stopColor="#8d9bff" stopOpacity="0" /></radialGradient>
                <linearGradient id="pl-shade" x1="0.2" y1="0.15" x2="0.9" y2="0.95"><stop offset="0.45" stopColor="#05060f" stopOpacity="0" /><stop offset="1" stopColor="#05060f" stopOpacity="0.7" /></linearGradient>
                <linearGradient id="pl-band" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.12" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
              </defs>
              <circle cx="100" cy="100" r="74" fill="url(#pl-glow)" />
              <ellipse cx="100" cy="100" rx="98" ry="22" fill="none" stroke="#b9c1ff" strokeOpacity="0.55" strokeWidth="5" transform="rotate(-18 100 100)" />
              <circle cx="100" cy="100" r="52" fill="url(#pl)" />
              <ellipse cx="100" cy="92" rx="50" ry="7" fill="url(#pl-band)" transform="rotate(-18 100 100)" />
              <ellipse cx="100" cy="112" rx="48" ry="5" fill="url(#pl-band)" transform="rotate(-18 100 100)" />
              <circle cx="100" cy="100" r="52" fill="url(#pl-shade)" />
              <ellipse cx="100" cy="100" rx="98" ry="22" fill="none" stroke="#e6e9ff" strokeOpacity="0.8" strokeWidth="5" strokeDasharray="0 150 160 600" transform="rotate(-18 100 100)" />
            </svg>
          </Layer>
          <Layer depth={-14}>
            <div className="absolute left-[7%] top-[14%] h-16 w-16 rounded-full" style={{ background: 'radial-gradient(circle at 35% 30%, #fff, #b7bcd9 55%, #5b5f7d)', boxShadow: '0 0 30px rgb(160 170 255 / 0.4)', animation: 'glyph-float 16s ease-in-out infinite' }} />
            <div className="absolute left-[12%] top-[18%] h-5 w-5 rounded-full" style={{ background: 'radial-gradient(circle at 35% 30%, #ffd9b0, #c46b3c)', animation: 'glyph-float 11s ease-in-out -4s infinite' }} />
          </Layer>
        </>
      )}

      {key === 'ocean' && (
        <>
          <Layer depth={-22}>
            {[18, 46, 74].map((x, i) => (
              <svg key={x} className="absolute top-[20%] h-24 w-20" style={{ left: `${x}%`, animation: `jelly ${6 + i * 1.7}s ease-in-out ${-i * 2}s infinite` }} viewBox="0 0 60 80">
                <path d="M6 34 Q6 4 30 4 Q54 4 54 34 Z" fill="#9ff3ff" fillOpacity="0.35" stroke="#9ff3ff" strokeOpacity="0.7" />
                <g stroke="#9ff3ff" strokeOpacity="0.6" fill="none" strokeLinecap="round"><path d="M14 34 q-4 14 2 24" /><path d="M24 34 q4 16 -2 36" /><path d="M36 34 q-4 16 2 36" /><path d="M46 34 q4 14 -2 24" /></g>
              </svg>
            ))}
          </Layer>
          <Layer depth={-10} className="!top-auto h-56">
            <svg className="absolute inset-x-0 bottom-0 h-full w-full" viewBox="0 0 1200 220" preserveAspectRatio="none">
              <path d="M0 220 L0 180 Q150 150 300 190 T600 175 T900 190 T1200 170 L1200 220Z" fill="#0b3a52" />
              {Array.from({ length: 22 }, (_, i) => (
                <path key={i} d={`M${30 + i * 55} 215 q-18 -40 0 -80 q18 -40 0 -80`} fill="none" stroke={i % 3 ? '#2e9e6b' : '#4fd08a'} strokeWidth="9" strokeLinecap="round" opacity="0.8" style={{ transformOrigin: `${30 + i * 55}px 215px`, animation: `sway ${4 + (i % 5)}s ease-in-out ${-i * 0.4}s infinite` }} />
              ))}
              <g fill="#ff7a6b" opacity="0.85"><circle cx="150" cy="200" r="14" /><circle cx="170" cy="190" r="10" /><circle cx="660" cy="205" r="16" /><circle cx="690" cy="192" r="11" /><circle cx="1040" cy="200" r="14" /></g>
            </svg>
          </Layer>
        </>
      )}

      {key === 'arcade' && (
        <>
          <Layer depth={-12}>
            {PIXEL_STARS.map((s, i) => <span key={i} className="absolute h-1 w-1" style={{ left: `${s.x}%`, top: `${s.y}%`, background: s.c, animation: `twinkle ${s.d}s steps(2) ${s.delay}s infinite` }} />)}
            <p className="absolute left-1/2 top-24 -translate-x-1/2 font-display text-xs tracking-[0.5em] text-accent opacity-60">HI-SCORE 099999</p>
          </Layer>
          <Layer depth={-22}>
            {SPRITES.map((s, i) => (
              <div key={i} className="absolute left-0" style={{ top: `${s.y}%`, opacity: 0.45, animation: `sprite-run ${s.d}s linear ${s.delay}s infinite` }}>
                {s.k === 0 ? <Invader size={s.s} /> : s.k === 1 ? <Pac size={s.s} /> : <Ghost size={s.s} />}
              </div>
            ))}
          </Layer>
        </>
      )}

      {key === 'forest' && (
        <>
          <Layer depth={-36} className="!top-auto h-[56vh]">
            <svg className="absolute inset-x-0 bottom-0 h-full w-full" viewBox="0 0 1200 300" preserveAspectRatio="none">
              <defs><linearGradient id="ridge-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d5a33" stopOpacity="0.55" /><stop offset="1" stopColor="#0d2d19" stopOpacity="0.2" /></linearGradient></defs>
              <path d="M0 300 L0 150 Q120 110 240 140 T480 120 T720 150 T960 105 T1200 135 L1200 300Z" fill="url(#ridge-fade)" />
            </svg>
          </Layer>
          <Layer depth={-26} className="!top-auto h-[46vh]">
            <svg className="absolute inset-x-0 bottom-0 h-full w-full" viewBox="0 0 1200 300" preserveAspectRatio="none">
              {PINES.filter((p) => p.back).map((p, i) => <path key={i} d={`M${p.x * 12} 300 L${p.x * 12 + p.w / 2} ${300 - p.h * 1.6} L${p.x * 12 + p.w} 300Z`} fill="#0d2d19" />)}
              {PINES.filter((p) => !p.back).map((p, i) => <path key={i} d={`M${p.x * 12} 300 L${p.x * 12 + p.w / 2} ${300 - p.h * 1.9} L${p.x * 12 + p.w} 300Z`} fill="#081c10" />)}
              <rect x="0" y="286" width="1200" height="14" fill="#06140c" />
            </svg>
          </Layer>
          <Layer depth={-8}>
            {LEAVES.map((l, i) => <span key={i} className="absolute -top-8" style={{ left: `${l.x}%`, fontSize: l.s, opacity: 0.7, ['--dx' as string]: `${l.dx}px`, animation: `leaf-fall ${l.d}s linear ${l.delay}s infinite` }}>{l.g}</span>)}
            <span className="absolute bottom-3 left-[6%] text-5xl" style={{ filter: 'drop-shadow(0 0 10px rgb(255 120 80 / 0.5))' }}>🍄</span>
            <span className="absolute bottom-2 right-[10%] text-4xl">🍄</span>
          </Layer>
        </>
      )}

      {key === 'halloween' && (
        <Layer depth={-12} className="!top-auto h-28">
          {[8, 24, 44, 66, 86].map((x, i) => (
            <span key={x} className="absolute bottom-3" style={{ left: `${x}%`, fontSize: 38 + (i % 3) * 14, filter: 'drop-shadow(0 0 18px rgb(255 122 26 / 0.85))', animation: `flicker ${3 + i}s infinite` }}>🎃</span>
          ))}
        </Layer>
      )}

      {key === 'christmas' && (
        <>
          <Layer depth={-18} className="!top-auto h-[34vh]">
            <svg className="absolute inset-x-0 bottom-0 h-full w-full" viewBox="0 0 1200 260" preserveAspectRatio="none">
              {XTREES.map((x, i) => (
                <g key={x} transform={`translate(${x * 12} ${20 + (i % 2) * 24})`}>
                  <path d="M0 200 L40 90 L-40 90Z M0 120 L34 40 L-34 40Z M0 60 L26 -10 L-26 -10Z" fill="#0f4a2a" transform="translate(0 20)" />
                  {[[-18, 100, '#ff4d5e'], [16, 90, '#ffc857'], [-8, 60, '#55ddf5'], [10, 38, '#ff4d5e'], [0, 4, '#ffc857']].map(([dx, dy, c], j) => <circle key={j} cx={dx as number} cy={(dy as number) + 40} r="4" fill={c as string} style={{ animation: `twinkle ${1.4 + j * 0.3}s ease-in-out ${-j * 0.4}s infinite` }} />)}
                </g>
              ))}
              <path d="M0 260 L0 190 Q200 130 420 190 T820 180 T1200 170 L1200 260Z" fill="#e8f1f5" opacity="0.92" />
              <path d="M0 260 L0 225 Q300 190 600 228 T1200 215 L1200 260Z" fill="#cfe0e8" />
            </svg>
          </Layer>
          <Layer depth={-10}>
            <span className="absolute left-[6%] top-[16%] text-4xl" style={{ filter: 'drop-shadow(0 0 16px rgb(255 220 120 / 0.9))', animation: 'twinkle 3s ease-in-out infinite' }}>⭐</span>
          </Layer>
        </>
      )}
    </div>
  )
})
