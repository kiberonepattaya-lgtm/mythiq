import { useEffect } from 'react'
import { usePrefs } from '../state/prefs'
import { activeTheme, type ThemeKey } from '../data/themes'

// Mouse effects: a themed sparkle trail, background parallax (--mx / --my), a soft glare that follows
// the cursor over cards, and a gentle 3D tilt on cards marked with the `tilt` class.

const TRAIL: Record<ThemeKey, { g: string[]; c: string }> = {
  default: { g: ['✦', '✧'], c: 'var(--accent2)' },
  halloween: { g: ['✶', '•', '🔥'], c: '#ff8a2a' },
  christmas: { g: ['❄', '❅', '✦'], c: '#ffffff' },
  space: { g: ['✦', '✧', '·'], c: '#9fb0ff' },
  ocean: { g: ['○', '◦', '°'], c: '#8ff0ff' },
  arcade: { g: ['■', '▪'], c: '#ff2e93' },
  forest: { g: ['✿', '❀', '🍃'], c: '#b9f27a' },
}

export function CursorFx() {
  const { prefs } = usePrefs()
  const key = activeTheme(prefs)

  // parallax + glare + tilt
  useEffect(() => {
    if (prefs.focus || !prefs.fx.cardfx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const root = document.documentElement
    let raf = 0
    let nx = 0
    let ny = 0
    const loop = () => { root.style.setProperty('--mx', String(nx)); root.style.setProperty('--my', String(ny)); raf = 0 }
    let tilted: HTMLElement | null = null
    const reset = () => { if (tilted) { tilted.style.transform = ''; tilted.style.transition = 'transform .4s ease'; tilted = null } }
    const onMove = (e: PointerEvent) => {
      nx = e.clientX / window.innerWidth - 0.5
      ny = e.clientY / window.innerHeight - 0.5
      if (!raf) raf = requestAnimationFrame(loop)
      const t = e.target as HTMLElement | null
      const card = t?.closest?.('.surface') as HTMLElement | null
      if (card && !card.closest('[role="dialog"]')) {
        const r = card.getBoundingClientRect()
        card.style.setProperty('--gx', `${e.clientX - r.left}px`)
        card.style.setProperty('--gy', `${e.clientY - r.top}px`)
      }
      const tilt = t?.closest?.('.tilt') as HTMLElement | null
      if (tilt) {
        const r = tilt.getBoundingClientRect()
        const px = (e.clientX - r.left) / r.width - 0.5
        const py = (e.clientY - r.top) / r.height - 0.5
        if (tilted && tilted !== tilt) reset()
        tilted = tilt
        tilt.style.transition = 'transform .08s linear'
        tilt.style.transform = `perspective(900px) rotateX(${(-py * 9).toFixed(2)}deg) rotateY(${(px * 11).toFixed(2)}deg) translateZ(0)`
      } else reset()
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => { window.removeEventListener('pointermove', onMove); if (raf) cancelAnimationFrame(raf); reset() }
  }, [prefs.focus, prefs.fx.cardfx])

  // sparkle trail (mouse only)
  useEffect(() => {
    if (prefs.focus || !prefs.fx.trail || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !window.matchMedia('(pointer: fine)').matches) return
    const t = TRAIL[key]
    let last = 0
    let lx = 0
    let ly = 0
    let live = 0
    const onMove = (e: PointerEvent) => {
      const now = performance.now()
      if (now - last < 50 || live > 16 || Math.hypot(e.clientX - lx, e.clientY - ly) < 14) return
      last = now; lx = e.clientX; ly = e.clientY
      const s = document.createElement('span')
      s.textContent = t.g[Math.floor(Math.random() * t.g.length)]
      s.setAttribute('aria-hidden', 'true')
      s.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;z-index:34;pointer-events:none;color:${t.c};font-size:${10 + Math.random() * 10}px;text-shadow:0 0 8px ${t.c};--dx:${(Math.random() - 0.5) * 40}px;animation:trail-pop .8s ease-out forwards`
      document.body.appendChild(s)
      live++
      window.setTimeout(() => { s.remove(); live-- }, 820)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [key, prefs.focus, prefs.fx.trail])

  return null
}
