// Fly & Drive: drawing for the F1 mode. The circuit's paths are built once (Path2D) and stroked each frame;
// the car is drawn in code; the HUD is a telemetry screen in the same glass style as the other modes.
// No gradients and no allocation in loops; flashing warnings stay steady in calm / Focus mode.

import type { Game, Vehicle } from './engine'
import { fmtLap } from './engine'
import {
  COMPOUND, FUEL_MAX, KERB, PIT_HALF, RPM_MAX, TRACK_HALF, TYRE_HI, TYRE_LO, WALL,
  W_BRAKES, W_ENGINE, W_FUEL_LOW, W_FUEL_OUT, W_PUNCTURE, W_TYRE_COLD, W_TYRE_HOT, W_TYRE_WORN,
  fuelLaps, pitOffsetAt, type Circuit,
} from './f1'
import { FONT, TAU, bar, drawGlow, fBig, fMid, fSmall, fTiny, glass, panel, pill, rrect, tempColor } from './draw'

export interface F1Scene {
  C: Circuit
  track: Path2D
  corners: Path2D
  kerbL: Path2D
  kerbR: Path2D
  pit: Path2D
  pitWall: Path2D
}

const KERB_DASH = [12, 12]
const WALL_DASH = [22, 22]
const NODASH: number[] = []
const fWorld = `800 30px ${FONT}`
const fWorldSmall = `800 20px ${FONT}`

/** a polyline offset sideways from the centre line (n = left-hand normal), only where `pick` says so */
function offsetPath(C: Circuit, off: number, pick: (i: number) => boolean): Path2D {
  const p = new Path2D()
  let on = false
  for (let k = 0; k <= C.n; k++) {
    const i = k % C.n
    if (!pick(i)) { on = false; continue }
    const x = C.px[i] - C.ty[i] * off
    const y = C.py[i] + C.tx[i] * off
    if (!on) { p.moveTo(x, y); on = true } else p.lineTo(x, y)
  }
  return p
}

export function createF1Scene(C: Circuit): F1Scene {
  const track = new Path2D()
  track.moveTo(C.px[0], C.py[0])
  for (let i = 1; i < C.n; i++) track.lineTo(C.px[i], C.py[i])
  track.closePath()
  const corners = offsetPath(C, 0, (i) => Math.abs(C.curv[i]) > 1 / (90 * 8))
  const kerbL = offsetPath(C, -(TRACK_HALF + KERB / 2), (i) => C.kerb[i] === 1)
  const kerbR = offsetPath(C, TRACK_HALF + KERB / 2, (i) => C.kerb[i] === 1)
  // pit lane: follows the main straight at the pit offset (relative distance runs across the start line)
  const pit = new Path2D()
  const pitWall = new Path2D()
  let first = true
  let firstW = true
  const half = C.len / 2
  for (let k = -C.n; k <= C.n; k++) {
    const rs = k * C.step
    if (rs < C.pitIn0 - C.step || rs > C.pitOut1 + C.step || Math.abs(rs) > half) continue
    const i = ((k % C.n) + C.n) % C.n
    const off = pitOffsetAt(C, Math.max(C.pitIn0, Math.min(C.pitOut1, rs)))
    const x = C.px[i] - C.ty[i] * off
    const y = C.py[i] + C.tx[i] * off
    if (first) { pit.moveTo(x, y); first = false } else pit.lineTo(x, y)
    if (rs > C.pitIn1 && rs < C.pitOut0) {
      const wx = C.px[i] - C.ty[i] * C.pitWall
      const wy = C.py[i] + C.tx[i] * C.pitWall
      if (firstW) { pitWall.moveTo(wx, wy); firstW = false } else pitWall.lineTo(wx, wy)
    }
  }
  return { C, track, corners, kerbL, kerbR, pit, pitWall }
}

/** world position at relative distance rs and lateral offset d */
function at(C: Circuit, rs: number, d: number, out: Float32Array) {
  const i = ((Math.round(rs / C.step) % C.n) + C.n) % C.n
  out[0] = C.px[i] - C.ty[i] * d
  out[1] = C.py[i] + C.tx[i] * d
  out[2] = Math.atan2(C.ty[i], C.tx[i])
}
const tmp = new Float32Array(3)

export function drawCircuit(ctx: CanvasRenderingContext2D, fs: F1Scene, g: Game, grass: CanvasPattern | string, x0: number, y0: number, x1: number, y1: number) {
  const C = fs.C
  ctx.fillStyle = grass
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  // barriers: red and white tyre walls with runoff grass inside
  ctx.strokeStyle = 'rgba(20,40,20,0.22)'
  ctx.lineWidth = WALL * 2 + 30
  ctx.stroke(fs.track)
  ctx.strokeStyle = '#f1f1f1'
  ctx.lineWidth = WALL * 2 + 16
  ctx.stroke(fs.track)
  ctx.strokeStyle = '#e04848'
  ctx.setLineDash(WALL_DASH)
  ctx.stroke(fs.track)
  ctx.setLineDash(NODASH)
  ctx.strokeStyle = grass
  ctx.lineWidth = WALL * 2
  ctx.stroke(fs.track)
  // gravel traps around the tight corners
  ctx.strokeStyle = '#dccb9c'
  ctx.lineWidth = (TRACK_HALF + 150) * 2
  ctx.stroke(fs.corners)
  ctx.strokeStyle = 'rgba(160,140,90,0.25)'
  ctx.lineWidth = (TRACK_HALF + 40) * 2
  ctx.stroke(fs.corners)
  // pit lane
  ctx.strokeStyle = '#eeeeee'
  ctx.lineWidth = PIT_HALF * 2 + 8
  ctx.stroke(fs.pit)
  ctx.strokeStyle = '#4e535e'
  ctx.lineWidth = PIT_HALF * 2
  ctx.stroke(fs.pit)
  ctx.strokeStyle = '#c9ccd3'
  ctx.lineWidth = 10
  ctx.lineCap = 'butt'
  ctx.stroke(fs.pitWall)
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'
  ctx.lineWidth = 3
  ctx.stroke(fs.pitWall)
  ctx.lineCap = 'round'
  // track: white edge lines, asphalt, a darker rubbered-in racing line
  ctx.strokeStyle = '#f4f4f4'
  ctx.lineWidth = TRACK_HALF * 2 + 8
  ctx.stroke(fs.track)
  ctx.strokeStyle = '#4a4f5a'
  ctx.lineWidth = TRACK_HALF * 2 - 2
  ctx.stroke(fs.track)
  ctx.strokeStyle = 'rgba(15,15,22,0.13)'
  ctx.lineWidth = 34
  ctx.stroke(fs.track)
  // kerbs
  ctx.lineCap = 'butt'
  ctx.lineWidth = KERB
  ctx.strokeStyle = '#ffffff'
  ctx.stroke(fs.kerbL)
  ctx.stroke(fs.kerbR)
  ctx.strokeStyle = '#e23a3a'
  ctx.setLineDash(KERB_DASH)
  ctx.stroke(fs.kerbL)
  ctx.stroke(fs.kerbR)
  ctx.setLineDash(NODASH)

  ctx.save()
  // start / finish: chequered band across the track
  at(C, 0, 0, tmp)
  if (tmp[0] > x0 - 300 && tmp[0] < x1 + 300 && tmp[1] > y0 - 300 && tmp[1] < y1 + 300) {
    ctx.save()
    ctx.translate(tmp[0], tmp[1])
    ctx.rotate(tmp[2])
    const sq = 8
    for (let col = 0; col < 2; col++) {
      for (let row = 0; row < (TRACK_HALF * 2) / sq; row++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#ffffff' : '#111111'
        ctx.fillRect(-sq + col * sq, -TRACK_HALF + row * sq, sq, sq)
      }
    }
    ctx.restore()
  }
  // grid slots
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  for (let p = 0; p < 2; p++) {
    ctx.save()
    ctx.translate(C.starts[p * 3], C.starts[p * 3 + 1])
    ctx.rotate(C.starts[p * 3 + 2])
    ctx.beginPath()
    ctx.moveTo(30, -14); ctx.lineTo(30, 14); ctx.moveTo(30, -14); ctx.lineTo(18, -14); ctx.moveTo(30, 14); ctx.lineTo(18, 14)
    ctx.stroke()
    ctx.restore()
  }
  // DRS activation lines
  ctx.font = fWorld
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let z = 0; z < C.drs.length; z += 2) {
    const i = Math.round(C.drs[z] / C.step) % C.n
    if (C.px[i] < x0 - 200 || C.px[i] > x1 + 200 || C.py[i] < y0 - 200 || C.py[i] > y1 + 200) continue
    ctx.save()
    ctx.translate(C.px[i], C.py[i])
    ctx.rotate(Math.atan2(C.ty[i], C.tx[i]))
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(-2, -TRACK_HALF, 4, TRACK_HALF * 2)
    ctx.rotate(Math.PI / 2)
    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    ctx.fillText('DRS', 0, -40)
    ctx.restore()
  }
  // pit boxes, limiter lines
  for (let p = 0; p < g.vehicles.length; p++) {
    at(C, C.boxes[p], C.pitOff, tmp)
    if (tmp[0] < x0 - 200 || tmp[0] > x1 + 200 || tmp[1] < y0 - 200 || tmp[1] > y1 + 200) continue
    ctx.save()
    ctx.translate(tmp[0], tmp[1])
    ctx.rotate(tmp[2])
    ctx.strokeStyle = g.vehicles[p].color
    ctx.lineWidth = 4
    ctx.strokeRect(-30, -PIT_HALF + 6, 60, PIT_HALF * 2 - 12)
    ctx.font = fWorldSmall
    ctx.fillStyle = g.vehicles[p].color
    ctx.rotate(Math.PI / 2)
    ctx.fillText(`P${p + 1}`, 0, 0)
    ctx.restore()
  }
  for (let e = 0; e < 2; e++) {
    at(C, e === 0 ? C.pitIn1 : C.pitOut0, C.pitOff, tmp)
    if (tmp[0] < x0 - 200 || tmp[0] > x1 + 200 || tmp[1] < y0 - 200 || tmp[1] > y1 + 200) continue
    ctx.save()
    ctx.translate(tmp[0], tmp[1])
    ctx.rotate(tmp[2])
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(-2, -PIT_HALF, 4, PIT_HALF * 2)
    ctx.font = fWorldSmall
    ctx.fillStyle = '#ffd23f'
    ctx.rotate(Math.PI / 2)
    ctx.fillText(e === 0 ? '80' : 'END', 0, 24)
    ctx.restore()
  }
  // grandstand with a crowd
  const st = C.stand
  if (st[0] > x0 - st[2] && st[0] < x1 + st[2] && st[1] > y0 - st[2] && st[1] < y1 + st[2]) {
    ctx.save()
    ctx.translate(st[0], st[1])
    ctx.rotate(st[4])
    const L = st[2]
    const D = st[3]
    ctx.fillStyle = 'rgba(0,0,0,0.2)'
    ctx.fillRect(-L / 2 + 8, -D / 2 + 10, L, D)
    ctx.fillStyle = '#9aa3b3'
    ctx.fillRect(-L / 2, -D / 2, L, D)
    for (let row = 0; row < 5; row++) {
      ctx.fillStyle = CROWD[row]
      ctx.fillRect(-L / 2 + 6, -D / 2 + 8 + row * ((D - 16) / 5), L - 12, (D - 16) / 5 - 6)
    }
    ctx.fillStyle = '#e8ecf3'
    ctx.fillRect(-L / 2, D / 2 - 8, L, 8)
    ctx.restore()
  }
  ctx.restore()
}
const CROWD = ['#c85a5a', '#5a7ac8', '#d0b04a', '#5aa86a', '#a45ac8']

/* ------------------------------------ the car ------------------------------------ */

export function drawF1Car(ctx: CanvasRenderingContext2D, v: Vehicle, t: number) {
  const f = v.f1
  if (!f) return
  const comp = COMPOUND[f.compound].color
  // tyres (front at +x): black with a compound-coloured sidewall stripe
  for (let i = 0; i < 4; i++) {
    const front = i < 2
    const side = i % 2 === 0 ? -1 : 1
    const tx = front ? 10 : -17
    const tw = front ? 8 : 10
    const th = front ? 5.5 : 7
    const ty = side < 0 ? -9 - th / 2 + (front ? 1 : 0) : 9 - th / 2 - (front ? 1 : 0) + (front ? 0 : 0)
    ctx.fillStyle = f.wear[i] <= 0 ? '#3a2a2a' : '#17181d'
    rrect(ctx, tx, ty + (side < 0 ? -1 : 1), tw, th, 1.5); ctx.fill()
    ctx.fillStyle = comp
    ctx.fillRect(tx + 1, side < 0 ? ty - 1 : ty + th, tw - 2, 1.2)
  }
  // glowing brake discs when the brakes are very hot
  if (f.brakeT > 800) {
    const a = Math.min(0.8, (f.brakeT - 800) / 300)
    drawGlow(ctx, '#ff6a2a', 14, -9, 6, a)
    drawGlow(ctx, '#ff6a2a', 14, 9, 6, a)
  }
  // suspension arms
  ctx.strokeStyle = '#2a2c33'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(14, -7); ctx.lineTo(6, -3); ctx.moveTo(14, 7); ctx.lineTo(6, 3)
  ctx.moveTo(-12, -7); ctx.lineTo(-6, -4); ctx.moveTo(-12, 7); ctx.lineTo(-6, 4)
  ctx.stroke()
  // rear wing (the flap lifts when DRS is open)
  ctx.fillStyle = '#1f2128'
  ctx.fillRect(-23, -9, 4, 18)
  ctx.fillStyle = f.drs ? '#7dffb0' : v.color
  ctx.fillRect(f.drs ? -21.5 : -20.5, -8.5, f.drs ? 1.2 : 2, 17)
  // floor + sidepods + engine cover
  ctx.fillStyle = '#23252d'
  rrect(ctx, -18, -6.5, 26, 13, 3); ctx.fill()
  ctx.fillStyle = v.color
  rrect(ctx, -16, -5.5, 20, 11, 4); ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  ctx.fillRect(-15, -1.2, 18, 2.4)
  // nose and front wing
  ctx.fillStyle = v.color
  ctx.beginPath(); ctx.moveTo(4, -3); ctx.lineTo(21, -1.4); ctx.lineTo(21, 1.4); ctx.lineTo(4, 3); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#1f2128'
  ctx.fillRect(19.5, -10, 3, 20)
  ctx.fillStyle = v.color
  ctx.fillRect(20, -10, 2, 3); ctx.fillRect(20, 7, 2, 3)
  // cockpit, halo, helmet
  ctx.fillStyle = '#111217'
  rrect(ctx, -3, -2.6, 8, 5.2, 2); ctx.fill()
  ctx.fillStyle = '#ffd23f'
  ctx.beginPath(); ctx.arc(0.5, 0, 2, 0, TAU); ctx.fill()
  ctx.strokeStyle = '#3a3d46'
  ctx.lineWidth = 1.2
  ctx.beginPath(); ctx.moveTo(-1, -2.8); ctx.lineTo(5, 0); ctx.lineTo(-1, 2.8); ctx.stroke()
  // rain light flashes red when braking hard
  if (f.u > 1 && f.ax < -12 && Math.sin(t * 30) > 0) {
    ctx.fillStyle = '#ff3030'
    ctx.fillRect(-24, -1, 1.6, 2)
  }
}

/* ------------------------------------ HUD ------------------------------------ */

const WARN_RED = 'rgba(220,40,50,0.92)'
const WARN_AMBER = 'rgba(214,138,20,0.92)'
const INFO = 'rgba(30,40,70,0.9)'
const DRS_GREEN = '#35d07a'
const WHEEL_SHORT = ['FL', 'FR', 'RL', 'RR']

export function drawF1Hud(ctx: CanvasRenderingContext2D, g: Game, pi: number, x: number, y: number, w: number, h: number, u: number, lift: number) {
  const v = g.vehicles[pi]
  const f = v.f1
  const C = g.circuit
  if (!f || !C) return
  const pad = 10 * u
  const calm = g.cfg.calm
  const blink = calm ? 1 : Math.sin(g.clock * 9) > -0.2 ? 1 : 0.45
  const spec = COMPOUND[f.compound]
  ctx.textBaseline = 'alphabetic'

  // ---- card 1: speed, gear, revs, DRS, fuel
  const px = x + pad
  const py = y + pad
  const pw = 204 * u
  const ph = 126 * u
  glass(ctx, px, py, pw, ph, 12 * u, u)
  ctx.fillStyle = v.color
  panel(ctx, px + 4 * u, py + 10 * u, 3 * u, ph - 20 * u, 1.5 * u)
  ctx.textAlign = 'left'
  ctx.font = fSmall
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillText(`${v.name} · F1`, px + 16 * u, py + 20 * u)
  // compound badge
  ctx.fillStyle = spec.color
  ctx.beginPath(); ctx.arc(px + pw - 62 * u, py + 16 * u, 5 * u, 0, TAU); ctx.fill()
  ctx.font = fTiny
  ctx.fillStyle = '#ffffff'
  ctx.fillText(spec.label.toUpperCase(), px + pw - 53 * u, py + 20 * u)
  // speed
  ctx.font = fBig
  const kmh = String(Math.round(Math.abs(f.u) * 3.6))
  ctx.fillText(kmh, px + 16 * u, py + 54 * u)
  const kw = ctx.measureText(kmh).width
  ctx.font = fSmall
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.fillText('km/h', px + 21 * u + kw, py + 54 * u)
  // gear box
  const gbx = px + pw - 50 * u
  ctx.fillStyle = 'rgba(255,255,255,0.1)'
  panel(ctx, gbx, py + 26 * u, 36 * u, 34 * u, 8 * u)
  ctx.font = fBig
  ctx.textAlign = 'center'
  ctx.fillStyle = f.rpm > RPM_MAX - 600 ? '#7fb2ff' : '#ffffff'
  ctx.fillText(f.reverse ? 'R' : f.u < 0.3 && f.gear <= 1 ? 'N' : String(f.gear), gbx + 18 * u, py + 54 * u)
  ctx.textAlign = 'left'
  // rev lights
  const segs = 15
  const lit = Math.round(((f.rpm - 4000) / (RPM_MAX - 4000)) * segs)
  const sw = (pw - 32 * u) / segs
  for (let i = 0; i < segs; i++) {
    ctx.fillStyle = i >= lit ? 'rgba(255,255,255,0.12)' : i < 8 ? '#3fd36f' : i < 12 ? '#ff4a4a' : '#5aa0ff'
    panel(ctx, px + 16 * u + i * sw, py + 64 * u, sw - 2 * u, 6 * u, 2 * u)
  }
  // DRS box
  const dx = px + 16 * u
  const dy = py + 78 * u
  ctx.lineWidth = 1.5 * u
  if (f.drs) { ctx.fillStyle = DRS_GREEN; panel(ctx, dx, dy, 40 * u, 17 * u, 4 * u) }
  rrect(ctx, dx, dy, 40 * u, 17 * u, 4 * u)
  ctx.strokeStyle = f.drs || f.drsAvail ? DRS_GREEN : 'rgba(255,255,255,0.25)'
  ctx.stroke()
  ctx.font = fTiny
  ctx.textAlign = 'center'
  ctx.fillStyle = f.drs ? '#0b2a18' : f.drsAvail ? DRS_GREEN : 'rgba(255,255,255,0.4)'
  ctx.fillText('DRS', dx + 20 * u, dy + 12 * u)
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.fillText('NEXT PIT TYRES', dx + 48 * u, dy + 7.5 * u)
  ctx.fillStyle = COMPOUND[f.next].color
  ctx.beginPath(); ctx.arc(dx + 52 * u, dy + 14 * u, 3.5 * u, 0, TAU); ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.fillText(COMPOUND[f.next].label.toUpperCase(), dx + 60 * u, dy + 17 * u)
  // fuel
  const fl = fuelLaps(f)
  const lowFuel = (f.warn & (W_FUEL_LOW | W_FUEL_OUT)) !== 0
  ctx.fillStyle = lowFuel ? '#ff8080' : 'rgba(255,255,255,0.7)'
  ctx.fillText(`FUEL ${f.fuel.toFixed(1)} kg${fl > 0 ? ` · ~${fl.toFixed(1)} laps` : ''}`, px + 16 * u, py + 108 * u)
  bar(ctx, px + 16 * u, py + 112 * u, pw - 32 * u, 5 * u, f.fuel / FUEL_MAX, lowFuel ? '#ff5050' : '#5fd08a')

  // ---- card 2: tyres (temperature colour, wear %) and engine / brake temperatures
  const ty = py + ph + 8 * u
  const th = 138 * u
  glass(ctx, px, ty, pw, th, 12 * u, u)
  ctx.font = fTiny
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.fillText('TYRES  °C / TREAD', px + 12 * u, ty + 16 * u)
  const ccx = px + pw / 2
  const ccy = ty + 58 * u
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  panel(ctx, ccx - 9 * u, ccy - 30 * u, 18 * u, 60 * u, 6 * u)
  for (let i = 0; i < 4; i++) {
    const front = i < 2
    const left = i % 2 === 0
    const tx = ccx + (left ? -26 * u : 12 * u)
    const tyy = ccy + (front ? -32 * u : 6 * u)
    const T = f.temp[i]
    ctx.fillStyle = f.wear[i] <= 0 ? '#555' : tempColor(T, TYRE_LO, TYRE_HI)
    panel(ctx, tx, tyy, 14 * u, 26 * u, 4 * u)
    // remaining tread as a dark fill from the top
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    const worn = (1 - Math.max(0, f.wear[i]) / 100) * 26 * u
    if (worn > 0.5) panel(ctx, tx, tyy, 14 * u, worn, 4 * u)
    ctx.font = fSmall
    ctx.textAlign = left ? 'right' : 'left'
    const lx = left ? tx - 6 * u : tx + 20 * u
    ctx.fillStyle = '#ffffff'
    ctx.fillText(`${Math.round(T)}°`, lx, tyy + 11 * u)
    ctx.font = fTiny
    ctx.fillStyle = f.wear[i] < 25 ? '#ff8080' : 'rgba(255,255,255,0.7)'
    ctx.fillText(f.wear[i] <= 0 ? 'FLAT' : `${Math.round(f.wear[i])}%`, lx, tyy + 23 * u)
    ctx.fillStyle = 'rgba(255,255,255,0.4)'
    ctx.textAlign = left ? 'left' : 'right'
    ctx.fillText(WHEEL_SHORT[i], left ? px + 12 * u : px + pw - 12 * u, tyy + 17 * u)
  }
  ctx.textAlign = 'left'
  const gw = (pw - 36 * u) / 2
  const by = ty + th - 24 * u
  ctx.font = fTiny
  ctx.fillStyle = f.engT > 115 ? '#ff8080' : 'rgba(255,255,255,0.7)'
  ctx.fillText(`ENGINE ${Math.round(f.engT)}°C`, px + 12 * u, by)
  bar(ctx, px + 12 * u, by + 5 * u, gw, 5 * u, (f.engT - 60) / 80, tempColor(f.engT, 80, 110))
  ctx.fillStyle = f.brakeT > 950 ? '#ff8080' : 'rgba(255,255,255,0.7)'
  ctx.fillText(`BRAKES ${Math.round(f.brakeT)}°C`, px + 24 * u + gw, by)
  bar(ctx, px + 24 * u + gw, by + 5 * u, gw, 5 * u, f.brakeT / 1200, tempColor(f.brakeT, 350, 900))

  // ---- card 3: laps (top right, below the shared timer)
  const lw = 156 * u
  const lh = 86 * u
  const lx = x + w - lw - pad
  const ly = y + pad + 36 * u
  glass(ctx, lx, ly, lw, lh, 12 * u, u)
  const race = g.cfg.mode === 'race'
  ctx.font = fTiny
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.fillText(race ? `LAP ${Math.min(g.cfg.laps, f.laps + 1)} / ${g.cfg.laps}` : `LAP ${f.laps + 1} · PRACTICE`, lx + 12 * u, ly + 17 * u)
  ctx.font = fMid
  ctx.fillStyle = '#ffffff'
  const cur = f.lapStart >= 0 && g.phase !== 'countdown' ? g.time - f.lapStart : 0
  ctx.fillText(fmtLap(cur > 0 ? cur : 0.0001).replace('-:--.---', '0:00.000'), lx + 12 * u, ly + 40 * u)
  ctx.font = fTiny
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.fillText(`LAST  ${fmtLap(f.lastLap)}`, lx + 12 * u, ly + 58 * u)
  ctx.fillStyle = f.bestLap > 0 ? '#c38bff' : 'rgba(255,255,255,0.7)'
  ctx.fillText(`BEST  ${fmtLap(f.bestLap)}`, lx + 12 * u, ly + 74 * u)

  // ---- pit stop
  const cx = x + w / 2
  if (f.pitT > 0) {
    const cw = 230 * u
    const chh = 70 * u
    const cy = y + h * 0.32
    glass(ctx, cx - cw / 2, cy, cw, chh, 14 * u, u)
    ctx.textAlign = 'center'
    ctx.font = fMid
    ctx.fillStyle = '#ffffff'
    ctx.fillText(`PIT STOP  ${(f.pitTotal - f.pitT).toFixed(1)} s`, cx, cy + 26 * u)
    ctx.font = fTiny
    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    ctx.fillText(`Fitting ${COMPOUND[f.next].label} tyres · refuelling · C / / to change`, cx, cy + 44 * u)
    bar(ctx, cx - cw / 2 + 16 * u, cy + 52 * u, cw - 32 * u, 6 * u, 1 - f.pitT / f.pitTotal, '#ffd23f')
    ctx.textAlign = 'left'
  }

  // ---- warnings: centred in the free space between the left cards and the lap card
  const wcx = Math.max(cx, (px + pw + lx) / 2)
  let wy = y + pad + 40 * u
  const wm = f.warn
  if (wm & W_FUEL_OUT) { pill(ctx, wcx, wy, f.dnf ? 'OUT OF FUEL · RETIRED' : 'OUT OF FUEL', WARN_RED, u, blink); wy += 30 * u }
  if (wm & W_PUNCTURE) { pill(ctx, wcx, wy, 'PUNCTURE · box this lap', WARN_RED, u, blink); wy += 30 * u }
  if (wm & W_ENGINE) { pill(ctx, wcx, wy, f.engT > 120 ? 'ENGINE OVERHEATING · power cut' : 'ENGINE HOT · lift and coast', WARN_RED, u, f.engT > 120 ? blink : 1); wy += 30 * u }
  if (wm & W_BRAKES) { pill(ctx, wcx, wy, 'BRAKES FADING · brake earlier', WARN_RED, u, blink); wy += 30 * u }
  if (wm & W_FUEL_LOW) { pill(ctx, wcx, wy, 'LOW FUEL · pit soon', WARN_AMBER, u, 1); wy += 30 * u }
  if (wm & W_TYRE_HOT) { pill(ctx, wcx, wy, 'TYRES OVERHEATING', WARN_AMBER, u, 1); wy += 30 * u }
  if (wm & W_TYRE_WORN && !(wm & W_PUNCTURE)) { pill(ctx, wcx, wy, 'TYRES WORN', WARN_AMBER, u, 1); wy += 30 * u }
  if (wm & W_TYRE_COLD && g.phase === 'racing' && f.pitT <= 0) { pill(ctx, wcx, wy, 'COLD TYRES · low grip', 'rgba(50,110,200,0.9)', u, 1); wy += 30 * u }
  if (f.limiter && f.pitT <= 0) { pill(ctx, wcx, wy, 'PIT LIMITER 80 km/h · stop in your box', INFO, u, 1); wy += 30 * u }
  if (f.drsAvail && !f.drs && g.phase === 'racing') pill(ctx, wcx, wy, 'DRS AVAILABLE', 'rgba(30,140,80,0.9)', u, 1)
  void lift
}

/** the circuit mini-map, bottom right */
export function drawF1Mini(ctx: CanvasRenderingContext2D, fs: F1Scene, g: Game, pi: number, x: number, y: number, w: number, h: number, u: number, lift: number) {
  const C = fs.C
  const pad = 10 * u
  const mw = 150 * u
  const spanX = C.maxX - C.minX
  const spanY = C.maxY - C.minY
  const s = mw / spanX
  const mh = spanY * s
  const mx = x + w - mw - pad
  const my = y + h - mh - pad - lift
  glass(ctx, mx - 5 * u, my - 5 * u, mw + 10 * u, mh + 10 * u, 12 * u, u)
  ctx.save()
  ctx.translate(mx, my)
  ctx.scale(s, s)
  ctx.translate(-C.minX, -C.minY)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'
  ctx.lineWidth = (2 * u) / s
  ctx.stroke(fs.pit)
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'
  ctx.lineWidth = (3.2 * u) / s
  ctx.stroke(fs.track)
  // start line
  ctx.fillStyle = '#ffd23f'
  ctx.beginPath(); ctx.arc(C.px[0], C.py[0], (3 * u) / s, 0, TAU); ctx.fill()
  for (let j = 0; j < g.vehicles.length; j++) {
    const o = g.vehicles[j]
    ctx.fillStyle = o.color
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = (1.5 * u) / s
    ctx.beginPath(); ctx.arc(o.x, o.y, ((j === pi ? 4.5 : 3.5) * u) / s, 0, TAU); ctx.fill(); ctx.stroke()
  }
  ctx.restore()
}
