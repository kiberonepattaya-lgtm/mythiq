import { useEffect, useRef } from 'react'
import { usePrefs } from '../state/prefs'
import { audio } from '../lib/audio'

/** A thin equaliser along the bottom edge that moves with the music. */
export function MusicBars() {
  const { prefs } = usePrefs()
  const ref = useRef<HTMLCanvasElement>(null)
  const on = prefs.music && !prefs.focus && prefs.fx.bars

  useEffect(() => {
    const c = ref.current
    if (!on || !c || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    const buf = new Uint8Array(64)
    let raf = 0
    const resize = () => { c.width = window.innerWidth * devicePixelRatio; c.height = 48 * devicePixelRatio }
    resize()
    window.addEventListener('resize', resize)
    const draw = () => {
      const playing = (audio as unknown as { levels?: (b: Uint8Array) => boolean }).levels?.(buf) ?? false
      ctx.clearRect(0, 0, c.width, c.height)
      if (playing) {
        const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#9461ff'
        const n = 48
        const bw = c.width / n
        ctx.fillStyle = accent
        for (let i = 0; i < n; i++) {
          const v = buf[Math.floor((i / n) * 40)] / 255
          const h = Math.max(2, v * c.height * 0.95)
          ctx.globalAlpha = 0.18 + v * 0.4
          ctx.fillRect(i * bw + bw * 0.18, c.height - h, bw * 0.64, h)
        }
        ctx.globalAlpha = 1
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize) }
  }, [on])

  if (!on) return null
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 z-[30] h-12 w-full" />
}
