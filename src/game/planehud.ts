// Fly & Drive: the plane's cockpit instruments, drawn on the canvas HUD in the same glass style as the rest.
// Info card (airspeed, ground speed, throttle, fuel), a row of round gauges (attitude, altimeter, vertical speed,
// heading), a wind card, and warnings (stall, fuel, sink rate, crash). No gradients, no allocation in loops.

import { RING_COUNT } from './world'
import type { Game } from './engine'
import { FUEL_CAP, LAND_MAX_SPEED, stallSpeed } from './flight'
import { TAU, bar, drawGlow, fBig, fGauge, fMid, fSmall, fTiny, glass, panel, pill } from './draw'

/** 0 on the ground .. ~1 high up: drives the shadow offset and the plane's scale */
export const planeLift = (alt: number) => 1 - Math.exp(-alt / 120)

const SKY = '#3f8fd6'
const EARTH = '#8a5a34'
const DIAL = 'rgba(10,12,26,0.82)'
const RING = 'rgba(255,255,255,0.28)'
const WARN_RED = 'rgba(220,40,50,0.92)'
const WARN_AMBER = 'rgba(214,138,20,0.92)'
const OK_GREEN = 'rgba(40,160,90,0.9)'
const COMPASS = ['N', 'E', 'S', 'W']

function dial(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, u: number, label: string) {
  ctx.fillStyle = DIAL
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill()
  ctx.strokeStyle = RING
  ctx.lineWidth = 1.5 * u
  ctx.stroke()
  ctx.font = fTiny
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(label, cx, cy + r + 12 * u)
}

function ticks(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, n: number, a0: number, a1: number, len: number, u: number) {
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.lineWidth = 1.2 * u
  ctx.beginPath()
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    const c = Math.cos(a)
    const s = Math.sin(a)
    ctx.moveTo(cx + c * (r - 2 * u), cy + s * (r - 2 * u))
    ctx.lineTo(cx + c * (r - len), cy + s * (r - len))
  }
  ctx.stroke()
}

function needle(ctx: CanvasRenderingContext2D, cx: number, cy: number, len: number, a: number, color: string, u: number) {
  ctx.strokeStyle = color
  ctx.lineWidth = 2.4 * u
  ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.beginPath(); ctx.arc(cx, cy, 2.6 * u, 0, TAU); ctx.fill()
}

function attitude(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, pitch: number, bank: number, u: number) {
  const k = r * 1.7
  ctx.save()
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip()
  ctx.translate(cx, cy)
  ctx.rotate(-bank)
  const off = Math.max(-r * 1.4, Math.min(r * 1.4, pitch * k))
  ctx.fillStyle = SKY
  ctx.fillRect(-r * 2, -r * 3, r * 4, r * 3 + off)
  ctx.fillStyle = EARTH
  ctx.fillRect(-r * 2, off, r * 4, r * 3)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1.6 * u
  ctx.beginPath(); ctx.moveTo(-r * 2, off); ctx.lineTo(r * 2, off)
  // pitch ladder every 10°
  for (let d = -2; d <= 2; d++) {
    if (d === 0) continue
    const yy = off - (d * 10 * Math.PI / 180) * k
    const half = (d % 2 === 0 ? 0.36 : 0.22) * r
    ctx.moveTo(-half, yy); ctx.lineTo(half, yy)
  }
  ctx.stroke()
  ctx.restore()
  // bank scale (fixed) and bank pointer (turns with the horizon)
  ticks(ctx, cx, cy, r, 4, -Math.PI / 2 - Math.PI / 3, -Math.PI / 2 + Math.PI / 3, 7 * u, u)
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(-bank)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath(); ctx.moveTo(0, -r + 3 * u); ctx.lineTo(-4 * u, -r + 10 * u); ctx.lineTo(4 * u, -r + 10 * u); ctx.fill()
  ctx.restore()
  // the little aircraft
  ctx.strokeStyle = '#ffb020'
  ctx.lineWidth = 3 * u
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.18, cy); ctx.lineTo(cx - r * 0.08, cy + r * 0.1)
  ctx.moveTo(cx + r * 0.55, cy); ctx.lineTo(cx + r * 0.18, cy); ctx.lineTo(cx + r * 0.08, cy + r * 0.1)
  ctx.stroke()
  ctx.fillStyle = '#ffb020'
  ctx.beginPath(); ctx.arc(cx, cy, 2.5 * u, 0, TAU); ctx.fill()
  ctx.strokeStyle = RING
  ctx.lineWidth = 1.5 * u
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke()
}

/** compass heading in degrees (north up) from a world heading */
export const compassDeg = (heading: number) => (((heading * 180) / Math.PI + 90) % 360 + 360) % 360

export function drawPlaneHud(ctx: CanvasRenderingContext2D, g: Game, pi: number, x: number, y: number, w: number, h: number, u: number, lift: number) {
  const v = g.vehicles[pi]
  const f = v.air
  if (!f) return
  const race = g.cfg.mode === 'race'
  const pad = 10 * u
  const calm = g.cfg.calm
  const blink = calm ? 1 : Math.sin(g.clock * 9) > -0.2 ? 1 : 0.45

  // ---- info card
  const px = x + pad
  const py = y + pad
  const pw = 190 * u
  const ph = (race ? 128 : 112) * u
  glass(ctx, px, py, pw, ph, 12 * u, u)
  ctx.fillStyle = v.color
  panel(ctx, px + 4 * u, py + 10 * u, 3 * u, ph - 20 * u, 1.5 * u)
  drawGlow(ctx, v.color, px + 18 * u, py + 17 * u, 10 * u, 0.7)
  ctx.beginPath(); ctx.arc(px + 18 * u, py + 17 * u, 4.5 * u, 0, TAU); ctx.fill()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = fSmall
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillText(`${v.name} · Plane`, px + 30 * u, py + 21 * u)
  ctx.font = fTiny
  ctx.textAlign = 'right'
  ctx.fillStyle = f.onGround ? '#ffd86b' : '#7fe0a0'
  ctx.fillText(f.crashT > 0 ? 'CRASHED' : f.onGround ? 'ON GROUND' : 'AIRBORNE', px + pw - 12 * u, py + 21 * u)
  ctx.textAlign = 'left'
  ctx.font = fBig
  ctx.fillStyle = f.stallWarn ? '#ff7070' : '#ffffff'
  const ias = String(Math.round(f.V * 3.6))
  ctx.fillText(ias, px + 16 * u, py + 52 * u)
  const iw = ctx.measureText(ias).width
  ctx.font = fSmall
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.fillText('km/h IAS', px + 22 * u + iw, py + 52 * u)
  ctx.font = fTiny
  ctx.textAlign = 'right'
  ctx.fillText(`GS ${Math.round(Math.hypot(f.gx, f.gy) * 3.6)}`, px + pw - 12 * u, py + 52 * u)
  ctx.textAlign = 'left'
  // throttle and fuel bars
  const bx = px + 16 * u
  const bw = pw - 28 * u
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.fillText(`THROTTLE ${Math.round(f.thr * 100)}%`, bx, py + 68 * u)
  bar(ctx, bx, py + 72 * u, bw, 5 * u, f.thr, '#ffb347')
  const low = f.fuel < FUEL_CAP * 0.15
  ctx.fillStyle = low ? '#ff8080' : 'rgba(255,255,255,0.7)'
  ctx.fillText(`FUEL ${f.fuel.toFixed(1)} L${f.fuel <= 0 ? ' · ENGINE OFF' : ''}`, bx, py + 90 * u)
  bar(ctx, bx, py + 94 * u, bw, 5 * u, f.fuel / FUEL_CAP, low ? '#ff5050' : '#5fd08a')
  if (race) {
    ctx.font = fSmall
    ctx.fillStyle = '#ffffff'
    const lap = Math.min(g.cfg.laps, Math.floor(v.collected / RING_COUNT) + 1)
    const shown = Math.min(RING_COUNT, v.finished ? RING_COUNT : v.collected % RING_COUNT)
    ctx.fillText(`Rings ${shown}/${RING_COUNT}${g.cfg.laps > 1 ? `  ·  Lap ${lap}/${g.cfg.laps}` : ''}`, bx, py + 118 * u)
  }

  // ---- wind card (top right, below the shared timer)
  {
    const ww = 118 * u
    const wh = 50 * u
    const wx = x + w - ww - pad
    const wy = y + pad + 36 * u
    glass(ctx, wx, wy, ww, wh, 12 * u, u)
    const cx = wx + 25 * u
    const cy = wy + wh / 2
    ctx.strokeStyle = RING
    ctx.lineWidth = 1.2 * u
    ctx.beginPath(); ctx.arc(cx, cy, 16 * u, 0, TAU); ctx.stroke()
    // arrow points where the wind blows to
    const a = Math.atan2(g.wind.vy, g.wind.vx)
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(a)
    ctx.fillStyle = '#8fd3ff'
    ctx.beginPath(); ctx.moveTo(13 * u, 0); ctx.lineTo(-7 * u, -6 * u); ctx.lineTo(-3 * u, 0); ctx.lineTo(-7 * u, 6 * u); ctx.closePath(); ctx.fill()
    ctx.restore()
    ctx.font = fTiny
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    ctx.textAlign = 'left'
    ctx.fillText('WIND', wx + 48 * u, wy + 19 * u)
    ctx.font = fSmall
    ctx.fillStyle = '#ffffff'
    const from = Math.round((((g.wind.from * 180) / Math.PI) % 360 + 360) % 360)
    ctx.fillText(`${String(from).padStart(3, '0')}° ${Math.round(g.wind.speed * 1.944)} kt`, wx + 48 * u, wy + 37 * u)
  }

  // ---- instrument row (bottom left)
  const room = w - pad * 2 - 140 * u
  const D = Math.max(46 * u, Math.min(84 * u, room / 4 - 10 * u))
  const r = D / 2
  const gy = y + h - pad - lift - r - 16 * u
  let gx = x + pad + r + 4 * u
  const step = D + 12 * u
  glass(ctx, x + pad - 4 * u, gy - r - 8 * u, step * 4 + 2 * u, D + 32 * u, 14 * u, u)

  // attitude
  attitude(ctx, gx, gy, r, f.pitch, f.bank, u)
  ctx.font = fTiny
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.textAlign = 'center'
  ctx.fillText('ATTITUDE', gx, gy + r + 12 * u)
  gx += step

  // altimeter: needle turns once per 100 m, digits show metres
  dial(ctx, gx, gy, r, u, 'ALT m')
  ticks(ctx, gx, gy, r, 10, -Math.PI / 2, -Math.PI / 2 + TAU, 6 * u, u)
  needle(ctx, gx, gy, r * 0.78, -Math.PI / 2 + ((f.alt % 100) / 100) * TAU, '#ffffff', u)
  ctx.font = fGauge
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(Math.round(f.alt)), gx, gy + r * 0.42)
  ctx.textBaseline = 'alphabetic'
  gx += step

  // vertical speed: zero at 9 o'clock, climb turns the needle up
  dial(ctx, gx, gy, r, u, 'V/S m/s')
  ticks(ctx, gx, gy, r, 8, Math.PI - Math.PI * 0.8, Math.PI + Math.PI * 0.8, 5 * u, u)
  const vsC = Math.max(-10, Math.min(10, f.vs))
  needle(ctx, gx, gy, r * 0.8, Math.PI + (vsC / 10) * Math.PI * 0.8, f.vs < -LAND_SINK_WARN && !f.onGround && f.alt < 60 ? '#ff7070' : '#ffffff', u)
  ctx.font = fGauge
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.fillText(`${f.vs >= 0 ? '+' : ''}${f.vs.toFixed(1)}`, gx + r * 0.38, gy)
  ctx.textBaseline = 'alphabetic'
  gx += step

  // heading: a compass card that turns under a fixed lubber line
  dial(ctx, gx, gy, r, u, 'HEADING')
  const hdg = compassDeg(v.heading)
  ctx.save()
  ctx.translate(gx, gy)
  ctx.rotate((-hdg * Math.PI) / 180)
  ticks(ctx, 0, 0, r, 12, 0, TAU, 5 * u, u)
  ctx.font = fGauge
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 - Math.PI / 2
    ctx.fillStyle = i === 0 ? '#ff8a6a' : '#ffffff'
    ctx.fillText(COMPASS[i], Math.cos(a) * r * 0.66, Math.sin(a) * r * 0.66)
  }
  ctx.restore()
  ctx.fillStyle = '#ffb020'
  ctx.beginPath(); ctx.moveTo(gx, gy - r + 2 * u); ctx.lineTo(gx - 4 * u, gy - r + 10 * u); ctx.lineTo(gx + 4 * u, gy - r + 10 * u); ctx.fill()
  ctx.font = fGauge
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.fillText(`${String(Math.round(hdg) % 360).padStart(3, '0')}°`, gx, gy)
  ctx.textBaseline = 'alphabetic'

  // ---- warnings and hints: centred between the info card and the wind card
  const cx = x + w / 2
  const wcx = Math.max(cx, (px + pw + x + w - 118 * u - pad) / 2)
  let wy = y + pad + 40 * u
  if (f.crashT > 0) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = fBig
    ctx.lineWidth = 6 * u
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(8,10,24,0.6)'
    ctx.fillStyle = '#ff6060'
    ctx.strokeText('CRASHED', cx, y + h * 0.36)
    ctx.fillText('CRASHED', cx, y + h * 0.36)
    ctx.font = fMid
    ctx.fillStyle = '#ffffff'
    const msg = `${f.crashMsg.charAt(0).toUpperCase()}${f.crashMsg.slice(1)}`
    ctx.strokeText(msg, cx, y + h * 0.36 + 34 * u)
    ctx.fillText(msg, cx, y + h * 0.36 + 34 * u)
    ctx.font = fSmall
    const back = `Back on the runway in ${Math.ceil(f.crashT)}…`
    ctx.strokeText(back, cx, y + h * 0.36 + 58 * u)
    ctx.fillText(back, cx, y + h * 0.36 + 58 * u)
    ctx.textBaseline = 'alphabetic'
    return
  }
  if (f.stallWarn) { pill(ctx, wcx, wy, f.stall ? 'STALL! Push the nose down (W)' : 'STALL WARNING', WARN_RED, u, blink); wy += 30 * u }
  if (f.fuel <= 0) { pill(ctx, wcx, wy, f.onGround ? 'NO FUEL · stop on the runway to refuel' : 'ENGINE OUT · glide to the runway', WARN_RED, u, blink); wy += 30 * u }
  else if (f.fuel < FUEL_CAP * 0.15) { pill(ctx, wcx, wy, 'LOW FUEL', WARN_AMBER, u, 1); wy += 30 * u }
  if (!f.onGround && f.alt < 60 && f.vs < -LAND_SINK_WARN) { pill(ctx, wcx, wy, 'SINK RATE · pull up (S)', WARN_AMBER, u, blink); wy += 30 * u }
  if (!f.onGround && f.alt < 25 && f.V > LAND_MAX_SPEED && f.vs < -0.5) { pill(ctx, wcx, wy, 'TOO FAST TO LAND', WARN_AMBER, u, 1); wy += 30 * u }
  if (f.cloud > 0.5) { pill(ctx, wcx, wy, 'IN CLOUD · fly on instruments', 'rgba(70,90,120,0.92)', u, 1); wy += 30 * u }
  if (f.refuel) { pill(ctx, wcx, wy, 'REFUELLING', OK_GREEN, u, 1); wy += 30 * u }
  if (f.onGround && f.gs < 1 && f.thr < 0.1 && f.fuel > 0 && g.phase !== 'countdown') {
    pill(ctx, wcx, wy, `Throttle up (R), then pull (S) at ${Math.round(stallSpeed(f) * 1.18 * 3.6)} km/h`, 'rgba(30,40,70,0.88)', u, 1)
  }
}

/** sink rate (m/s) above which the HUD warns near the ground */
const LAND_SINK_WARN = 3
