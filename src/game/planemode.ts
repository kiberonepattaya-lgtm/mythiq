// Fly & Drive 3D: the plane mode wired into the runner. Input -> flight model -> island scene + instruments + sound,
// plus the missions: free flight, the ring race (fly the 10 rings, then land) and the landing challenge.

import type * as THREE from 'three'
import { makeAircraft, makeWind, placeOnApproach, placeOnRunway, stepAircraft, stepWind, type Aircraft, type FlightInput, type Wind } from './aircraft'
import { HALF, buildIsland, type Island } from './island'
import { PLANE_CAMS, createPlaneView, terrainImage } from './planescene'
import { createInstruments, type Mission } from './instruments'
import { QUALITY, type QualityName } from './gfx'
import { createGameSound, type GameSound } from './hum'
import { FpsMeter, type FrameInput, type Mode, type RunnerHost } from './runner'
import { GhostPlayer, GhostRecorder, loadGhost, saveGhost } from './ghost'
import { speedLines } from './speedfx'

export type PlaneMission = 'free' | 'race' | 'landing'
export interface PlaneEvents {
  finish(r: { kind: PlaneMission; time: number; lines: string[]; score: number; ghostSaved: boolean; crashes: number }): void
}

/** a held key pushes toward ±1 at `rate`/s; released (or reversed) it springs back quickly */
function rampKey(cur: number, want: number, rate: number, dt: number): number {
  if (want === 0) return Math.abs(cur) < 4 * dt ? 0 : cur - Math.sign(cur) * 4 * dt
  if (Math.sign(want) !== Math.sign(cur) && cur !== 0) return cur + Math.sign(want) * 6 * dt
  return Math.max(-1, Math.min(1, cur + want * rate * dt))
}

let islandCache: Island | null = null
const island = () => (islandCache ??= buildIsland(7))

export function makePlaneMode(host: RunnerHost, mission: PlaneMission, ev: PlaneEvents, seed?: number, night = false) {
  return (q0: QualityName): Mode => {
    let q = q0
    const isl = island()
    const wind: Wind = makeWind(seed ?? Math.random())
    if (mission === 'landing') { const r2 = seed === undefined ? Math.random() : (seed * 9301 % 1); wind.baseFrom = Math.PI / 2 + (r2 - 0.5) * 0.9; wind.baseSpeed = 2 + ((r2 * 7.7) % 1) * 5; stepWind(wind, 0) }
    const a: Aircraft = makeAircraft()
    const view = createPlaneView(isl, QUALITY[q], '#c8102e', mission === 'race', night)
    const inst = createInstruments(isl, terrainImage())
    const fps = new FpsMeter()
    const inp: FlightInput = { pitch: 0, roll: 0, yaw: 0, thrRate: 0, thrSet: -1, brake: false, flap: 0, trimRate: 0 }
    // ghost of the best ring-race run
    const rec = new GhostRecorder(7)
    const stored = mission === 'race' ? loadGhost('plane:ring') : null
    const player = stored && stored.stride === 7 ? new GhostPlayer(stored) : null
    let cam = 0
    let time = 0
    let clock = 0
    let nextRing = 0
    let raceTime = 0
    let finished = false
    let wantLand = false
    let touch: { sink: number; ias: number; along: number; off: number } | null = null
    let crashed = false
    let crashes = 0
    let sound: GameSound | null = null
    let soundFailed = false
    let squealT = 0
    const prev = { x: 0, y: 0, z: 0 }
    const env = { isl, wind, cloudDX: 0, cloudDZ: 0, calm: host.calm, note: (t: string) => host.announce(t) }
    const mi: Mission = { kind: mission, rings: 0, total: isl.rings.length, time: 0, targetDist: 0, targetBearing: 0, targetAlt: 0, status: '' }

    const start = () => {
      touch = null
      if (mission === 'landing') placeOnApproach(isl, a, true, 3200)
      else placeOnRunway(isl, a, wind.x <= 0)
      prev.x = a.pos.x; prev.y = a.pos.y; prev.z = a.pos.z
    }
    start()
    if (mission === 'free') host.announce(`Free flight. You are lined up on runway ${wind.x <= 0 ? '09' : '27'}, into the wind. Full throttle, then pull back gently at about 100 km/h.`)
    else if (mission === 'race') host.announce('Ring race. Take off, fly through the 10 rings in order (the yellow one is next), then land back on the runway.')
    else host.announce('Landing challenge. You are 3 km from runway 09 on a 3 degree glide path. Keep two white and two red PAPI lights, flare, and stop on the runway.')

    function step(dt: number, i: FrameInput) {
      const k = i.keys
      const t = i.touch
      const p = i.pad
      clock += dt
      stepWind(wind, dt)
      // clouds drift with the wind (and wrap round the map)
      for (const c of isl.clouds) {
        c.x += wind.x * 0.5 * dt
        c.z += wind.z * 0.5 * dt
        if (c.x > HALF) c.x -= 2 * HALF; else if (c.x < -HALF) c.x += 2 * HALF
        if (c.z > HALF) c.z -= 2 * HALF; else if (c.z < -HALF) c.z += 2 * HALF
      }
      const up = k.KeyW || k.ArrowUp || t.up
      const down = k.KeyS || k.ArrowDown || t.down
      const left = k.KeyA || k.ArrowLeft || t.left
      const right = k.KeyD || k.ArrowRight || t.right
      // keyboard: holding a key moves the yoke progressively (a tap is a small input), releasing re-centres it
      kbPitch = rampKey(kbPitch, (down ? 1 : 0) - (up ? 1 : 0), 1.1, dt)
      kbRoll = rampKey(kbRoll, (right ? 1 : 0) - (left ? 1 : 0), 1.8, dt)
      kbYaw = rampKey(kbYaw, (k.KeyE ? 1 : 0) - (k.KeyQ ? 1 : 0), 1.8, dt)
      inp.pitch = kbPitch
      inp.roll = kbRoll
      inp.yaw = kbYaw
      const more = k.KeyR || k.PageUp || k.NumpadAdd || k.Equal || t.thrUp
      const less = k.KeyF || k.PageDown || k.NumpadSubtract || k.Minus || t.thrDown
      inp.thrRate = (more ? 1 : 0) - (less ? 1 : 0)
      inp.thrSet = -1
      if (i.pressed.has('ShiftR')) inp.thrSet = 1
      if (i.pressed.has('KeyZ')) inp.thrSet = 0
      inp.brake = !!(k.Space || t.boost || p?.buttons[0])
      inp.flap = (i.pressed.has('KeyX') ? 1 : 0) - (i.pressed.has('KeyG') ? 1 : 0)
      inp.trimRate = (k.KeyT ? 1 : 0) - (k.KeyY ? 1 : 0)
      if (Math.abs(t.tilt) > 0.04) inp.roll = t.tilt
      if (p) {
        if (Math.abs(p.steer) > 0.01) inp.roll = p.steer
        if (Math.abs(p.pitch) > 0.01) inp.pitch = p.pitch
        if (Math.abs(p.yaw) > 0.01) inp.yaw = p.yaw
        if (p.gas > 0.05 || p.brake > 0.05) inp.thrRate = p.gas - p.brake
      }
      // on the ground the roll keys also work the rudder pedals (nose-wheel steering), as the old game did
      if (a.onGround) inp.yaw = Math.max(-1, Math.min(1, inp.yaw + inp.roll))
      if (i.pressed.has('KeyC')) cam = (cam + 1) % PLANE_CAMS.length
      if (pendingThr >= 0) { inp.thrSet = pendingThr; pendingThr = -1 }
      if (pendingFlap) { inp.flap = pendingFlap; pendingFlap = 0 }
      if (brakeT > 0) { inp.brake = true; brakeT -= dt }

      const wasCrash = a.crashT > 0
      stepAircraft(a, env, inp, dt)
      time += dt
      if (a.crashT > 0 && !wasCrash) { crashed = true; crashes++; squealT = 0 }
      if (wasCrash && a.crashT <= 0) { crashed = false; start() }

      // missions
      if (a.touchdown && !finished) {
        touch = a.touchdown
        squealT = 0.35
        const t0 = a.touchdown
        host.announce(`Touchdown at ${Math.round(t0.ias * 3.6)} km/h, sinking ${t0.sink.toFixed(1)} m/s, ${Math.round(t0.along)} m past the threshold.`)
      }
      if (!a.onGround && touch && a.agl > 8) touch = null
      if (mission === 'race' && !finished && a.crashT <= 0) {
        raceTime += dt
        if (nextRing < isl.rings.length) {
          const r = isl.rings[nextRing]
          const d0 = (prev.x - r.x) * r.nx + (prev.y - r.y) * r.ny + (prev.z - r.z) * r.nz
          const d1 = (a.pos.x - r.x) * r.nx + (a.pos.y - r.y) * r.ny + (a.pos.z - r.z) * r.nz
          if (d0 < 0 && d1 >= 0) {
            const dx = a.pos.x - r.x, dy = a.pos.y - r.y, dz = a.pos.z - r.z
            const off = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - d1 * d1))
            if (off < r.r) {
              nextRing++
              ringEv = true
              host.announce(nextRing < isl.rings.length ? `Ring ${nextRing} of ${isl.rings.length}.` : 'All rings! Now land on the runway and stop.')
            }
          }
        } else wantLand = true
      }
      if ((mission === 'landing' || (mission === 'race' && wantLand)) && !finished && touch && a.onGround && a.surface === 1 && Math.hypot(a.vel.x, a.vel.z) < 2 && a.crashT <= 0) {
        finished = true
        const t0 = touch
        const aim = Math.abs(t0.along - 320)
        const score = Math.max(0, Math.round(100 - t0.sink * 12 - aim / 8 - Math.abs(t0.off) * 2.5 - Math.max(0, t0.ias * 3.6 - 105) * 0.6))
        const lines = [
          `Touchdown ${Math.round(t0.ias * 3.6)} km/h, sinking ${t0.sink.toFixed(1)} m/s.`,
          `${Math.round(t0.along)} m past the threshold (aim: 300 m), ${Math.abs(t0.off).toFixed(1)} m ${t0.off > 0 ? 'right' : 'left'} of the centreline.`,
          `Landing score: ${score} / 100${score >= 85 ? ' (excellent)' : score >= 65 ? ' (good)' : ' (keep practising)'}.`,
        ]
        const ghostSaved = mission === 'race' && saveGhost('plane:ring', Math.round(raceTime * 1000), rec)
        ev.finish({ kind: mission, time: mission === 'race' ? raceTime : time, lines, score, ghostSaved, crashes })
      }
      prev.x = a.pos.x; prev.y = a.pos.y; prev.z = a.pos.z
      if (mission === 'race' && !finished && a.crashT <= 0 && (raceTime > 0 || !a.onGround)) {
        rec.push(raceTime, a.pos.x, a.pos.y, a.pos.z, a.q.x, a.q.y, a.q.z, a.q.w)
      }

      // mission card
      mi.rings = nextRing
      mi.time = raceTime
      const R = isl.runway
      if (mission === 'race' && nextRing < isl.rings.length) {
        const r = isl.rings[nextRing]
        setTarget(r.x, r.y, r.z)
        mi.status = 'Fly through the yellow ring'
      } else if (mission !== 'free') {
        const east = mission === 'landing' || a.vel.x >= 0
        const tx = east ? R.x0 : R.x1
        setTarget(tx, R.elev + Math.max(0, Math.abs(a.pos.x - tx)) * Math.tan((3 * Math.PI) / 180), R.z)
        mi.targetAlt = R.elev + Math.max(0, (east ? tx - a.pos.x : a.pos.x - tx)) * Math.tan((3 * Math.PI) / 180) + 15
        mi.status = finished ? 'Landed!' : a.onGround && touch ? 'Brake (Space) to a stop' : 'Land: PAPI 2 white + 2 red'
      } else mi.status = ''
      if (crashed) mi.status = 'Crashed'
    }
    let ringEv = false
    let kbPitch = 0
    let kbRoll = 0
    let kbYaw = 0
    let pendingThr = -1
    let pendingFlap = 0
    let brakeT = 0

    function setTarget(x: number, y: number, z: number) {
      const dx = x - a.pos.x
      const dz = z - a.pos.z
      mi.targetDist = Math.hypot(dx, dz)
      mi.targetBearing = Math.atan2(dx, -dz)
      mi.targetAlt = y
    }

    function frame(dt: number, r: THREE.WebGLRenderer, ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number) {
      fps.tick(dt)
      view.setGhost(player && !finished ? player.at(raceTime) : null)
      view.update(a, { wind, nextRing: mission === 'race' ? nextRing : -1, ringsOn: mission === 'race', time: clock }, dt, cam, host.calm)
      view.render(r)
      if (!host.calm) speedLines(ctx, w, h, (a.ias * 3.6 - 150) / 90, clock)
      inst.draw(ctx, a, wind, mi, w, h, dpr, { calm: host.calm, lift: host.touchLift * dpr, cam: PLANE_CAMS[cam], quality: q, fps: fps.fps, voice: host.voiceLine(), clock, camCloud: view.camCloud })
      if (ringEv) ringEv = false
    }

    function soundUpdate(level: number) {
      if (level > 0 && !sound && !soundFailed) { sound = createGameSound('plane'); soundFailed = !sound }
      if (!sound) return
      sound.level(level)
      if (level <= 0) return
      sound.resume()
      const dead = a.crashT > 0
      sound.engine(dead ? 0 : a.rpm / 2700, a.power)
      sound.wind(dead ? 0 : a.ias / 75 + (a.onGround ? 0 : 0.05))
      sound.horn(!dead && a.stallWarn)
      if (squealT > 0) squealT -= 0.066
      const skid = a.onGround && a.brake > 0 && Math.hypot(a.vel.x, a.vel.z) > 6 ? 0.25 : 0
      sound.squeal(dead ? 0 : Math.max(squealT > 0 ? 0.8 : 0, skid))
      sound.traffic(0, 0)
    }

    return {
      step,
      frame,
      resize(w, h) { view.camera.aspect = w / h; view.camera.updateProjectionMatrix() },
      setQuality(name) { q = name; view.setQuality(QUALITY[q]) },
      command(id) {
        if (id === 'throttle-up') pendingThr = Math.min(1, a.thr + 0.25)
        else if (id === 'throttle-down') pendingThr = Math.max(0, a.thr - 0.25)
        else if (id === 'full') pendingThr = 1
        else if (id === 'idle') pendingThr = 0
        else if (id === 'flaps') pendingFlap = 1
        else if (id === 'flaps-up') pendingFlap = -1
        else if (id === 'brakes') brakeT = 4
        else if (id === 'camera') cam = (cam + 1) % PLANE_CAMS.length
        else if (id === 'cockpit') cam = 1
        else if (id === 'chase') cam = 0
      },
      sound: soundUpdate,
      dispose() { sound?.stop(); view.dispose() },
    }
  }
}
