// Fly & Drive 3D: small shared drawing helpers (HUD glass cards, cached glow sprites, fonts).
// Used by the F1 HUD (f1hud.ts) and the aircraft instruments (instruments.ts). No allocation per frame once warm.

export const FONT = '"Space Grotesk", "Segoe UI", system-ui, sans-serif'
export const TAU = Math.PI * 2
export const HUD = { bg: 'rgba(12,14,32,0.7)', line: 'rgba(255,255,255,0.12)', hi: 'rgba(255,255,255,0.07)' }

/* ------------------------------------ fonts (rebuilt only when the HUD scale changes) ------------------------------------ */

let fontU = 0
export let fTiny = ''
export let fSmall = ''
export let fMid = ''
export let fBig = ''
export let fHuge = ''
export let fGauge = ''
export function setFonts(u: number) {
  if (u === fontU) return
  fontU = u
  fTiny = `italic 700 ${Math.round(9.5 * u)}px ${FONT}`
  fSmall = `italic 600 ${Math.round(12 * u)}px ${FONT}`
  fMid = `italic 700 ${Math.round(16 * u)}px ${FONT}`
  fBig = `italic 700 ${Math.round(30 * u)}px ${FONT}`
  fHuge = `italic 800 ${Math.round(72 * u)}px ${FONT}`
  fGauge = `italic 700 ${Math.round(11 * u)}px ${FONT}`
}

/* ------------------------------------ shapes ------------------------------------ */

export function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r)
  else ctx.rect(x, y, w, h)
}

export function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  rrect(ctx, x, y, w, h, r)
  ctx.fill()
}

/** a HUD card: dark glass, hairline border, faint top sheen */
export function glass(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, u: number) {
  rrect(ctx, x, y, w, h, r)
  ctx.fillStyle = HUD.bg
  ctx.fill()
  ctx.strokeStyle = HUD.line
  ctx.lineWidth = Math.max(1, u)
  ctx.stroke()
  ctx.fillStyle = HUD.hi
  rrect(ctx, x + 2 * u, y + 2 * u, w - 4 * u, Math.min(h * 0.42, 22 * u), Math.max(0, r - 2 * u))
  ctx.fill()
}

/** a thin horizontal bar: track + fill (0..1) */
export function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, frac: number, color: string) {
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  panel(ctx, x, y, w, h, h / 2)
  const f = frac < 0 ? 0 : frac > 1 ? 1 : frac
  if (f <= 0) return
  ctx.fillStyle = color
  panel(ctx, x, y, Math.max(h, w * f), h, h / 2)
}

/** a red/amber warning pill, centred on cx */
export function pill(ctx: CanvasRenderingContext2D, cx: number, y: number, text: string, color: string, u: number, alpha: number) {
  ctx.font = fSmall
  const tw = ctx.measureText(text).width + 22 * u
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  panel(ctx, cx - tw / 2, y, tw, 24 * u, 12 * u)
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, cx, y + 12.5 * u)
  ctx.globalAlpha = 1
  ctx.textBaseline = 'alphabetic'
}

/* ------------------------------------ cached glow sprites ------------------------------------ */

const glowCache = new Map<string, HTMLCanvasElement | null>()
/** a soft round glow in `color`, drawn with drawImage (much cheaper than shadowBlur) */
function glow(color: string): HTMLCanvasElement | null {
  const hit = glowCache.get(color)
  if (hit !== undefined) return hit
  let cv: HTMLCanvasElement | null = null
  try {
    cv = document.createElement('canvas')
    cv.width = 64
    cv.height = 64
    const x = cv.getContext('2d')
    if (x) {
      x.fillStyle = color
      x.fillRect(0, 0, 64, 64)
      x.globalCompositeOperation = 'destination-in'
      const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32)
      gr.addColorStop(0, 'rgba(255,255,255,1)')
      gr.addColorStop(0.35, 'rgba(255,255,255,0.45)')
      gr.addColorStop(1, 'rgba(255,255,255,0)')
      x.fillStyle = gr
      x.fillRect(0, 0, 64, 64)
    } else cv = null
  } catch { cv = null }
  glowCache.set(color, cv)
  return cv
}

export function drawGlow(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, r: number, a: number) {
  const s = glow(color)
  if (!s || a <= 0) return
  ctx.globalAlpha = a
  ctx.drawImage(s, x - r, y - r, r * 2, r * 2)
  ctx.globalAlpha = 1
}

/** temperature colour ramp for tyres / brakes / engine: cold blue -> green window -> amber -> red */
const TEMP_COLS = ['#4aa8ff', '#39d0c8', '#43d66b', '#ffc93c', '#ff8a3c', '#ff4040']
export function tempColor(t: number, lo: number, hi: number): string {
  if (t < lo - 30) return TEMP_COLS[0]
  if (t < lo) return TEMP_COLS[1]
  if (t <= hi) return TEMP_COLS[2]
  if (t <= hi + 10) return TEMP_COLS[3]
  if (t <= hi + 25) return TEMP_COLS[4]
  return TEMP_COLS[5]
}
