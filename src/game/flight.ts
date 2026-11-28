// Fly & Drive: the plane's flight model. A point-mass light aircraft (about 90 hp, 13 m² wing) in SI units.
// The view is top-down, so altitude is a real number that the renderer shows with the shadow, the zoom and the
// instruments. No DOM, no canvas, no allocation inside stepPlane().
//
//   lift  L = ½ρV²·S·CL(α)     CL rises with the angle of attack α until the stall (15°), then collapses
//   drag  D = ½ρV²·S·(CD0 + k·CL²)
//   thrust from a fixed-pitch propeller: min(static thrust, η·P/V), scaled by the engine power (throttle)
//   m·dV/dt = T·cosα − D − W·sinγ        m·V·dγ/dt = L·cosφ + T·sinα − W·cosγ        dψ/dt = L·sinφ / (m·V·cosγ)
//
// 1 world unit = 1/8 m, so world speed (units/s) = m/s × 8 and the HUD's "units × 0.45" is km/h.

import { T_SEA, onRunway, terrainAt, type World } from './world'
import type { Controls, Game, Vehicle } from './engine'

export const U = 8
const G = 9.81
const MASS_EMPTY = 520
const FUEL_KG_PER_L = 0.72
export const FUEL_CAP = 60
/** litres per second at full throttle and at idle (sped up so a tank lasts about five minutes of full power) */
const BURN_FULL = 0.2
const BURN_IDLE = 0.012
const WING = 13
const CL0 = 0.25
const CLA = 4.9
export const ALPHA_STALL = 0.262
const CL_MAX = CL0 + CLA * ALPHA_STALL
const CD0 = 0.032
const K_IND = 0.055
const POWER = 64000
const ETA = 0.78
const T_STATIC = 2500
const ALPHA_TRIM = 0.07
const MAX_BANK = 1.05
const MAX_PITCH_GROUND = 0.21
/** touchdown limits */
export const LAND_MAX_SINK = 3
export const LAND_MAX_SPEED = 34
const LAND_MAX_BANK = 0.2
/** cloud layer (metres) */
export const CLOUD_BASE = 280
export const CLOUD_TOP = 430
const CRASH_TIME = 3.5

export interface Wind {
  /** compass direction the wind blows FROM (radians, 0 = north) */
  from: number
  /** m/s */
  speed: number
  /** world vector it blows towards, m/s */
  vx: number
  vy: number
  baseFrom: number
  baseSpeed: number
  t: number
}

export interface Flight {
  /** metres above the ground */
  alt: number
  /** true airspeed, m/s */
  V: number
  /** ground roll speed along the heading while on the ground, m/s */
  gs: number
  /** flight-path angle, pitch and bank (radians) */
  gamma: number
  pitch: number
  bank: number
  alpha: number
  /** vertical speed m/s */
  vs: number
  /** throttle lever 0..1 and the engine's actual (spooled) power 0..1 */
  thr: number
  power: number
  /** litres */
  fuel: number
  onGround: boolean
  stall: boolean
  stallWarn: boolean
  refuel: boolean
  /** seconds left showing the wreck before the plane is put back on the runway; 0 = flying */
  crashT: number
  crashMsg: string
  /** 0..1 how deep in a cloud (fades in and out) */
  cloud: number
  /** turbulence state (m/s): horizontal x/y and vertical */
  tx: number
  ty: number
  tz: number
  /** ground velocity m/s */
  gx: number
  gy: number
  /** true when it just touched down cleanly (for the page to announce) */
  landed: boolean
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2

export function makeWind(): Wind {
  const from = Math.random() * Math.PI * 2
  const speed = 2 + Math.random() * 6
  const w: Wind = { from, speed, vx: 0, vy: 0, baseFrom: from, baseSpeed: speed, t: Math.random() * 100 }
  stepWind(w, 0)
  return w
}

/** slow veer and gusts */
export function stepWind(w: Wind, dt: number) {
  w.t += dt
  const t = w.t
  w.from = w.baseFrom + 0.12 * Math.sin(t * 0.05) + 0.05 * Math.sin(t * 0.31)
  w.speed = Math.max(0, w.baseSpeed * (1 + 0.18 * Math.sin(t * 0.13) + 0.12 * Math.sin(t * 0.71 + 1.3)))
  // towards = from + 180°; compass c -> world angle (c - 90°)
  const ang = w.from + Math.PI - Math.PI / 2
  w.vx = Math.cos(ang) * w.speed
  w.vy = Math.sin(ang) * w.speed
}

export function makeFlight(): Flight {
  return {
    alt: 0, V: 0, gs: 0, gamma: 0, pitch: 0, bank: 0, alpha: 0, vs: 0, thr: 0, power: 0, fuel: FUEL_CAP,
    onGround: true, stall: false, stallWarn: false, refuel: false, crashT: 0, crashMsg: '', cloud: 0,
    tx: 0, ty: 0, tz: 0, gx: 0, gy: 0, landed: false,
  }
}

/** level-flight stall speed for the current weight and air density, m/s */
export function stallSpeed(f: Flight): number {
  const m = MASS_EMPTY + f.fuel * FUEL_KG_PER_L
  const rho = 1.225 * Math.exp(-f.alt / 8500)
  return Math.sqrt((2 * m * G) / (rho * WING * CL_MAX))
}

/** puts plane `i` back on its runway start: engine idling, full tank */
export function placeOnRunway(w: World, v: Vehicle, i: number) {
  const f = v.air
  if (!f) return
  v.x = w.planeStarts[i * 3]
  v.y = w.planeStarts[i * 3 + 1]
  v.heading = w.planeStarts[i * 3 + 2]
  v.vx = v.vy = v.kx = v.ky = 0
  v.speed = 0
  v.bank = 0
  v.trailN = 0
  v.camX = v.x
  v.camY = v.y
  Object.assign(f, makeFlight())
}

function crash(g: Game, v: Vehicle, msg: string) {
  const f = v.air
  if (!f || f.crashT > 0) return
  f.crashT = CRASH_TIME
  f.crashMsg = msg
  f.onGround = true
  f.alt = 0
  f.V = f.gs = f.vs = 0
  f.stall = f.stallWarn = false
  v.vx = v.vy = 0
  v.speed = 0
  g.bumpEv = true
  g.note = `${v.name} crashed: ${msg}.`
  g.noteEv++
}

function thrust(f: Flight, V: number): number {
  if (f.power <= 0) return 0
  return f.power * Math.min(T_STATIC, (ETA * POWER) / Math.max(V, 1))
}

function inCloud(w: World, x: number, y: number, alt: number): boolean {
  if (alt < CLOUD_BASE - 15 || alt > CLOUD_TOP + 15) return false
  const c = w.clouds
  for (let i = 0; i < c.length; i += 4) {
    const dx = x - c[i]
    const dy = y - c[i + 1]
    const r = c[i + 2] * 1.25
    if (dx * dx + dy * dy < r * r) return true
  }
  return false
}

export function stepPlane(g: Game, v: Vehicle, i: number, c: Controls, dt: number) {
  const f = v.air
  if (!f) return
  const w = g.wind
  f.landed = false
  if (f.crashT > 0) {
    f.crashT -= dt
    v.vx = v.vy = 0
    if (f.crashT <= 0) placeOnRunway(g.world, v, i)
    return
  }

  // throttle lever, fuel, engine spool
  f.thr = clamp(f.thr + c.lever * 0.6 * dt, 0, 1)
  if (f.fuel > 0) {
    f.fuel -= (BURN_IDLE + BURN_FULL * f.thr) * dt
    if (f.fuel <= 0) {
      f.fuel = 0
      g.note = `${v.name}: engine stopped, out of fuel. Glide to the runway.`
      g.noteEv++
    }
  }
  const engine = f.fuel > 0
  f.power += ((engine ? f.thr : 0) - f.power) * Math.min(1, 2.5 * dt)

  const m = MASS_EMPTY + f.fuel * FUEL_KG_PER_L
  const W = m * G
  const rho = 1.225 * Math.exp(-f.alt / 8500)
  const steer = clamp(c.steer, -1, 1)
  /** positive = pull (nose up): S / down arrow pulls like a real yoke */
  const pull = clamp(-c.throttle, -1, 1)

  // turbulence: three smoothed random gusts, stronger with wind and inside clouds, damped near the ground
  const cloudy = inCloud(g.world, v.x, v.y, f.alt)
  f.cloud += ((cloudy ? 1 : 0) - f.cloud) * Math.min(1, 2.5 * dt)
  const near = clamp(f.alt / 40, 0.15, 1)
  const sh = 0.12 * w.speed + (cloudy ? 1.1 : 0)
  const sv = (0.35 + 0.08 * w.speed + (cloudy ? 1.6 : 0)) * near
  const tau = 1.4
  const kk = Math.sqrt((2 * dt) / tau)
  const decay = 1 - dt / tau
  f.tx = f.tx * decay + sh * kk * gauss()
  f.ty = f.ty * decay + sh * kk * gauss()
  f.tz = f.tz * decay + sv * kk * gauss()

  const ch = Math.cos(v.heading)
  const sn = Math.sin(v.heading)
  const headwind = -(w.vx * ch + w.vy * sn)

  if (f.onGround) {
    // ---- ground roll: airspeed = ground speed + headwind; the elevator only works once air flows over it
    const V = Math.max(0, f.gs + headwind)
    f.V = V
    const auth = clamp((V / 26) * (V / 26), 0, 1.2)
    if (pull > 0) f.pitch += pull * 0.18 * auth * dt
    else f.pitch -= 0.1 * dt
    f.pitch = clamp(f.pitch, 0, MAX_PITCH_GROUND)
    f.bank += -f.bank * Math.min(1, 6 * dt)
    f.alpha = f.pitch
    const q = 0.5 * rho * V * V
    const CL = CL0 + CLA * f.alpha
    const L = q * WING * CL
    const D = q * WING * (CD0 + K_IND * CL * CL)
    const T = thrust(f, V)
    const N = Math.max(0, W - L)
    const onStrip = onRunway(g.world.runway, v.x, v.y, 2)
    let mu = onStrip ? 0.03 : 0.16
    if (c.boost) mu += onStrip ? 0.6 : 0.3
    let a = (T - D) / m
    const fr = (mu * N) / m
    if (f.gs > 0.05) a -= fr
    else if (a < fr) a = 0
    f.gs = Math.max(0, f.gs + a * dt)
    // nose-wheel steering, weaker as speed builds
    v.heading += steer * 0.95 * (f.gs / (f.gs + 3)) / (1 + f.gs / 15) * dt
    f.gx = Math.cos(v.heading) * f.gs
    f.gy = Math.sin(v.heading) * f.gs
    f.vs = 0
    f.gamma = 0
    f.alt = 0
    f.stall = false
    f.stallWarn = false
    f.refuel = false
    if (!onStrip) {
      if (terrainAt(g.world, v.x, v.y) === T_SEA) { crash(g, v, 'rolled into the sea'); return }
      if (f.gs > 12) { crash(g, v, 'ran off the runway too fast'); return }
    } else if (f.gs < 0.5 && f.thr < 0.05 && f.fuel < FUEL_CAP) {
      f.fuel = Math.min(FUEL_CAP, f.fuel + 4 * dt)
      f.refuel = true
    }
    // lift-off: the wing carries the weight
    if (L > W && f.pitch > 0.03 && V > 10) {
      f.onGround = false
      f.gamma = 0.01
      f.V = V
      f.alt = 0.05
    }
  } else {
    // ---- flying
    let V = Math.max(3, f.V)
    const ail = clamp(V / 25, 0.3, 1.2)
    if (steer !== 0) f.bank += steer * 0.8 * ail * dt
    else f.bank -= Math.sign(f.bank) * Math.min(Math.abs(f.bank), 0.3 * dt)
    f.bank = clamp(f.bank, -MAX_BANK, MAX_BANK)

    const auth = clamp((V / 30) * (V / 30), 0.15, 1.6)
    let alpha = f.pitch - f.gamma
    if (f.stall) {
      // the nose drops on its own and the controls go mushy
      f.pitch -= (0.55 - 0.15 * Math.max(0, -pull)) * dt
    } else {
      f.pitch += pull * 0.35 * auth * dt
      // a trimmed plane weathervanes back to its trim angle of attack when the yoke is released
      const stab = pull === 0 ? 1.4 : 0.25
      f.pitch -= stab * auth * (alpha - ALPHA_TRIM) * dt
      // tail damping: a light plane does not porpoise for long (damps the slow phugoid swing)
      if (pull === 0) f.pitch -= 0.012 * f.vs * auth * dt
    }
    f.pitch = clamp(f.pitch, -1.2, 1.2)
    alpha = f.pitch - f.gamma
    // a vertical gust changes the angle of attack the wing actually sees
    const aEff = alpha + f.tz / V
    if (!f.stall && aEff > ALPHA_STALL) {
      f.stall = true
      f.bank += (Math.random() < 0.5 ? -1 : 1) * (0.2 + Math.random() * 0.25)
      g.note = `${v.name}: stall!`
      g.noteEv++
    } else if (f.stall && aEff < ALPHA_STALL - 0.04) f.stall = false
    let CL: number
    if (aEff <= ALPHA_STALL) CL = CL0 + CLA * Math.max(-0.22, aEff)
    else CL = Math.max(0.45, CL_MAX - 2.6 * (aEff - ALPHA_STALL))
    const q = 0.5 * rho * V * V
    const L = q * WING * CL
    const D = q * WING * (CD0 + K_IND * CL * CL + 0.6 * Math.max(0, aEff - ALPHA_STALL))
    const T = thrust(f, V)
    const cg = Math.cos(f.gamma)
    const sgam = Math.sin(f.gamma)
    const dV = (T * Math.cos(alpha) - D - W * sgam) / m
    const dG = (L * Math.cos(f.bank) + T * Math.sin(alpha) - W * cg) / (m * Math.max(V, 8))
    const dPsi = (L * Math.sin(f.bank)) / (m * Math.max(V, 8) * Math.max(0.2, cg))
    V = Math.max(3, V + dV * dt)
    f.V = V
    f.gamma = clamp(f.gamma + dG * dt, -1.4, 1.4)
    v.heading += dPsi * dt
    f.alpha = f.pitch - f.gamma
    f.vs = V * Math.sin(f.gamma) + f.tz * 0.25
    f.alt += f.vs * dt
    if (f.alt > 3000) { f.alt = 3000; if (f.gamma > 0) f.gamma *= 0.9 }
    const hv = V * Math.cos(f.gamma)
    f.gx = hv * Math.cos(v.heading) + w.vx + f.tx
    f.gy = hv * Math.sin(v.heading) + w.vy + f.ty
    f.stallWarn = f.stall || aEff > ALPHA_STALL - 0.05 || V < stallSpeed(f) * 1.08

    // ---- touchdown
    if (f.alt <= 0) {
      f.alt = 0
      const sink = -f.vs
      if (!onRunway(g.world.runway, v.x, v.y, 0)) {
        crash(g, v, terrainAt(g.world, v.x, v.y) === T_SEA ? 'ditched in the sea' : 'touched down off the runway')
        return
      }
      if (sink > LAND_MAX_SINK) { crash(g, v, `hard landing, sinking at ${sink.toFixed(1)} m/s`); return }
      if (V > LAND_MAX_SPEED) { crash(g, v, `landed too fast, ${Math.round(V * 3.6)} km/h`); return }
      if (Math.abs(f.bank) > LAND_MAX_BANK) { crash(g, v, 'a wing tip hit the runway'); return }
      if (f.pitch < -0.05) { crash(g, v, 'landed nose first'); return }
      f.onGround = true
      f.gs = Math.max(0,f.gx * Math.cos(v.heading) + f.gy * Math.sin(v.heading))
      f.gamma = 0
      f.vs = 0
      f.stall = f.stallWarn = false
      f.landed = true
      g.note = `${v.name} landed.`
      g.noteEv++
    }
  }

  v.vx = f.gx * U
  v.vy = f.gy * U
  v.speed = f.V * U
  v.bank = clamp(f.bank / MAX_BANK, -1, 1)
}
