// Fly & Drive F1: a race weekend session. The player's car (index 0) plus computer cars, a five-red-lights start,
// running order, pit requests and the finish. Pure logic (no DOM, no three.js), so it can run headless.

import {
  COMPOUNDS, MAX_CARS, collideF1, getCircuit, makeF1Car, placeF1, stepF1,
  type Circuit, type Compound, type F1Car, type F1Controls, type F1Game, type F1Vehicle,
} from './f1'
import { aiDrive, makeAi, pitPilot, type Ai } from './f1ai'
import { rng } from './rng'

export type F1Mode = 'race' | 'free'
export type Phase = 'countdown' | 'racing' | 'done'

export interface RaceCar extends F1Vehicle {
  f1: F1Car
  color: string
  accent: string
  num: number
  short: string
  ai: Ai | null
}

export interface PlayerInput extends F1Controls {
  /** box request toggles on a rising edge */
  box: boolean
}

export interface F1Session extends F1Game {
  circuit: Circuit
  phase: Phase
  cfg: { mode: F1Mode; laps: number }
  cars: RaceCar[]
  /** seconds since the start sequence began, red lights lit (0..5), when they go out */
  startT: number
  lights: number
  lightsOut: number
  clock: number
  /** car indices in running order */
  order: number[]
  /** player's finishing position (1-based), 0 while racing, -1 retired */
  result: number
  boxPrev: boolean
}

const TEAMS: { name: string; short: string; color: string; accent: string }[] = [
  { name: 'You', short: 'YOU', color: '#ff6a2a', accent: '#1d2a4a' },
  { name: 'Novak', short: 'NOV', color: '#c8102e', accent: '#f2f2f2' },
  { name: 'Ferraz', short: 'FER', color: '#1b3d8f', accent: '#ffcc00' },
  { name: 'Lindqvist', short: 'LIN', color: '#00a39b', accent: '#101418' },
  { name: 'Tanaka', short: 'TAN', color: '#f2f2f2', accent: '#d4001a' },
  { name: 'Moreau', short: 'MOR', color: '#2a7de1', accent: '#ff5fa2' },
  { name: 'Okafor', short: 'OKA', color: '#0f6b3a', accent: '#e6c200' },
  { name: 'Haddad', short: 'HAD', color: '#6a2bb8', accent: '#f2f2f2' },
]
const NUMBERS = [7, 16, 4, 31, 22, 10, 27, 63]

export interface SessionConfig { mode: F1Mode; laps: number; compound: Compound; opponents: number; seed?: number }

function makeCar(i: number, compound: Compound, ai: Ai | null): RaceCar {
  const t = TEAMS[i]
  return {
    name: t.name, short: t.short, color: t.color, accent: t.accent, num: NUMBERS[i],
    x: 0, y: 0, heading: 0, vx: 0, vy: 0, speed: 0, lat: 0, bank: 0, camX: 0, camY: 0,
    finished: false, finishTime: 0, f1: makeF1Car(compound), ai,
  }
}

export function createSession(cfg: SessionConfig): F1Session {
  const C = getCircuit()
  const race = cfg.mode === 'race'
  const opp = race ? Math.max(0, Math.min(MAX_CARS - 1, Math.round(cfg.opponents))) : 0
  const rand = rng(cfg.seed ?? (Date.now() & 0xffff))
  const cars: RaceCar[] = []
  const n = opp + 1
  // the player starts from the back of the grid; computer cars are spread a little in pace
  for (let k = 0; k < n; k++) {
    if (k === 0) cars.push(makeCar(0, cfg.compound, null))
    else {
      const comp = COMPOUNDS[Math.floor(rand() * 3)]
      cars.push(makeCar(k, comp, makeAi(0.9 + rand() * 0.065, rand() * 100)))
    }
  }
  const s: F1Session = {
    circuit: C, phase: race ? 'countdown' : 'racing', cfg: { mode: cfg.mode, laps: race ? cfg.laps : 0 }, cars,
    time: 0, clock: 0, lapEv: 0, winner: -1, note: '', noteEv: 0, bumpEv: false, bumpCd: 0,
    startT: 0, lights: 0, lightsOut: 5.6 + rand() * 2.2, order: cars.map((_, i) => i), result: 0, boxPrev: false,
  }
  for (let i = 0; i < n; i++) {
    const v = cars[i]
    if (race) {
      // grid slot: computer cars fill the front, the player lines up last
      const slot = i === 0 ? n - 1 : i - 1
      placeAt(C, v, slot, false)
    } else placeAt(C, v, i, true)
    v.f1.lapStart = race ? 0 : -1
    v.f1.drsOk = !race
  }
  sortOrder(s)
  return s
}

/** place on grid slot `slot` (or in pit box `slot`) */
function placeAt(C: Circuit, v: RaceCar, slot: number, box: boolean) {
  placeF1(C, v, slot, box)
}

const ctl: F1Controls = { steer: 0, throttle: 0, boost: false, cycle: false }

export function stepSession(s: F1Session, dt: number, input: PlayerInput) {
  s.clock += dt
  if (s.bumpCd > 0) s.bumpCd -= dt
  const C = s.circuit
  const cars = s.cars
  const me = cars[0]

  // box request (rising edge)
  if (input.box && !s.boxPrev && !me.f1.pilot && s.phase !== 'done') {
    me.f1.pitReq = !me.f1.pitReq
    s.note = me.f1.pitReq ? 'Box, box: pit this lap. The car drives itself down the pit lane.' : 'Pit stop cancelled.'
    s.noteEv++
  }
  s.boxPrev = input.box

  if (s.phase === 'countdown') {
    s.startT += dt
    s.lights = Math.max(0, Math.min(5, Math.floor(s.startT)))
    // revving on the grid: the player's throttle only spins the engine
    const f = me.f1
    const rpmT = 4000 + Math.max(0, input.throttle) * 7500
    f.rpm += (rpmT - f.rpm) * Math.min(1, 8 * dt)
    for (let i = 1; i < cars.length; i++) cars[i].f1.rpm += (9000 + 600 * Math.sin(s.clock * 3 + i) - cars[i].f1.rpm) * Math.min(1, 4 * dt)
    if (input.cycle && !f.cyclePrev) { /* tyre choice is made in the lobby */ }
    if (s.startT >= s.lightsOut) {
      s.lights = 0
      s.phase = 'racing'
      s.time = 0
      s.note = 'Lights out and away we go!'
      s.noteEv++
    }
    return
  }

  s.time += dt
  for (let i = 0; i < cars.length; i++) {
    const v = cars[i]
    const f = v.f1
    if (f.dnf) { f.vx *= 0.9; f.vy *= 0.9; continue }
    if (i === 0 && s.phase !== 'done') {
      ctl.steer = input.steer
      ctl.throttle = input.throttle
      ctl.boost = input.boost
      ctl.cycle = input.cycle
    } else if (v.ai) aiDrive(C, cars, i, v.ai, s.clock, ctl)
    else {
      // the player's car after the flag: a gentle in-lap on autopilot
      if (!coolAi) coolAi = makeAi(0.62, 3)
      aiDrive(C, cars, i, coolAi, s.clock, ctl)
      f.pitReq = false
    }
    if (v.finished && v.ai) {
      // cool-down lap
      ctl.throttle = Math.min(ctl.throttle, 0.45)
      f.pitReq = false
    }
    pitPilot(C, v, i, ctl)
    stepF1(s, v, i, ctl, dt)
    if (s.cfg.mode === 'race') drsDetect(s, i)
  }
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) collideF1(s, cars[a], cars[b])

  sortOrder(s)

  if (s.phase === 'racing' && s.cfg.mode === 'race') {
    if (me.f1.dnf) { s.result = -1; s.phase = 'done' }
    else if (me.finished) { s.result = s.order.indexOf(0) + 1; s.phase = 'done' }
  }
}

/** DRS detection lines 40 m before each zone: from lap 3, a car within 1 s of the car ahead may open DRS */
function drsDetect(s: F1Session, i: number) {
  const C = s.circuit
  const f = s.cars[i].f1
  for (let z = 0; z < C.drs.length; z += 2) {
    let det = C.drs[z] - 40 * 8
    if (det < 0) det += C.len
    const L = C.len
    const d1 = (det - f.prevS + L) % L
    const d2 = (f.s - f.prevS + L) % L
    const crossed = d2 < L / 2 && d1 < d2
    if (!crossed) continue
    const k = s.order.indexOf(i)
    f.drsOk = f.laps >= 2 && k > 0 && gapAhead(s, i) < 1
  }
}

/** running order: finished cars by finishing time, then by distance covered */
function sortOrder(s: F1Session) {
  const cars = s.cars
  s.order.sort((a, b) => {
    const A = cars[a], B = cars[b]
    const fa = A.finished && !A.f1.dnf, fb = B.finished && !B.f1.dnf
    if (fa && fb) return A.finishTime - B.finishTime
    if (fa !== fb) return fa ? -1 : 1
    if (A.f1.dnf !== B.f1.dnf) return A.f1.dnf ? 1 : -1
    return B.f1.prog - A.f1.prog
  })
}
let coolAi: Ai | null = null

/** gap (s) from car i to the car ahead in the order, estimated from distance and speed */
export function gapAhead(s: F1Session, i: number): number {
  const k = s.order.indexOf(i)
  if (k <= 0) return 0
  const a = s.cars[s.order[k - 1]].f1
  const me = s.cars[i].f1
  const d = (a.prog - me.prog) / 8
  return d / Math.max(20, Math.abs(me.u))
}
