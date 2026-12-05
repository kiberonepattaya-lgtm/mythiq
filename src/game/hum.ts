// Fly & Drive 3D: synthesised game sound (WebAudio, no files). The page only plays it when sound effects are on
// and Focus mode is off, and silences it on pause / mute.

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
  /** F1 only: the grandstand crowd, a quiet filtered-noise bed (0..1, swells near the start / finish straight) */
  crowd(v: number): void
  /** a short two-tone radio squelch before a team call */
  blip(): void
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

    // crowd (F1): band-passed noise with a slow swell, like a distant grandstand
    const cN = kind === 'f1' ? noise() : null
    const cBp = ctx.createBiquadFilter(); cBp.type = 'bandpass'; cBp.frequency.value = 620; cBp.Q.value = 0.45
    const cLp = ctx.createBiquadFilter(); cLp.type = 'lowpass'; cLp.frequency.value = 1500
    const cSwell = ctx.createGain(); cSwell.gain.value = 0.7
    const cLfo = ctx.createOscillator(); cLfo.frequency.value = 0.13
    const cLfoG = ctx.createGain(); cLfoG.gain.value = 0.3
    const cG = ctx.createGain(); cG.gain.value = 0
    if (cN) {
      cN.connect(cBp); cBp.connect(cLp); cLp.connect(cSwell); cSwell.connect(cG); cG.connect(master)
      cLfo.connect(cLfoG); cLfoG.connect(cSwell.gain); cLfo.start()
    }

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
      crowd(v) { if (cN) set(cG.gain, Math.max(0, Math.min(1, v)) * 0.11, 0.6) },
      blip() {
        if (closed) return
        const t0 = ctx.currentTime
        const o = ctx.createOscillator(); o.type = 'sine'
        const g = ctx.createGain(); g.gain.value = 0
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 1.2
        o.connect(bp); bp.connect(g); g.connect(master)
        o.frequency.setValueAtTime(1500, t0); o.frequency.setValueAtTime(1900, t0 + 0.07)
        g.gain.setValueAtTime(0.0001, t0)
        g.gain.linearRampToValueAtTime(0.5, t0 + 0.01)
        g.gain.setValueAtTime(0.5, t0 + 0.12)
        g.gain.linearRampToValueAtTime(0.0001, t0 + 0.15)
        o.start(t0); o.stop(t0 + 0.18)
      },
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

/* ------------------------------------ one-shot sounds ------------------------------------ */

/**
 * A short synthesised victory jingle (about 1.5 s: a rising arpeggio, then a bright chord). `level` is the user's sound
 * level, 0 plays nothing. Uses its own audio context, closed afterwards. Returns whether anything was started.
 */
export function playJingle(level: number): boolean {
  if (!(level > 0)) return false
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return false
    const ctx = new Ctor()
    void ctx.resume().catch(() => {})
    const out = ctx.createGain()
    out.gain.value = Math.max(0, Math.min(1, level)) * 0.14
    out.connect(ctx.destination)
    const t0 = ctx.currentTime + 0.05
    const note = (freq: number, at: number, len: number, type: OscillatorType, vol: number) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t0 + at)
      g.gain.linearRampToValueAtTime(vol, t0 + at + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len)
      o.connect(g); g.connect(out)
      o.start(t0 + at); o.stop(t0 + at + len + 0.05)
    }
    // C5 E5 G5 C6, then a C major chord that rings out
    ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { note(f, i * 0.12, 0.28, 'triangle', 0.8); note(f * 2, i * 0.12, 0.2, 'sine', 0.18) })
    ;[523.25, 659.25, 783.99, 1046.5].forEach((f) => { note(f, 0.5, 1.0, 'triangle', 0.5); note(f / 2, 0.5, 1.0, 'sine', 0.25) })
    window.setTimeout(() => { void ctx.close().catch(() => {}) }, 2200)
    return true
  } catch {
    return false
  }
}

let radioTalking = false
/** The team radio "Box, box" (speech synthesis, quiet and brief). Does nothing when speech is unavailable or `level` is 0. */
export function radioCall(level: number): void {
  if (!(level > 0)) return
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return
    const u = new SpeechSynthesisUtterance('Box, box')
    u.volume = Math.max(0.1, Math.min(0.5, level * 0.5))
    u.rate = 1.15
    u.pitch = 0.75
    u.lang = 'en-GB'
    u.onend = () => { radioTalking = false }
    u.onerror = () => { radioTalking = false }
    radioTalking = true
    window.speechSynthesis.speak(u)
  } catch { radioTalking = false }
}
/** stop a call that is still being spoken (leaving the game, pausing) */
export function stopRadio(): void {
  if (!radioTalking) return
  radioTalking = false
  try { window.speechSynthesis.cancel() } catch { /* ignore */ }
}
