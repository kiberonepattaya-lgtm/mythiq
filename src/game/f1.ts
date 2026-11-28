// Fly & Drive: the F1 mode. A closed circuit with a pit lane, and a single-seater simulated per wheel.
// No DOM, no canvas, no allocation inside stepF1(). SI units inside (metres, m/s, newtons, °C, kg);
// 1 world unit = 1/8 m, like the rest of the game, so world speed × 0.45 is km/h.
//
// Car model (run at 4 sub-steps per frame for stability):
//   - rigid body with yaw; wheel loads from weight, downforce, and longitudinal / lateral load transfer
//   - each tyre: friction circle μ·Fz where μ = compound × temperature window × wear × surface;
//     lateral force from the slip angle (simplified Pacejka curve), drive / brake force uses up the circle first,
//     so wheelspin and lock-ups cost cornering grip
//   - energy each tyre scrubs off heats it and wears it; hot tyres wear much faster; 0 % = puncture
//   - engine and brake temperatures with airflow cooling; engine power derates when hot, brakes fade when hot
//   - fuel burns with throttle and its weight counts; aero drag and downforce (DRS trims both)

/** the inputs the car needs (structural, so both the race session and older callers fit) */
export interface F1Controls { steer: number; throttle: number; boost: boolean; cycle: boolean }
/** a car in the world: 2D position in world units (x east, y south), heading in radians */
export interface F1Vehicle {
  name: string
  x: number
  y: number
  heading: number
  vx: number
  vy: number
  speed: number
  lat: number
  bank: number
  camX: number
  camY: number
  finished: boolean
  finishTime: number
  f1: F1Car | null
}
/** the race state stepF1 reads and writes */
export interface F1Game {
  circuit: Circuit | null
  phase: string
  cfg: { mode: string; laps: number }
  time: number
  lapEv: number
  winner: number
  note: string
  noteEv: number
  bumpEv: boolean
  bumpCd: number
}
type Controls = F1Controls
type Game = F1Game
type Vehicle = F1Vehicle

export const U = 8
const G = 9.81

export type Compound = 'soft' | 'medium' | 'hard'
export const COMPOUNDS: readonly Compound[] = ['soft', 'medium', 'hard']
export interface CompoundSpec { mu: number; wear: number; heat: number; label: string; short: string; color: string }
export const COMPOUND: Record<Compound, CompoundSpec> = {
  soft: { mu: 1.8, wear: 1.7, heat: 1.14, label: 'Soft', short: 'S', color: '#ff4b4b' },
  medium: { mu: 1.72, wear: 1, heat: 1, label: 'Medium', short: 'M', color: '#ffd23f' },
  hard: { mu: 1.64, wear: 0.6, heat: 0.86, label: 'Hard', short: 'H', color: '#f4f4f4' },
}
export const nextCompound = (c: Compound): Compound => COMPOUNDS[(COMPOUNDS.indexOf(c) + 1) % COMPOUNDS.length]

/* ------------------------------------ circuit ------------------------------------ */

/** world units */
export const TRACK_HALF = 56
export const KERB = 11
export const WALL = 300
export const PIT_HALF = 40
const PIT_OFF = 200
/** optimal tyre window, °C */
export const TYRE_LO = 90
export const TYRE_HI = 110
export const PIT_LIMIT = 80 / 3.6
export const FUEL_MAX = 100
/** grid slots and pit boxes */
export const MAX_CARS = 8

export const SURF_TRACK = 0
export const SURF_KERB = 1
export const SURF_GRASS = 2
export const SURF_PIT = 3

export interface Circuit {
  n: number
  /** sample spacing (world units) and lap length */
  step: number
  len: number
  px: Float32Array
  py: Float32Array
  tx: Float32Array
  ty: Float32Array
  curv: Float32Array
  /** 1 where the corner is tight enough for kerbs */
  kerb: Uint8Array
  /** pit lane: lateral offset (signed, units) and its distances relative to the start/finish line (units) */
  pitOff: number
  pitIn0: number
  pitIn1: number
  pitOut0: number
  pitOut1: number
  pitWall: number
  /** per car pit box position (relative distance) */
  boxes: Float32Array
  /** distance from the centre line to the barrier on the left (-d) and right (+d) side, per sample (units) */
  wallL: Float32Array
  wallR: Float32Array
  /** DRS zones as [start, end] distance pairs (may wrap past the line) */
  drs: Float32Array
  /** per grid slot: x, y, heading */
  starts: Float32Array
  /** x, y, radius */
  trees: Float32Array
  /** grandstand: x, y, along-length, depth, angle */
  stand: Float32Array
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** control points in metres, clockwise on screen */
const CTRL = [
  60, 0, 300, 0, 560, 0, 650, 15, 700, 75, 712, 180, 740, 270, 820, 315, 905, 370, 935, 470, 905, 565, 820, 625,
  680, 640, 450, 640, 230, 640, 110, 630, 50, 575, 45, 490, 90, 410, 165, 340, 175, 260, 110, 200, 20, 160,
  -35, 100, -30, 30,
]

function rngF(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** centripetal Catmull-Rom through the closed control polygon, then resampled every ~4 m */
function buildCircuit(): Circuit {
  const k = CTRL.length / 2
  const dense: number[] = []
  const P = (i: number) => { const j = ((i % k) + k) % k; return [CTRL[j * 2] * U, CTRL[j * 2 + 1] * U] }
  for (let i = 0; i < k; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2)
    const t0 = 0
    const t1 = t0 + Math.sqrt(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]))
    const t2 = t1 + Math.sqrt(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]))
    const t3 = t2 + Math.sqrt(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]))
    const SUB = 40
    for (let sI = 0; sI < SUB; sI++) {
      const t = t1 + ((t2 - t1) * sI) / SUB
      const out = [0, 0]
      for (let d = 0; d < 2; d++) {
        const a1 = ((t1 - t) / (t1 - t0)) * p0[d] + ((t - t0) / (t1 - t0)) * p1[d]
        const a2 = ((t2 - t) / (t2 - t1)) * p1[d] + ((t - t1) / (t2 - t1)) * p2[d]
        const a3 = ((t3 - t) / (t3 - t2)) * p2[d] + ((t - t2) / (t3 - t2)) * p3[d]
        const b1 = ((t2 - t) / (t2 - t0)) * a1 + ((t - t0) / (t2 - t0)) * a2
        const b2 = ((t3 - t) / (t3 - t1)) * a2 + ((t - t1) / (t3 - t1)) * a3
        out[d] = ((t2 - t) / (t2 - t1)) * b1 + ((t - t1) / (t2 - t1)) * b2
      }
      dense.push(out[0], out[1])
    }
  }
  // cumulative length of the dense loop
  const dn = dense.length / 2
  const cum = new Float64Array(dn + 1)
  for (let i = 0; i < dn; i++) {
    const j = (i + 1) % dn
    cum[i + 1] = cum[i] + Math.hypot(dense[j * 2] - dense[i * 2], dense[j * 2 + 1] - dense[i * 2 + 1])
  }
  const total = cum[dn]
  const n = Math.round(total / (4 * U))
  const step = total / n
  const rx = new Float32Array(n)
  const ry = new Float32Array(n)
  let seg = 0
  for (let i = 0; i < n; i++) {
    const s = i * step
    while (cum[seg + 1] < s) seg++
    const f = (s - cum[seg]) / Math.max(1e-6, cum[seg + 1] - cum[seg])
    const j = (seg + 1) % dn
    rx[i] = dense[seg * 2] + (dense[j * 2] - dense[seg * 2]) * f
    ry[i] = dense[seg * 2 + 1] + (dense[j * 2 + 1] - dense[seg * 2 + 1]) * f
  }
  // curvature from the heading change across neighbours
  const curvRaw = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n
    const b = (i + 1) % n
    const h1 = Math.atan2(ry[i] - ry[a], rx[i] - rx[a])
    const h2 = Math.atan2(ry[b] - ry[i], rx[b] - rx[i])
    let dh = h2 - h1
    if (dh > Math.PI) dh -= Math.PI * 2
    if (dh < -Math.PI) dh += Math.PI * 2
    curvRaw[i] = dh / step
  }
  const curvS = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let d = -2; d <= 2; d++) sum += curvRaw[(i + d + n) % n]
    curvS[i] = sum / 5
  }
  // straights: runs where the radius is above 450 m
  const straight = (i: number) => Math.abs(curvS[i]) < 1 / (450 * U)
  let first = 0
  while (first < n && straight(first)) first++
  const runs: number[] = []
  let i0 = -1
  for (let c = 0; c <= n; c++) {
    const i = (first + c) % n
    const st = c < n && straight(i)
    if (st && i0 < 0) i0 = first + c
    if (!st && i0 >= 0) { runs.push(i0, first + c - 1); i0 = -1 }
  }
  let best = 0
  for (let r = 2; r < runs.length; r += 2) if (runs[r + 1] - runs[r] > runs[best + 1] - runs[best]) best = r
  const mainA = runs[best]
  const mainB = runs[best + 1]
  const sf = Math.round(mainA + (mainB - mainA) * 0.55) % n

  // rotate so that sample 0 sits on the start/finish line
  const C: Circuit = {
    n, step, len: n * step,
    px: new Float32Array(n), py: new Float32Array(n), tx: new Float32Array(n), ty: new Float32Array(n),
    curv: new Float32Array(n), kerb: new Uint8Array(n),
    pitOff: 0, pitIn0: 0, pitIn1: 0, pitOut0: 0, pitOut1: 0, pitWall: 0, boxes: new Float32Array(MAX_CARS), drs: new Float32Array(0),
    wallL: new Float32Array(n), wallR: new Float32Array(n),
    starts: new Float32Array(MAX_CARS * 3), trees: new Float32Array(0), stand: new Float32Array(5),
    minX: 1e9, minY: 1e9, maxX: -1e9, maxY: -1e9,
  }
  let turn = 0
  for (let i = 0; i < n; i++) {
    const j = (i + sf) % n
    C.px[i] = rx[j]
    C.py[i] = ry[j]
    C.curv[i] = curvS[j]
    turn += curvS[j]
    C.minX = Math.min(C.minX, rx[j]); C.maxX = Math.max(C.maxX, rx[j])
    C.minY = Math.min(C.minY, ry[j]); C.maxY = Math.max(C.maxY, ry[j])
  }
  for (let i = 0; i < n; i++) {
    const b = (i + 1) % n
    const a = (i - 1 + n) % n
    const dx = C.px[b] - C.px[a]
    const dy = C.py[b] - C.py[a]
    const l = Math.hypot(dx, dy) || 1
    C.tx[i] = dx / l
    C.ty[i] = dy / l
    C.kerb[i] = Math.abs(C.curv[i]) > 1 / (130 * U) ? 1 : 0
  }
  // widen kerb runs a little so they start before the corner
  const kerb2 = C.kerb.slice()
  for (let i = 0; i < n; i++) if (C.kerb[i]) for (let d = -3; d <= 3; d++) kerb2[(i + d + n) % n] = 1
  C.kerb.set(kerb2)

  // pit lane on the outside of the main straight
  const side = turn > 0 ? -1 : 1
  C.pitOff = side * PIT_OFF
  const a = (mainA - sf) * step
  const b = (mainB - sf) * step
  C.pitIn0 = a + 12 * U
  C.pitIn1 = C.pitIn0 + 50 * U
  C.pitOut1 = b - 45 * U
  C.pitOut0 = C.pitOut1 - 50 * U
  C.pitWall = side * 104
  // pit boxes 16 m apart, the first one 70 m before the line
  for (let p = 0; p < MAX_CARS; p++) C.boxes[p] = (-70 + p * 16) * U

  // DRS on the two longest straights
  const zones: number[] = []
  const order: number[] = []
  for (let r = 0; r < runs.length; r += 2) order.push(r)
  order.sort((p, q) => (runs[q + 1] - runs[q]) - (runs[p + 1] - runs[p]))
  for (let z = 0; z < Math.min(2, order.length); z++) {
    const r = order[z]
    if ((runs[r + 1] - runs[r]) * step < 260 * U) continue
    const s0 = (((runs[r] - sf) * step + 45 * U) % C.len + C.len) % C.len
    const s1 = (((runs[r + 1] - sf) * step - 95 * U) % C.len + C.len) % C.len
    zones.push(s0, s1)
  }
  C.drs = Float32Array.from(zones)

  // grid: staggered slots 8 m apart behind the line
  for (let p = 0; p < MAX_CARS; p++) {
    const back = (12 + p * 8) * U
    const idx = (n - Math.round(back / step)) % n
    const off = (p % 2 === 0 ? 1 : -1) * 24 * side
    C.starts[p * 3] = C.px[idx] - C.ty[idx] * off
    C.starts[p * 3 + 1] = C.py[idx] + C.tx[idx] * off
    C.starts[p * 3 + 2] = Math.atan2(C.ty[idx], C.tx[idx])
  }

  // barriers: WALL from the centre line, closer on the inside of tight corners and where two parts of the track run close
  {
    const wide = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      let sum = 0
      for (let d = -8; d <= 8; d++) sum += C.curv[(i + d + n) % n]
      wide[i] = sum / 17
    }
    const minW = TRACK_HALF + KERB + 4 * U
    for (let i = 0; i < n; i++) {
      let wl = WALL
      let wr = WALL
      const k = Math.abs(wide[i])
      if (k > 1e-6) {
        const inner = Math.max(minW, 0.8 / k)
        if (wide[i] > 0) wr = Math.min(wr, inner)
        else wl = Math.min(wl, inner)
      }
      const nx = -C.ty[i]
      const ny = C.tx[i]
      for (let j = 0; j < n; j++) {
        let gap = Math.abs(i - j)
        gap = Math.min(gap, n - gap)
        if (gap < 40) continue
        const dx = C.px[j] - C.px[i]
        const dy = C.py[j] - C.py[i]
        const d2 = dx * dx + dy * dy
        if (d2 > (WALL * 2 + 80) * (WALL * 2 + 80)) continue
        const half = Math.max(minW, Math.sqrt(d2) / 2 - 2 * U)
        if (dx * nx + dy * ny > 0) wr = Math.min(wr, half)
        else wl = Math.min(wl, half)
      }
      C.wallL[i] = wl
      C.wallR[i] = wr
    }
    // smooth so the barrier has no steps
    for (let pass = 0; pass < 3; pass++) {
      const a = C.wallL.slice()
      const b = C.wallR.slice()
      for (let i = 0; i < n; i++) {
        let sl = 0
        let sr = 0
        for (let d = -3; d <= 3; d++) { sl = Math.min(sl || 1e9, a[(i + d + n) % n]); sr = Math.min(sr || 1e9, b[(i + d + n) % n]) }
        C.wallL[i] = (C.wallL[i] + sl) / 2
        C.wallR[i] = (C.wallR[i] + sr) / 2
      }
    }
  }

  // grandstand opposite the pits
  {
    const off = -side * (WALL + 110)
    C.stand[0] = C.px[0] - C.ty[0] * off
    C.stand[1] = C.py[0] + C.tx[0] * off
    C.stand[2] = 230 * U
    C.stand[3] = 22 * U
    C.stand[4] = Math.atan2(C.ty[0], C.tx[0])
  }

  // trees well outside the barriers
  const rand = rngF(41)
  const trees: number[] = []
  const pad = 140 * U
  for (let t = 0; t < 2600 && trees.length < 420 * 3; t++) {
    const x = C.minX - pad + rand() * (C.maxX - C.minX + pad * 2)
    const y = C.minY - pad + rand() * (C.maxY - C.minY + pad * 2)
    const r = 16 + rand() * 14
    let ok = true
    for (let i = 0; i < n; i += 2) {
      const dx = x - C.px[i]
      const dy = y - C.py[i]
      if (dx * dx + dy * dy < (WALL + 70 + r) * (WALL + 70 + r)) { ok = false; break }
    }
    if (!ok) continue
    const sx = x - C.stand[0]
    const sy = y - C.stand[1]
    const ca = Math.cos(C.stand[4])
    const sa = Math.sin(C.stand[4])
    if (Math.abs(sx * ca + sy * sa) < C.stand[2] / 2 + 60 && Math.abs(-sx * sa + sy * ca) < C.stand[3] / 2 + 60) continue
    trees.push(x, y, r)
  }
  C.trees = Float32Array.from(trees)
  C.minX -= pad; C.minY -= pad; C.maxX += pad; C.maxY += pad
  return C
}

let cached: Circuit | null = null
export function getCircuit(): Circuit {
  if (!cached) cached = buildCircuit()
  return cached
}

/** signed distance from the start/finish line in (-len/2, len/2] */
export function relS(C: Circuit, s: number): number {
  let r = s % C.len
  if (r > C.len / 2) r -= C.len
  return r
}

/** pit lane lateral offset at relative distance rs, or 0 outside the pit lane */
export function pitOffsetAt(C: Circuit, rs: number): number {
  if (rs < C.pitIn0 || rs > C.pitOut1) return 0
  if (rs < C.pitIn1) { const t = (rs - C.pitIn0) / (C.pitIn1 - C.pitIn0); return C.pitOff * t * t * (3 - 2 * t) }
  if (rs > C.pitOut0) { const t = (C.pitOut1 - rs) / (C.pitOut1 - C.pitOut0); return C.pitOff * t * t * (3 - 2 * t) }
  return C.pitOff
}

export function inDrs(C: Circuit, s: number): boolean {
  const z = C.drs
  for (let i = 0; i < z.length; i += 2) {
    const a = z[i]
    const b = z[i + 1]
    if (a <= b ? s >= a && s <= b : s >= a || s <= b) return true
  }
  return false
}

/* ------------------------------------ car ------------------------------------ */

const M0 = 728
const IZ = 1100
/** CG to front and rear axle (m): about 45 % of the weight on the front */
const A = 2.0
const B = 1.6
const WB = A + B
const TW = 1.6
const HCG = 0.3
const RHO = 1.2
const CLA = 3.6
const CDA = 1.15
const AERO_F = 0.42
const POWER = 620000
const F_LOW = 11000
const BRAKE_MAX = 46000
const BRAKE_FRONT = 0.58
const FUEL_BURN = 0.42
const FUEL_RATE = 12
const C_TYRE = 7500
const C_BRAKE = 3800
const SUBSTEPS = 4
/** gear top speeds (km/h); rpm runs 4000..12500 within each gear */
const GEAR_TOP = [0, 110, 145, 180, 215, 250, 285, 320, 365]
export const RPM_MAX = 12500

export const W_ENGINE = 1
export const W_BRAKES = 2
export const W_FUEL_LOW = 4
export const W_FUEL_OUT = 8
export const W_PUNCTURE = 16
export const W_TYRE_HOT = 32
export const W_TYRE_WORN = 64
export const W_TYRE_COLD = 128
export const W_LIMITER = 256

export interface F1Car {
  /** world velocity m/s, yaw rate rad/s, steering angle rad */
  vx: number
  vy: number
  r: number
  delta: number
  /** body-frame speeds (m/s) and filtered accelerations (m/s²) */
  u: number
  vl: number
  ax: number
  ay: number
  gear: number
  rpm: number
  reverse: boolean
  revT: number
  compound: Compound
  /** tyres to fit at the next pit stop */
  next: Compound
  /** FL, FR, RL, RR: tread left (%) and temperature (°C) */
  wear: Float32Array
  temp: Float32Array
  /** per wheel sliding this step (0..1), for smoke and skid marks */
  slide: Float32Array
  engT: number
  brakeT: number
  /** kg */
  fuel: number
  drs: boolean
  drsAvail: boolean
  drsPrev: boolean
  cyclePrev: boolean
  /** track position: nearest sample, distance along (units), signed lateral offset (units) */
  seg: number
  s: number
  d: number
  prevS: number
  prevD: number
  surface: number
  inPit: boolean
  limiter: boolean
  /** pit stop: seconds left, total, and whether the stop in this visit is done */
  pitT: number
  pitTotal: number
  pitServed: boolean
  laps: number
  lapStart: number
  lastLap: number
  bestLap: number
  sectors: number
  fuelAtLap: number
  lapFuel: number
  outT: number
  dnf: boolean
  warn: number
  punctured: number
  spin: boolean
  lock: boolean
  hitCd: number
  /** the driver asked to box: the pit autopilot takes the car in at the pit entry */
  pitReq: boolean
  /** the pit autopilot is driving; boxed = the crew has served the car on this visit */
  pilot: boolean
  boxed: boolean
  /** DRS may be used in the next zone (race: from lap 3, within 1 s of the car ahead at the detection line) */
  drsOk: boolean
  /** race distance covered (units, negative before the first crossing of the line), for the running order */
  prog: number
}

export function makeF1Car(compound: Compound): F1Car {
  return {
    vx: 0, vy: 0, r: 0, delta: 0, u: 0, vl: 0, ax: 0, ay: 0, gear: 1, rpm: 4000, reverse: false, revT: 0,
    compound, next: compound,
    wear: new Float32Array([100, 100, 100, 100]), temp: new Float32Array([80, 80, 80, 80]), slide: new Float32Array(4),
    engT: 90, brakeT: 300, fuel: FUEL_MAX, drs: false, drsAvail: false, drsPrev: false, cyclePrev: false,
    seg: 0, s: 0, d: 0, prevS: 0, prevD: 0, surface: SURF_TRACK, inPit: false, limiter: false,
    pitT: 0, pitTotal: 0, pitServed: false,
    laps: 0, lapStart: 0, lastLap: 0, bestLap: 0, sectors: 0, fuelAtLap: FUEL_MAX, lapFuel: 0,
    outT: 0, dnf: false, warn: 0, punctured: 0, spin: false, lock: false, hitCd: 0,
    pitReq: false, pilot: false, boxed: false, drsOk: true, prog: 0,
  }
}

/** put car i on its grid slot (or in its pit box) and find where it is on the track */
export function placeF1(C: Circuit, v: Vehicle, i: number, inBox: boolean) {
  const f = v.f1
  if (!f) return
  if (inBox) {
    const idx = ((Math.round(C.boxes[i] / C.step) % C.n) + C.n) % C.n
    v.x = C.px[idx] - C.ty[idx] * C.pitOff
    v.y = C.py[idx] + C.tx[idx] * C.pitOff
    v.heading = Math.atan2(C.ty[idx], C.tx[idx])
  } else {
    v.x = C.starts[i * 3]
    v.y = C.starts[i * 3 + 1]
    v.heading = C.starts[i * 3 + 2]
  }
  f.vx = f.vy = f.r = f.delta = f.u = f.vl = f.ax = f.ay = 0
  v.vx = v.vy = v.speed = v.lat = 0
  v.camX = v.x
  v.camY = v.y
  let best = 0
  let bd = Infinity
  for (let k = 0; k < C.n; k++) {
    const dx = v.x - C.px[k]
    const dy = v.y - C.py[k]
    const d2 = dx * dx + dy * dy
    if (d2 < bd) { bd = d2; best = k }
  }
  f.seg = best
  locate(C, f, v.x, v.y)
  f.prevS = f.s
  f.prevD = f.d
  f.prog = relS(C, f.s)
  if (inBox) f.pitServed = true
}

/** updates seg / s / d by a local search around the last known sample */
function locate(C: Circuit, f: F1Car, x: number, y: number) {
  const n = C.n
  let best = f.seg
  let bd = Infinity
  for (let k = -14; k <= 14; k++) {
    const i = (f.seg + k + n) % n
    const dx = x - C.px[i]
    const dy = y - C.py[i]
    const d2 = dx * dx + dy * dy
    if (d2 < bd) { bd = d2; best = i }
  }
  f.seg = best
  const tx = C.tx[best]
  const ty = C.ty[best]
  const dx = x - C.px[best]
  const dy = y - C.py[best]
  const along = dx * tx + dy * ty
  f.d = -dx * ty + dy * tx
  let s = best * C.step + along
  if (s < 0) s += C.len
  else if (s >= C.len) s -= C.len
  f.s = s
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

function tempGrip(t: number): number {
  if (t < TYRE_LO) {
    const k = clamp((t - 30) / (TYRE_LO - 30), 0, 1)
    return 0.72 + 0.28 * k * k * (3 - 2 * k)
  }
  if (t <= TYRE_HI) return 1
  return Math.max(0.7, 1 - (t - TYRE_HI) * 0.0095)
}

function wearGrip(w: number): number {
  if (w <= 0) return 0.32
  if (w >= 60) return 1 - (100 - w) * 0.0006
  if (w >= 20) return 0.976 - (60 - w) * 0.003
  return 0.856 - (20 - w) * 0.012
}

function brakeFactor(t: number): number {
  if (t < 250) return 0.82 + 0.18 * (t / 250)
  if (t <= 950) return 1
  return Math.max(0.5, 1 - (t - 950) / 400)
}

function enginePower(f: F1Car): number {
  const k = clamp((f.rpm - 4000) / 7500, 0, 1)
  const derate = f.engT > 120 ? Math.max(0.5, 1 - (f.engT - 120) / 30) : 1
  return POWER * (0.62 + 0.38 * k) * derate
}

// scratch for one frame (module level: no allocation per step)
const FZ = new Float32Array(4)
const EW = new Float32Array(4)
const WPX = [A, A, -B, -B]
const WPY = [-TW / 2, TW / 2, -TW / 2, TW / 2]
/** the rear tyres are much wider than the fronts: more grip, a stable car that understeers a little */
const AXLE_MU = [1, 1, 1.14, 1.14]
const WHEEL = ['front-left', 'front-right', 'rear-left', 'rear-right']
let brakeE = 0
let anySpin = false
let anyLock = false

function sub(f: F1Car, v: Vehicle, thr: number, brk: number, h: number) {
  const spec = COMPOUND[f.compound]
  const m = M0 + f.fuel
  const ch = Math.cos(v.heading)
  const sh = Math.sin(v.heading)
  const u = f.vx * ch + f.vy * sh
  const vl = -f.vx * sh + f.vy * ch
  const V2 = f.vx * f.vx + f.vy * f.vy
  const V = Math.sqrt(V2)
  const grass = f.surface === SURF_GRASS
  const surfMu = grass ? 0.5 : f.surface === SURF_KERB ? 0.93 : 1
  const down = 0.5 * RHO * (f.drs ? CLA * 0.88 : CLA) * V2 * (grass ? 0.85 : 1)
  const drag = 0.5 * RHO * (f.drs ? CDA * 0.76 : CDA) * V2 + (grass ? 0.06 * m * G : 0)

  // wheel loads
  const dLong = (m * f.ax * HCG) / WB
  const front = (m * G * B) / WB + down * (f.drs ? 0.47 : AERO_F) - dLong
  const rear = (m * G * A) / WB + down * (f.drs ? 0.53 : 1 - AERO_F) + dLong
  const dLat = (m * f.ay * HCG) / TW
  FZ[0] = Math.max(60, front / 2 + dLat * 0.45)
  FZ[1] = Math.max(60, front / 2 - dLat * 0.45)
  FZ[2] = Math.max(60, rear / 2 + dLat * 0.55)
  FZ[3] = Math.max(60, rear / 2 - dLat * 0.55)

  // drive and brake demand
  let drive = 0
  if (f.reverse) drive = u > -5 ? -2600 : 0
  else if (thr > 0 && f.fuel > 0 && !(f.limiter && u > PIT_LIMIT)) drive = thr * Math.min(F_LOW, enginePower(f) / Math.max(u, 1))
  if (f.limiter && u > PIT_LIMIT + 0.4) brk = Math.max(brk, clamp((u - PIT_LIMIT) / 4, 0.15, 1))
  const bTot = f.reverse ? 0 : brk * BRAKE_MAX * brakeFactor(f.brakeT)

  let FX = 0
  let FY = 0
  let MZ = 0
  for (let w = 0; w < 4; w++) {
    const px = WPX[w]
    const py = WPY[w]
    const vxp = u - f.r * py
    const vyp = vl + f.r * px
    const dl = w < 2 ? f.delta : 0
    const cd = Math.cos(dl)
    const sd = Math.sin(dl)
    const vxw = vxp * cd + vyp * sd
    const vyw = -vxp * sd + vyp * cd
    const Fz = FZ[w]
    const wear = f.wear[w]
    const mu = spec.mu * AXLE_MU[w] * tempGrip(f.temp[w]) * wearGrip(wear) * surfMu * clamp(1.08 - Fz * 0.00002, 0.8, 1.08)
    const Fmax = mu * Fz
    let fx = w >= 2 ? drive / 2 : 0
    const bd = bTot * (w < 2 ? BRAKE_FRONT / 2 : (1 - BRAKE_FRONT) / 2)
    const avx = Math.abs(vxw)
    if (bd > 0) fx -= avx > 0.3 ? Math.sign(vxw) * bd : (vxw / 0.3) * bd
    if (avx > 0.2) fx -= Math.sign(vxw) * Fz * (wear <= 0 ? 0.09 : 0.012)
    let slipX = 0
    if (Math.abs(fx) > Fmax) {
      slipX = (Math.abs(fx) - Fmax) / Fmax
      fx = Math.sign(fx) * Fmax * 0.88
      if (bd > 0 && fx * vxw < 0) anyLock = true
      else if (w >= 2) anySpin = true
    }
    const capY = Math.sqrt(Math.max(0, Fmax * Fmax - fx * fx))
    const alpha = Math.atan2(vyw, Math.max(avx, 6))
    const fy = -capY * Math.sin(1.6 * Math.atan(12 * alpha))
    // energy scrubbed by the tyre: lateral slide + wheelspin / lock-up
    let pw = Math.abs(fy * vyw) * 0.6
    if (slipX > 0) pw += Math.abs(fx) * (bd > 0 ? Math.min(avx, 2 + slipX * 10) : Math.min(12, 1 + slipX * 5))
    EW[w] += pw * h * (grass ? 0.3 : 1)
    if (bd > 0) brakeE += Math.min(bd, Fmax) * avx * h
    const fxb = fx * cd - fy * sd
    const fyb = fx * sd + fy * cd
    FX += fxb
    FY += fyb
    MZ += px * fyb - py * fxb
    f.slide[w] = Math.max(f.slide[w], clamp((Math.abs(vyw) - 1.2) / 4, 0, 1), slipX > 0.15 ? 1 : 0)
  }
  if (V > 0.1) {
    FX -= (drag * u) / V
    FY -= (drag * vl) / V
  }
  const ax = FX / m
  const ay = FY / m
  f.vx += (ax * ch - ay * sh) * h
  f.vy += (ax * sh + ay * ch) * h
  f.r += (MZ / IZ) * h
  v.heading += f.r * h
  const kf = Math.min(1, 10 * h)
  f.ax += (ax - f.ax) * kf
  f.ay += (ay - f.ay) * kf
  if (V < 0.4 && thr === 0 && !f.reverse) {
    f.vx = f.vy = 0
    f.r = 0
  }
  v.x += f.vx * U * h
  v.y += f.vy * U * h
}

function note(g: Game, text: string) {
  g.note = text
  g.noteEv++
}

export function stepF1(g: Game, v: Vehicle, i: number, c: Controls, dt: number) {
  const f = v.f1
  const C = g.circuit
  if (!f || !C) return
  const cycle = c.cycle
  if (cycle && !f.cyclePrev) f.next = nextCompound(f.next)
  f.cyclePrev = cycle

  // ---- in the pit box: the crew holds the car
  if (f.pitT > 0) {
    f.vx = f.vy = f.r = 0
    f.u = f.vl = 0
    f.drs = false
    f.engT += (85 - f.engT) * Math.min(1, 0.15 * dt)
    f.brakeT += (30 - f.brakeT) * Math.min(1, 0.05 * dt)
    f.pitT -= dt
    if (f.pitT <= 0) {
      f.pitT = 0
      f.compound = f.next
      f.wear.fill(100)
      f.temp.fill(80)
      f.fuel = FUEL_MAX
      f.punctured = 0
      f.pitServed = true
      note(g, `${v.name}: pit stop ${f.pitTotal.toFixed(1)} s, ${COMPOUND[f.compound].label} tyres and a full tank.`)
    }
    syncVehicle(v, f)
    return
  }

  const steer = clamp(c.steer, -1, 1)
  const thr = f.fuel > 0 ? Math.max(0, c.throttle) : 0
  const brk = Math.max(0, -c.throttle)

  // reverse: hold the brake at a standstill
  if (brk > 0 && thr === 0 && f.u < 0.8) {
    f.revT += dt
    if (f.revT > 0.5) f.reverse = true
  } else {
    f.revT = 0
    f.reverse = false
  }

  // DRS: opens on the button inside a zone, shuts on the brakes or at the end of the zone
  f.drsAvail = g.phase === 'racing' && !f.inPit && inDrs(C, f.s) && f.u > 20 && f.drsOk
  if (c.boost && !f.drsPrev && f.drsAvail) f.drs = true
  if (brk > 0 || !f.drsAvail) f.drs = false
  f.drsPrev = c.boost

  // steering: speed-sensitive lock, reaches full lock in ~0.17 s
  const dMax = 0.36 / (1 + (f.u / 22) * (f.u / 22))
  const target = steer * dMax
  const rate = Math.max(dMax / 0.17, 0.25) * dt
  f.delta += clamp(target - f.delta, -rate, rate)

  EW.fill(0)
  f.slide.fill(0)
  brakeE = 0
  anySpin = false
  anyLock = false
  const h = dt / SUBSTEPS
  for (let k = 0; k < SUBSTEPS; k++) sub(f, v, thr, brk, h)
  f.spin = anySpin
  f.lock = anyLock

  const ch = Math.cos(v.heading)
  const sh = Math.sin(v.heading)
  f.u = f.vx * ch + f.vy * sh
  f.vl = -f.vx * sh + f.vy * ch
  const au = Math.abs(f.u)

  // ---- tyres: heat from scrubbed energy and carcass flex, cooling from airflow; wear from the same energy
  const spec = COMPOUND[f.compound]
  for (let w = 0; w < 4; w++) {
    let t = f.temp[w]
    const roll = 0.03 * au * (FZ[w] / 3000) * dt
    t += (EW[w] / C_TYRE) * spec.heat + roll * spec.heat
    t -= (t - 32) * (0.01 + 0.0008 * au) * dt
    f.temp[w] = t
    if (f.wear[w] > 0) {
      const hot = t > TYRE_HI ? 1 + (t - TYRE_HI) / 7 : 1
      const cold = t < 70 ? 1.3 : 1
      f.wear[w] -= (EW[w] * 0.0000105 * hot * cold + au * dt * 0.00009) * spec.wear
      if (f.wear[w] <= 0) {
        f.wear[w] = 0
        if (!(f.punctured & (1 << w))) {
          f.punctured |= 1 << w
          note(g, `${v.name}: puncture, ${WHEEL[w]} tyre!`)
        }
      }
    }
  }

  // ---- brakes and engine
  f.brakeT += brakeE / C_BRAKE - (f.brakeT - 30) * (0.012 + 0.0016 * au) * dt
  const pf = thr > 0 ? (thr * enginePower(f)) / POWER : 0
  const limiterHit = thr > 0.5 && f.rpm >= RPM_MAX - 100
  f.engT += (3 * pf + (limiterHit ? 1.5 : 0) + (f.spin ? 1.5 : 0)) * dt - (f.engT - 30) * (0.01 + 0.00045 * au) * dt

  // ---- fuel
  if (f.fuel > 0) {
    f.fuel -= (0.008 + FUEL_BURN * thr * (0.4 + 0.6 * pf)) * dt
    if (f.fuel <= 0) { f.fuel = 0; note(g, `${v.name}: out of fuel!`) }
  }

  // ---- gearbox (automatic, seamless) and revs
  const kmh = au * 3.6
  if (f.reverse) f.gear = 0
  else {
    if (f.gear < 1) f.gear = 1
    if (f.gear < 8 && kmh > GEAR_TOP[f.gear] * 0.97) f.gear++
    else if (f.gear > 1 && kmh < GEAR_TOP[f.gear - 1] * 0.75) f.gear--
  }
  const top = GEAR_TOP[Math.max(1, f.gear)]
  const rpmT = Math.min(RPM_MAX, 4000 + (kmh / top) * 8500 + (thr > 0 && f.spin ? 2500 : 0))
  f.rpm += (rpmT - f.rpm) * Math.min(1, 14 * dt)

  // ---- where are we?
  f.prevS = f.s
  locate(C, f, v.x, v.y)
  {
    let ds = f.s - f.prevS
    if (ds > C.len / 2) ds -= C.len
    else if (ds < -C.len / 2) ds += C.len
    f.prog += ds
  }
  const rs = relS(C, f.s)
  const po = pitOffsetAt(C, rs)
  const inLane = po !== 0 && Math.abs(f.d - po) < PIT_HALF
  const ad = Math.abs(f.d)
  if (ad <= TRACK_HALF) f.surface = SURF_TRACK
  else if (inLane) f.surface = SURF_PIT
  else if (ad <= TRACK_HALF + KERB && C.kerb[f.seg]) f.surface = SURF_KERB
  else f.surface = SURF_GRASS
  f.inPit = inLane && Math.abs(po) > TRACK_HALF
  f.limiter = inLane && rs >= C.pitIn1 - 8 * U && rs <= C.pitOut0 + 8 * U

  // ---- barriers and the pit wall
  if (f.hitCd > 0) f.hitCd -= dt
  const nx = -C.ty[f.seg]
  const ny = C.tx[f.seg]
  const lim = (f.d < 0 ? C.wallL[f.seg] : C.wallR[f.seg]) - 9
  if (ad > lim) wall(g, v, f, nx, ny, Math.sign(f.d), f.d - Math.sign(f.d) * lim)
  else if (rs > C.pitIn1 + 4 * U && rs < C.pitOut0 - 4 * U) {
    const side = f.prevD > C.pitWall ? 1 : -1
    const gap = (f.d - C.pitWall) * side
    if (gap < 9) wall(g, v, f, nx, ny, -side, (gap - 9) * side)
  }
  f.prevD = f.d

  // ---- pit box
  const box = C.boxes[i]
  if (Math.abs(rs - box) > 16 * U) f.pitServed = false
  if (g.phase === 'racing' && f.limiter && !f.pitServed && Math.abs(rs - box) < 7 * U && Math.abs(f.d - C.pitOff) < PIT_HALF && Math.hypot(f.vx, f.vy) < 0.8) {
    const fuelT = (FUEL_MAX - f.fuel) / FUEL_RATE
    f.pitTotal = 0.8 + Math.max(2.4, fuelT)
    f.pitT = f.pitTotal
    f.vx = f.vy = f.r = 0
    note(g, `${v.name}: in the box. Fitting ${COMPOUND[f.next].label} tyres${fuelT > 0.3 ? ' and refuelling' : ''}.`)
  }

  // ---- laps: a lap counts only after both sector marks were passed in order
  const L = C.len
  if (f.prevS > L * 0.75 && f.s < L * 0.25) {
    const race = g.cfg.mode === 'race'
    if (f.sectors === 3 && f.lapStart >= 0) {
      const t = g.time - f.lapStart
      f.lastLap = t
      if (f.bestLap <= 0 || t < f.bestLap) f.bestLap = t
      f.laps++
      f.lapFuel = f.fuelAtLap - f.fuel
      f.fuelAtLap = f.fuel
      f.lapStart = g.time
      g.lapEv |= 1 << i
      if (race && f.laps >= g.cfg.laps && !v.finished) {
        v.finished = true
        v.finishTime = g.time
        if (g.winner < 0) g.winner = i
      }
    } else if (!race || f.lapStart < 0) {
      f.lapStart = g.time
      f.fuelAtLap = f.fuel
    }
    f.sectors = 0
  } else if (f.prevS < L * 0.25 && f.s > L * 0.75) f.sectors = 0
  if (f.s > L / 3 && f.s < L / 2) f.sectors |= 1
  if ((f.sectors & 1) && f.s > (L * 2) / 3 && f.s < L * 0.9) f.sectors |= 2

  // ---- out of fuel: coast to a stop, then retire (race) or get towed back to the box (practice)
  if (f.fuel <= 0 && Math.hypot(f.vx, f.vy) < 0.5) {
    f.outT += dt
    if (f.outT > 3) {
      if (g.cfg.mode === 'race') {
        if (!f.dnf) { f.dnf = true; v.finished = true; note(g, `${v.name} is out of fuel and retires.`) }
      } else {
        placeF1(C, v, i, true)
        f.fuel = FUEL_MAX
        f.outT = 0
        note(g, `${v.name} was towed back to the pit box and refuelled.`)
      }
    }
  } else f.outT = 0

  // ---- warnings for the HUD
  let wmask = 0
  if (f.engT > 115) wmask |= W_ENGINE
  if (f.brakeT > 950) wmask |= W_BRAKES
  if (f.fuel <= 0) wmask |= W_FUEL_OUT
  else if (f.fuel < Math.max(8, f.lapFuel * 1.1)) wmask |= W_FUEL_LOW
  for (let w = 0; w < 4; w++) {
    if (f.wear[w] <= 0) wmask |= W_PUNCTURE
    else if (f.wear[w] < 25) wmask |= W_TYRE_WORN
    if (f.temp[w] > TYRE_HI + 10) wmask |= W_TYRE_HOT
    if (f.temp[w] < 65) wmask |= W_TYRE_COLD
  }
  if (f.limiter) wmask |= W_LIMITER
  f.warn = wmask

  syncVehicle(v, f)
}

function wall(g: Game, v: Vehicle, f: F1Car, nx: number, ny: number, out: number, over: number) {
  // push back inside and bounce off the wall normal (pointing `out` along n)
  v.x -= nx * over
  v.y -= ny * over
  f.d -= over
  const on = (f.vx * nx + f.vy * ny) * out
  if (on > 0) {
    f.vx -= nx * out * on * 1.3
    f.vy -= ny * out * on * 1.3
    f.vx *= 0.88
    f.vy *= 0.88
    f.r *= 0.4
    if (on > 3 && f.hitCd <= 0) {
      f.hitCd = 0.5
      g.bumpEv = true
    }
  }
}

function syncVehicle(v: Vehicle, f: F1Car) {
  v.vx = f.vx * U
  v.vy = f.vy * U
  v.speed = f.u * U
  v.lat = f.vl * U
  v.bank = clamp(f.vl / 10, -1, 1)
}

/** car-to-car contact: two circles per car would be nicer; one 20-unit circle each keeps it cheap */
export function collideF1(g: Game, a: Vehicle, b: Vehicle) {
  const fa = a.f1
  const fb = b.f1
  if (!fa || !fb) return
  const dx = b.x - a.x
  const dy = b.y - a.y
  const d2 = dx * dx + dy * dy
  const min = 30
  if (d2 >= min * min) return
  const d = Math.sqrt(d2)
  const nx = d > 0.001 ? dx / d : 1
  const ny = d > 0.001 ? dy / d : 0
  const ov = min - d
  a.x -= nx * ov * 0.5
  a.y -= ny * ov * 0.5
  b.x += nx * ov * 0.5
  b.y += ny * ov * 0.5
  const rel = (fb.vx - fa.vx) * nx + (fb.vy - fa.vy) * ny
  if (rel < 0) {
    const j = -rel * 0.65
    fa.vx -= nx * j
    fa.vy -= ny * j
    fb.vx += nx * j
    fb.vy += ny * j
    fa.r += (Math.random() - 0.5) * 0.6
    fb.r += (Math.random() - 0.5) * 0.6
    if (g.bumpCd <= 0 && -rel > 1.5) { g.bumpEv = true; g.bumpCd = 0.35 }
  }
}

/** for the HUD: an estimate of the laps left in the tank */
export function fuelLaps(f: F1Car): number {
  return f.lapFuel > 0.5 ? f.fuel / f.lapFuel : -1
}
