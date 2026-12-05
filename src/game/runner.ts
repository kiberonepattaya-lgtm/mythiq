// Fly & Drive 3D: shared plumbing for both game modes. Owns the WebGL renderer, the HUD canvas, the fixed-step
// loop, resizing, automatic quality, keyboard / touch / gamepad input and pausing. A mode plugs in as a `Mode`.

import * as THREE from 'three'
import { AutoQuality, QUALITY, applyQuality, guessQuality, makeRenderer, type QualityName, type QualityPref } from './gfx'

export interface TouchState {
  left: boolean; right: boolean; up: boolean; down: boolean
  boost: boolean; thrUp: boolean; thrDown: boolean; cycle: boolean; box: boolean; cam: boolean; flaps: boolean
  /** phone tilt, -1 (left) .. 1 (right); 0 when tilt steering is off */
  tilt: number
}
export const makeTouch = (): TouchState => ({ left: false, right: false, up: false, down: false, boost: false, thrUp: false, thrDown: false, cycle: false, box: false, cam: false, flaps: false, tilt: 0 })

/** what the page reads and writes while a game runs */
export interface RunnerHost {
  canvas: HTMLCanvasElement
  hud: HTMLCanvasElement
  wrap: HTMLElement
  keys: Record<string, boolean | undefined>
  /** key codes pressed since the last frame (so a tap shorter than a frame is not lost) */
  taps: Set<string>
  touch: { current: TouchState }
  calm: boolean
  /** touch buttons cover the bottom of the view: lift HUD items above them (CSS px) */
  touchLift: number
  quality: QualityPref
  announce(text: string): void
  /** 0 = silent, else the user's volume */
  soundLevel(): number
  onQuality(name: QualityName): void
  /** the voice status line shown in the HUD ('' = none) */
  voiceLine(): string
  /** the graphics context was lost (true) or came back (false) */
  onContext?(lost: boolean): void
  /** an unexpected error stopped the game loop: show a way out instead of a frozen screen */
  onFatal?(): void
}

export interface Gamepad1 { steer: number; pitch: number; yaw: number; gas: number; brake: number; buttons: boolean[] }

/** a game mode: steps its simulation, draws its scene and HUD */
export interface Mode {
  step(dt: number, input: FrameInput): void
  frame(dt: number, r: THREE.WebGLRenderer, hud: CanvasRenderingContext2D, w: number, h: number, dpr: number): void
  resize(w: number, h: number): void
  setQuality(name: QualityName): void
  command(id: string): void
  sound(level: number): void
  dispose(): void
}

export interface FrameInput {
  keys: Record<string, boolean | undefined>
  touch: TouchState
  pad: Gamepad1 | null
  /** rising edges this step (code -> true) */
  pressed: Set<string>
}

export interface Runner {
  setPaused(p: boolean): void
  command(id: string): void
  setQuality(p: QualityPref): void
  quality(): QualityName
  dispose(): void
}

const STEP = 1 / 60

function readPad(): Gamepad1 | null {
  try {
    const list = navigator.getGamepads?.()
    if (!list) return null
    for (const g of list) {
      if (!g || !g.connected) continue
      const dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88)
      return {
        steer: dz(g.axes[0] ?? 0),
        pitch: dz(g.axes[1] ?? 0),
        yaw: dz(g.axes[2] ?? 0),
        gas: g.buttons[7]?.value ?? 0,
        brake: g.buttons[6]?.value ?? 0,
        buttons: g.buttons.map((b) => b.pressed),
      }
    }
  } catch { /* not allowed in this frame */ }
  return null
}

export function startRunner(host: RunnerHost, makeMode: (q: QualityName, renderer: THREE.WebGLRenderer, touch: boolean) => Mode, logDepth = false): Runner | null {
  const isTouch = host.touchLift > 0
  let q: QualityName
  let renderer: THREE.WebGLRenderer
  try {
    const pc = document.createElement('canvas')
    const probe = (pc.getContext('webgl2') ?? pc.getContext('webgl')) as WebGLRenderingContext | null
    const guess = guessQuality(probe, isTouch)
    try { probe?.getExtension('WEBGL_lose_context')?.loseContext() } catch { /* the probe is only a guess aid */ }
    q = host.quality === 'auto' ? guess : host.quality
    renderer = makeRenderer(host.canvas, q === 'high', logDepth)
  } catch {
    return null
  }
  const auto = new AutoQuality(host.quality === 'auto')
  const hudCtx = host.hud.getContext('2d')
  if (!hudCtx) { renderer.dispose(); return null }
  let mode: Mode
  try {
    mode = makeMode(q, renderer, isTouch)
    applyQuality(renderer, QUALITY[q], null)
  } catch (err) {
    console.error('Fly & Drive: could not build the scene', err)
    try { renderer.dispose() } catch { /* already gone */ }
    return null
  }
  host.onQuality(q)

  let W = 2
  let H = 2
  let dpr = 1
  const resize = () => {
    const r = host.wrap.getBoundingClientRect()
    const w = Math.max(2, Math.round(r.width))
    const h = Math.max(2, Math.round(r.height))
    renderer.setSize(w, h, false)
    dpr = Math.min(2, window.devicePixelRatio || 1)
    W = Math.round(w * dpr)
    H = Math.round(h * dpr)
    if (host.hud.width !== W) host.hud.width = W
    if (host.hud.height !== H) host.hud.height = H
    mode.resize(w, h)
  }
  resize()
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
  ro?.observe(host.wrap)
  window.addEventListener('resize', resize)

  let paused = false
  let raf = 0
  let last = 0
  let acc = 0
  let frameN = 0
  const prevKeys: Record<string, boolean> = Object.create(null)
  const pressed = new Set<string>()
  const prevTouch = { box: false, cam: false, cycle: false, flaps: false }
  let prevPadButtons: boolean[] = []
  const input: FrameInput = { keys: host.keys, touch: host.touch.current, pad: null, pressed }

  const collectEdges = () => {
    pressed.clear()
    for (const k of host.taps) pressed.add(k)
    host.taps.clear()
    for (const k in host.keys) {
      const on = !!host.keys[k]
      if (on && !prevKeys[k]) pressed.add(k)
      prevKeys[k] = on
    }
    const t = host.touch.current
    if (t.box && !prevTouch.box) pressed.add('KeyB')
    if (t.cam && !prevTouch.cam) pressed.add('KeyC')
    if (t.cycle && !prevTouch.cycle) pressed.add('KeyT')
    if (t.flaps && !prevTouch.flaps) pressed.add('KeyX')
    prevTouch.box = t.box; prevTouch.cam = t.cam; prevTouch.cycle = t.cycle; prevTouch.flaps = t.flaps
    const pad = input.pad
    if (pad) {
      const map: Record<number, string> = { 1: 'KeyB', 2: 'KeyT', 3: 'KeyC', 4: 'KeyG', 5: 'KeyX' }
      for (const [b, code] of Object.entries(map)) if (pad.buttons[+b] && !prevPadButtons[+b]) pressed.add(code)
      prevPadButtons = pad.buttons
    }
  }

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    if (paused) { last = 0; return }
    if (last && now - last < 14) return
    const dt = last ? Math.min(0.1, (now - last) / 1000) : STEP
    last = now
    try {
      input.pad = readPad()
      input.touch = host.touch.current
      acc += dt
      let n = 0
      while (acc >= STEP - 1e-4 && n < 6) {
        collectEdges()
        mode.step(STEP, input)
        acc -= STEP
        n++
      }
      if (n === 6) acc = 0
      frameN++
      if (frameN % 4 === 0) mode.sound(host.soundLevel())
      hudCtx.setTransform(1, 0, 0, 1, 0, 0)
      hudCtx.clearRect(0, 0, W, H)
      mode.frame(dt, renderer, hudCtx, W, H, dpr)
      const next = auto.tick(now, q)
      if (next) setQ(next, true)
    } catch (err) {
      console.error('Fly & Drive: the game loop stopped', err)
      cancelAnimationFrame(raf)
      try { mode.sound(0) } catch { /* ignore */ }
      host.onFatal?.()
    }
  }
  raf = requestAnimationFrame(frame)

  const setQ = (name: QualityName, fromAuto: boolean) => {
    q = name
    applyQuality(renderer, QUALITY[q], null)
    mode.setQuality(q)
    resize()
    host.onQuality(q)
    if (fromAuto) host.announce(`Graphics quality lowered to ${q} for a smoother frame rate.`)
  }

  const onLost = (e: Event) => {
    e.preventDefault()
    host.announce('The 3D view was lost (graphics driver reset). Trying to bring it back.')
    host.onContext?.(true)
  }
  const onRestored = () => { host.announce('The 3D view is back.'); host.onContext?.(false) }
  host.canvas.addEventListener('webglcontextlost', onLost)
  host.canvas.addEventListener('webglcontextrestored', onRestored)

  return {
    setPaused(p) { paused = p; if (!p) { last = 0; auto.reset(performance.now()) } },
    command(id) { mode.command(id) },
    setQuality(p) {
      auto.enabled = p === 'auto'
      auto.reset(performance.now())
      if (p !== 'auto') setQ(p, false)
    },
    quality: () => q,
    dispose() {
      cancelAnimationFrame(raf)
      ro?.disconnect()
      window.removeEventListener('resize', resize)
      host.canvas.removeEventListener('webglcontextlost', onLost)
      host.canvas.removeEventListener('webglcontextrestored', onRestored)
      mode.sound(0)
      mode.dispose()
      renderer.dispose()
    },
  }
}

/** smooth a digital key toward a target (keyboard pedals): up at `rise` per second, down at `fall` */
export function ramp(cur: number, target: number, rise: number, fall: number, dt: number): number {
  if (target > cur) return Math.min(target, cur + rise * dt)
  return Math.max(target, cur - fall * dt)
}

/** FPS shown in the HUD */
export class FpsMeter {
  fps = 60
  private t = 0
  private n = 0
  tick(dt: number) {
    this.t += dt
    this.n++
    if (this.t >= 0.5) { this.fps = this.n / this.t; this.t = 0; this.n = 0 }
  }
}
