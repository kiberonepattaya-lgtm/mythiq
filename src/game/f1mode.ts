// Fly & Drive 3D: the F1 mode wired into the runner. Input -> race session -> 3D view + HUD + sound.

import type * as THREE from 'three'
import { COMPOUND, RPM_MAX, U, relS, type Compound } from './f1'
import { createSession, stepSession, type F1Mode, type PlayerInput } from './f1race'
import { F1_CAMS, createF1View } from './f1scene'
import { createF1Hud } from './f1hud'
import { QUALITY, type QualityName } from './gfx'
import { createGameSound, radioCall, stopRadio, type GameSound } from './hum'
import { FpsMeter, ramp, type FrameInput, type Mode, type RunnerHost } from './runner'
import { GhostPlayer, GhostRecorder, loadGhost, saveGhost } from './ghost'
import { speedLines } from './speedfx'

export interface F1Setup { mode: F1Mode; laps: number; compound: Compound; opponents: number; seed?: number; night?: boolean }
export interface F1Events {
  /** `ghost` is true when this lap is saved as the new best-lap ghost */
  lap(lapSec: number, ghost: boolean): void
  finish(r: { position: number; time: number; bestLap: number; cars: number }): void
}

export function makeF1Mode(host: RunnerHost, setup: F1Setup, ev: F1Events) {
  return (q0: QualityName): Mode => {
    let q = q0
    const s = createSession({ mode: setup.mode, laps: setup.laps, compound: setup.compound, opponents: setup.opponents, seed: setup.seed })
    const view = createF1View(s, QUALITY[q], !!setup.night)
    const hud = createF1Hud(s.circuit)
    const fps = new FpsMeter()
    let cam = 0
    let sound: GameSound | null = null
    let soundFailed = false
    let lastNote = 0
    let finished = false
    let drsPulse = 0
    // ghost of the best lap: record every lap, keep the fastest, replay it as a see-through car
    const rec = new GhostRecorder(3)
    const stored = loadGhost('f1lap')
    const player = stored && stored.stride === 3 ? new GhostPlayer(stored) : null
    let recStart = -2
    let boxPulse = false
    let blipPending = false
    const inp: PlayerInput = { steer: 0, throttle: 0, boost: false, cycle: false, box: false }
    let gas = 0
    let brake = 0
    if (s.cfg.mode === 'free') host.announce('Practice. You start in your pit box: drive down the pit lane at 80 km/h. Lap times are recorded.')
    else host.announce(`Grand Prix, ${s.cfg.laps} laps, ${s.cars.length} cars. Watch the five red lights; go when they go out.`)

    function step(dt: number, i: FrameInput) {
      const k = i.keys
      const t = i.touch
      const p = i.pad
      const left = k.KeyA || k.ArrowLeft || t.left
      const right = k.KeyD || k.ArrowRight || t.right
      const up = k.KeyW || k.ArrowUp || t.up
      const down = k.KeyS || k.ArrowDown || t.down
      // keyboard pedals are fed in like a foot would (a hard stamp on the throttle mid-corner spins the car)
      gas = ramp(gas, up ? 1 : 0, 2.6, 7, dt)
      brake = ramp(brake, down ? 1 : 0, 6, 9, dt)
      let g = gas
      let b = brake
      let st = (right ? 1 : 0) - (left ? 1 : 0)
      if (Math.abs(t.tilt) > 0.04) st = t.tilt
      if (p) {
        if (Math.abs(p.steer) > 0.01) st = p.steer
        if (p.gas > 0.02 || p.brake > 0.02) { g = p.gas; b = p.brake }
      }
      inp.steer = st
      inp.throttle = b > 0.02 ? -b : g
      inp.boost = !!(k.Space || t.boost || p?.buttons[0]) || drsPulse > 0
      inp.cycle = i.pressed.has('KeyT')
      inp.box = i.pressed.has('KeyB') || boxPulse
      boxPulse = false
      if (drsPulse > 0) drsPulse -= dt
      if (i.pressed.has('KeyC')) cam = (cam + 1) % F1_CAMS.length
      const wasReq = s.cars[0].f1.pitReq
      stepSession(s, dt, inp)

      const me = s.cars[0]
      // the pit wall calls you in: a radio squelch and "Box, box" (only for a request, not a cancel)
      if (!wasReq && me.f1.pitReq && !me.f1.pilot) { blipPending = true; radioCall(host.soundLevel()) }
      let saved = false
      if (s.lapEv & 1) {
        hud.lap(s)
        const lap = me.f1.lastLap
        saved = saveGhost('f1lap', Math.round(lap * 1000), rec)
        ev.lap(lap, saved)
      }
      s.lapEv = 0
      if (me.f1.lapStart !== recStart) { recStart = me.f1.lapStart; rec.reset() }
      if (me.f1.lapStart >= 0 && s.phase === 'racing') {
        const lt = s.time - me.f1.lapStart
        rec.push(lt, me.x, me.y, me.heading)
        view.setGhost(player ? player.at(lt, [2]) : null)
      } else view.setGhost(null)
      if (s.noteEv !== lastNote) { lastNote = s.noteEv; host.announce(s.note) }
      if (s.phase === 'done' && !finished) {
        finished = true
        ev.finish({ position: s.result, time: me.finishTime, bestLap: me.f1.bestLap, cars: s.cars.length })
      }
    }

    function frame(dt: number, r: THREE.WebGLRenderer, ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number) {
      fps.tick(dt)
      view.update(s, dt, cam, host.calm)
      view.render(r)
      if (!host.calm) speedLines(ctx, w, h, (Math.abs(s.cars[0].f1.u) * 3.6 - 190) / 130, s.clock)
      hud.draw(ctx, s, w, h, dpr, { calm: host.calm, lift: host.touchLift * dpr, cam: F1_CAMS[cam], quality: q, fps: fps.fps, voice: host.voiceLine() })
    }

    function soundUpdate(level: number) {
      if (level > 0 && !sound && !soundFailed) { sound = createGameSound('f1'); soundFailed = !sound }
      if (level <= 0) blipPending = false
      if (!sound) return
      sound.level(level)
      if (level <= 0) { blipPending = false; return }
      sound.resume()
      const me = s.cars[0].f1
      sound.engine(me.fuel > 0 || s.phase === 'countdown' ? me.rpm / RPM_MAX : 0, Math.max(0, inp.throttle))
      // nearest other car
      let best = 1e9
      let rpm = 0
      for (let i = 1; i < s.cars.length; i++) {
        const c = s.cars[i]
        const d = Math.hypot(c.x - s.cars[0].x, c.y - s.cars[0].y) / 8
        if (d < best) { best = d; rpm = c.f1.rpm / RPM_MAX }
      }
      sound.traffic(rpm, best < 60 ? 1 - best / 60 : 0)
      sound.wind(Math.abs(me.u) / 90)
      let sl = 0
      for (let w = 0; w < 4; w++) sl = Math.max(sl, me.slide[w])
      sound.squeal(me.surface === 2 ? 0 : sl * Math.min(1, Math.abs(me.u) / 10))
      sound.horn(false)
      // grandstand crowd: a gentle bed all lap, swelling within ~300 m of the start / finish line
      const toLine = Math.abs(relS(s.circuit, me.s)) / U
      sound.crowd(0.35 + 0.65 * Math.max(0, 1 - toLine / 300))
      if (blipPending) { blipPending = false; sound.blip() }
    }

    return {
      step,
      frame,
      resize(w, h) { view.camera.aspect = w / h; view.camera.updateProjectionMatrix() },
      setQuality(name) { q = name; view.setQuality(QUALITY[q]) },
      command(id) {
        const f = s.cars[0].f1
        if (id === 'pit') { if (!f.pitReq && !f.pilot) boxPulse = true; else host.announce('Already boxing this lap.') }
        else if (id === 'pit-cancel') { if (f.pitReq && !f.pilot) boxPulse = true }
        else if (id === 'drs') { drsPulse = 0.25; if (!f.drsAvail) host.announce('DRS is not available here: only in a DRS zone during the race.') }
        else if (id === 'soft' || id === 'medium' || id === 'hard') { f.next = id; host.announce(`Next pit stop: ${COMPOUND[id].label} tyres.`) }
        else if (id === 'camera') cam = (cam + 1) % F1_CAMS.length
        else if (id === 'cockpit') cam = 2
        else if (id === 'chase') cam = 0
      },
      sound: soundUpdate,
      dispose() { stopRadio(); sound?.stop(); view.dispose() },
    }
  }
}

