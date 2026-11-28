// Fly & Drive: arcade physics and race rules. No DOM, no canvas, no allocation inside stepGame().
// Everything is deliberately simple and forgiving: nobody crashes, nobody dies, vehicles just bump each other.

import { RING_COUNT, T_GRASS, T_ROAD, WORLD, buildWorld, terrainAt, type World } from './world'

export type Kind = 'plane' | 'car'
export type Mode = 'free' | 'race'
export type Phase = 'countdown' | 'racing' | 'done'

export interface Controls { steer: number; throttle: number; boost: boolean }

export interface GameConfig {
  players: 1 | 2
  kinds: [Kind, Kind]
  mode: Mode
  laps: number
  /** true in Focus mode / reduced motion: no drifting clouds, no contrails */
  calm: boolean
  seed?: number
}

export const TRAIL = 22

const MARGIN = 120
const RADIUS = 22
export const RING_HIT = 82
const BUMP = 170
const KNOCK_MAX = 260

const PLANE_CRUISE = 250
const PLANE_THROTTLE = 80
const PLANE_BOOST = 170
const PLANE_TURN = 2.1
const BOOST_TIME = { plane: 1.2, car: 1.0 }
const BOOST_COOLDOWN = { plane: 4.5, car: 4 }

const CAR_ACCEL = 380
const CAR_TURN = 2.7
const CAR_REVERSE = 90
const CAR_CAP_ROAD = 330
const CAR_CAP_GRASS = 200
const CAR_CAP_SEA = 75

export interface Vehicle {
  kind: Kind
  name: string
  color: string
  x: number
  y: number
  /** world velocity (a car keeps its own sideways slide here, that is the drift) */
  vx: number
  vy: number
  heading: number
  /** forward speed */
  speed: number
  /** sideways slide (cars) */
  lat: number
  /** bump knock-back */
  kx: number
  ky: number
  bank: number
  boostT: number
  boostCd: number
  terrain: number
  camX: number
  camY: number
  collected: number
  finished: boolean
  finishTime: number
  trail: Float32Array
  trailN: number
  trailI: number
  trailT: number
}

export interface Game {
  cfg: GameConfig
  world: World
  vehicles: Vehicle[]
  phase: Phase
  countdown: number
  /** race clock in seconds (starts at GO) */
  time: number
  /** total animation clock, for waves / pulses */
  clock: number
  total: number
  winner: number
  /** event flags the page reads and clears: bit i = player i took a ring */
  ringEv: number
  bumpEv: boolean
  bumpCd: number
}

const PLAYER_COLORS = ['#ff7a45', '#3fb8ff']
const PLAYER_NAMES = ['Player 1', 'Player 2']

function makeVehicle(world: World, i: number, kind: Kind): Vehicle {
  const x = world.starts[i * 3]
  const y = world.starts[i * 3 + 1]
  return {
    kind, name: PLAYER_NAMES[i], color: PLAYER_COLORS[i], x, y, vx: 0, vy: 0, heading: world.starts[i * 3 + 2],
    speed: kind === 'plane' ? PLANE_CRUISE : 0, lat: 0, kx: 0, ky: 0, bank: 0, boostT: 0, boostCd: 0, terrain: T_ROAD,
    camX: x, camY: y, collected: 0, finished: false, finishTime: 0,
    trail: new Float32Array(TRAIL * 2), trailN: 0, trailI: 0, trailT: 0,
  }
}

export function createGame(cfg: GameConfig): Game {
  const world = buildWorld(cfg.seed ?? 7)
  const vehicles: Vehicle[] = []
  for (let i = 0; i < cfg.players; i++) {
    const v = makeVehicle(world, i, cfg.kinds[i])
    v.vx = Math.cos(v.heading) * v.speed
    v.vy = Math.sin(v.heading) * v.speed
    vehicles.push(v)
  }
  const race = cfg.mode === 'race'
  return {
    cfg, world, vehicles,
    phase: race ? 'countdown' : 'racing', countdown: race ? 3.4 : 0,
    time: 0, clock: 0, total: RING_COUNT * Math.max(1, Math.min(3, Math.round(cfg.laps))),
    winner: -1, ringEv: 0, bumpEv: false, bumpCd: 0,
  }
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const wrap = (h: number) => (h > Math.PI ? h - Math.PI * 2 : h < -Math.PI ? h + Math.PI * 2 : h)

function startBoost(v: Vehicle, want: boolean, dt: number) {
  if (want && v.boostCd <= 0) {
    v.boostT = BOOST_TIME[v.kind]
    v.boostCd = BOOST_COOLDOWN[v.kind]
  }
  if (v.boostCd > 0) v.boostCd -= dt
}

function movePlane(v: Vehicle, c: Controls, dt: number) {
  const steer = clamp(c.steer, -1, 1)
  const thr = clamp(c.throttle, -1, 1)
  startBoost(v, c.boost, dt)
  const boosting = v.boostT > 0
  if (boosting) v.boostT -= dt
  const target = PLANE_CRUISE + thr * PLANE_THROTTLE + (boosting ? PLANE_BOOST : 0)
  v.speed += (target - v.speed) * Math.min(1, (boosting ? 4 : 1.6) * dt)
  const frac = clamp(v.speed / (PLANE_CRUISE + PLANE_THROTTLE), 0, 1.4)
  v.heading = wrap(v.heading + steer * PLANE_TURN * (1 - 0.22 * frac) * dt)
  v.bank += (-steer * 0.6 - v.bank) * Math.min(1, 6 * dt)
  v.vx = Math.cos(v.heading) * v.speed
  v.vy = Math.sin(v.heading) * v.speed
  v.lat = 0
}

function moveCar(w: World, v: Vehicle, c: Controls, dt: number) {
  const steer = clamp(c.steer, -1, 1)
  const thr = clamp(c.throttle, -1, 1)
  const t = terrainAt(w, v.x, v.y)
  v.terrain = t
  startBoost(v, c.boost, dt)
  const boosting = v.boostT > 0
  if (boosting) v.boostT -= dt
  let cap = t === T_ROAD ? CAR_CAP_ROAD : t === T_GRASS ? CAR_CAP_GRASS : CAR_CAP_SEA
  if (boosting) cap *= 1.45

  const cs = Math.cos(v.heading)
  const sn = Math.sin(v.heading)
  let fs = v.vx * cs + v.vy * sn
  let ls = -v.vx * sn + v.vy * cs

  if (thr > 0) fs += (fs < 0 ? 600 : CAR_ACCEL + (boosting ? 520 : 0)) * thr * dt
  else if (thr < 0) fs -= (fs > 8 ? 640 : 240) * -thr * dt
  else fs *= Math.exp(-0.9 * dt)
  if (fs > cap) fs -= (fs - cap) * Math.min(1, 3 * dt)
  if (fs < -CAR_REVERSE) fs = -CAR_REVERSE
  if (t !== T_ROAD && t !== T_GRASS) fs *= Math.exp(-1.5 * dt)

  const sf = clamp(fs / 110, -1, 1)
  v.heading = wrap(v.heading + steer * CAR_TURN * sf * (1 - 0.3 * Math.min(1, Math.abs(fs) / 330)) * dt)

  // grip: a car on the road holds its line, on grass it slides, braking into a turn drifts
  let grip = t === T_ROAD ? 6 : 3.5
  if (thr < 0 && fs > 90) grip = 1.8
  ls *= Math.exp(-grip * dt)

  const cs2 = Math.cos(v.heading)
  const sn2 = Math.sin(v.heading)
  v.vx = cs2 * fs - sn2 * ls
  v.vy = sn2 * fs + cs2 * ls
  v.speed = fs
  v.lat = ls
  v.bank = clamp(ls / 200, -1, 1)
}

function integrate(v: Vehicle, dt: number, decay: number, calm: boolean) {
  v.x += (v.vx + v.kx) * dt
  v.y += (v.vy + v.ky) * dt
  v.kx *= decay
  v.ky *= decay
  const lo = MARGIN
  const hi = WORLD - MARGIN
  if (v.x < lo) { v.x = lo; bounceX(v) } else if (v.x > hi) { v.x = hi; bounceX(v) }
  if (v.y < lo) { v.y = lo; bounceY(v) } else if (v.y > hi) { v.y = hi; bounceY(v) }
  if (v.kind === 'plane' && !calm) {
    v.trailT += dt
    if (v.trailT > 0.05) {
      v.trailT = 0
      v.trail[v.trailI * 2] = v.x
      v.trail[v.trailI * 2 + 1] = v.y
      v.trailI = (v.trailI + 1) % TRAIL
      if (v.trailN < TRAIL) v.trailN++
    }
  }
}

function bounceX(v: Vehicle) {
  v.heading = wrap(Math.PI - v.heading)
  v.vx = -v.vx
  v.kx = -v.kx
  v.speed *= 0.9
  v.vx *= 0.9
  v.vy *= 0.9
}

function bounceY(v: Vehicle) {
  v.heading = wrap(-v.heading)
  v.vy = -v.vy
  v.ky = -v.ky
  v.speed *= 0.9
  v.vx *= 0.9
  v.vy *= 0.9
}

function collide(g: Game) {
  const a = g.vehicles[0]
  const b = g.vehicles[1]
  const dx = b.x - a.x
  const dy = b.y - a.y
  const d2 = dx * dx + dy * dy
  const min = RADIUS * 2
  if (d2 >= min * min) return
  const d = Math.sqrt(d2)
  const nx = d > 0.001 ? dx / d : 1
  const ny = d > 0.001 ? dy / d : 0
  const ov = min - d
  a.x -= nx * ov * 0.5
  a.y -= ny * ov * 0.5
  b.x += nx * ov * 0.5
  b.y += ny * ov * 0.5
  a.kx = clamp(a.kx - nx * BUMP, -KNOCK_MAX, KNOCK_MAX)
  a.ky = clamp(a.ky - ny * BUMP, -KNOCK_MAX, KNOCK_MAX)
  b.kx = clamp(b.kx + nx * BUMP, -KNOCK_MAX, KNOCK_MAX)
  b.ky = clamp(b.ky + ny * BUMP, -KNOCK_MAX, KNOCK_MAX)
  if (g.bumpCd <= 0) { g.bumpEv = true; g.bumpCd = 0.35 }
}

/** Advances the game by one fixed step. `ctl[i]` is player i's input. */
export function stepGame(g: Game, rawDt: number, ctl: readonly Controls[]) {
  const dt = rawDt > 0 ? Math.min(rawDt, 0.1) : 0
  g.clock += dt
  const calm = g.cfg.calm
  if (!calm) {
    const c = g.world.clouds
    for (let i = 0; i < c.length; i += 4) {
      c[i] += c[i + 3] * dt
      if (c[i] > WORLD + 200) c[i] = -200
    }
  }
  if (g.bumpCd > 0) g.bumpCd -= dt
  if (g.phase === 'done') return
  if (g.phase === 'countdown') {
    g.countdown -= dt
    if (g.countdown <= 0) { g.phase = 'racing'; g.time = 0 }
    return
  }
  g.time += dt

  const decay = Math.exp(-3 * dt)
  const vs = g.vehicles
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i]
    const c = ctl[i]
    if (v.finished) { v.speed *= 0.98; continue }
    if (v.kind === 'plane') movePlane(v, c, dt)
    else moveCar(g.world, v, c, dt)
    integrate(v, dt, decay, calm)
  }
  if (vs.length === 2) collide(g)

  if (g.cfg.mode === 'race') {
    const rings = g.world.rings
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i]
      if (v.finished) continue
      const k = (v.collected % RING_COUNT) * 2
      const dx = v.x - rings[k]
      const dy = v.y - rings[k + 1]
      if (dx * dx + dy * dy < RING_HIT * RING_HIT) {
        v.collected++
        g.ringEv |= 1 << i
        if (v.collected >= g.total) {
          v.finished = true
          v.finishTime = g.time
          if (g.winner < 0) { g.winner = i; g.phase = 'done' }
        }
      }
    }
  }

  const k = Math.min(1, 4.5 * dt)
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i]
    v.camX += (v.x + v.vx * 0.28 - v.camX) * k
    v.camY += (v.y + v.vy * 0.28 - v.camY) * k
  }
}

/** m:ss.s */
export function fmtTime(sec: number): string {
  const s = Math.max(0, sec)
  const m = Math.floor(s / 60)
  const r = s - m * 60
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`
}
