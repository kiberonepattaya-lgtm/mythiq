// Fly & Drive 3D: the aircraft's instruments, drawn on the 2D HUD canvas over the 3D view.
// Info card (airspeed, ground speed, height, throttle / rpm, fuel, flaps, trim), wind + mission cards, a row of
// round gauges (airspeed with its coloured arcs, attitude with a slip ball, altimeter, vertical speed, heading),
// warnings, a mini-map of the island and the crash screen.

import { FUEL_CAP, G_LIMIT, VNE, stallSpeed, type Aircraft, type Wind } from './aircraft'
import { HALF, type Island } from './island'
import { TAU, bar, fBig, fGauge, fMid, fSmall, fTiny, glass, panel, pill, setFonts } from './draw'
import { fmtTime } from './fmt'

const SKY = '#3f8fd6'
const EARTH = '#8a5a34'
const DIAL = 'rgba(10,12,26,0.85)'
const RING = 'rgba(255,255,255,0.28)'
const WARN_RED = 'rgba(220,40,50,0.92)'
const WARN_AMBER = 'rgba(214,138,20,0.92)'
const OK_GREEN = 'rgba(40,160,90,0.9)'

export interface Mission {
  kind: 'free' | 'race' | 'landing'
  /** race: rings passed / total, elapsed s; distance (m) and bearing (rad, compass) to the target */
  rings: number
  total: number
  time: number
  targetDist: number
  targetBearing: number
  targetAlt: number
  /** one line of status under the card */
  status: string
}

export interface HudOpts { calm: boolean; lift: number; cam: string; quality: string; fps: number; voice: string; clock: number; camCloud: number }

function ticks(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, n: number, a0: number, a1: number, len: number, u: number, major = 0) {
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'
  ctx.beginPath()
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    const l = major && i % major === 0 ? len * 1.7 : len
    ctx.lineWidth = (major && i % major === 0 ? 1.6 : 1) * u
    ctx.moveTo(cx + Math.cos(a) * (r - 2 * u), cy + Math.sin(a) * (r - 2 * u))
    ctx.lineTo(cx + Math.cos(a) * (r - l), cy + Math.sin(a) * (r - l))
  }
  ctx.stroke()
}

function needle(ctx: CanvasRenderingContext2D, cx: number, cy: number, len: number, a: number, color: string, w: number, u: number) {
  ctx.strokeStyle = color
  ctx.lineWidth = w * u
  ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(cx - Math.cos(a) * len * 0.15, cy - Math.sin(a) * len * 0.15); ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); ctx.stroke()
}

function face(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, u: number, label: string) {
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

function arc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, a0: number, a1: number, color: string, w: number) {
  ctx.strokeStyle = color
  ctx.lineWidth = w
  ctx.lineCap = 'butt'
  ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke()
}

function attitude(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, pitch: number, bank: number, slip: number, u: number) {
  const k = r * 1.9
  ctx.save()
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip()
  ctx.translate(cx, cy)
  ctx.rotate(-bank)
  const off = Math.max(-r * 1.6, Math.min(r * 1.6, pitch * k))
  ctx.fillStyle = SKY
  ctx.fillRect(-r * 2, -r * 3, r * 4, r * 3 + off)
  ctx.fillStyle = EARTH
  ctx.fillRect(-r * 2, off, r * 4, r * 3)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1.5 * u
  ctx.beginPath(); ctx.moveTo(-r * 2, off); ctx.lineTo(r * 2, off)
  for (let d = -3; d <= 3; d++) {
    if (d === 0) continue
    const yy = off - ((d * 10 * Math.PI) / 180) * k
    const half = (d % 2 === 0 ? 0.36 : 0.2) * r
    ctx.moveTo(-half, yy); ctx.lineTo(half, yy)
  }
  ctx.stroke()
  ctx.restore()
  // bank scale: 10, 20, 30, 60°
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'
  ctx.lineWidth = 1.2 * u
  ctx.beginPath()
  for (const d of [-60, -30, -20, -10, 0, 10, 20, 30, 60]) {
    const a = -Math.PI / 2 + (d * Math.PI) / 180
    const l = d % 30 === 0 ? 9 : 5
    ctx.moveTo(cx + Math.cos(a) * (r - 2 * u), cy + Math.sin(a) * (r - 2 * u))
    ctx.lineTo(cx + Math.cos(a) * (r - l * u), cy + Math.sin(a) * (r - l * u))
  }
  ctx.stroke()
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(-bank)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath(); ctx.moveTo(0, -r + 3 * u); ctx.lineTo(-4 * u, -r + 10 * u); ctx.lineTo(4 * u, -r + 10 * u); ctx.fill()
  ctx.restore()
  ctx.strokeStyle = '#ffb020'
  ctx.lineWidth = 3 * u
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.18, cy); ctx.lineTo(cx - r * 0.08, cy + r * 0.1)
  ctx.moveTo(cx + r * 0.55, cy); ctx.lineTo(cx + r * 0.18, cy); ctx.lineTo(cx + r * 0.08, cy + r * 0.1)
  ctx.stroke()
  ctx.fillStyle = '#ffb020'
  ctx.beginPath(); ctx.arc(cx, cy, 2.5 * u, 0, TAU); ctx.fill()
  // slip ball (inclinometer)
  const by = cy + r * 0.62
  ctx.fillStyle = 'rgba(0,0,0,0.55)'
  panel(ctx, cx - r * 0.42, by - 5 * u, r * 0.84, 10 * u, 5 * u)
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'
  ctx.lineWidth = 1 * u
  ctx.beginPath(); ctx.moveTo(cx - 6 * u, by - 5 * u); ctx.lineTo(cx - 6 * u, by + 5 * u); ctx.moveTo(cx + 6 * u, by - 5 * u); ctx.lineTo(cx + 6 * u, by + 5 * u); ctx.stroke()
  ctx.fillStyle = '#f4f4f4'
  ctx.beginPath(); ctx.arc(cx + Math.max(-1, Math.min(1, -slip * 6)) * r * 0.34, by, 4 * u, 0, TAU); ctx.fill()
  ctx.strokeStyle = RING
  ctx.lineWidth = 1.5 * u
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke()
}

export interface Instruments {
  draw(ctx: CanvasRenderingContext2D, a: Aircraft, wind: Wind, m: Mission, w: number, h: number, dpr: number, o: HudOpts): void
}

export function createInstruments(isl: Island, terrain: HTMLCanvasElement | null): Instruments {
  // mini-map image (downsampled terrain texture) with the runway on it
  let map: HTMLCanvasElement | null = null
  try {
    if (terrain) {
      map = document.createElement('canvas')
      map.width = 220
      map.height = 220
      const x = map.getContext('2d')
      if (x) x.drawImage(terrain, 0, 0, 220, 220)
      else map = null
    }
  } catch { map = null }

  function draw(ctx: CanvasRenderingContext2D, a: Aircraft, wind: Wind, mi: Mission, W: number, H: number, dpr: number, o: HudOpts) {
    const u = Math.max(0.6, Math.min(1.3, Math.min(W / dpr / 1050, H / dpr / 640))) * dpr
    setFonts(u)
    const pad = 12 * u
    const blink = o.calm ? 1 : Math.sin(o.clock * 9) > -0.2 ? 1 : 0.45
    ctx.textBaseline = 'alphabetic'
    const kmh = a.ias * 3.6
    const gs = Math.hypot(a.vel.x, a.vel.z) * 3.6

    // ---- info card
    const px = pad
    const py = pad
    const pw = 214 * u
    const ph = 168 * u
    glass(ctx, px, py, pw, ph, 12 * u, u)
    ctx.textAlign = 'left'
    ctx.font = fSmall
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.fillText(`Skyhawk · ${o.cam}`, px + 14 * u, py + 20 * u)
    ctx.font = fTiny
    ctx.textAlign = 'right'
    ctx.fillStyle = a.crashT > 0 ? '#ff7070' : a.onGround ? '#ffd86b' : '#7fe0a0'
    ctx.fillText(a.crashT > 0 ? 'CRASHED' : a.onGround ? 'ON GROUND' : 'AIRBORNE', px + pw - 12 * u, py + 20 * u)
    ctx.textAlign = 'left'
    ctx.font = fBig
    ctx.fillStyle = a.stallWarn ? '#ff7070' : '#ffffff'
    const ias = String(Math.round(kmh))
    ctx.fillText(ias, px + 14 * u, py + 54 * u)
    const iw = ctx.measureText(ias).width
    ctx.font = fSmall
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    ctx.fillText(`km/h · ${Math.round(a.ias * 1.944)} kt`, px + 20 * u + iw, py + 54 * u)
    ctx.font = fTiny
    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    ctx.fillText(`GS ${Math.round(gs)} km/h   HEIGHT ${Math.max(0, Math.round(a.agl))} m AGL`, px + 14 * u, py + 72 * u)
    const bx = px + 14 * u
    const bw = pw - 28 * u
    ctx.fillText(`THROTTLE ${Math.round(a.thr * 100)}%   ${Math.round(a.rpm / 10) * 10} RPM`, bx, py + 90 * u)
    bar(ctx, bx, py + 94 * u, bw, 5 * u, a.thr, '#ffb347')
    const low = a.fuel < FUEL_CAP * 0.12
    ctx.fillStyle = low ? '#ff8080' : 'rgba(255,255,255,0.75)'
    ctx.fillText(`FUEL ${a.fuel.toFixed(0)} L${a.fuel <= 0 ? ' · ENGINE OFF' : a.refuel ? ' · REFUELLING' : ''}`, bx, py + 112 * u)
    bar(ctx, bx, py + 116 * u, bw, 5 * u, a.fuel / FUEL_CAP, low ? '#ff5050' : '#5fd08a')
    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    ctx.fillText(`FLAPS ${[0, 10, 20, 30][a.flaps]}°${Math.abs(a.flapPos * 3 - a.flaps) > 0.05 ? ' (moving)' : ''}`, bx, py + 136 * u)
    // trim indicator: a small vertical scale
    ctx.fillText('TRIM', px + pw - 70 * u, py + 136 * u)
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    panel(ctx, px + pw - 34 * u, py + 124 * u, 18 * u, 28 * u, 3 * u)
    ctx.fillStyle = '#ffd23f'
    panel(ctx, px + pw - 34 * u, py + 138 * u - (a.trim / 0.15) * 12 * u - 1.5 * u, 18 * u, 3 * u, 1 * u)
    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    ctx.fillText(a.brake > 0 ? 'BRAKES ON' : '', bx, py + 154 * u)

    // ---- wind card
    const ww = 150 * u
    const wh = 52 * u
    const wx = W - ww - pad
    const wy = pad
    glass(ctx, wx, wy, ww, wh, 12 * u, u)
    {
      const cx = wx + 26 * u
      const cy = wy + wh / 2
      ctx.strokeStyle = RING
      ctx.lineWidth = 1.2 * u
      ctx.beginPath(); ctx.arc(cx, cy, 17 * u, 0, TAU); ctx.stroke()
      // arrow: where the wind blows to, relative to the nose (up = straight ahead)
      const rel = wind.from + Math.PI - a.heading
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(rel)
      ctx.fillStyle = '#8fd3ff'
      ctx.beginPath(); ctx.moveTo(0, -13 * u); ctx.lineTo(-6 * u, 7 * u); ctx.lineTo(0, 3 * u); ctx.lineTo(6 * u, 7 * u); ctx.closePath(); ctx.fill()
      ctx.restore()
      ctx.font = fTiny
      ctx.fillStyle = 'rgba(255,255,255,0.6)'
      ctx.textAlign = 'left'
      ctx.fillText('WIND (FROM)', wx + 52 * u, wy + 20 * u)
      ctx.font = fSmall
      ctx.fillStyle = '#ffffff'
      const from = Math.round(((((wind.from * 180) / Math.PI) % 360) + 360) % 360)
      ctx.fillText(`${String(from).padStart(3, '0')}° ${Math.round(wind.speed * 1.944)} kt`, wx + 52 * u, wy + 38 * u)
    }

    // ---- mission card
    if (mi.kind !== 'free' || mi.status) {
      const mw = 196 * u
      const mh = (mi.kind === 'free' ? 40 : 84) * u
      const mx = W - mw - pad
      const my = wy + wh + 8 * u
      glass(ctx, mx, my, mw, mh, 12 * u, u)
      ctx.textAlign = 'left'
      let yy = my + 20 * u
      if (mi.kind === 'race') {
        ctx.font = fTiny
        ctx.fillStyle = 'rgba(255,255,255,0.6)'
        ctx.fillText(`RINGS ${mi.rings} / ${mi.total}`, mx + 12 * u, yy)
        ctx.font = fMid
        ctx.fillStyle = '#ffffff'
        ctx.textAlign = 'right'
        ctx.fillText(fmtTime(mi.time), mx + mw - 12 * u, yy + 2 * u)
        ctx.textAlign = 'left'
        yy += 22 * u
      } else if (mi.kind === 'landing') {
        ctx.font = fTiny
        ctx.fillStyle = 'rgba(255,255,255,0.6)'
        ctx.fillText('LANDING CHALLENGE · RWY 09', mx + 12 * u, yy)
        yy += 22 * u
      }
      if (mi.kind !== 'free') {
        // target arrow relative to the nose
        const cx = mx + 24 * u
        const cy = yy + 6 * u
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(mi.targetBearing - a.heading)
        ctx.fillStyle = '#ffd23f'
        ctx.beginPath(); ctx.moveTo(0, -12 * u); ctx.lineTo(-7 * u, 8 * u); ctx.lineTo(0, 3 * u); ctx.lineTo(7 * u, 8 * u); ctx.closePath(); ctx.fill()
        ctx.restore()
        ctx.font = fSmall
        ctx.fillStyle = '#ffffff'
        ctx.fillText(mi.targetDist > 1500 ? `${(mi.targetDist / 1000).toFixed(1)} km` : `${Math.round(mi.targetDist)} m`, mx + 44 * u, yy + 2 * u)
        ctx.font = fTiny
        ctx.fillStyle = 'rgba(255,255,255,0.7)'
        const dAlt = mi.targetAlt - a.pos.y
        ctx.fillText(Math.abs(dAlt) < 15 ? 'height OK' : `${dAlt > 0 ? 'climb' : 'descend'} ${Math.round(Math.abs(dAlt))} m`, mx + 44 * u, yy + 16 * u)
        yy += 30 * u
      }
      ctx.font = fTiny
      ctx.fillStyle = '#ffd86b'
      ctx.fillText(mi.status, mx + 12 * u, yy + 4 * u)
    }

    // ---- gauge row (bottom, centred)
    const room = W - pad * 2 - 230 * u
    const D = Math.max(54 * u, Math.min(96 * u, room / 5 - 12 * u))
    const r = D / 2
    const step = D + 14 * u
    const rowW = step * 5
    let gx = Math.max(pad + r + 6 * u, (W - 230 * u - rowW) / 2 + r + 6 * u)
    const gy = H - pad - o.lift - r - 18 * u
    glass(ctx, gx - r - 8 * u, gy - r - 8 * u, rowW + 2 * u, D + 34 * u, 14 * u, u)

    // airspeed: 0..300 km/h over 320°, white flap arc, green normal, yellow caution, red line
    face(ctx, gx, gy, r, u, 'AIRSPEED')
    {
      const a0 = -Math.PI / 2
      const ang = (v: number) => a0 + (Math.min(v, 310) / 300) * (TAU * 0.89)
      const vs0 = 77, vs1 = 87, vfe = 157, vno = 237
      arc(ctx, gx, gy, r - 5 * u, ang(vs0), ang(vfe), '#f2f2f2', 3 * u)
      arc(ctx, gx, gy, r - 9 * u, ang(vs1), ang(vno), '#3fd36f', 3 * u)
      arc(ctx, gx, gy, r - 9 * u, ang(vno), ang(VNE * 3.6), '#ffc93c', 3 * u)
      ctx.strokeStyle = '#ff4040'
      ctx.lineWidth = 2.5 * u
      const vr = ang(VNE * 3.6)
      ctx.beginPath(); ctx.moveTo(gx + Math.cos(vr) * (r - 2 * u), gy + Math.sin(vr) * (r - 2 * u)); ctx.lineTo(gx + Math.cos(vr) * (r - 13 * u), gy + Math.sin(vr) * (r - 13 * u)); ctx.stroke()
      ticks(ctx, gx, gy, r, 30, a0, ang(300), 4 * u, u, 5)
      needle(ctx, gx, gy, r * 0.8, ang(kmh), '#ffffff', 2.4, u)
      ctx.font = fGauge
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(Math.round(kmh)), gx, gy + r * 0.45)
      ctx.textBaseline = 'alphabetic'
    }
    gx += step
    // attitude
    attitude(ctx, gx, gy, r, a.pitch, a.bank, a.slip, u)
    ctx.font = fTiny
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    ctx.textAlign = 'center'
    ctx.fillText('ATTITUDE', gx, gy + r + 12 * u)
    gx += step
    // altimeter (metres): long needle 100 m per turn, short 1000 m per turn
    face(ctx, gx, gy, r, u, 'ALTITUDE m')
    ticks(ctx, gx, gy, r, 10, -Math.PI / 2, -Math.PI / 2 + TAU, 6 * u, u)
    needle(ctx, gx, gy, r * 0.55, -Math.PI / 2 + ((a.pos.y % 1000) / 1000) * TAU, '#cfd6e0', 3.4, u)
    needle(ctx, gx, gy, r * 0.82, -Math.PI / 2 + ((a.pos.y % 100) / 100) * TAU, '#ffffff', 2, u)
    ctx.font = fGauge
    ctx.fillStyle = '#ffffff'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(Math.round(a.pos.y)), gx, gy + r * 0.45)
    ctx.textBaseline = 'alphabetic'
    gx += step
    // vertical speed: ±10 m/s, zero at 9 o'clock
    face(ctx, gx, gy, r, u, 'CLIMB m/s')
    ticks(ctx, gx, gy, r, 10, Math.PI - Math.PI * 0.85, Math.PI + Math.PI * 0.85, 5 * u, u, 5)
    const vsC = Math.max(-10, Math.min(10, a.vs))
    needle(ctx, gx, gy, r * 0.8, Math.PI - (vsC / 10) * Math.PI * 0.85, a.vs < -4 && a.agl < 80 && !a.onGround ? '#ff7070' : '#ffffff', 2.4, u)
    ctx.font = fGauge
    ctx.fillStyle = '#ffffff'
    ctx.textBaseline = 'middle'
    ctx.fillText(`${a.vs >= 0 ? '+' : ''}${a.vs.toFixed(1)}`, gx + r * 0.35, gy)
    ctx.textBaseline = 'alphabetic'
    gx += step
    // heading: compass card under a lubber line
    face(ctx, gx, gy, r, u, 'HEADING')
    const hdg = (a.heading * 180) / Math.PI
    ctx.save()
    ctx.translate(gx, gy)
    ctx.rotate(-a.heading)
    ticks(ctx, 0, 0, r, 36, -Math.PI / 2, -Math.PI / 2 + TAU, 4 * u, u, 3)
    ctx.font = fGauge
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const labels = ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33']
    for (let i = 0; i < 12; i++) {
      const an = (i * Math.PI) / 6 - Math.PI / 2
      ctx.save()
      ctx.translate(Math.cos(an) * r * 0.66, Math.sin(an) * r * 0.66)
      ctx.rotate(an + Math.PI / 2)
      ctx.fillStyle = i === 0 ? '#ff8a6a' : i % 3 === 0 ? '#ffffff' : 'rgba(255,255,255,0.6)'
      ctx.fillText(labels[i], 0, 0)
      ctx.restore()
    }
    ctx.restore()
    ctx.fillStyle = '#ffb020'
    ctx.beginPath(); ctx.moveTo(gx, gy - r + 2 * u); ctx.lineTo(gx - 4 * u, gy - r + 10 * u); ctx.lineTo(gx + 4 * u, gy - r + 10 * u); ctx.fill()
    ctx.font = fGauge
    ctx.fillStyle = '#ffffff'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.fillText(`${String(Math.round(hdg) % 360).padStart(3, '0')}°`, gx, gy + r * 0.25)
    ctx.textBaseline = 'alphabetic'

    // ---- mini-map (bottom right)
    const mm = 170 * u
    const mmx = W - mm - pad
    const mmy = H - mm - pad - o.lift
    glass(ctx, mmx - 5 * u, mmy - 5 * u, mm + 10 * u, mm + 10 * u, 12 * u, u)
    // show the middle 13 km of the 16 km map
    const span = 13000
    const toX = (x: number) => mmx + ((x + span / 2) / span) * mm
    const toY = (z: number) => mmy + ((z + span / 2) / span) * mm
    ctx.save()
    ctx.beginPath(); ctx.rect(mmx, mmy, mm, mm); ctx.clip()
    if (map) {
      const s0 = ((HALF - span / 2) / (2 * HALF)) * map.width
      const sw = (span / (2 * HALF)) * map.width
      ctx.drawImage(map, s0, s0, sw, sw, mmx, mmy, mm, mm)
    } else { ctx.fillStyle = '#1d5f86'; ctx.fillRect(mmx, mmy, mm, mm) }
    const R = isl.runway
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2.5 * u
    ctx.beginPath(); ctx.moveTo(toX(R.x0), toY(R.z)); ctx.lineTo(toX(R.x1), toY(R.z)); ctx.stroke()
    if (mi.kind === 'race') {
      isl.rings.forEach((rg, i) => {
        ctx.fillStyle = i < mi.rings ? 'rgba(67,214,107,0.7)' : i === mi.rings ? '#ffd23f' : 'rgba(127,178,255,0.8)'
        ctx.beginPath(); ctx.arc(toX(rg.x), toY(rg.z), (i === mi.rings ? 4 : 2.6) * u, 0, TAU); ctx.fill()
      })
    }
    // the aircraft
    ctx.translate(toX(a.pos.x), toY(a.pos.z))
    ctx.rotate(a.heading)
    ctx.fillStyle = '#ff7a45'
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.2 * u
    ctx.beginPath(); ctx.moveTo(0, -7 * u); ctx.lineTo(-5 * u, 5 * u); ctx.lineTo(0, 2.5 * u); ctx.lineTo(5 * u, 5 * u); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.restore()

    // ---- warnings
    const cx = W / 2
    let wy2 = pad + 6 * u
    const P = (t: string, c: string, al = 1) => { pill(ctx, cx, wy2, t, c, u, al); wy2 += 30 * u }
    if (a.crashT > 0) {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = fBig
      ctx.lineWidth = 6 * u
      ctx.lineJoin = 'round'
      ctx.strokeStyle = 'rgba(8,10,24,0.6)'
      ctx.fillStyle = '#ff6060'
      const y0 = H * 0.32
      ctx.strokeText('CRASHED', cx, y0); ctx.fillText('CRASHED', cx, y0)
      ctx.font = fMid
      ctx.fillStyle = '#ffffff'
      const msg = `${a.crashMsg.charAt(0).toUpperCase()}${a.crashMsg.slice(1)}`
      ctx.strokeText(msg, cx, y0 + 34 * u); ctx.fillText(msg, cx, y0 + 34 * u)
      ctx.font = fSmall
      const back = `Starting again in ${Math.ceil(a.crashT)}…`
      ctx.strokeText(back, cx, y0 + 58 * u); ctx.fillText(back, cx, y0 + 58 * u)
      ctx.textBaseline = 'alphabetic'
    } else {
      if (a.stallWarn) P(a.stall ? 'STALL! Push forward (W), full power' : 'STALL WARNING', WARN_RED, blink)
      if (a.ias > VNE) P('OVERSPEED · reduce power, pull up gently', WARN_RED, blink)
      else if (a.flapPos > 0.05 && a.ias * 3.6 > 160) P('FLAP SPEED EXCEEDED · retract flaps (G)', WARN_AMBER)
      if (!a.onGround && a.gload > G_LIMIT) P(`OVERSTRESS ${a.gload.toFixed(1)} g`, WARN_RED, blink)
      if (a.fuel <= 0) P(a.onGround ? 'NO FUEL · stop on the runway, throttle idle, to refuel' : 'ENGINE OUT · glide to the runway', WARN_RED, blink)
      else if (a.fuel < FUEL_CAP * 0.12) P('LOW FUEL', WARN_AMBER)
      const terrainAhead = !a.onGround && a.agl < 120 && a.vs < -6
      if (terrainAhead) P('TERRAIN · PULL UP', WARN_RED, blink)
      else if (!a.onGround && a.agl < 40 && a.vs < -3.2) P('SINK RATE', WARN_AMBER, blink)
      if (o.camCloud > 0.5 || a.cloud > 0.5) P('IN CLOUD · fly on the instruments', 'rgba(70,90,120,0.92)')
      if (a.refuel) P('REFUELLING', OK_GREEN)
      if (a.onGround && Math.hypot(a.vel.x, a.vel.z) < 1 && a.thr < 0.1 && a.fuel > 0) {
        P(`Full throttle (Shift+R), rotate (S) at ${Math.round(stallSpeed(a) * 1.15 * 3.6)} km/h`, 'rgba(30,40,70,0.88)')
      }
      if (o.voice) P(o.voice, 'rgba(60,40,110,0.9)')
    }

    ctx.font = fTiny
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.textAlign = 'left'
    ctx.fillText(`${o.quality.toUpperCase()} · ${Math.round(o.fps)} FPS`, pad, py + ph + 16 * u)
  }

  return { draw }
}
