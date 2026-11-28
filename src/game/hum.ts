// Fly & Drive: a very quiet synthesised engine hum (WebAudio, no files). One voice per player.
// The page only creates it when sound effects are on and Focus mode is off, and silences it on pause / mute.

import type { Kind } from './engine'

export interface Hum {
  /** speed01: 0..1 of the vehicle's normal top speed */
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
        const f = kind === 'plane' ? 62 + 95 * sp + (boosting ? 22 : 0) : 46 + 120 * sp + (boosting ? 18 : 0)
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
