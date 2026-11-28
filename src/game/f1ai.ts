// Fly & Drive F1: computer drivers and the pit-lane autopilot. Both produce ordinary Controls, so every car runs
// through exactly the same simulation in f1.ts (no rubber-banding, no grip cheats).
//
//   racing line: an "elastic band" pulled tight inside the track edges (minimises curvature)
//   speed plan : the cornering limit μ(mg + downforce) = m v² κ on that line, then a backward braking pass
//   driving    : pure-pursuit steering on the line, throttle / brake from the speed plan, simple traction control
//   pit pilot  : when a car has asked to box, it drives the pit lane at the limit and stops in its box

import {
  COMPOUND, FUEL_MAX, KERB, PIT_LIMIT, TRACK_HALF, fuelLaps, pitOffsetAt, relS,
  type Circuit, type F1Controls, type F1Vehicle,
} from './f1'

const U = 8
const G = 9.81
const WB = 3.6
const MASS = 778
/** ½ρ·ClA and ½ρ·CdA from the car model */
const DOWN = 0.5 * 1.2 * 3.6
const DRAG = 0.5 * 1.2 * 1.15

export interface Plan {
  /** racing line lateral offset per sample (units) and the speed plan (m/s) */
  line: Float32Array
  vmax: Float32Array
}

const plans = new WeakMap<Circuit, Plan>()

export function getPlan(C: Circuit): Plan {
  const hit = plans.get(C)
  if (hit) return hit
  const n = C.n
  const lim = TRACK_HALF - 1.4 * U
  const o = new Float32Array(n)
  const x = new Float32Array(n)
  const y = new Float32Array(n)
  // racing line: outside on the way in, the apex on the inside, outside on the way out. A difference of a narrow and
  // a wide average of the curvature does exactly that (inside where the corner is tightest, outside around it).
  const avg = (r: number) => {
    const out = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      let sum = 0
      for (let d = -r; d <= r; d++) sum += C.curv[(i + d + n) % n]
      out[i] = sum / (2 * r + 1)
    }
    return out
  }
  const kn = avg(6)
  const kw = avg(30)
  const raw = new Float32Array(n)
  for (let i = 0; i < n; i++) raw[i] = lim * Math.tanh(2400 * (kn[i] - 0.85 * kw[i]))
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let d = -5; d <= 5; d++) sum += raw[(i + d + n) % n]
    o[i] = Math.max(-lim, Math.min(lim, sum / 11))
  }
  // curvature of the line (circumscribed circle through neighbours 2 samples away), smoothed
  for (let i = 0; i < n; i++) {
    x[i] = (C.px[i] - C.ty[i] * o[i]) / U
    y[i] = (C.py[i] + C.tx[i] * o[i]) / U
  }
  const k = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const a = (i - 2 + n) % n
    const b = (i + 2) % n
    const ax = x[a] - x[i], ay = y[a] - y[i]
    const bx = x[b] - x[i], by = y[b] - y[i]
    const cross = ax * by - ay * bx
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by), lc = Math.hypot(x[b] - x[a], y[b] - y[a])
    k[i] = Math.abs((2 * cross) / Math.max(1e-6, la * lb * lc))
  }
  const ks = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let s = 0
    for (let d = -2; d <= 2; d++) s += k[(i + d + n) % n]
    ks[i] = s / 5
  }
  // cornering limit measured from the car model at full steering lock: a ≈ 13 + 0.22·v m/s² (the speed-sensitive
  // steering keeps the car from reaching its tyres' peak at high speed, so this is lower than μ·(mg + downforce))
  const mu = COMPOUND.medium.mu * 0.97
  const vmax = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const kk = Math.max(1e-5, ks[i])
    vmax[i] = Math.min(95, (0.22 + Math.sqrt(0.0484 + 52 * kk)) / (2 * kk))
  }
  // braking: v² ≤ v_next² + 2·a(v)·ds, run twice around the loop so it wraps
  const ds = C.step / U
  for (let pass = 0; pass < 2; pass++) {
    for (let c = n - 1; c >= 0; c--) {
      const i = c
      const j = (c + 1) % n
      const v = vmax[j]
      const dec = (mu * 0.78 * (MASS * G + DOWN * v * v) + DRAG * v * v) / MASS
      const lim2 = Math.sqrt(v * v + 2 * dec * ds)
      if (vmax[i] > lim2) vmax[i] = lim2
    }
  }
  const p: Plan = { line: o, vmax }
  plans.set(C, p)
  return p
}

export interface Ai {
  /** 0.9..1: share of the planned speed this driver dares */
  pace: number
  /** extra lateral offset (units) while passing */
  side: number
  sideT: number
  /** random wobble so cars do not drive in lock-step */
  seed: number
}

export function makeAi(pace: number, seed: number): Ai {
  return { pace, side: 0, sideT: 0, seed }
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

/** steering (−1..1 of the current lock) toward a point (world units) with pure pursuit */
function pursue(v: F1Vehicle, tx: number, ty: number): number {
  const f = v.f1!
  const ch = Math.cos(v.heading)
  const sh = Math.sin(v.heading)
  const dx = (tx - v.x) / U
  const dy = (ty - v.y) / U
  const lx = dx * ch + dy * sh
  const ly = -dx * sh + dy * ch
  const ld = Math.max(2, Math.hypot(lx, ly))
  const alpha = Math.atan2(ly, Math.max(0.5, lx))
  const delta = Math.atan((2 * WB * Math.sin(alpha)) / ld)
  const dMax = 0.36 / (1 + (f.u / 22) * (f.u / 22))
  return clamp(delta / dMax, -1, 1)
}

/** world point on the track at distance s (units) with lateral offset d (units) */
function pointAt(C: Circuit, s: number, d: number, out: { x: number; y: number }) {
  const t = (((s / C.step) % C.n) + C.n) % C.n
  const i = Math.floor(t)
  const j = (i + 1) % C.n
  const fr = t - i
  const cx = C.px[i] + (C.px[j] - C.px[i]) * fr
  const cy = C.py[i] + (C.py[j] - C.py[i]) * fr
  const tx = C.tx[i] + (C.tx[j] - C.tx[i]) * fr
  const ty = C.ty[i] + (C.ty[j] - C.ty[i]) * fr
  out.x = cx - ty * d
  out.y = cy + tx * d
}
const pt = { x: 0, y: 0 }

function speedControl(f: NonNullable<F1Vehicle['f1']>, target: number, out: F1Controls, tc: boolean) {
  const u = f.u
  // brake progressively and ease off while the wheels are turned (trail braking, no lock-ups)
  if (u > target + 0.6) out.throttle = -clamp((u - target) * 0.14, 0.12, 1) * (f.lock ? 0.6 : 1) * (1 - 0.5 * Math.min(1, Math.abs(f.delta) / 0.12))
  else {
    let thr = clamp((target - u) * 0.45 + 0.25, 0, 1)
    // feed the throttle in against the cornering load and the rear's slip, like a driver feeling the car
    const beta = Math.abs(Math.atan2(f.vl, Math.max(3, Math.abs(u))))
    thr = Math.min(thr, 1.05 - 0.75 * Math.min(1, Math.abs(f.ay) / 26))
    thr *= clamp(1 - (beta - 0.035) * 14, 0, 1)
    if (tc && f.spin) thr *= 0.55
    out.throttle = Math.max(0, thr)
  }
}

/**
 * The computer driver. `cars` is everyone (for traffic), `i` this car's index.
 * Writes steer / throttle / DRS into `out`.
 */
export function aiDrive(C: Circuit, cars: readonly F1Vehicle[], i: number, ai: Ai, time: number, out: F1Controls) {
  const v = cars[i]
  const f = v.f1!
  const plan = getPlan(C)
  const n = C.n
  const u = Math.max(0, f.u)
  // decide to pit: fuel for less than ~1.3 laps, a worn or punctured tyre
  if (!f.pitReq && !f.inPit) {
    const fl = fuelLaps(f)
    let worn = false
    for (let w = 0; w < 4; w++) if (f.wear[w] < 22) worn = true
    if ((fl > 0 && fl < 1.35) || f.fuel < FUEL_MAX * 0.08 || worn) f.pitReq = true
  }

  // traffic: if someone is just ahead on our line, pick a side to pass on
  if (ai.sideT > 0) ai.sideT -= 1 / 60
  else ai.side *= 0.97
  let slowTo = 1e9
  for (let j = 0; j < cars.length; j++) {
    if (j === i) continue
    const o = cars[j].f1
    if (!o) continue
    let ds = (o.s - f.s) / U
    if (ds < -C.len / U / 2) ds += C.len / U
    else if (ds > C.len / U / 2) ds -= C.len / U
    if (ds <= 0 || ds > 28) continue
    const myD = (plan.line[f.seg] + ai.side) / U
    const lat = o.d / U - myD
    if (Math.abs(lat) > 2.4) continue
    const closing = u - Math.max(0, o.u)
    if (closing > 0.5 || ds < 9) {
      // go round the side with more room
      const room = TRACK_HALF / U - 1.6
      const left = o.d / U - 2.9
      const right = o.d / U + 2.9
      const target = Math.abs(left) < Math.abs(right) ? (Math.abs(left) < room ? left : right) : (Math.abs(right) < room ? right : left)
      ai.side = clamp(target * U - plan.line[f.seg], -TRACK_HALF * 1.6, TRACK_HALF * 1.6)
      ai.sideT = 1.2
    }
    if (ds < 12 && Math.abs(lat) < 1.9) slowTo = Math.min(slowTo, Math.max(0, o.u) - 1 + ds * 0.25)
  }

  // steering: look ahead further at speed
  const look = (7 + u * 0.42) * U
  const idx = (f.seg + Math.round(look / C.step)) % n
  let d = plan.line[idx] + ai.side
  const edge = TRACK_HALF + KERB * 0.3
  d = clamp(d, -edge, edge)
  pointAt(C, f.s + look, d, pt)
  out.steer = pursue(v, pt.x, pt.y) + 0.02 * Math.sin(time * 0.7 + ai.seed)
  // catch a slide: steer into it
  if (u > 8) {
    const beta = Math.atan2(f.vl, u)
    if (Math.abs(beta) > 0.05) out.steer = clamp(out.steer + beta * 6, -1, 1)
  }

  // speed: the plan a little way ahead, scaled by this driver's pace and the state of the tyres
  let gripK = 1
  for (let w = 0; w < 4; w++) gripK = Math.min(gripK, f.wear[w] < 30 ? 0.94 : 1, f.temp[w] < 70 ? 0.95 : 1)
  const ahead = (f.seg + 3) % n
  const sideK = Math.abs(ai.side) > 8 ? 0.96 : 1
  let target = plan.vmax[ahead] * ai.pace * Math.sqrt(gripK) * sideK
  if (f.surface === 2) target = Math.min(target, 30)
  target = Math.min(target, slowTo)
  speedControl(f, target, out, true)
  out.boost = f.drsAvail && !f.drs
  out.cycle = false
}

/**
 * The pit-lane autopilot. Returns true while it is driving (then `out` holds its controls).
 * Engages when the car has asked to box and reaches the pit entry; drives to its box, waits for the crew,
 * drives out at the limit and hands back at the end of the lane.
 */
export function pitPilot(C: Circuit, v: F1Vehicle, i: number, out: F1Controls): boolean {
  const f = v.f1!
  const rs = relS(C, f.s)
  const box = C.boxes[i]
  if (!f.pilot) {
    if (!f.pitReq || f.pitT > 0) return false
    // enter only from the track, a little before the pit entry
    if (rs < C.pitIn0 - 70 * U || rs > C.pitIn0 + 4 * U) return false
    if (Math.abs(f.d) > TRACK_HALF + KERB + 8 * U) return false
    f.pilot = true
    f.boxed = false
  }
  if (f.pitT > 0) { f.boxed = true; out.steer = 0; out.throttle = -1; out.boost = false; return true }
  if (rs > C.pitOut1 + 6 * U || rs < C.pitIn0 - 90 * U || (f.boxed && !f.inPit && rs > C.pitOut0)) {
    f.pilot = false
    f.pitReq = false
    f.boxed = false
    return false
  }
  const u = Math.max(0, f.u)
  const look = (6 + u * 0.35) * U
  const s2 = rs + look
  const d = pitOffsetAt(C, Math.min(C.pitOut1, Math.max(C.pitIn0, s2)))
  pointAt(C, f.s + look, s2 < C.pitIn0 ? f.d * 0.6 : d, pt)
  out.steer = pursue(v, pt.x, pt.y)
  // speed: 78 km/h in the lane, slow for the entry, stop at the box (unless the stop is done)
  let target = PIT_LIMIT - 0.6
  if (rs < C.pitIn1) {
    const toLine = (C.pitIn1 - 8 * U - rs) / U
    target = Math.sqrt(PIT_LIMIT * PIT_LIMIT + 2 * 9 * Math.max(0, toLine))
    target = Math.min(target, 40)
  }
  if (!f.boxed) {
    const toBox = (box - rs) / U
    if (toBox < 60) target = Math.min(target, Math.sqrt(2 * 5.5 * Math.max(0, toBox - 0.3)))
    if (toBox < 0.6) target = 0
  }
  if (target <= 0.01) { out.throttle = -1; out.steer = 0 } else speedControl(f, target, out, true)
  out.boost = false
  out.cycle = false
  // the pit stop itself starts in f1.ts once the car stands in the box: if it overshot a little, stop anyway
  return true
}
