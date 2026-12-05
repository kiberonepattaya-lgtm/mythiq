// Speed streaks around the edge of the view (a cheap stand-in for motion blur). k = 0..1 how fast we go.

export function speedLines(ctx: CanvasRenderingContext2D, w: number, h: number, k: number, t: number) {
  if (k <= 0.02) return
  const cx = w / 2
  const cy = h / 2
  const R = Math.hypot(cx, cy)
  ctx.save()
  ctx.lineCap = 'round'
  const n = 34
  for (let i = 0; i < n; i++) {
    // each streak has its own angle, speed and phase; it flies outward and fades
    const a = (i * 2.399963 + Math.floor(t * 0.7 + i * 0.37) * 1.7) % (Math.PI * 2)
    const ph = (t * (1.1 + (i % 5) * 0.23) + i * 0.173) % 1
    const r0 = R * (0.55 + 0.4 * ph)
    const len = R * (0.05 + 0.14 * k) * (0.6 + ph)
    const x0 = cx + Math.cos(a) * r0 * (w / h > 1 ? 1 : 0.8)
    const y0 = cy + Math.sin(a) * r0 * 0.78
    const x1 = cx + Math.cos(a) * (r0 + len) * (w / h > 1 ? 1 : 0.8)
    const y1 = cy + Math.sin(a) * (r0 + len) * 0.78
    ctx.strokeStyle = `rgba(255,255,255,${(0.05 + 0.2 * k) * Math.sin(ph * Math.PI)})`
    ctx.lineWidth = Math.max(1, (w / 900) * (1 + k * 1.5))
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
  }
  ctx.restore()
}
