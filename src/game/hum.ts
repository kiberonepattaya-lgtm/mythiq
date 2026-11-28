// Fly & Drive: a very quiet synthesised engine hum (WebAudio, no files). One voice per player.
// The page only creates it when sound effects are on and Focus mode is off, and silences it on pause / mute.

import type { Kind } from './engine'

export interface Hum {
  /** speed01: 0..1 of the normal top speed (plane: engine power, F1: revs) */
  update(i: number, kind: Kind, speed01: number, boosting: boolean): void
  /** 0 = silent, 1 = the user's full volume setting */
  level(v: number): void
  resume(): void
  stop(): void
}

interface Voice { saw: OscillatorNode; sub: OscillatorNode; filter: BiquadFilterNode }

export function createHum(players: number): Hum | null {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    const ctx = new Ctor()
    const master = ctx.createGain()
    master.gain.value = 0
    master.connect(ctx.destination)
    const voices: Voice[] = []
    for (let i = 0; i < players; i++) {
      const saw = ctx.createOscillator()
      saw.type = 'sawtooth'
      const sub = ctx.createOscillator()
      sub.type = 'square'
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 500
      const g = ctx.createGain()
      g.gain.value = 0.5
      const sg = ctx.createGain()
      sg.gain.value = 0.35
      saw.connect(filter)
      sub.connect(sg)
      sg.connect(filter)
      filter.connect(g)
      let out: AudioNode = g
      if (players > 1 && typeof ctx.createStereoPanner === 'function') {
        const pan = ctx.createStereoPanner()
        pan.pan.value = i === 0 ? -0.6 : 0.6
        g.connect(pan)
        out = pan
      }
      out.connect(master)
      saw.frequency.value = 60
      sub.frequency.value = 30
      saw.start()
      sub.start()
      voices.push({ saw, sub, filter })
    }
    let closed = false
    return {
      update(i, kind, s, boosting) {
        const v = voices[i]
        if (!v || closed) return
        const t = ctx.currentTime
        const sp = Math.max(0, Math.min(1.5, s))
        const f = kind === 'plane' ? 48 + 110 * sp : kind === 'f1' ? 70 + 230 * sp + (boosting ? 12 : 0) : 46 + 120 * sp + (boosting ? 18 : 0)
        v.saw.frequency.setTargetAtTime(f, t, 0.12)
        v.sub.frequency.setTargetAtTime(f * 0.5, t, 0.12)
        v.filter.frequency.setTargetAtTime(420 + 650 * sp, t, 0.12)
      },
      level(v) {
        if (closed) return
        master.gain.setTargetAtTime(Math.max(0, Math.min(1, v)) * 0.07, ctx.currentTime, 0.1)
      },
      resume() {
        if (!closed && ctx.state === 'suspended') void ctx.resume().catch(() => {})
      },
      stop() {
        if (closed) return
        closed = true
        try { master.gain.setTargetAtTime(0, ctx.currentTime, 0.03) } catch { /* ignore */ }
        window.setTimeout(() => {
          for (const v of voices) { try { v.saw.stop(); v.sub.stop() } catch { /* ignore */ } }
          void ctx.close().catch(() => {})
        }, 160)
      },
    }
  } catch {
    return null
  }
}

/* ------------------------------------ 3D game sound ------------------------------------ */

/**
 * The 3D game's synthesised soundscape: the player's engine (pitch from revs, timbre from load), a second engine for
 * nearby traffic (F1), wind rush, tyre squeal and the stall-warning horn. All values are 0..1.
 */
export interface GameSound {
  engine(rpm01: number, load: number): void
  traffic(rpm01: number, vol: number): void
  wind(v: number): void
  squeal(a: number): void
  horn(on: boolean): void
  level(v: number): void
  resume(): void
  stop(): void
}

export function createGameSound(kind: 'f1' | 'plane'): GameSound | null {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    const ctx = new Ctor()
    const master = ctx.createGain()
    master.gain.value = 0
    master.connect(ctx.destination)
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const nd = noiseBuf.getChannelData(0)
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(); return s }
    const shaper = ctx.createWaveShaper()
    const curve = new Float32Array(256)
    for (let i = 0; i < 256; i++) { const x = (i / 255) * 2 - 1; curve[i] = Math.tanh(x * 2.2) }
    shaper.curve = curve

    // engine: saw + sub square through a soft clipper and a low-pass that opens with load
    const eSaw = ctx.createOscillator(); eSaw.type = 'sawtooth'
    const eSub = ctx.createOscillator(); eSub.type = 'square'
    const eSubG = ctx.createGain(); eSubG.gain.value = kind === 'plane' ? 0.6 : 0.35
    const eLp = ctx.createBiquadFilter(); eLp.type = 'lowpass'; eLp.Q.value = kind === 'f1' ? 3 : 1
    const eG = ctx.createGain(); eG.gain.value = 0
    eSaw.connect(shaper); eSub.connect(eSubG); eSubG.connect(shaper); shaper.connect(eLp); eLp.connect(eG); eG.connect(master)
    eSaw.start(); eSub.start()
    // propeller wash / exhaust noise
    const pN = noise()
    const pBp = ctx.createBiquadFilter(); pBp.type = 'bandpass'; pBp.Q.value = 0.8
    const pG = ctx.createGain(); pG.gain.value = 0
    pN.connect(pBp); pBp.connect(pG); pG.connect(master)

    // traffic engine (F1)
    const tSaw = ctx.createOscillator(); tSaw.type = 'sawtooth'
    const tLp = ctx.createBiquadFilter(); tLp.type = 'lowpass'; tLp.frequency.value = 900
    const tG = ctx.createGain(); tG.gain.value = 0
    tSaw.connect(tLp); tLp.connect(tG); tG.connect(master); tSaw.start()

    // wind
    const wN = noise()
    const wBp = ctx.createBiquadFilter(); wBp.type = 'bandpass'; wBp.Q.value = 0.6
    const wG = ctx.createGain(); wG.gain.value = 0
    wN.connect(wBp); wBp.connect(wG); wG.connect(master)

    // tyre squeal: narrow noise band + a wavering tone
    const sN = noise()
    const sBp = ctx.createBiquadFilter(); sBp.type = 'bandpass'; sBp.frequency.value = 1500; sBp.Q.value = 7
    const sOsc = ctx.createOscillator(); sOsc.type = 'triangle'; sOsc.frequency.value = 1150
    const sLfo = ctx.createOscillator(); sLfo.frequency.value = 9
    const sLfoG = ctx.createGain(); sLfoG.gain.value = 40
    sLfo.connect(sLfoG); sLfoG.connect(sOsc.frequency)
    const sOscG = ctx.createGain(); sOscG.gain.value = 0.25
    const sG = ctx.createGain(); sG.gain.value = 0
    sN.connect(sBp); sBp.connect(sG); sOsc.connect(sOscG); sOscG.connect(sG); sG.connect(master)
    sOsc.start(); sLfo.start()

    // stall horn
    const hOsc = ctx.createOscillator(); hOsc.type = 'square'; hOsc.frequency.value = 1650
    const hLp = ctx.createBiquadFilter(); hLp.type = 'lowpass'; hLp.frequency.value = 2600
    const hG = ctx.createGain(); hG.gain.value = 0
    hOsc.connect(hLp); hLp.connect(hG); hG.connect(master); hOsc.start()

    let closed = false
    const set = (p: AudioParam, v: number, tc = 0.08) => { if (!closed) p.setTargetAtTime(v, ctx.currentTime, tc) }
    return {
      engine(rpm, load) {
        const r = Math.max(0, Math.min(1.05, rpm))
        if (kind === 'f1') {
          const f = 70 + 560 * r
          set(eSaw.frequency, f, 0.03); set(eSub.frequency, f / 2, 0.03)
          set(eLp.frequency, 500 + 2600 * r * (0.4 + 0.6 * load))
          set(eG.gain, r < 0.02 ? 0 : 0.16 + 0.22 * load)
          set(pBp.frequency, 900 + 2400 * r); set(pG.gain, 0.03 * load)
        } else {
          const f = 18 + 78 * r
          set(eSaw.frequency, f, 0.06); set(eSub.frequency, f / 2, 0.06)
          set(eLp.frequency, 220 + 900 * r * (0.5 + 0.5 * load))
          set(eG.gain, r < 0.02 ? 0 : 0.2 + 0.25 * load)
          set(pBp.frequency, 120 + 500 * r); set(pG.gain, r < 0.02 ? 0 : 0.08 + 0.12 * load)
        }
      },
      traffic(rpm, vol) {
        set(tSaw.frequency, 70 + 560 * Math.max(0, Math.min(1, rpm)), 0.05)
        set(tG.gain, Math.max(0, Math.min(1, vol)) * 0.12)
      },
      wind(v) {
        const x = Math.max(0, Math.min(1.4, v))
        set(wBp.frequency, 250 + 1400 * x); set(wG.gain, 0.35 * x * x)
      },
      squeal(a) { set(sG.gain, Math.max(0, Math.min(1, a)) * 0.22, 0.05) },
      horn(on) { set(hG.gain, on ? 0.07 : 0, 0.02) },
      level(v) { if (!closed) master.gain.setTargetAtTime(Math.max(0, Math.min(1, v)) * 0.16, ctx.currentTime, 0.1) },
      resume() { if (!closed && ctx.state === 'suspended') void ctx.resume().catch(() => {}) },
      stop() {
        if (closed) return
        closed = true
        try { master.gain.setTargetAtTime(0, ctx.currentTime, 0.03) } catch { /* ignore */ }
        window.setTimeout(() => { void ctx.close().catch(() => {}) }, 160)
      },
    }
  } catch {
    return null
  }
}
