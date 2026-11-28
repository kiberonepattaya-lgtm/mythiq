import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarCheck, ChevronsUp, Trophy } from 'lucide-react'
import { fxOn, type CelebrateDetail } from '../lib/fx'

interface Particle {
  x: number; y: number; vx: number; vy: number
  w: number; h: number; rot: number; vr: number; flip: number
  color: string; life: number; max: number; round: boolean
}

const MAX_PARTICLES = 380
const rand = (a: number, b: number) => a + Math.random() * (b - a)

function palette(): string[] {
  const cs = getComputedStyle(document.documentElement)
  const list = ['--accent', '--accent2', '--cyan', '--orange', '--good'].map((v) => cs.getPropertyValue(v).trim()).filter(Boolean)
  return list.length ? list : ['#9461ff', '#55ddf5', '#ff914d', '#3ddc97']
}

/** Fire `n` pieces from (x, y) in a cone centred on `angle` (degrees, 0 = right, -90 = up). */
function emit(out: Particle[], colors: string[], x: number, y: number, n: number, angle: number, spread: number, v0: number, v1: number) {
  for (let i = 0; i < n && out.length < MAX_PARTICLES; i++) {
    const a = ((angle + rand(-spread, spread)) * Math.PI) / 180
    const v = rand(v0, v1)
    const big = Math.random() < 0.3
    out.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      w: big ? rand(8, 11) : rand(5, 8), h: big ? rand(4, 6) : rand(3, 5),
      rot: rand(0, Math.PI * 2), vr: rand(-9, 9), flip: rand(0, Math.PI * 2),
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 0, max: rand(1.5, 2.6), round: Math.random() < 0.18,
    })
  }
}

function spawn(out: Particle[], d: CelebrateDetail) {
  const W = window.innerWidth
  const H = window.innerHeight
  const colors = palette()
  switch (d.kind) {
    case 'streak':
      emit(out, colors, d.x ?? W / 2, d.y ?? H * 0.58, 30, -90, 62, 380, 640)
      break
    case 'finish':
      emit(out, colors, W * 0.08, H * 0.92, 38, -62, 22, 720, 1050)
      emit(out, colors, W * 0.92, H * 0.92, 38, -118, 22, 720, 1050)
      break
    case 'perfect':
    case 'daily':
      emit(out, colors, W * 0.08, H * 0.92, 56, -62, 24, 740, 1100)
      emit(out, colors, W * 0.92, H * 0.92, 56, -118, 24, 740, 1100)
      emit(out, colors, W / 2, H * 0.2, 40, 90, 70, 120, 320)
      break
    case 'level':
    case 'achievement':
      emit(out, colors, W / 2, H * 0.1, 70, 90, 80, 260, 640)
      break
  }
}

const BANNER_ICON = { level: ChevronsUp, achievement: Trophy, daily: CalendarCheck } as const

/** Mounted once in Layout: a tiny canvas confetti engine plus the level-up / achievement / daily banner. Silent. */
export function Celebrations() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [banner, setBanner] = useState<{ id: number; kind: 'level' | 'achievement' | 'daily'; title: string; text?: string } | null>(null)
  const bannerTimer = useRef<number | undefined>(undefined)
  const idRef = useRef(0)

  useEffect(() => {
    const cv = canvas.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    const parts: Particle[] = []
    let raf = 0
    let last = 0
    let W = 0
    let H = 0

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      W = window.innerWidth
      H = window.innerHeight
      cv.width = Math.round(W * dpr)
      cv.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const stop = () => { cancelAnimationFrame(raf); raf = 0; parts.length = 0; ctx.clearRect(0, 0, W, H) }

    const tick = (t: number) => {
      if (!fxOn()) return stop()
      const dt = Math.min(0.034, (t - last) / 1000)
      last = t
      ctx.clearRect(0, 0, W, H)
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]
        p.life += dt
        p.vy += 980 * dt
        const drag = Math.max(0, 1 - 2.2 * dt)
        p.vx *= drag
        p.vy = Math.min(p.vy * (1 - 0.6 * dt), 620)
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.rot += p.vr * dt
        p.flip += 7 * dt
        if (p.life > p.max || p.y > H + 24) { parts.splice(i, 1); continue }
        const fade = p.life > p.max * 0.65 ? 1 - (p.life - p.max * 0.65) / (p.max * 0.35) : 1
        ctx.globalAlpha = Math.max(0, fade)
        ctx.fillStyle = p.color
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        if (p.round) {
          ctx.beginPath()
          ctx.arc(0, 0, p.h * 0.7, 0, Math.PI * 2)
          ctx.fill()
        } else {
          ctx.scale(1, Math.cos(p.flip))
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
        }
        ctx.restore()
      }
      ctx.globalAlpha = 1
      if (parts.length) raf = requestAnimationFrame(tick)
      else { raf = 0; ctx.clearRect(0, 0, W, H) }
    }

    const onCelebrate = (e: Event) => {
      const d = (e as CustomEvent<CelebrateDetail>).detail
      if (!d || !fxOn() || document.hidden) return
      spawn(parts, d)
      if (!raf && parts.length) { last = performance.now(); raf = requestAnimationFrame(tick) }
      if (d.kind === 'level' || d.kind === 'achievement' || d.kind === 'daily') {
        window.clearTimeout(bannerTimer.current)
        setBanner({ id: ++idRef.current, kind: d.kind, title: d.title ?? (d.kind === 'level' ? 'Level up!' : d.kind === 'daily' ? 'Daily complete' : 'Achievement unlocked'), text: d.text })
        bannerTimer.current = window.setTimeout(() => setBanner(null), 3400)
      }
    }

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('mythiq:celebrate', onCelebrate)
    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('mythiq:celebrate', onCelebrate)
      window.clearTimeout(bannerTimer.current)
      cancelAnimationFrame(raf)
    }
  }, [])

  const Icon = banner ? BANNER_ICON[banner.kind] : Trophy

  return (
    <>
      <canvas ref={canvas} aria-hidden="true" className="confetti-canvas pointer-events-none fixed inset-0 z-[96] h-full w-full" />
      <div className="celebrate-banner pointer-events-none fixed inset-x-0 top-20 z-[97] flex justify-center px-4" role="status">
        <AnimatePresence>
          {banner && (
            <motion.div
              key={banner.id}
              initial={{ opacity: 0, y: -36, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -18, scale: 0.97, transition: { duration: 0.22 } }}
              transition={{ type: 'spring', stiffness: 420, damping: 26 }}
              className="relative flex items-center gap-3 overflow-hidden rounded-2xl border border-accent/60 bg-bg2 px-5 py-3 shadow-xl"
            >
              <motion.span
                initial={{ scale: 0, rotate: -40 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 500, damping: 14, delay: 0.1 }}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-onaccent"
              >
                <Icon size={21} />
              </motion.span>
              <span className="block">
                <span className="block font-display text-base font-bold leading-tight">{banner.title}</span>
                {banner.text && <span className="block text-sm text-muted">{banner.text}</span>}
              </span>
              <motion.span aria-hidden className="absolute bottom-0 left-0 h-0.5 bg-accent" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: 3.2, ease: 'linear' }} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  )
}
