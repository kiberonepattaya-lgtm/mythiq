// Fly & Drive 3D: a six-degree-of-freedom light aircraft (a Cessna 172-class high-wing single, 160 hp).
// Rigid body: position, velocity, attitude quaternion and body rates, integrated at 240 Hz.
// No DOM; three.js is used only for its vector / quaternion maths.
//
// Body axes (match the 3D model): x forward, y up, z right. Rates: p = roll (right wing down +),
// q = pitch (nose up +), r = yaw (nose right +); ω_body = (p, -r, q).
//
// Aerodynamics: classic stability derivatives (published Cessna 172 values) with
//   lift      CL = CL0 + CLα·α + CLq·q̂ + flaps, blended into a flat plate past the stall (σ), ground effect
//   drag      CD = CD0 + k·CL² + flaps + sideslip + post-stall
//   side      CY = CYβ·β + CYδr·δr
//   moments   Cl, Cm, Cn with damping (p̂, q̂, r̂), weathercock / dihedral stability, control surfaces,
//             propeller torque and P-factor, nose-down break and a wing drop at the stall
// Propeller: thrust = min(static, η·P/V) from a fixed-pitch prop; engine spools; fuel burns.
// Landing gear: three spring-damper wheels with rolling / braking / side friction and nose-wheel steering.
// Crashes: wingtip / propeller / tail strikes, hard landings, trees and houses, water, rough ground, overstress.

import { Quaternion, Vector3 } from 'three'
import { heightAt, hitObstacle, pavedAt, type Island } from './island'

const G = 9.81
const MASS0 = 860
const FUEL_KG = 0.72
export const FUEL_CAP = 150
const S = 16.2
const B = 11.0
const CBAR = 1.49
const IXX = 1285
const IYY = 1825
const IZZ = 2667
const POWER = 119000
const T_STATIC = 2600
const ETA = 0.76
/** flaps 0 / 10 / 20 / 30° */
export const FLAP_DEG = [0, 10, 20, 30]
const FLAP_CL = [0, 0.25, 0.5, 0.75]
const FLAP_CD = [0, 0.006, 0.018, 0.042]
const FLAP_CM = [0, -0.012, -0.026, -0.04]
const ALPHA_STALL = 0.27
const CL0 = 0.31
const CLA = 5.14
const CLQ = 3.9
const CD0 = 0.031
const K_IND = 0.054
const CM0 = 0.0
const CMA = -0.89
const CMQ = -18
const CMDE = -1.28
const CYB = -0.31
const CYDR = 0.187
const CLB = -0.089
const CLP = -0.47
const CLR = 0.096
const CLDA = 0.178
const CLDR = 0.0147
const CNB = 0.065
const CNP = -0.03
const CNR = -0.099
const CNDA = -0.053
const CNDR = 0.0657
const DE_MAX = 0.42
const DA_MAX = 0.3
const DR_MAX = 0.3
/** V_ne and the load-factor limits */
export const VNE = 84
export const G_LIMIT = 3.8
/** touchdown limits */
export const LAND_SINK = 3.2
const SUB = 4
const CRASH_TIME = 4

/** wheel and strike points in body axes (metres from the centre of gravity) */
const WHEELS = [
  { x: 1.45, y: -1.02, z: 0, k: 32000, c: 2600, nose: true, skid: false },
  { x: -0.38, y: -1.02, z: -1.25, k: 52000, c: 4200, nose: false, skid: false },
  { x: -0.38, y: -1.02, z: 1.25, k: 52000, c: 4200, nose: false, skid: false },
  // the tail tie-down: over-rotating scrapes it along the ground (a hard tail strike is a crash)
  { x: -5.6, y: 0.12, z: 0, k: 60000, c: 6000, nose: false, skid: true },
]
const STRIKES: [number, number, number, string][] = [
  [-0.2, 0.95, -5.5, 'a wing tip hit the ground'],
  [-0.2, 0.95, 5.5, 'a wing tip hit the ground'],
  [2.35, -0.78, 0, 'the propeller struck the ground'],
  [0.4, -0.72, 0, 'belly landing'],
]

export interface Wind { from: number; speed: number; x: number; z: number; baseFrom: number; baseSpeed: number; t: number }

export function makeWind(seed = Math.random()): Wind {
  const from = seed * Math.PI * 2
  const speed = 1.5 + ((seed * 7.3) % 1) * 4.5
  const w: Wind = { from, speed, x: 0, z: 0, baseFrom: from, baseSpeed: speed, t: seed * 100 }
  stepWind(w, 0)
  return w
}

/** slow veer and gusts; x/z = the vector the air moves along (m/s) */
export function stepWind(w: Wind, dt: number) {
  w.t += dt
  const t = w.t
  w.from = w.baseFrom + 0.12 * Math.sin(t * 0.05) + 0.05 * Math.sin(t * 0.31)
  w.speed = Math.max(0, w.baseSpeed * (1 + 0.16 * Math.sin(t * 0.13) + 0.12 * Math.sin(t * 0.71 + 1.3)))
  // compass c (0 = north = -z): direction vector (sin c, -cos c); wind blows towards from + 180°
  w.x = -Math.sin(w.from) * w.speed
  w.z = Math.cos(w.from) * w.speed
}

export interface Aircraft {
  pos: Vector3
  vel: Vector3
  q: Quaternion
  /** body angular velocity (x roll, y yaw-left, z pitch-up) */
  w: Vector3
  /** pilot inputs after smoothing (-1..1) and settings */
  elev: number
  ail: number
  rud: number
  brake: number
  trim: number
  thr: number
  power: number
  rpm: number
  fuel: number
  flaps: number
  flapPos: number
  /** derived each step */
  alpha: number
  beta: number
  ias: number
  vs: number
  agl: number
  gload: number
  heading: number
  pitch: number
  bank: number
  slip: number
  onGround: boolean
  airborneT: number
  wheelLoad: Float32Array
  stall: boolean
  stallWarn: boolean
  stallSide: number
  tailScrape: number
  surface: number
  refuel: boolean
  crashT: number
  crashMsg: string
  cloud: number
  turbX: number
  turbY: number
  turbZ: number
  /** touchdown report (set the step it happens) */
  touchdown: { sink: number; ias: number; along: number; off: number } | null
}

export function makeAircraft(): Aircraft {
  return {
    pos: new Vector3(), vel: new Vector3(), q: new Quaternion(), w: new Vector3(),
    elev: 0, ail: 0, rud: 0, brake: 0, trim: 0.065, thr: 0, power: 0, rpm: 0, fuel: 110, flaps: 0, flapPos: 0,
    alpha: 0, beta: 0, ias: 0, vs: 0, agl: 0, gload: 1, heading: 0, pitch: 0, bank: 0, slip: 0,
    onGround: true, airborneT: 0, wheelLoad: new Float32Array(3), stall: false, stallWarn: false, stallSide: 1, tailScrape: 0, surface: 1,
    refuel: false, crashT: 0, crashMsg: '', cloud: 0, turbX: 0, turbY: 0, turbZ: 0, touchdown: null,
  }
}

/** compass heading (rad, 0 = north) -> attitude quaternion with the given pitch (rad) */
export function setAttitude(a: Aircraft, heading: number, pitch: number) {
  // yaw about world up: body +x (forward) must point at compass `heading`: world dir (sin h, 0, -cos h)
  const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2 - heading)
  const pq = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), pitch)
  a.q.copy(yaw).multiply(pq)
}

/** parked on the runway threshold facing along it (with the wind on the nose if `into` is set) */
export function placeOnRunway(isl: Island, a: Aircraft, east: boolean) {
  const R = isl.runway
  const fuel = a.fuel
  Object.assign(a, makeAircraft())
  a.fuel = Math.max(fuel, 60)
  a.pos.set(east ? R.x0 + 40 : R.x1 - 40, R.elev + 1.02 + 0.07, R.z)
  setAttitude(a, east ? Math.PI / 2 : -Math.PI / 2, 0.035)
}

/** in the air on a stable approach `dist` metres from the threshold */
export function placeOnApproach(isl: Island, a: Aircraft, east: boolean, dist: number) {
  const R = isl.runway
  Object.assign(a, makeAircraft())
  const tx = east ? R.x0 : R.x1
  const dir = east ? 1 : -1
  const glide = Math.tan((3 * Math.PI) / 180)
  a.pos.set(tx - dir * dist, R.elev + 15 + dist * glide, R.z)
  const V = 34
  setAttitude(a, east ? Math.PI / 2 : -Math.PI / 2, 0.02)
  a.vel.set(dir * V * Math.cos(-0.052), -V * Math.sin(0.052), 0)
  a.onGround = false
  a.airborneT = 10
  a.thr = 0.38
  a.power = 0.38
  a.flaps = 2
  a.flapPos = 2 / 3
  a.trim = 0.02
  a.fuel = 80
}

/** level-flight stall speed (m/s) for the current weight, flaps and air density */
export function stallSpeed(a: Aircraft): number {
  const m = MASS0 + a.fuel * FUEL_KG
  const rho = 1.225 * Math.exp(-a.pos.y / 8500)
  const fl = Math.round(a.flapPos * 3)
  const clmax = CL0 + FLAP_CL[fl] + CLA * (ALPHA_STALL - 0.02 * fl)
  return Math.sqrt((2 * m * G) / (rho * S * clmax))
}

export interface FlightInput {
  /** -1..1: pitch (+ pull), roll (+ right), yaw (+ right rudder) */
  pitch: number
  roll: number
  yaw: number
  /** throttle lever change per second (-1..1) and absolute set (-1 = none) */
  thrRate: number
  thrSet: number
  brake: boolean
  /** +1 / -1 one flap notch (edge), trim rate (-1..1) */
  flap: number
  trimRate: number
}

export interface FlightEnv {
  isl: Island
  wind: Wind
  /** cloud drift offset (m) */
  cloudDX: number
  cloudDZ: number
  calm: boolean
  note(text: string): void
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2

// scratch (no allocation per step)
const qInv = new Quaternion()
const vAir = new Vector3()
const vb = new Vector3()
const F = new Vector3()
const Mo = new Vector3()
const Fb = new Vector3()
const tmp = new Vector3()
const tmp2 = new Vector3()
const rW = new Vector3()
const fwd = new Vector3()
const up = new Vector3()
const right = new Vector3()
const dq = new Quaternion()

function crash(a: Aircraft, env: FlightEnv, msg: string) {
  if (a.crashT > 0) return
  a.crashT = CRASH_TIME
  a.crashMsg = msg
  a.vel.set(0, 0, 0)
  a.w.set(0, 0, 0)
  a.power = 0
  env.note(`Crashed: ${msg}.`)
}

/** the engine's propeller rpm for display / sound (fixed-pitch: windmills with airspeed) */
function propRpm(a: Aircraft, V: number): number {
  if (a.fuel <= 0 && a.power < 0.02) return Math.min(1100, V * 18)
  return 650 + 2050 * a.power * (0.84 + 0.16 * Math.min(1, V / 55))
}

export function stepAircraft(a: Aircraft, env: FlightEnv, inp: FlightInput, dt: number) {
  a.touchdown = null
  if (a.crashT > 0) { a.crashT -= dt; return }
  const isl = env.isl

  // ---- controls: keyboard-friendly smoothing toward the input (the surfaces move at a finite rate)
  const rate = (cur: number, want: number, r: number) => cur + clamp(want - cur, -r * dt, r * dt)
  a.elev = rate(a.elev, clamp(inp.pitch, -1, 1), 2)
  a.ail = rate(a.ail, clamp(inp.roll, -1, 1), 4)
  a.rud = rate(a.rud, clamp(inp.yaw, -1, 1), 3)
  a.brake = inp.brake ? 1 : 0
  a.trim = clamp(a.trim + inp.trimRate * 0.06 * dt, -0.15, 0.15)
  if (inp.thrSet >= 0) a.thr = clamp(inp.thrSet, 0, 1)
  a.thr = clamp(a.thr + inp.thrRate * 0.5 * dt, 0, 1)
  if (inp.flap !== 0) a.flaps = clamp(a.flaps + inp.flap, 0, 3)
  a.flapPos = rate(a.flapPos, a.flaps / 3, 1 / 6)
  if (a.fuel > 0) {
    a.fuel -= (0.004 + 0.042 * a.power) * dt
    if (a.fuel <= 0) { a.fuel = 0; env.note('Engine stopped: out of fuel. Glide to the runway (best glide about 120 km/h).') }
  }
  a.power += ((a.fuel > 0 ? 0.04 + 0.96 * a.thr : 0) - a.power) * Math.min(1, 2.2 * dt)

  // ---- weather: turbulence (stronger with wind, near the ground and in cloud), thermals under the clouds
  const W = env.wind
  let inCloud = 0
  let lift = 0
  for (const c of isl.clouds) {
    const dx = (a.pos.x - c.x - env.cloudDX) / c.rx
    const dz = (a.pos.z - c.z - env.cloudDZ) / c.rz
    const hz = dx * dx + dz * dz
    if (hz > 1.4) continue
    const dy = (a.pos.y - c.y) / c.ry
    const d2 = hz + dy * dy
    if (d2 < 1) inCloud = Math.max(inCloud, Math.min(1, (1 - d2) * 3))
    if (hz < 1 && a.pos.y < c.y - c.ry) lift = Math.max(lift, 1.6 * (1 - hz))
  }
  a.cloud += (inCloud - a.cloud) * Math.min(1, 3 * dt)
  const ground = heightAt(isl, a.pos.x, a.pos.z)
  const agl = a.pos.y - Math.max(0, ground)
  const mech = clamp(1 - agl / 300, 0, 1) * W.speed * 0.12
  const sh = env.calm ? 0.5 : 1
  const sigH = (0.1 * W.speed + mech + a.cloud * 1.2) * sh
  const sigV = (0.25 + 0.06 * W.speed + mech * 0.8 + a.cloud * 1.8) * sh * clamp(agl / 30, 0.2, 1)
  const tau = 1.2
  const kk = Math.sqrt((2 * dt) / tau)
  const decay = 1 - dt / tau
  a.turbX = a.turbX * decay + sigH * kk * gauss()
  a.turbZ = a.turbZ * decay + sigH * kk * gauss()
  a.turbY = a.turbY * decay + sigV * kk * gauss()
  const windX = W.x + a.turbX
  const windZ = W.z + a.turbZ
  const windY = a.turbY + lift * clamp((agl - 50) / 200, 0, 1)

  const m = MASS0 + a.fuel * FUEL_KG
  const h = dt / SUB
  let maxSink = 0
  const wasStall = a.stall
  let touched = false
  for (let s = 0; s < SUB; s++) {
    qInv.copy(a.q).invert()
    // air-relative velocity in body axes
    vAir.set(a.vel.x - windX, a.vel.y - windY, a.vel.z - windZ)
    vb.copy(vAir).applyQuaternion(qInv)
    const V = Math.max(0.01, vb.length())
    const alpha = Math.atan2(-vb.y, vb.x)
    const beta = Math.asin(clamp(vb.z / V, -1, 1))
    const rho = 1.225 * Math.exp(-a.pos.y / 8500)
    const qd = 0.5 * rho * V * V
    const p = a.w.x
    const q = a.w.z
    const r = -a.w.y
    const Vr = Math.max(V, 12)
    const ph = (p * B) / (2 * Vr)
    const qh = (q * CBAR) / (2 * Vr)
    const rh = (r * B) / (2 * Vr)
    const fl = a.flapPos * 3
    const fi = Math.min(2, Math.floor(fl))
    const ft = fl - fi
    const flapCL = FLAP_CL[fi] + (FLAP_CL[fi + 1] - FLAP_CL[fi]) * ft
    const flapCD = FLAP_CD[fi] + (FLAP_CD[fi + 1] - FLAP_CD[fi]) * ft
    const flapCM = FLAP_CM[fi] + (FLAP_CM[fi + 1] - FLAP_CM[fi]) * ft
    const aStall = ALPHA_STALL - 0.02 * fl
    // stall blend σ: 0 attached .. 1 fully separated (both signs of α)
    const M = 32
    const e1 = Math.exp(-M * (alpha - aStall))
    const e2 = Math.exp(M * (alpha + aStall + 0.08))
    const sigma = (1 + e1 + e2) / ((1 + e1) * (1 + e2))
    // elevator δe (+ = trailing edge down = nose down): pulling and nose-up trim are negative
    const de = clamp(-a.trim - a.elev * DE_MAX, -DE_MAX, DE_MAX)
    const da = a.ail * DA_MAX
    const dr = a.rud * DR_MAX
    // ground effect
    const hb = Math.max(0.1, (agl + 2) / B)
    const ge = (16 * hb) * (16 * hb) / (1 + (16 * hb) * (16 * hb))
    const clLin = CL0 + flapCL + CLA * alpha + CLQ * qh + 0.43 * de
    const sa = Math.sin(alpha)
    const ca = Math.cos(alpha)
    const CL = (1 - sigma) * clLin * (1 + 0.08 * (1 - ge)) + sigma * 2 * sa * ca
    const CD = CD0 + flapCD + (1 - sigma) * K_IND * ge * clLin * clLin + sigma * 1.3 * sa * sa + 0.5 * beta * beta
    const CY = CYB * beta - CYDR * dr
    const Cl = CLB * beta + CLP * ph + CLR * rh + CLDA * da + CLDR * dr + sigma * 0.05 * a.stallSide - 0.0015 * a.power
    const Cm = CM0 + flapCM + CMA * alpha + CMQ * qh + CMDE * de - 0.4 * sigma * Math.sign(alpha)
    const Cn = CNB * beta + CNP * ph + CNR * rh + CNDA * da * 0.3 + CNDR * dr - 0.004 * a.power * clamp(1 - V / 55, 0, 1)

    // forces in body axes: lift ⟂ airflow in the symmetry plane, drag along it, side force along +z
    const vx = vb.x / V, vy = vb.y / V
    // lift direction: (right × v̂) = (-v̂y, v̂x, 0)
    let lx = -vy
    let ly = vx
    const ll = Math.hypot(lx, ly) || 1
    lx /= ll; ly /= ll
    const Lf = qd * S * CL
    const Df = qd * S * CD
    Fb.set(lx * Lf - (vb.x / V) * Df, ly * Lf - (vb.y / V) * Df, qd * S * CY - (vb.z / V) * Df)
    // propeller thrust
    const Vfwd = Math.max(vb.x, 0)
    const T = a.power * Math.min(T_STATIC, (ETA * POWER) / Math.max(Vfwd, 8))
    Fb.x += T
    // moments in body axes (x roll, y = -yaw, z pitch)
    Mo.set(qd * S * B * Cl, -qd * S * B * Cn, qd * S * CBAR * Cm)
    // slipstream over the tail keeps the elevator and rudder working at low speed
    const blow = T * 0.0009
    Mo.z += -de * blow * 900 * 0.35
    Mo.y += -dr * blow * 900 * 0.25

    // world forces: aero + thrust (rotated) + gravity
    F.copy(Fb).applyQuaternion(a.q)
    F.y -= m * G

    // ---- landing gear
    let anyWheel = false
    let paved = 0
    for (let wi = 0; wi < WHEELS.length; wi++) {
      const wh = WHEELS[wi]
      rW.set(wh.x, wh.y, wh.z).applyQuaternion(a.q)
      const px = a.pos.x + rW.x
      const py = a.pos.y + rW.y
      const pz = a.pos.z + rW.z
      const gy = heightAt(isl, px, pz)
      const comp = gy - py
      if (wi < 3) a.wheelLoad[wi] = 0
      if (comp <= 0) continue
      if (gy < 0.2) { crash(a, env, 'ditched in the sea'); return }
      anyWheel = true
      // point velocity = v + ω × r (ω in world)
      tmp.copy(a.w).applyQuaternion(a.q)
      tmp2.crossVectors(tmp, rW).add(a.vel)
      const vyp = tmp2.y
      if (-vyp > maxSink) maxSink = -vyp
      let N = wh.k * comp - wh.c * vyp
      if (N < 0) N = 0
      if (wh.skid) {
        if (comp > 0.3 || -vyp > 3.8) { crash(a, env, 'the tail struck the ground hard'); return }
        if (!a.tailScrape) env.note('Tail strike! Ease the back pressure.')
        a.tailScrape = 0.5
      } else if (comp > (wh.nose ? 0.3 : 0.36)) { crash(a, env, `hard landing, the ${wh.nose ? 'nose' : 'main'} gear collapsed`); return }
      if (wi < 3) a.wheelLoad[wi] = N
      const pv = pavedAt(isl, px, pz)
      if (pv) paved = pv
      // wheel direction (nose wheel steers with the rudder pedals, less at speed)
      fwd.set(1, 0, 0).applyQuaternion(a.q)
      if (wh.nose) {
        const gs = Math.hypot(a.vel.x, a.vel.z)
        const steer = -a.rud * 0.45 / (1 + gs / 8)
        const c = Math.cos(steer), sn = Math.sin(steer)
        // rotate fwd about world up
        const fx = fwd.x * c + fwd.z * sn
        const fz = -fwd.x * sn + fwd.z * c
        fwd.x = fx; fwd.z = fz
      }
      fwd.y = 0
      fwd.normalize()
      const sx = -fwd.z, sz = fwd.x
      const vRoll = tmp2.x * fwd.x + tmp2.z * fwd.z
      const vLat = tmp2.x * sx + tmp2.z * sz
      const muR = pv ? 0.02 : 0.07
      const muB = wh.skid ? 0.45 : !wh.nose && a.brake > 0 ? (pv ? 0.55 : 0.35) * a.brake : 0
      const muL = wh.skid ? 0.45 : pv ? 0.8 : 0.55
      let fLong = -clamp(vRoll / 0.25, -1, 1) * (muR + muB) * N
      let fLat = -clamp(vLat / 0.3, -1, 1) * muL * N
      const cap = 0.85 * N
      const mag = Math.hypot(fLong, fLat)
      if (mag > cap) { fLong *= cap / mag; fLat *= cap / mag }
      tmp.set(fwd.x * fLong + sx * fLat, N, fwd.z * fLong + sz * fLat)
      F.add(tmp)
      // torque = r × F, into body axes
      tmp2.crossVectors(rW, tmp).applyQuaternion(qInv)
      Mo.add(tmp2)
    }
    if (anyWheel && !a.onGround && a.airborneT > 1.5) touched = true
    if (a.tailScrape > 0) a.tailScrape -= h
    a.onGround = anyWheel
    a.surface = paved

    // ---- integrate
    a.vel.addScaledVector(F, h / m)
    a.pos.addScaledVector(a.vel, h)
    // Euler's equations with a diagonal inertia (x roll, y yaw, z pitch)
    const wx = a.w.x, wy = a.w.y, wz = a.w.z
    const Ix = IXX, Iy = IZZ, Iz = IYY
    a.w.x += ((Mo.x - (Iz - Iy) * wy * wz) / Ix) * h
    a.w.y += ((Mo.y - (Ix - Iz) * wz * wx) / Iy) * h
    a.w.z += ((Mo.z - (Iy - Ix) * wx * wy) / Iz) * h
    // q̇ = ½ q ⊗ (0, ω)
    const ang = a.w.length() * h
    if (ang > 1e-9) {
      dq.setFromAxisAngle(tmp.copy(a.w).normalize(), ang)
      a.q.multiply(dq).normalize()
    }
    if (s === SUB - 1) {
      a.alpha = alpha
      a.beta = beta
      a.ias = V * Math.sqrt(rho / 1.225)
      a.stall = sigma > 0.5 && !a.onGround
      if (a.stall && !wasStall) a.stallSide = Math.random() < 0.5 ? -1 : 1
      a.gload = (Fb.y + (a.onGround ? 0 : 0)) / (m * G)
      a.rpm = propRpm(a, V)
      a.slip = clamp(Fb.z / (m * G), -1, 1)
    }
  }

  // ---- derived values for the instruments
  fwd.set(1, 0, 0).applyQuaternion(a.q)
  up.set(0, 1, 0).applyQuaternion(a.q)
  right.set(0, 0, 1).applyQuaternion(a.q)
  a.pitch = Math.asin(clamp(fwd.y, -1, 1))
  a.heading = (Math.atan2(fwd.x, -fwd.z) + Math.PI * 2) % (Math.PI * 2)
  a.bank = Math.atan2(-right.y, up.y)
  a.vs = a.vel.y
  a.agl = a.pos.y - 1.02 - Math.max(0, heightAt(isl, a.pos.x, a.pos.z))
  const fl = Math.round(a.flapPos * 3)
  const aStall = ALPHA_STALL - 0.02 * fl * 1
  a.stallWarn = !a.onGround && (a.alpha > aStall - 0.07 || a.stall)
  if (!a.onGround) a.airborneT += dt
  else if (Math.hypot(a.vel.x, a.vel.z) < 3) a.airborneT = 0

  // ---- crashes
  for (const [x, y, z, msg] of STRIKES) {
    rW.set(x, y, z).applyQuaternion(a.q)
    const px = a.pos.x + rW.x
    const pz = a.pos.z + rW.z
    const gy = heightAt(isl, px, pz)
    if (a.pos.y + rW.y < Math.max(gy, 0)) { crash(a, env, gy < 0.2 ? 'ditched in the sea' : msg); return }
  }
  if (a.pos.y < 0.5 && heightAt(isl, a.pos.x, a.pos.z) < 0.2) { crash(a, env, 'ditched in the sea'); return }
  if (a.agl < 25) {
    const hit = hitObstacle(isl, a.pos.x, a.pos.y - 0.5, a.pos.z)
    if (hit) { crash(a, env, hit); return }
  }
  if (touched) {
    if (maxSink > LAND_SINK + 0.8) { crash(a, env, `hard landing, sinking at ${maxSink.toFixed(1)} m/s`); return }
    const R = isl.runway
    const east = a.vel.x >= 0
    a.touchdown = { sink: maxSink, ias: a.ias, along: east ? a.pos.x - R.x0 : R.x1 - a.pos.x, off: a.pos.z - R.z }
  }
  if (a.onGround && a.surface === 0) {
    const gs = Math.hypot(a.vel.x, a.vel.z)
    if (gs > 22) { crash(a, env, 'ran onto rough ground too fast'); return }
  }
  if (!a.onGround && a.gload > G_LIMIT * 1.5) { crash(a, env, `the wings were overstressed (${a.gload.toFixed(1)} g)`); return }
  if (a.ias > VNE * 1.18) { crash(a, env, 'flutter above the never-exceed speed broke the airframe'); return }
  if (a.pos.y > 4200 && a.vel.y > 0) a.vel.y *= 0.98

  // refuel when stopped on the apron / runway with the throttle closed
  a.refuel = false
  if (a.onGround && a.surface && Math.hypot(a.vel.x, a.vel.z) < 0.5 && a.thr < 0.05 && a.fuel < FUEL_CAP) {
    a.fuel = Math.min(FUEL_CAP, a.fuel + 6 * dt)
    a.refuel = true
  }
  if (a.onGround && a.vel.lengthSq() < 0.01 && a.thr === 0) a.w.multiplyScalar(0.9)
}
