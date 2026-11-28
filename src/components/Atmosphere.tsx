import { memo, useMemo, type CSSProperties, type ReactNode } from 'react'
import { usePrefs } from '../state/prefs'
import { mulberry32 } from '../lib/random'
import { activeTheme } from '../data/themes'

function Bat({ scale }: { scale: number }) {
  return (
    <svg width={72 * scale} height={33 * scale} viewBox="0 0 44 20" style={{ animation: "flap 0.5s ease-in-out infinite", transformOrigin: "center", filter: "drop-shadow(0 0 6px rgb(255 122 26 / 0.45))" }} aria-hidden="true">
      <path d="M22 6c-2 0-3-3-4-4-1 3-3 4-6 4-4 0-8-2-11-5 1 5 2 8 5 10 2 1 4 0 6 2l3 5 2-5 2 2 2-2 2 5 3-5c2-2 4-1 6-2 3-2 4-5 5-10-3 3-7 5-11 5-3 0-5-1-6-4-1 1-2 4-4 4Z" fill="#2a1640" />
    </svg>
  )
}

const BATS = Array.from({ length: 5 }, (_, i) => {
  const r = mulberry32(i * 97 + 3)
  return { y: 8 + r() * 45, s: 0.6 + r() * 0.7, d: 18 + r() * 16, delay: -r() * 30 }
})

const EMBERS = Array.from({ length: 22 }, (_, i) => {
  const r = mulberry32(i * 31 + 11)
  return { x: r() * 100, size: 2 + r() * 3, d: 12 + r() * 14, delay: -r() * 20, dx: (r() - 0.5) * 120 }
})

const FLAKES = Array.from({ length: 46 }, (_, i) => {
  const r = mulberry32(i * 53 + 7)
  return { x: r() * 100, size: 2 + r() * 5, d: 9 + r() * 14, delay: -r() * 22, dx: (r() - 0.5) * 160, o: 0.4 + r() * 0.5 }
})
const LIGHTS = Array.from({ length: 18 }, (_, i) => ({ x: (i + 0.5) * (100 / 18), c: ['#ff4d5e', '#ffc857', '#4ade80', '#55ddf5'][i % 4], d: 1.6 + (i % 5) * 0.4, delay: -(i % 7) * 0.3 }))

const STARS = Array.from({ length: 90 }, (_, i) => {
  const r = mulberry32(i * 41 + 5)
  return { x: r() * 100, y: r() * 100, s: 1 + r() * 2.2, o: 0.3 + r() * 0.7, d: 2 + r() * 4, delay: -r() * 6 }
})
const MARINE_SNOW = Array.from({ length: 18 }, (_, i) => {
  const r = mulberry32(i * 89 + 21)
  return { x: r() * 100, size: 1.5 + r() * 2, d: 26 + r() * 22, delay: -r() * 40, dx: (r() - 0.5) * 70, o: 0.18 + r() * 0.22 }
})

/** Parallax wrapper: shifts with the cursor (--mx / --my from CursorFx) by `depth` px. */
const Depth = ({ depth, className = '', children }: { depth: number; className?: string; children: ReactNode }) => (
  <div className={`px atm-depth ${className}`} style={{ ['--k' as string]: `${depth}px` }}>{children}</div>
)

/** Aurora ribbon; colours are any CSS colours (soft, low alpha). */
const Aurora = ({ a1, a2, a3, style }: { a1: string; a2: string; a3: string; style?: CSSProperties }) => (
  <div className="atm-aurora" style={{ ['--a1' as string]: a1, ['--a2' as string]: a2, ['--a3' as string]: a3, ...style }} />
)

const COMETS = Array.from({ length: 3 }, (_, i) => ({ x: 60 + i * 18, y: 4 + i * 9, d: 9 + i * 5, delay: -i * 6 }))
const BUBBLES = Array.from({ length: 28 }, (_, i) => {
  const r = mulberry32(i * 67 + 13)
  return { x: r() * 100, size: 6 + r() * 22, d: 10 + r() * 14, delay: -r() * 24, dx: (r() - 0.5) * 80 }
})
const FIREFLIES = Array.from({ length: 34 }, (_, i) => {
  const r = mulberry32(i * 29 + 17)
  return { x: r() * 100, y: 25 + r() * 70, size: 3 + r() * 3, d: 5 + r() * 7, delay: -r() * 12, dx: (r() - 0.5) * 90, dy: -20 - r() * 60 }
})

const FISH = [{ y: 24, s: 1.1, d: 58, delay: -8 }, { y: 42, s: 0.8, d: 74, delay: -40 }, { y: 61, s: 1.4, d: 66, delay: -22 }, { y: 76, s: 0.9, d: 84, delay: -55 }]
const PIXELS = Array.from({ length: 14 }, (_, i) => {
  const r = mulberry32(i * 71 + 19)
  return { x: r() * 100, size: 6 + Math.floor(r() * 3) * 4, d: 16 + r() * 16, delay: -r() * 30, dx: (r() - 0.5) * 60, c: i % 2 ? 'rgb(255 46 147 / 0.7)' : 'rgb(0 240 255 / 0.65)' }
})
const LEAVES = Array.from({ length: 12 }, (_, i) => {
  const r = mulberry32(i * 47 + 23)
  return { x: r() * 100, d: 16 + r() * 14, delay: -r() * 28, dx: (r() - 0.5) * 140, c: ['#6fbf5a', '#9be7a8', '#ffb347', '#4e9a3c'][i % 4] }
})

const EYES = Array.from({ length: 7 }, (_, i) => {
  const r = mulberry32(i * 83 + 9)
  return { x: 6 + r() * 86, y: 52 + r() * 36, gap: 10 + r() * 8, d: 6 + r() * 9, delay: -r() * 14, size: 5 + r() * 4 }
})
const SPIDERS = [{ x: 18, drop: 22, d: 9, delay: 0, size: 26 }, { x: 62, drop: 30, d: 12, delay: -4, size: 34 }, { x: 86, drop: 18, d: 8, delay: -2, size: 22 }]
const GHOSTS = [{ y: 18, d: 38, delay: -4, size: 54 }, { y: 44, d: 52, delay: -26, size: 42 }, { y: 30, d: 46, delay: -14, size: 64 }]
const STONES = [60, 170, 330, 520, 700, 880, 1030, 1140]

function Web({ flip }: { flip?: boolean }) {
  return (
    <svg width="210" height="210" viewBox="0 0 100 100" className="absolute top-0 opacity-50" style={{ [flip ? 'right' : 'left']: 0, transform: flip ? 'scaleX(-1)' : undefined }} aria-hidden="true">
      <g stroke="#e8e0f5" strokeWidth="0.5" fill="none">
        <path d="M0 0 L100 0 M0 0 L92 30 M0 0 L70 70 M0 0 L30 92 M0 0 L0 100" />
        <path d="M0 24 Q20 22 24 0 M0 24 Q16 38 30 36" opacity="0" />
        <path d="M0 26 Q 22 22 26 0 M0 50 Q 42 42 50 0 M0 76 Q 64 62 76 0 M0 100 Q 84 80 100 0" />
        <path d="M9 9 Q24 22 9 31 M26 26 Q47 45 26 62 M40 40 Q70 70 40 90" opacity="0.6" />
      </g>
    </svg>
  )
}

/** Fixed, pointer-transparent background. Cheap CSS animation only. */
export const Atmosphere = memo(function Atmosphere() {
  const { prefs } = usePrefs()
  const h = prefs.halloween
  const x = prefs.christmas && !h
  const key = activeTheme(prefs)
  const embers = useMemo(() => EMBERS, [])
  if (prefs.focus || !prefs.fx.particles) return <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" style={{ background: 'var(--bg)' }} />

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0" style={{ background: 'var(--bg)' }} />
      {!prefs.focus && <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, color-mix(in srgb, var(--accent) 9%, transparent), transparent 42%)' }} />}
      {key === 'default' && !h && !x && (
        <>
          <div className="atm-blob animate-drift" style={{ left: '-12vmax', top: '-10vmax', width: '52vmax', height: '52vmax', background: 'radial-gradient(circle, color-mix(in srgb, var(--accent) 16%, transparent), transparent 68%)' }} />
          <div className="atm-blob animate-drift2" style={{ right: '-14vmax', bottom: '-16vmax', width: '58vmax', height: '58vmax', background: 'radial-gradient(circle, color-mix(in srgb, var(--cyan) 11%, transparent), transparent 68%)' }} />
          <div className="atm-blob animate-drift" style={{ left: '38%', top: '30%', width: '40vmax', height: '40vmax', animationDuration: '34s', animationDirection: 'reverse', background: 'radial-gradient(circle, color-mix(in srgb, var(--accent2) 8%, transparent), transparent 66%)' }} />
          <Aurora a1="color-mix(in srgb, var(--accent) 13%, transparent)" a2="color-mix(in srgb, var(--cyan) 9%, transparent)" a3="color-mix(in srgb, var(--accent2) 10%, transparent)" />
          <Depth depth={-6} className="atm-dark-only"><div className="atm-stars--far" style={{ opacity: 0.45 }} /></Depth>
          <Depth depth={-16} className="atm-dark-only"><div className="atm-stars--near" style={{ opacity: 0.5 }} /></Depth>
        </>
      )}
      {h && (
        <>
          <div className="absolute inset-x-0 bottom-0 h-[55vh] opacity-60" style={{ background: 'linear-gradient(to top, rgb(255 122 26 / 0.12), transparent)' }} />
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="absolute left-[-20%] w-[140%]"
              style={{
                bottom: `${i * 14 - 6}%`,
                height: '34vh',
                background: 'radial-gradient(ellipse 50% 50% at center, rgb(190 150 255 / 0.16), rgb(190 150 255 / 0.05) 55%, transparent 72%)',
                willChange: 'transform',
                animation: `fog ${26 + i * 9}s ease-in-out ${i % 2 ? 'alternate-reverse' : 'alternate'} infinite`,
              }}
            />
          ))}
          {BATS.map((b, i) => (
            <div
              key={i}
              className="absolute left-0"
              style={{
                top: 0,
                ['--y0' as string]: `${b.y}vh`,
                ['--s' as string]: b.s,
                animation: `fly ${b.d}s linear ${b.delay}s infinite`,
              }}
            >
              <Bat scale={1} />
            </div>
          ))}
          {embers.map((e, i) => (
            <span
              key={i}
              className="absolute bottom-[-10px] rounded-full"
              style={{
                left: `${e.x}%`,
                width: e.size,
                height: e.size,
                background: 'var(--orange)',
                boxShadow: '0 0 10px 2px var(--orange)',
                ['--dx' as string]: `${e.dx}px`,
                animation: `ember ${e.d}s linear ${e.delay}s infinite`,
              }}
            />
          ))}
        </>
      )}
      {h && (
        <>
          <Depth depth={-5}><div className="atm-stars--far" style={{ opacity: 0.35, animationDuration: '400s' }} /></Depth>
          <div className="absolute right-[10%] top-[8%] h-28 w-28 rounded-full" style={{ background: 'radial-gradient(circle at 35% 35%, #fff7d6, #f1d98a 55%, #b99a4a)', boxShadow: '0 0 70px 24px rgb(255 235 160 / 0.26)' }} />
          <Web />
          <Web flip />
          {SPIDERS.map((sp, i) => (
            <div key={i} className="absolute top-0 flex flex-col items-center" style={{ left: `${sp.x}%`, ['--drop' as string]: `${sp.drop}vh`, animation: `spider-bob ${sp.d}s ease-in-out ${sp.delay}s infinite` }}>
              <span className="-mt-[100vh] block w-px bg-white/30" style={{ height: '100vh' }} />
              <span style={{ fontSize: sp.size, lineHeight: 1, filter: 'drop-shadow(0 0 6px rgb(0 0 0 / 0.8))' }}>🕷️</span>
            </div>
          ))}
          {GHOSTS.map((g, i) => (
            <span key={i} className="absolute left-0" style={{ top: `${g.y}%`, fontSize: g.size, opacity: 0, filter: 'blur(0.5px) drop-shadow(0 0 14px rgb(200 180 255 / 0.6))', animation: `ghost-float ${g.d}s linear ${g.delay}s infinite` }}>👻</span>
          ))}
          {EYES.map((e, i) => (
            <span key={i} className="absolute flex" style={{ left: `${e.x}%`, top: `${e.y}%`, gap: e.gap, animation: `eyes-blink ${e.d}s ease-in-out ${e.delay}s infinite` }}>
              {[0, 1].map((k) => <span key={k} className="rounded-full" style={{ width: e.size, height: e.size * 0.7, background: '#ffcc33', boxShadow: '0 0 10px 3px rgb(255 190 40 / 0.8)' }} />)}
            </span>
          ))}
          <svg viewBox="0 0 1200 120" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-24 w-full" aria-hidden="true">
            <g fill="#04020a">
              <rect x="0" y="108" width="1200" height="12" />
              {STONES.map((x, i) => (i % 3 === 2
                ? <g key={i}><rect x={x} y={52 - (i % 2) * 8} width="7" height="60" /><rect x={x - 11} y={64 - (i % 2) * 8} width="29" height="7" /></g>
                : <path key={i} d={`M${x} 110 v-${34 + (i % 3) * 8} a15 15 0 0 1 30 0 v${34 + (i % 3) * 8} z`} />))}
              <path d="M980 112 C985 80 975 60 990 30 M984 70 C970 62 962 50 955 40 M988 52 C1002 44 1010 34 1016 24" stroke="#04020a" strokeWidth="6" fill="none" strokeLinecap="round" />
            </g>
          </svg>
          <div className="absolute inset-0 bg-white" style={{ animation: 'lightning 13s linear infinite' }} />
        </>
      )}
      {x && (
        <>
          <Aurora a1="rgb(90 235 170 / 0.14)" a2="rgb(110 200 255 / 0.10)" a3="rgb(232 56 79 / 0.06)" style={{ animationDuration: '40s' }} />
          <Depth depth={-5}><div className="atm-stars--far" style={{ opacity: 0.4, animationDuration: '420s' }} /></Depth>
          <div className="absolute inset-x-0 bottom-0 h-[40vh] opacity-60" style={{ background: 'linear-gradient(to top, rgb(232 56 79 / 0.10), transparent)' }} />
          {FLAKES.map((f, i) => (
            <span
              key={i}
              className="absolute top-0 rounded-full"
              style={{ left: `${f.x}%`, width: f.size + 1, height: f.size + 1, opacity: f.o, background: 'radial-gradient(circle, #fff 45%, rgb(255 255 255 / 0) 72%)', willChange: 'transform', ['--dx' as string]: `${f.dx}px`, animation: `snowfall ${f.d}s linear ${f.delay}s infinite` }}
            />
          ))}
          <div className="absolute inset-x-0 top-0 h-3">
            {LIGHTS.map((l, i) => (
              <span key={i} className="absolute top-1 h-2 w-2 rounded-full" style={{ left: `${l.x}%`, background: l.c, boxShadow: `0 0 12px 3px ${l.c}`, animation: `twinkle ${l.d}s ease-in-out ${l.delay}s infinite` }} />
            ))}
          </div>
        </>
      )}
      {key === 'space' && (
        <>
          <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 20% 10%, rgb(124 140 255 / 0.18), transparent 55%), radial-gradient(ellipse at 85% 80%, rgb(255 90 200 / 0.12), transparent 50%)' }} />
          <div className="atm-milky" />
          <Aurora a1="rgb(124 140 255 / 0.10)" a2="rgb(255 90 200 / 0.06)" a3="rgb(90 220 255 / 0.06)" style={{ animationDuration: '48s' }} />
          <Depth depth={-4}><div className="atm-stars--far" /></Depth>
          <Depth depth={-10}><div className="atm-stars" /></Depth>
          <Depth depth={-20}><div className="atm-stars--near" /></Depth>
          <div className="atm-planet" style={{ right: '7%', bottom: '9%', width: 92, height: 92, opacity: 0.55 }} />
          {STARS.map((st, i) => (
            <span key={i} className="absolute rounded-full bg-white" style={{ left: `${st.x}%`, top: `${st.y}%`, width: st.s, height: st.s, opacity: st.o, boxShadow: st.s > 2.4 ? '0 0 6px 1px rgb(200 210 255 / 0.55)' : undefined, animation: `twinkle ${st.d}s ease-in-out ${st.delay}s infinite` }} />
          ))}
          {COMETS.map((c, i) => (
            <span key={i} className="absolute h-px w-40 bg-gradient-to-l from-white/0 via-white/70 to-white" style={{ left: `${c.x}%`, top: `${c.y}%`, animation: `comet ${c.d}s linear ${c.delay}s infinite` }} />
          ))}
        </>
      )}
      {key === 'ocean' && (
        <>
          <div className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, rgb(39 197 232 / 0.14), transparent 35%, rgb(0 20 40 / 0.5))' }} />
          {[0, 1, 2].map((i) => (
            <div key={i} className="absolute top-0 h-[60vh] w-[30%]" style={{ left: `${i * 33 - 4}%`, willChange: 'transform, opacity', background: 'radial-gradient(ellipse 50% 100% at 50% 0%, rgb(150 240 255 / 0.2), rgb(150 240 255 / 0.06) 55%, transparent 80%)', animation: `caustic ${9 + i * 3}s ease-in-out ${-i * 2}s infinite` }} />
          ))}
          {MARINE_SNOW.map((m, i) => (
            <span key={i} className="absolute top-0 rounded-full" style={{ left: `${m.x}%`, width: m.size, height: m.size, opacity: m.o, background: '#d8f6ff', ['--dx' as string]: `${m.dx}px`, animation: `snowfall ${m.d}s linear ${m.delay}s infinite` }} />
          ))}
          <div className="atm-wave" style={{ bottom: 0 }} />
          <div className="atm-wave" style={{ bottom: 14, opacity: 0.6, animationDuration: '22s', animationDirection: 'reverse' }} />
          {FISH.map((f, i) => (
            <span key={i} className="atm-fish" style={{ top: `${f.y}%`, scale: String(f.s), animationDuration: `${f.d}s`, animationDelay: `${f.delay}s` }}><i style={{ animationDelay: `${f.delay / 4}s` }} /></span>
          ))}
          {BUBBLES.map((b, i) => (
            <span key={i} className="absolute bottom-[-30px] rounded-full border border-white/40" style={{ left: `${b.x}%`, width: b.size, height: b.size, background: 'radial-gradient(circle at 30% 30%, rgb(255 255 255 / 0.35), transparent 60%)', ['--dx' as string]: `${b.dx}px`, animation: `bubble-rise ${b.d}s linear ${b.delay}s infinite` }} />
          ))}
        </>
      )}
      {key === 'arcade' && (
        <>
          <div className="absolute inset-x-0 bottom-0 h-[55vh]" style={{ backgroundImage: 'linear-gradient(rgb(255 46 147 / 0.35) 1px, transparent 1px), linear-gradient(90deg, rgb(0 240 255 / 0.28) 1px, transparent 1px)', backgroundSize: '60px 60px', transform: 'perspective(420px) rotateX(58deg)', transformOrigin: 'bottom', maskImage: 'linear-gradient(to top, black, transparent)', WebkitMaskImage: 'linear-gradient(to top, black, transparent)', animation: 'grid-scroll 1.6s linear infinite' }} />
          <div className="absolute left-1/2 top-[14%] h-40 w-40 -translate-x-1/2 rounded-full opacity-60" style={{ background: 'linear-gradient(to bottom, #ffe14d, #ff2e93)', maskImage: 'repeating-linear-gradient(to bottom, black 0 12px, transparent 12px 15px)', WebkitMaskImage: 'repeating-linear-gradient(to bottom, black 0 12px, transparent 12px 15px)' }} />
          {PIXELS.map((p, i) => (
            <span key={i} className="atm-px" style={{ left: `${p.x}%`, width: p.size, height: p.size, background: p.c, ['--dx' as string]: `${p.dx}px`, animationDuration: `${p.d}s`, animationDelay: `${p.delay}s`, animationTimingFunction: 'steps(40, end)' }} />
          ))}
        </>
      )}
      {key === 'forest' && (
        <>
          <div className="absolute inset-x-0 bottom-0 h-[50vh]" style={{ background: 'linear-gradient(to top, rgb(20 70 35 / 0.45), transparent)' }} />
          <div className="atm-mist" style={{ bottom: '-6vh' }} />
          <div className="atm-mist" style={{ bottom: '8vh', ['--mist' as string]: 'rgb(190 240 200 / 0.05)', animationDuration: '62s', animationDirection: 'alternate-reverse' }} />
          {[8, 34, 62, 84].map((l, i) => (
            <div key={l} className="atm-ray" style={{ left: `${l}%`, width: 40 + (i % 2) * 36, animationDuration: `${9 + i * 2.5}s`, animationDelay: `${-i * 3}s` }} />
          ))}
          {LEAVES.map((lf, i) => (
            <span key={i} className="atm-leaf" style={{ left: `${lf.x}%`, background: lf.c, opacity: 0.55, ['--dx' as string]: `${lf.dx}px`, animationDuration: `${lf.d}s`, animationDelay: `${lf.delay}s` }} />
          ))}
          {FIREFLIES.map((f, i) => (
            <span key={i} className="absolute rounded-full" style={{ left: `${f.x}%`, top: `${f.y}%`, width: f.size, height: f.size, background: '#d9ff7a', boxShadow: '0 0 12px 3px rgb(217 255 122 / 0.8)', ['--dx' as string]: `${f.dx}px`, ['--dy' as string]: `${f.dy}px`, animation: `firefly ${f.d}s ease-in-out ${f.delay}s infinite` }} />
          ))}
        </>
      )}
      <div className="atm-vignette" />
      <div className="absolute inset-0 opacity-[0.07] mix-blend-overlay" style={{ backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")" }} />
    </div>
  )
})
