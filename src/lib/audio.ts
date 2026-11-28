// Procedural sound for MYTHIQ — every effect and every music track is synthesised in the browser with the
// Web Audio API, so there are no audio files to ship. Browsers only allow sound after a user gesture, so
// the engine unlocks itself on the first click/tap/keypress.
//
// Layout of this file:
//   1. engine (context, buses, reverb/echo, limiter, analyser)   4. sound effects
//   2. low-level primitives + instruments                         5. playlists (3+ tracks for each of the 7 themes)
//   3. ambience helpers (thunder, whales, birds, ...)             6. scheduler (crossfades) + public API
//
// Safety rules baked in: the AudioContext is only created after a real user gesture; everything goes through a
// compressor and a brick-wall limiter; focus mode / sfx off / music off silence the matching buses; shutdown()
// stops everything when the app unmounts.

export type Sfx = 'click' | 'correct' | 'wrong' | 'win' | 'open' | 'buy' | 'achieve' | 'toggle' | 'pop' | 'poof' | 'coin' | 'hover' | 'swoosh' | 'sparkle'
export type MusicTheme = 'default' | 'halloween' | 'christmas' | 'space' | 'ocean' | 'arcade' | 'forest'
export type MusicStyle = 'calm' | 'normal' | 'energetic'

interface Settings {
  sfx: boolean
  music: boolean
  /** master volume 0..1 */
  volume: number
  /** music-only and effects-only volumes 0..1 (multiplied with the master volume) */
  musicVolume: number
  sfxVolume: number
  /** very quiet tick when the pointer moves over a button (off by default) */
  hover: boolean
  /** suspend the audio engine while the tab is hidden */
  pauseHidden: boolean
  style: MusicStyle
  theme: MusicTheme
}
export interface NowPlaying { theme: MusicTheme; index: number; count: number; title: string; next: string }

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12)
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]
/** deterministic pseudo-random 0..1 (so generative parts repeat the same way every time) */
const hh = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const lvl = (v: number, fallback = 0.5) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback)

const LOOKAHEAD = 1.4
const MUSIC_GAIN = 1.5
const SFX_GAIN = 1.4
/** crossfade between two tracks of a playlist, and between scenes / manual skips (seconds) */
const XFADE = 2.6
const SCENE_FADE = 1.8

let ctx: AudioContext | null = null
let master: GainNode | null = null
let musicBus: GainNode | null = null
let sfxBus: GainNode | null = null
let echoSend: GainNode | null = null
let verbSend: GainNode | null = null
let analyser: AnalyserNode | null = null
let noiseBuf: AudioBuffer | null = null
let brownBuf: AudioBuffer | null = null
let waves: { flute: PeriodicWave; organ: PeriodicWave } | null = null
const freqBuf = new Uint8Array(64)
let settings: Settings = { sfx: true, music: false, volume: 0.5, musicVolume: 0.8, sfxVolume: 0.8, hover: false, pauseHidden: true, style: 'normal', theme: 'default' }
let unlockHooked = false
/** true once the user has interacted with the page (browsers refuse to start audio before that) */
let unlocked = false
/** the context was suspended because the tab went hidden */
let hiddenPaused = false
let strict = false // test hook: let errors from a bar escape instead of swallowing them

/** where the instruments currently write: sfx bus while an effect is built, else the active music session */
let target: GainNode | null = null
let sess: GainNode | null = null
const dst = (): GainNode | null => target ?? sess ?? musicBus

/** soft, dark reverb tail: noise with a 12 ms pre-delay whose high end rolls off as it decays */
function makeReverb(c: AudioContext, secs: number): AudioBuffer {
  const len = Math.floor(c.sampleRate * secs)
  const pre = Math.floor(c.sampleRate * 0.012)
  const buf = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let lp = 0
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / (len - pre)
      lp += (0.6 - 0.5 * t) * ((Math.random() * 2 - 1) - lp)
      d[i] = lp * Math.pow(1 - t, 2.6) * Math.min(1, (i - pre) / 90)
    }
  }
  return buf
}

function ensure(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!unlocked) {
    // autoplay policy: never create the context before the user has touched the page
    const ua = (typeof navigator !== 'undefined' ? (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation : undefined)
    if (ua?.hasBeenActive) unlocked = true
    else return null
  }
  if (!ctx) {
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      const c = new Ctor()
      // gentle glue compressor, then a brick-wall limiter so nothing can clip
      const comp = c.createDynamicsCompressor()
      comp.threshold.value = -18
      comp.knee.value = 24
      comp.ratio.value = 4
      comp.attack.value = 0.01
      comp.release.value = 0.25
      const limiter = c.createDynamicsCompressor()
      limiter.threshold.value = -4
      limiter.knee.value = 0
      limiter.ratio.value = 20
      limiter.attack.value = 0.002
      limiter.release.value = 0.12
      analyser = c.createAnalyser()
      analyser.fftSize = 128
      analyser.smoothingTimeConstant = 0.8
      master = c.createGain()
      musicBus = c.createGain()
      sfxBus = c.createGain()
      master.gain.value = 0 // applyVolume() below sets the real level; never start at full scale
      musicBus.gain.value = 0
      sfxBus.gain.value = 0
      // music is rolled off above ~7 kHz so synthesised partials never sound brittle
      const musicTone = c.createBiquadFilter()
      musicTone.type = 'lowpass'
      musicTone.frequency.value = 7200
      musicTone.Q.value = 0.5
      // shared echo + reverb for atmosphere (the wet levels are set per track)
      const delay = c.createDelay(2)
      delay.delayTime.value = 0.42
      const fb = c.createGain()
      fb.gain.value = 0.34
      const echoLp = c.createBiquadFilter() // every repeat gets darker
      echoLp.type = 'lowpass'
      echoLp.frequency.value = 2300
      echoSend = c.createGain()
      echoSend.gain.value = 0.15
      verbSend = c.createGain()
      verbSend.gain.value = 0.25
      const sfxVerb = c.createGain()
      sfxVerb.gain.value = 0.14
      const conv = c.createConvolver()
      conv.buffer = makeReverb(c, 2.4)
      const verbLp = c.createBiquadFilter()
      verbLp.type = 'lowpass'
      verbLp.frequency.value = 4600
      const verbOut = c.createGain()
      verbOut.gain.value = 0.9
      musicBus.connect(musicTone)
      musicTone.connect(master)
      musicTone.connect(echoSend)
      musicTone.connect(verbSend)
      echoSend.connect(delay)
      delay.connect(echoLp)
      echoLp.connect(fb)
      fb.connect(delay)
      echoLp.connect(master)
      verbSend.connect(conv)
      sfxBus.connect(master)
      sfxBus.connect(sfxVerb)
      sfxVerb.connect(conv)
      conv.connect(verbLp)
      verbLp.connect(verbOut)
      verbOut.connect(master)
      master.connect(comp)
      comp.connect(limiter)
      limiter.connect(analyser)
      analyser.connect(c.destination)
      // white + brown noise sources (looped, 2 s)
      const n = c.sampleRate * 2
      noiseBuf = c.createBuffer(1, n, c.sampleRate)
      brownBuf = c.createBuffer(1, n, c.sampleRate)
      const w = noiseBuf.getChannelData(0)
      const br = brownBuf.getChannelData(0)
      let last = 0
      for (let i = 0; i < n; i++) {
        const r = Math.random() * 2 - 1
        w[i] = r
        last = (last + 0.02 * r) / 1.02
        br[i] = last * 3.5
      }
      const drift = br[n - 1] - br[0] // make the loop seam continuous
      for (let i = 0; i < n; i++) br[i] -= (drift * i) / n
      // additive timbres as single oscillators
      const mk = (imag: number[]) => c.createPeriodicWave(new Float32Array(imag.length), new Float32Array(imag))
      waves = {
        flute: mk([0, 1, 0.22, 0.08, 0.03]),
        organ: mk([0, 1, 0.62, 0.4, 0.26, 0.14, 0.09, 0.05]),
      }
      ctx = c
      master.gain.value = lvl(settings.volume) ** 1.2 * 2
      musicBus.gain.value = MUSIC_GAIN * lvl(settings.musicVolume, 0.8) ** 1.2
      sfxBus.gain.value = SFX_GAIN * lvl(settings.sfxVolume, 0.8) ** 1.2
    } catch {
      ctx = null
      return null
    }
  }
  if (ctx && ctx.state === 'suspended' && !hiddenPaused) void ctx.resume().catch(() => {})
  return ctx
}

function applyVolume() {
  if (!ctx) return
  const now = ctx.currentTime
  master?.gain.setTargetAtTime(lvl(settings.volume) ** 1.2 * 2, now, 0.05)
  musicBus?.gain.setTargetAtTime(MUSIC_GAIN * lvl(settings.musicVolume, 0.8) ** 1.2, now, 0.08)
  sfxBus?.gain.setTargetAtTime(SFX_GAIN * lvl(settings.sfxVolume, 0.8) ** 1.2, now, 0.05)
}

/** how much the drum kit is played: set by the Music style option (calm = softer and sparser) */
let drumGain = 1
let drumSkip = 0

/* ------------------------------ low-level primitives ------------------------------ */

/** attack / hold / release amplitude envelope; returns the end time */
function adsr(p: AudioParam, t: number, peak: number, att: number, hold: number, rel: number): number {
  const pk = Math.max(peak, 0.0002)
  p.setValueAtTime(0.0001, t)
  p.exponentialRampToValueAtTime(pk, t + att)
  if (hold > 0.001) p.setValueAtTime(pk, t + att + hold)
  p.exponentialRampToValueAtTime(0.0001, t + att + Math.max(hold, 0) + rel)
  return t + att + Math.max(hold, 0) + rel
}

/** slow LFO whose output (in cents) can be connected to oscillator.detune */
function vibrato(c: AudioContext, t: number, end: number, depth: number, hz: number, delay: number): GainNode {
  const lfo = c.createOscillator()
  lfo.frequency.value = hz
  const g = c.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(depth, t + delay)
  lfo.connect(g)
  lfo.start(t)
  lfo.stop(end + 0.05)
  return g
}

interface VoiceOpts { type?: OscillatorType; peak?: number; attack?: number; glideTo?: number; lp?: number; detune?: number }

/** a single enveloped oscillator (exponential attack + decay) */
function voice(freq: number, t: number, dur: number, o: VoiceOpts = {}) {
  const c = ctx
  const bus = dst()
  if (!c || !bus) return
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(freq, t)
  if (o.glideTo) osc.frequency.exponentialRampToValueAtTime(o.glideTo, t + dur)
  if (o.detune) osc.detune.value = o.detune
  const peak = o.peak ?? 0.2
  const attack = Math.min(o.attack ?? 0.01, dur * 0.8)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  let out: AudioNode = osc
  if (o.lp) {
    const f = c.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = o.lp
    osc.connect(f)
    out = f
  }
  out.connect(g)
  g.connect(bus)
  osc.start(t)
  osc.stop(t + dur + 0.05)
}

interface NoiseOpts { f1?: number; att?: number; q?: number; brown?: boolean }

function noise(t: number, dur: number, peak: number, type: BiquadFilterType, freq: number, o: NoiseOpts = {}) {
  const c = ctx
  const bus = dst()
  const buf = o.brown ? brownBuf : noiseBuf
  if (!c || !bus || !buf) return
  const src = c.createBufferSource()
  src.buffer = buf
  src.loop = true
  const f = c.createBiquadFilter()
  f.type = type
  f.frequency.setValueAtTime(freq, t)
  if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur)
  if (o.q) f.Q.value = o.q
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + Math.min(o.att ?? 0.002, dur * 0.8))
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f)
  f.connect(g)
  g.connect(bus)
  src.start(t, Math.random() * 1.5)
  src.stop(t + dur + 0.05)
}

interface GlideOpts { type?: OscillatorType; peak?: number; att?: number; rel?: number; lp?: number; vib?: number; vibHz?: number }

/** one oscillator following a pitch path [[seconds, Hz], ...] with a smooth envelope (whales, howls, birds ...) */
function glide(t: number, pts: ReadonlyArray<readonly [number, number]>, o: GlideOpts = {}) {
  const c = ctx
  const bus = dst()
  if (!c || !bus || pts.length < 2) return
  const total = pts[pts.length - 1][0]
  const att = Math.min(o.att ?? 0.05, total * 0.5)
  const rel = Math.min(o.rel ?? 0.1, total * 0.5)
  const g = c.createGain()
  const end = adsr(g.gain, t, o.peak ?? 0.2, att, total - att - rel, rel)
  const os = c.createOscillator()
  os.type = o.type ?? 'sine'
  os.frequency.setValueAtTime(pts[0][1], t)
  for (let i = 1; i < pts.length; i++) os.frequency.linearRampToValueAtTime(pts[i][1], t + pts[i][0])
  if (o.vib) vibrato(c, t, end, o.vib, o.vibHz ?? 5, total * 0.4).connect(os.detune)
  let out: AudioNode = os
  if (o.lp) {
    const f = c.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = o.lp
    os.connect(f)
    out = f
  }
  out.connect(g)
  g.connect(bus)
  os.start(t)
  os.stop(end + 0.05)
}

/* ---------------------------------- instruments ---------------------------------- */
// All pitched instruments take a MIDI note number (60 = middle C).

type Parts = ReadonlyArray<readonly [number, number, number]> // [frequency ratio, amplitude, decay multiplier]

/** additive synthesis: one decaying sine per partial */
function partials(n: number, t: number, ring: number, vel: number, parts: Parts, o: { att?: number; type?: OscillatorType; lp?: number } = {}) {
  const c = ctx
  const bus = dst()
  if (!c || !bus) return
  const f = midi(n)
  const att = o.att ?? 0.004
  let sink: AudioNode = bus
  if (o.lp) {
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = o.lp
    lp.connect(bus)
    sink = lp
  }
  for (const [r, a, dm] of parts) {
    if (f * r > 9500) continue
    const e = t + Math.max(att + 0.03, ring * dm)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(Math.max(a * vel, 0.0002), t + att)
    g.gain.exponentialRampToValueAtTime(0.0001, e)
    g.connect(sink)
    const os = c.createOscillator()
    os.type = o.type ?? 'sine'
    os.frequency.setValueAtTime(f * r, t)
    os.connect(g)
    os.start(t)
    os.stop(e + 0.05)
  }
}

const PIANO: Parts = [[1, 0.4, 1], [2, 0.18, 0.62], [3, 0.09, 0.42], [4.01, 0.045, 0.3]]

/** acoustic-piano-like: decaying partials + slightly detuned fundamental + a soft felt hammer thump */
function piano(n: number, t: number, dur: number, vel = 1) {
  const ring = Math.min(3.2, dur * 1.1 + (n > 72 ? 0.6 : 0.95))
  partials(n, t, ring, vel, n > 76 ? PIANO.slice(0, 2) : PIANO, { lp: 3600 })
  partials(n + 0.05, t, ring * 0.9, vel, [[1, 0.2, 1]], { type: 'triangle', lp: 3000 })
  noise(t, 0.03, 0.025 * vel, 'bandpass', Math.min(midi(n) * 2, 2600), { q: 0.8 })
}

const EPIANO: Parts = [[1, 0.36, 1], [2, 0.13, 0.55], [3, 0.05, 0.3], [6.03, 0.025, 0.09]]

/** mellow electric-piano keys: round sine body with a short, soft "tine" on the attack */
function epiano(n: number, t: number, dur: number, vel = 1) {
  const ring = Math.min(3, dur * 1.1 + 0.8)
  partials(n, t, ring, vel, n > 80 ? EPIANO.slice(0, 2) : EPIANO, { att: 0.006, lp: 3000 })
  partials(n + 0.08, t, ring * 0.8, vel, [[1, 0.14, 1]], { type: 'triangle', att: 0.006, lp: 2200 })
}

type PluckKind = 'guitar' | 'harp' | 'harpsi' | 'bass'
const PLUCKS: Record<PluckKind, { w: OscillatorType; f0: number; f1: number; ring: number; det: number; amp: number; pick: boolean }> = {
  // triangle waves + a lowpass that closes fast give a round nylon / harp / soft-bass tone instead of a buzzy saw
  guitar: { w: 'triangle', f0: 6, f1: 2, ring: 1.9, det: 4, amp: 0.28, pick: true },
  harp: { w: 'triangle', f0: 5, f1: 2, ring: 2.3, det: 3, amp: 0.36, pick: false },
  harpsi: { w: 'sawtooth', f0: 7, f1: 2.6, ring: 1, det: 7, amp: 0.1, pick: true },
  bass: { w: 'triangle', f0: 6, f1: 2.2, ring: 0.8, det: 0, amp: 0.42, pick: false },
}

/** plucked string (guitar / harp / harpsichord / pluck bass): bright attack, lowpass closing quickly */
function pluck(n: number, t: number, dur: number, vel = 1, kind: PluckKind = 'guitar') {
  const c = ctx
  const bus = dst()
  if (!c || !bus) return
  const k = PLUCKS[kind]
  const f = midi(n)
  const ring = Math.max(0.35, Math.min(k.ring, dur * 1.3 + 0.35))
  const flt = c.createBiquadFilter()
  flt.type = 'lowpass'
  flt.frequency.setValueAtTime(Math.min(f * k.f0, 11000), t)
  flt.frequency.exponentialRampToValueAtTime(Math.min(f * k.f1, 6000), t + Math.min(0.3, ring * 0.5))
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(Math.max(k.amp * vel, 0.0002), t + 0.004)
  g.gain.exponentialRampToValueAtTime(0.0001, t + ring)
  flt.connect(g)
  g.connect(bus)
  const o1 = c.createOscillator()
  o1.type = k.w
  o1.frequency.setValueAtTime(f, t)
  o1.connect(flt)
  o1.start(t)
  o1.stop(t + ring + 0.05)
  if (k.det) {
    const o2 = c.createOscillator()
    o2.type = k.w
    o2.frequency.setValueAtTime(f, t)
    o2.detune.value = k.det
    o2.connect(flt)
    o2.start(t)
    o2.stop(t + ring + 0.05)
  }
  if (k.pick) noise(t, 0.025, 0.03 * vel, 'bandpass', Math.min(f * 4, 3600), { q: 0.7 })
}

/** a strummed chord: notes slightly staggered */
function strum(notes: readonly number[], t: number, vel: number, kind: PluckKind = 'guitar', gap = 0.016) {
  notes.forEach((n, i) => pluck(n, t + i * gap, 0.5, vel * (1 - i * 0.05), kind))
}

type BellKind = 'church' | 'celesta' | 'glass' | 'musicbox' | 'kalimba' | 'marimba' | 'chime' | 'mallet'
const BELLS: Record<BellKind, { ring: number; parts: Parts }> = {
  // the UI-sound family: 'chime' (soft bell) and 'mallet' (felt mallet on wood) are tuned to the key of C
  chime: { ring: 1.3, parts: [[1, 0.34, 1], [2.76, 0.07, 0.4], [5.4, 0.025, 0.2]] },
  mallet: { ring: 0.7, parts: [[1, 0.44, 1], [3, 0.05, 0.2]] },
  church: { ring: 5, parts: [[0.5, 0.2, 1], [1, 0.3, 0.9], [1.19, 0.16, 0.7], [2, 0.12, 0.5], [2.74, 0.09, 0.35], [4.07, 0.05, 0.22]] },
  celesta: { ring: 1.7, parts: [[1, 0.38, 1], [4, 0.09, 0.35], [6.7, 0.04, 0.2]] },
  glass: { ring: 4, parts: [[1, 0.26, 1], [2.32, 0.13, 0.7], [4.25, 0.08, 0.5], [6.63, 0.04, 0.3]] },
  musicbox: { ring: 1.7, parts: [[1, 0.3, 1], [2.76, 0.2, 0.5], [5.2, 0.12, 0.3], [8.4, 0.05, 0.2]] },
  kalimba: { ring: 1.5, parts: [[1, 0.42, 1], [5.4, 0.1, 0.15]] },
  marimba: { ring: 1, parts: [[1, 0.46, 1], [3.93, 0.15, 0.25], [9.9, 0.04, 0.1]] },
}

/** tuned percussion / bells built from (in)harmonic partials */
function bell(n: number, t: number, dur: number, vel = 1, kind: BellKind = 'celesta', lp = 0) {
  const b = BELLS[kind]
  const ring = Math.max(b.ring * 0.55, Math.min(b.ring, dur + 0.6))
  partials(n, t, ring, vel, b.parts, lp ? { lp } : {})
}

interface PadOpts { wave?: OscillatorType; voices?: number; spread?: number; lp?: number; open?: number; att?: number; rel?: number; vib?: number }

/** strings / pads: several detuned oscillators per note through a slowly opening lowpass, with vibrato */
function pad(notes: readonly number[], t: number, hold: number, vel: number, o: PadOpts = {}) {
  const c = ctx
  const bus = dst()
  if (!c || !bus || !notes.length) return
  const att = o.att ?? 0.8
  const rel = o.rel ?? 1
  const nv = o.voices ?? 3
  const spread = o.spread ?? 10
  const saw = (o.wave ?? 'sawtooth') === 'sawtooth'
  const lp = (o.lp ?? 1400) * (saw ? 0.78 : 1) // saw pads are dulled a little: warm, not buzzy
  const g = c.createGain()
  const end = adsr(g.gain, t, (vel * (saw ? 1.3 : 1.5)) / Math.sqrt(nv * notes.length), att, hold, rel)
  const f = c.createBiquadFilter()
  f.type = 'lowpass'
  f.Q.value = 0.5
  f.frequency.setValueAtTime(lp * (o.open ?? 0.55), t)
  f.frequency.linearRampToValueAtTime(lp, t + att + hold * 0.3)
  f.connect(g)
  g.connect(bus)
  const lfo = o.vib ? vibrato(c, t, end, o.vib, 4.8, att + 0.3) : null
  for (const n of notes) {
    for (let v = 0; v < nv; v++) {
      const os = c.createOscillator()
      os.type = o.wave ?? 'sawtooth'
      os.frequency.setValueAtTime(midi(n), t)
      os.detune.value = (v - (nv - 1) / 2) * spread
      if (lfo) lfo.connect(os.detune)
      os.connect(f)
      os.start(t)
      os.stop(end + 0.05)
    }
  }
}

/** breathy flute: pure-ish tone + vibrato that fades in + band-passed breath noise */
function flute(n: number, t: number, dur: number, vel = 1) {
  const c = ctx
  const bus = dst()
  if (!c || !bus || !waves || !noiseBuf) return
  const f = midi(n)
  const att = Math.min(0.08, dur * 0.4)
  const rel = 0.14
  const env = c.createGain()
  const end = adsr(env.gain, t, 0.3 * vel, att, dur - att, rel)
  env.connect(bus)
  const os = c.createOscillator()
  os.setPeriodicWave(waves.flute)
  os.frequency.setValueAtTime(f, t)
  vibrato(c, t, end, 9, 5.2, Math.min(0.5, dur * 0.8)).connect(os.detune)
  os.connect(env)
  os.start(t)
  os.stop(end + 0.05)
  const br = c.createBufferSource()
  br.buffer = noiseBuf
  br.loop = true
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = Math.min(f * 2, 6000)
  bp.Q.value = 1.4
  const bg = c.createGain()
  bg.gain.value = 0.12
  br.connect(bp)
  bp.connect(bg)
  bg.connect(env)
  br.start(t, Math.random())
  br.stop(end + 0.05)
}

/** pipe/tonewheel organ chord: one additive-waveform oscillator per note + a sub octave, shared lowpass */
function organ(notes: readonly number[], t: number, dur: number, vel = 1, o: { att?: number; rel?: number; lp?: number } = {}) {
  const c = ctx
  const bus = dst()
  if (!c || !bus || !waves || !notes.length) return
  const att = o.att ?? 0.05
  const rel = o.rel ?? 0.2
  const env = c.createGain()
  const end = adsr(env.gain, t, (0.5 * vel) / Math.sqrt(notes.length), att, dur - att, rel)
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = o.lp ?? 2400
  lp.connect(env)
  env.connect(bus)
  for (const n of notes) {
    const os = c.createOscillator()
    os.setPeriodicWave(waves.organ)
    os.frequency.setValueAtTime(midi(n), t)
    os.connect(lp)
    os.start(t)
    os.stop(end + 0.05)
  }
  const sub = c.createOscillator()
  sub.frequency.setValueAtTime(midi(notes[0] - 12), t)
  const sg = c.createGain()
  sg.gain.value = 0.7
  sub.connect(sg)
  sg.connect(lp)
  sub.start(t)
  sub.stop(end + 0.05)
}

/** warm synth brass: two detuned saws, lowpass that opens on the attack */
function brass(n: number, t: number, dur: number, vel = 1) {
  const c = ctx
  const bus = dst()
  if (!c || !bus) return
  const f = midi(n)
  const g = c.createGain()
  const end = adsr(g.gain, t, 0.2 * vel, 0.04, Math.max(dur - 0.04, 0.02), 0.1)
  const flt = c.createBiquadFilter()
  flt.type = 'lowpass'
  flt.Q.value = 1.2
  flt.frequency.setValueAtTime(f * 2, t)
  flt.frequency.exponentialRampToValueAtTime(Math.min(f * 6, 5000), t + 0.06)
  flt.frequency.exponentialRampToValueAtTime(f * 3, t + Math.max(dur, 0.2))
  flt.connect(g)
  g.connect(bus)
  ;[-7, 7].forEach((d) => {
    const os = c.createOscillator()
    os.type = 'sawtooth'
    os.frequency.setValueAtTime(f, t)
    os.detune.value = d
    os.connect(flt)
    os.start(t)
    os.stop(end + 0.05)
  })
}

type BassKind = 'soft' | 'pluck' | 'sub'
function bass(n: number, t: number, dur: number, vel = 1, kind: BassKind = 'soft') {
  const f = midi(n)
  if (kind === 'pluck') pluck(n, t, dur, vel * 1.1, 'bass')
  else if (kind === 'sub') voice(f, t, dur, { type: 'sine', peak: 0.55 * vel, attack: Math.min(0.4, dur * 0.4) })
  else {
    voice(f, t, dur, { type: 'sine', peak: 0.5 * vel, attack: 0.012 })
    voice(f * 2, t, dur * 0.6, { type: 'triangle', peak: 0.11 * vel, attack: 0.012 })
  }
}

/** chiptune voice: square/triangle/saw straight through a gentle lowpass */
const chip = (n: number, t: number, dur: number, vel = 1, type: OscillatorType = 'square', lp = 3400) =>
  voice(midi(n), t, dur, { type, peak: 0.12 * vel, attack: 0.003, lp: Math.min(lp, 3600) })

/* ------------------------------------- drums ------------------------------------- */
// Light, soft kit: sine kick without a click, band-passed brush-like snare/hats. `drumGain` / `drumSkip`
// come from the Music style setting.

/** calm style thins out the busy off-beat hits (deterministic, so a bar always sounds the same) */
const thin = (t: number) => drumSkip > 0 && hh(Math.round(t * 997)) < drumSkip

function kick(t: number, peak = 0.6) {
  voice(130, t, 0.3, { type: 'sine', peak: peak * 0.85 * drumGain, attack: 0.006, glideTo: 46 })
  noise(t, 0.02, peak * 0.07 * drumGain, 'lowpass', 1200)
}
function snare(t: number, vel = 1) {
  noise(t, 0.16, 0.2 * vel * drumGain, 'bandpass', 1800, { q: 0.6, att: 0.004 })
  voice(190, t, 0.1, { type: 'triangle', peak: 0.14 * vel * drumGain, attack: 0.003, glideTo: 125, lp: 1500 })
}
function hat(t: number, vel = 1, open = false) {
  if (thin(t)) return
  noise(t, open ? 0.16 : 0.03, 0.06 * vel * drumGain, 'bandpass', 8200, { q: 0.8, att: 0.003 })
}
function tom(t: number, f = 110, vel = 1) {
  voice(f, t, 0.36, { type: 'sine', peak: 0.45 * vel * drumGain, attack: 0.006, glideTo: f * 0.55 })
}
function rim(t: number, vel = 1) {
  if (thin(t + 0.1)) return
  voice(480, t, 0.05, { type: 'triangle', peak: 0.14 * vel * drumGain, attack: 0.003, lp: 2400 })
  noise(t, 0.03, 0.08 * vel * drumGain, 'bandpass', 2400, { q: 1 })
}

/* ----------------------------- ambience & sound design ----------------------------- */

function heartbeat(t: number, vel = 1) {
  voice(62, t, 0.2, { type: 'sine', peak: 0.75 * vel, attack: 0.005, glideTo: 34 })
  voice(58, t + 0.26, 0.18, { type: 'sine', peak: 0.5 * vel, attack: 0.005, glideTo: 32 })
  noise(t, 0.06, 0.12 * vel, 'lowpass', 160)
}
function thunder(t: number) {
  noise(t, 3.8, 0.5, 'lowpass', 380, { brown: true, att: 0.4, f1: 80 })
  noise(t + 0.05, 2.6, 0.3, 'lowpass', 900, { brown: true, att: 0.2, f1: 140 })
  voice(48, t, 2.6, { type: 'sine', peak: 0.35, attack: 0.25, glideTo: 28 })
}
function howl(t: number, f = 330) {
  glide(t, [[0, f], [1.3, f * 1.75], [2.4, f * 1.55], [3.6, f * 1.1]], { type: 'sine', peak: 0.2, att: 0.7, rel: 1.4, vib: 14, lp: 1800 })
  glide(t, [[0, f * 2], [1.3, f * 3.5], [2.4, f * 3.1], [3.6, f * 2.2]], { type: 'triangle', peak: 0.05, att: 0.9, rel: 1.4, lp: 2400 })
}
const whisper = (t: number) => noise(t, 1.9, 0.09, 'bandpass', 3000, { att: 0.7, f1: 4300, q: 3 })
const creak = (t: number, beat: number) => voice(rnd(500, 700), t, beat * 2.5, { type: 'sine', peak: 0.1, attack: beat, glideTo: rnd(200, 330) })
function sleighBells(t: number, vel = 1) {
  noise(t, 0.14, 0.09 * vel, 'bandpass', 6200, { q: 1.1, att: 0.004 })
  partials(100, t, 0.28, vel, [[1, 0.07, 1], [1.51, 0.05, 0.7]])
}
function sparkle(t: number, n: number, vel = 1) {
  partials(n, t, 1.7, vel, [[1, 0.2, 1], [2.01, 0.06, 0.5]])
}
function bubble(t: number, f = rnd(420, 900)) {
  voice(f, t, 0.12, { type: 'sine', peak: 0.2, attack: 0.012, glideTo: f * 1.9 })
}
function whale(t: number, f: number, d = 3.2) {
  glide(t, [[0, f], [d * 0.4, f * 1.4], [d * 0.7, f * 1.1], [d, f * 0.75]], { peak: 0.3, att: d * 0.3, rel: d * 0.35, vib: 18, vibHz: 3, lp: 700 })
  glide(t, [[0, f * 1.5], [d * 0.4, f * 2.1], [d * 0.7, f * 1.65], [d, f * 1.1]], { peak: 0.07, att: d * 0.3, rel: d * 0.35, lp: 900 })
}
function sonar(t: number, f = 1250) {
  voice(f, t, 1.6, { type: 'sine', peak: 0.3, attack: 0.004 })
  voice(f * 2, t, 0.5, { type: 'sine', peak: 0.06, attack: 0.004 })
}
function bird(t: number, kind: number) {
  if (kind % 3 === 0) {
    const f = rnd(2300, 3100)
    for (let k = 0; k < 3; k++) glide(t + k * 0.11, [[0, f], [0.08, f * rnd(1.25, 1.5)]], { peak: 0.11, att: 0.012, rel: 0.04 })
  } else if (kind % 3 === 1) {
    const f = rnd(3000, 3700)
    for (let k = 0; k < 6; k++) voice(k % 2 ? f * 1.12 : f, t + k * 0.055, 0.06, { type: 'sine', peak: 0.08, attack: 0.006 })
  } else {
    const f = rnd(1500, 1900)
    glide(t, [[0, f], [0.14, f * 1.35]], { peak: 0.1, att: 0.02, rel: 0.05 })
    glide(t + 0.2, [[0, f * 1.3], [0.2, f * 0.85]], { peak: 0.1, att: 0.02, rel: 0.08 })
  }
}
function crickets(t: number, vel = 1) {
  for (let k = 0; k < 5; k++) noise(t + k * 0.075, 0.035, 0.07 * vel, 'bandpass', 4700, { q: 9 })
}
function hoot(t: number) {
  glide(t, [[0, 400], [0.4, 370]], { peak: 0.2, att: 0.08, rel: 0.2, lp: 900 })
  glide(t + 0.55, [[0, 380], [0.7, 330]], { peak: 0.17, att: 0.08, rel: 0.4, lp: 900 })
}

/* ---------------------------------- sound effects ---------------------------------- */

/** soft two-note chime (the "reward" sound; also used by the arcade tracks) */
function coin(t: number) {
  bell(88, t, 0.1, 0.8, 'chime')
  bell(93, t + 0.07, 0.3, 0.9, 'chime')
}

/** minimum gap (ms) between two plays of the same sound, so rapid events never machine-gun */
const MIN_GAP: Record<Sfx, number> = { click: 55, hover: 120, swoosh: 350, toggle: 80, pop: 45, poof: 120, coin: 70, open: 120, correct: 120, wrong: 120, win: 400, buy: 150, achieve: 400, sparkle: 150 }
const lastSfx: Partial<Record<Sfx, number>> = {}
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

function sfx(name: Sfx) {
  if (!settings.sfx) return
  if (name === 'hover' && !settings.hover) return
  const nw = nowMs()
  if (nw - (lastSfx[name] ?? -1e9) < (MIN_GAP[name] ?? 40)) return
  const c = ensure()
  if (!c || !sfxBus || c.state !== 'running') return
  lastSfx[name] = nw
  const t = c.currentTime
  const j = 1 + (Math.random() - 0.5) * 0.05 // tiny pitch jitter so repeated clicks do not sound identical
  target = sfxBus
  try {
    switch (name) {
      case 'click':
        // a soft, very short tap (under 0.1 s) in the style of the current theme
        switch (settings.theme) {
          case 'halloween': voice(250 * j, t, 0.09, { peak: 0.2, attack: 0.003, lp: 1300 }); break
          case 'christmas': bell(91, t, 0.06, 0.4, 'mallet'); break
          case 'space': voice(900 * j, t, 0.1, { peak: 0.12, attack: 0.004, glideTo: 1250, lp: 3000 }); break
          case 'ocean': voice(380 * j, t, 0.08, { peak: 0.2, attack: 0.004, glideTo: 620, lp: 2200 }); break
          case 'arcade': voice(880 * j, t, 0.05, { type: 'triangle', peak: 0.13, attack: 0.003, lp: 3000 }); break
          case 'forest': voice(260 * j, t, 0.06, { type: 'triangle', peak: 0.26, attack: 0.003, lp: 1500 }); break
          default: bell(79 + (j > 1 ? 0.4 : -0.4), t, 0.06, 0.5, 'mallet')
        }
        break
      case 'hover':
        voice(1320 * j, t, 0.05, { peak: 0.03, attack: 0.008, lp: 3000 })
        break
      case 'swoosh':
        noise(t, 0.3, 0.05, 'bandpass', 450, { f1: 1900, q: 0.7, att: 0.1 })
        break
      case 'sparkle': {
        // luck / clover: a few tiny glassy notes rising through the C pentatonic scale
        const sc = [88, 91, 93, 96, 98, 100]
        const start = Math.floor(Math.random() * 3)
        for (let i = 0; i < 4; i++) bell(sc[start + i], t + i * 0.06 + Math.random() * 0.015, 0.2, 0.34 - i * 0.03, 'glass')
        break
      }
      case 'toggle':
        bell(72, t, 0.08, 0.6, 'mallet')
        bell(76, t + 0.07, 0.12, 0.6, 'mallet')
        break
      case 'open':
        voice(380, t, 0.2, { peak: 0.18, attack: 0.02, glideTo: 620, lp: 2200 })
        noise(t, 0.2, 0.035, 'bandpass', 800, { f1: 2400, q: 1, att: 0.06 })
        break
      case 'correct':
        bell(79, t, 0.14, 0.9, 'chime')
        bell(84, t + 0.1, 0.4, 1, 'chime')
        break
      case 'wrong':
        // gentle "not quite": two soft low mallet notes stepping down, no buzz
        bell(60, t, 0.16, 0.85, 'mallet')
        bell(56, t + 0.12, 0.3, 0.8, 'mallet')
        voice(110, t, 0.16, { peak: 0.1, attack: 0.01, lp: 400 })
        break
      case 'buy':
        coin(t)
        bell(96, t + 0.1, 0.4, 0.4, 'chime')
        break
      case 'win':
        ;[84, 88, 91, 96].forEach((n, i) => bell(n, t + i * 0.09, 0.4, 0.9, 'chime'))
        ;[60, 64, 67, 72].forEach((n) => piano(n, t + 0.34, 0.8, 0.4))
        break
      case 'achieve':
        ;[79, 84, 88, 91].forEach((n, i) => bell(n, t + i * 0.075, 0.4, 0.75, 'musicbox'))
        bell(96, t + 0.3, 1.2, 0.8, 'glass')
        noise(t + 0.1, 0.6, 0.025, 'bandpass', 6500, { att: 0.15, q: 0.8 })
        break
      case 'pop':
        voice(380, t, 0.12, { peak: 0.26, attack: 0.008, glideTo: 820, lp: 2600 })
        voice(760, t, 0.08, { peak: 0.05, attack: 0.008, glideTo: 1400, lp: 3000 })
        break
      case 'poof':
        noise(t, 0.55, 0.14, 'bandpass', 500, { f1: 2200, att: 0.1, q: 0.8 })
        noise(t + 0.03, 0.4, 0.04, 'bandpass', 3200, { att: 0.12, q: 0.6 })
        voice(300, t, 0.55, { peak: 0.07, attack: 0.15, glideTo: 170, lp: 900 })
        break
      case 'coin':
        coin(t)
        break
    }
  } finally {
    target = null
  }
}

/* ------------------------------------ playlists ------------------------------------ */
// Notation helpers: chords are written as symbols ("Am7 Fmaj7 C G", one per bar), melodies as one string
// per bar of "note/beats" tokens ("e5/1 g5/.5 r/.5": c4 = middle C, # and b for accidentals, r = rest).

type Note = readonly [number, number, number] // [midi, beat offset in the bar, length in beats]

const SEMI: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
const QUAL: Record<string, readonly number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11],
  sus2: [0, 2, 7], sus4: [0, 5, 7], add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14],
  '9': [0, 4, 7, 10, 14], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], '6': [0, 4, 7, 9], m6: [0, 3, 7, 9],
  '7sus4': [0, 5, 7, 10], dim: [0, 3, 6],
}

function phrase(s: string): Note[] {
  const out: Note[] = []
  let off = 0
  for (const tok of s.trim().split(/\s+/)) {
    const [name, len] = tok.split('/')
    const d = len ? parseFloat(len) : 1
    const m = /^([a-g])([#b]?)(\d)$/.exec(name)
    if (m) out.push([12 * (parseInt(m[3], 10) + 1) + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0), off, d])
    off += d
  }
  return out
}

function chord(sym: string): number[] {
  const m = /^([A-G])([#b]?)(.*)$/.exec(sym)
  if (!m) return [48, 52, 55]
  const root = 48 + SEMI[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0)
  return (QUAL[m[3]] ?? QUAL['']).map((i) => root + i)
}

/** `pass` counts how many times the melody has already been through (0 the first time): use it to vary a part */
interface Bar { t: number; beat: number; ch: number[]; nx: number[]; bi: number; m: Note[]; pass: number }
interface TrackDef {
  title: string
  bpm: number
  /** echo and reverb amounts */
  wet: number
  verb: number
  chords: string
  mel?: string[]
  /** first bar that plays the melody */
  from?: number
  bars?: number
  bar: (b: Bar) => void
}
interface Track { title: string; bpm: number; wet: number; verb: number; bars: number; from: number; prog: number[][]; notes: Note[][]; scale: number[]; bar: (b: Bar) => void }

/** pitch classes a melody really uses (at least 3 times): passing notes are only taken from these, so they stay in key */
function scaleOf(notes: readonly (readonly Note[])[]): number[] {
  const count = new Array<number>(12).fill(0)
  for (const bar of notes) for (const [n] of bar) count[((Math.round(n) % 12) + 12) % 12]++
  const out: number[] = []
  count.forEach((c, pc) => { if (c >= 3) out.push(pc) })
  return out
}

function track(d: TrackDef): Track {
  const notes = (d.mel ?? []).map(phrase)
  return {
    title: d.title, bpm: d.bpm, wet: d.wet, verb: d.verb, from: d.from ?? 0, bar: d.bar,
    // 1.5 - 2 minutes per track: the melody goes round several times, each time a little different (see varyMelody)
    bars: d.bars ?? (notes.length ? 32 : 24),
    prog: d.chords.split(/\s+/).map(chord),
    notes,
    scale: scaleOf(notes),
  }
}

/** the next pitch above (dir 1) or below (dir -1) `n` that belongs to the scale */
function stepFrom(n: number, dir: 1 | -1, scale: readonly number[]): number {
  for (let k = 1; k <= 3; k++) {
    const m = n + dir * k
    if (scale.includes(((m % 12) + 12) % 12)) return m
  }
  return n + dir * 2
}

/**
 * A melody bar as written on the first pass; on later passes some long notes lead into a neighbouring scale note
 * (a passing note), a few quick notes become breaths, and the last bar of a 4-bar group may climb an octave -
 * all chosen by a seeded hash, so every pass differs but the result is always the same for the same bar.
 */
function varyMelody(notes: readonly Note[], scale: readonly number[], pass: number, seed: number): Note[] {
  if (pass <= 0 || !notes.length) return notes.slice()
  const out: Note[] = []
  notes.forEach(([n, o, d], i) => {
    const r = hh(seed * 31 + i * 7 + pass * 101)
    const dir: 1 | -1 = (pass + i) % 2 ? -1 : 1
    if (d >= 1.5 && r < 0.6) {
      out.push([n, o, d - 0.5], [stepFrom(n, dir, scale), o + d - 0.5, 0.5])
    } else if (d >= 1 && d < 1.5 && r < 0.35) {
      out.push([n, o, d / 2], [stepFrom(n, dir, scale), o + d / 2, d / 2])
    } else if (d <= 0.5 && i > 0 && pass > 1 && r > 0.9) {
      /* a breath: leave this quick note out */
    } else {
      out.push([n, o, d])
    }
  })
  if (pass % 3 === 2 && seed % 4 === 3 && out.length) {
    const last = out[out.length - 1]
    out[out.length - 1] = [last[0] + 12, last[1], last[2]]
  }
  return out
}

/** play this bar's melody notes with the given instrument */
function play(b: Bar, fn: (n: number, at: number, dur: number) => void) {
  for (const [n, o, d] of b.m) fn(n, b.t + o * b.beat, d * b.beat)
}

const PLAYLISTS: Record<MusicTheme, Track[]> = {
  /* ---------- default: warm piano + soft strings, lo-fi and hopeful ---------- */
  default: [
    track({
      title: 'Curious Mind', bpm: 80, wet: 0.16, verb: 0.3, from: 4,
      chords: 'Am7 Fmaj7 C G Am7 Fmaj7 G C',
      mel: [
        'e5/1 a5/1.5 g5/.5 e5/1', 'a5/1 g5/.5 f5/.5 e5/1 c5/1', 'e5/1.5 g5/.5 e5/1 d5/1', 'd5/1 g5/1 f5/.5 e5/.5 d5/1',
        'e5/1 a5/1.5 c6/.5 b5/1', 'a5/1 g5/1 f5/1 e5/1', 'd5/1 e5/.5 f5/.5 g5/1 b5/1', 'c6/3 r/1',
      ],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        const intro = s < 4
        ;[0, 1, 2, 1, 2, 1, 0, 2].forEach((k, i) => {
          if (intro || i % 2 === 0) piano(ch[k] + 12, t + i * beat * 0.5 + (i % 2 ? beat * 0.07 : 0), beat * 1.2, intro ? 0.75 : 0.5)
        })
        bass(ch[0] - 12, t, beat * 2, 0.9)
        if (s % 2) bass(ch[2] - 12, t + beat * 2.5, beat * 1.2, 0.6)
        if (s >= 4) pad(ch, t, beat * 2.4, 0.55, { att: beat * 1.2, rel: beat * 1.4, lp: 1000, vib: 6 })
        play(b, (n, at, d) => piano(n, at, d, 1))
        if (s >= 12) play(b, (n, at, d) => bell(n + 12, at, d, 0.5, 'celesta'))
        if (s >= 2) for (let i = 0; i < 8; i++) hat(t + i * beat * 0.5 + (i % 2 ? beat * 0.08 : 0), i % 2 ? 0.4 : 0.6)
        if (s >= 8) { kick(t, 0.5); kick(t + beat * 2.5, 0.4); rim(t + beat, 0.7); rim(t + beat * 3, 0.7) }
      },
    }),
    track({
      title: 'Rainy Window', bpm: 68, wet: 0.22, verb: 0.42, from: 2,
      chords: 'Fmaj7 Em7 Dm7 Gm7 C7 Fmaj7 Bbmaj7 C7',
      mel: [
        'a5/1 c6/1.5 a5/.5 g5/1', 'g5/1 b5/1.5 g5/.5 e5/1', 'f5/1 a5/1 d6/2', 'd6/1.5 c6/.5 bb5/1 g5/1',
        'e5/1 g5/1 bb5/1.5 a5/.5', 'a5/2 c6/1 f6/1', 'd6/1 c6/1 bb5/1 a5/1', 'g5/2 e5/1 r/1',
      ],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        noise(t, beat * 4.2, 0.035, 'highpass', 5200, { att: beat, q: 0.4 }) // rain
        ch.forEach((n, i) => {
          piano(n + 12, t + i * 0.04, beat * 2.6, 0.5)
          if (s >= 4 && i > 0) piano(n + 12, t + beat * 2.5 + i * 0.03, beat * 1.2, 0.34)
        })
        bass(ch[0] - 12, t, beat * 2.4, 0.9)
        bass(ch[2] - 12, t + beat * 2.5, beat * 1.2, 0.55)
        if (s >= 4) pad(ch, t, beat * 2.6, 0.5, { wave: 'triangle', att: beat * 1.5, rel: beat * 1.5, lp: 900, vib: 5 })
        play(b, (n, at, d) => bell(n, at, d, 0.9, s >= 8 ? 'musicbox' : 'celesta'))
        if (s >= 8) play(b, (n, at, d) => flute(n, at, d * 0.95, 0.7))
        if (s >= 4) { kick(t, 0.38); kick(t + beat * 2.5, 0.3); noise(t + beat, 0.18, 0.1, 'bandpass', 2800, { q: 0.6 }); noise(t + beat * 3, 0.18, 0.1, 'bandpass', 2800, { q: 0.6 }) }
        if (s >= 8) for (let i = 0; i < 8; i++) hat(t + i * beat * 0.5 + (i % 2 ? beat * 0.1 : 0), 0.4)
      },
    }),
    track({
      title: 'Little Steps', bpm: 100, wet: 0.14, verb: 0.25,
      chords: 'C Am F G C Am F G',
      mel: [
        'e5/.5 g5/.5 c6/1 b5/.5 a5/.5 g5/1', 'a5/1 g5/.5 e5/.5 c5/1 e5/1', 'f5/.5 a5/.5 c6/1 a5/1 f5/1', 'g5/1.5 f5/.5 d5/1 b4/1',
        'e5/.5 g5/.5 c6/1 d6/.5 e6/.5 d6/1', 'c6/1 b5/.5 a5/.5 g5/1 e5/1', 'f5/1 g5/.5 a5/.5 c6/1 f6/1', 'd6/1.5 b5/.5 g5/2',
      ],
      bar(b) {
        const { t, beat, ch, nx, bi } = b
        const s = bi % 16
        bass(ch[0] - 12, t, beat * 0.9, 0.9, 'pluck')
        bass(ch[2] - 12, t + beat, beat * 0.9, 0.7, 'pluck')
        bass(ch[0] - 12, t + beat * 2, beat * 0.9, 0.8, 'pluck')
        bass(nx[0] - 12 + 7, t + beat * 3, beat * 0.9, 0.7, 'pluck')
        play(b, (n, at, d) => bell(n, at, d, 1, 'marimba'))
        if (s >= 8) play(b, (n, at, d) => bell(n + 12, at, d, 0.4, 'kalimba'))
        if (s >= 4) { strum(ch.slice(0, 3).map((n) => n + 12), t + beat, 0.8); strum(ch.slice(0, 3).map((n) => n + 12), t + beat * 3, 0.8) }
        if (s >= 8) pad(ch, t, beat * 3, 0.45, { wave: 'triangle', att: beat, rel: beat, lp: 1200, vib: 5 })
        if (s >= 2) { kick(t, 0.4); kick(t + beat * 2, 0.35); rim(t + beat, 0.7); rim(t + beat * 3, 0.7) }
        if (s >= 8) for (let i = 0; i < 8; i++) hat(t + i * beat * 0.5, i % 2 ? 0.35 : 0.55)
      },
    }),
    // calm study: slow, soft, nothing that grabs attention. 16 different chords (with a secondary dominant) and a 16-bar melody.
    track({
      title: 'Quiet Pages', bpm: 64, wet: 0.2, verb: 0.4, from: 2,
      chords: 'Cmaj7 Em7 Am9 Em7 Fmaj7 Dm9 G7sus4 G7 Cmaj9 Am7 Dm9 G7 Em7 A7 Dm9 G7sus4',
      mel: [
        'g5/1.5 e5/.5 d5/1 e5/1', 'g5/1 b5/1.5 a5/.5 g5/1', 'e5/1 a5/1 c6/2', 'b5/1.5 a5/.5 g5/2',
        'a5/1 c6/1 e6/1 c6/1', 'd6/1.5 c6/.5 a5/1 f5/1', 'g5/1 c6/1 d6/2', 'b5/1 a5/.5 g5/.5 f5/1 d5/1',
        'e5/1 g5/1 d6/1 c6/1', 'e6/1.5 c6/.5 a5/2', 'f5/1 a5/1 e6/2', 'd6/1 b5/1 g5/1 f5/1',
        'g5/1 b5/1 e6/1 d6/1', 'c#6/1.5 e6/.5 a5/1 g5/1', 'f5/1.5 a5/.5 d6/2', 'c6/1 d6/1 b5/1 r/1',
      ],
      bar(b) {
        const { t, beat, ch, nx, bi, pass } = b
        const s = bi % 16
        const n = ch.length
        ;[0, 2, 1, 3, 2, 1, 4, 2].forEach((k, i) => epiano(ch[k % n] + 12, t + i * beat * 0.5 + (i % 2 ? beat * 0.05 : 0), beat * 1.4, i % 4 === 0 ? 0.5 : 0.32))
        bass(ch[0] - 12, t, beat * 2.6, 0.8, 'sub')
        if (s % 2) bass(ch[2 % n] - 12, t + beat * 2.5, beat * 1.2, 0.45)
        if (s % 4 === 3 && nx[0] !== ch[0]) bass(nx[0] - 12 + (nx[0] > ch[0] ? -1 : 1), t + beat * 3.5, beat * 0.5, 0.4) // passing note into the next chord
        pad(ch, t, beat * 3.4, 0.5, { wave: 'triangle', att: beat * 1.6, rel: beat * 1.6, lp: 900, vib: 5 })
        play(b, (note, at, d) => epiano(note, at, d, 0.9))
        if (pass >= 1) play(b, (note, at, d) => bell(note + 12, at + 0.02, d, 0.3, 'kalimba'))
        if (s >= 8) { hat(t + beat, 0.35); hat(t + beat * 3, 0.35) }
        if (bi % 8 === 0) bell(ch[0] + 24, t + beat * 2, 1.5, 0.3, 'chime')
      },
    }),
    // curious: playful marimba / kalimba, a light groove, walking bass that leads into each chord
    track({
      title: 'Spark of Wonder', bpm: 92, wet: 0.16, verb: 0.28, from: 2,
      chords: 'G Bm7 Cadd9 D Em7 Bm7 Cadd9 D7 G Em7 Am7 D7 Bm7 E7 Am7 D7sus4',
      mel: [
        'd5/.5 g5/.5 b5/1 a5/.5 g5/.5 d5/1', 'f#5/.5 a5/.5 b5/1 a5/1 f#5/1', 'e5/.5 g5/.5 c6/1 d6/1 c6/1', 'a5/1 f#5/.5 d5/.5 a5/2',
        'g5/.5 b5/.5 e6/1 d6/1 b5/1', 'd6/.5 b5/.5 f#5/1 a5/1 b5/1', 'c6/1 e6/.5 d6/.5 c6/1 g5/1', 'a5/.5 c6/.5 f#6/1 d6/1 a5/1',
        'g5/.5 b5/.5 d6/1 g6/1 d6/1', 'e6/1 d6/.5 b5/.5 g5/2', 'a5/.5 c6/.5 e6/1 c6/1 a5/1', 'f#5/.5 a5/.5 c6/1 a5/1 d6/1',
        'b5/1 d6/.5 f#6/.5 d6/1 b5/1', 'g#5/.5 b5/.5 e6/1 d6/1 b5/1', 'e6/1 c6/.5 a5/.5 e5/2', 'g5/.5 a5/.5 d6/1 c6/1 a5/1',
      ],
      bar(b) {
        const { t, beat, ch, nx, bi, pass } = b
        const s = bi % 16
        const n = ch.length
        bass(ch[0] - 12, t, beat * 0.9, 0.9, 'pluck')
        bass(ch[2 % n] - 12, t + beat * 1.5, beat * 0.8, 0.6, 'pluck')
        bass(ch[0] - 12, t + beat * 2.5, beat * 0.8, 0.7, 'pluck')
        if (nx[0] !== ch[0]) bass(nx[0] - 12 + (nx[0] > ch[0] ? -1 : 1), t + beat * 3.5, beat * 0.45, 0.55, 'pluck')
        ;[1.5, 3.5].forEach((q) => ch.slice(0, 3).forEach((nn, i) => epiano(nn + 12, t + beat * q + i * 0.012, beat * 0.5, 0.28)))
        play(b, (note, at, d) => bell(note, at, d, 1, 'marimba'))
        if (s >= 8 || pass >= 1) play(b, (note, at, d) => bell(note + 12, at + 0.015, d, 0.32, 'kalimba'))
        if (s >= 4) pad(ch, t, beat * 3.2, 0.4, { wave: 'triangle', att: beat * 1.2, rel: beat * 1.2, lp: 1000, vib: 5 })
        if (s >= 2) { rim(t + beat, 0.6); rim(t + beat * 3, 0.6); for (let i = 0; i < 8; i++) hat(t + i * beat * 0.5 + (i % 2 ? beat * 0.06 : 0), i % 2 ? 0.3 : 0.45) }
        if (s >= 8) { kick(t, 0.35); kick(t + beat * 2.5, 0.28) }
        if (bi % 8 === 7) [91, 95, 98].forEach((nn, i) => sparkle(t + beat * (2.6 + i * 0.3), nn, 0.5))
      },
    }),
    // upbeat: sunny major progression, strummed guitar, bouncy bass, brighter marimba lead
    track({
      title: 'Bright Morning', bpm: 112, wet: 0.12, verb: 0.24, from: 2,
      chords: 'F Dm7 Bbmaj7 C F Am7 Bbmaj7 C7 Dm7 Gm7 C7 Fmaj7 Bbmaj7 Gm7 C7sus4 C7',
      mel: [
        'c6/.5 a5/.5 f5/.5 a5/.5 c6/1 f6/1', 'd6/.5 c6/.5 a5/.5 f5/.5 a5/1 d6/1', 'bb5/.5 d6/.5 f6/1 d6/.5 c6/.5 a5/1', 'g5/.5 c6/.5 e6/1 d6/.5 c6/.5 g5/1',
        'a5/.5 c6/.5 f6/1 e6/.5 c6/.5 a5/1', 'e6/1 c6/.5 a5/.5 c6/1 e6/1', 'd6/.5 f6/.5 a6/1 f6/1 d6/1', 'g5/.5 bb5/.5 e6/1 c6/1 g5/1',
        'f6/1 e6/.5 d6/.5 a5/1 f5/1', 'g5/.5 bb5/.5 d6/1 f6/1 d6/1', 'c6/.5 e6/.5 g6/1 e6/1 c6/1', 'a5/1 c6/.5 e6/.5 f6/2',
        'f6/.5 d6/.5 bb5/1 d6/1 f6/1', 'd6/1 bb5/.5 g5/.5 bb5/1 d6/1', 'f6/1 e6/.5 d6/.5 c6/2', 'bb5/1 g5/1 e5/1 g5/1',
      ],
      bar(b) {
        const { t, beat, ch, nx, bi, pass } = b
        const s = bi % 16
        const n = ch.length
        const sw = beat * 0.05
        bass(ch[0] - 12, t, beat * 0.8, 0.95, 'pluck')
        bass(ch[2 % n] - 12, t + beat, beat * 0.7, 0.65, 'pluck')
        bass(ch[0] - 12, t + beat * 2, beat * 0.8, 0.8, 'pluck')
        bass(ch[1] - 12, t + beat * 3, beat * 0.45, 0.6, 'pluck')
        if (nx[0] !== ch[0]) bass(nx[0] - 12 + (nx[0] > ch[0] ? -1 : 1), t + beat * 3.5, beat * 0.45, 0.55, 'pluck')
        play(b, (note, at, d) => bell(note, at, d, 1, 'marimba'))
        if (s >= 8 || pass >= 1) play(b, (note, at, d) => bell(note + 12, at + 0.012, d, 0.35, 'kalimba'))
        if (s >= 4) { strum(ch.slice(0, 3).map((nn) => nn + 12), t + beat * 1.5 + sw, 0.45, 'guitar'); strum(ch.slice(0, 3).map((nn) => nn + 12), t + beat * 3.5 + sw, 0.45, 'guitar') }
        if (s >= 8 && pass >= 1) play(b, (note, at, d) => flute(note, at, d * 0.9, 0.3))
        if (s >= 2) { kick(t, 0.4); kick(t + beat * 2, 0.34); rim(t + beat, 0.7); rim(t + beat * 3, 0.7) }
        if (s >= 4) for (let i = 0; i < 8; i++) hat(t + i * beat * 0.5 + (i % 2 ? sw : 0), i % 2 ? 0.35 : 0.5)
        if (s >= 6) pad(ch, t, beat * 3.2, 0.35, { wave: 'triangle', att: beat * 0.6, rel: beat, lp: 1200, vib: 4 })
        if (bi % 4 === 3) snare(t + beat * 3.5, 0.5)
        if (bi % 8 === 7) [91, 95, 98].forEach((nn, i) => sparkle(t + beat * (2.5 + i * 0.35), nn, 0.5))
      },
    }),
  ],

  /* ---------- halloween: organ, harpsichord, tolling bell, heartbeat, thunder, howls ---------- */
  halloween: [
    track({
      title: 'Midnight Crypt', bpm: 54, wet: 0.4, verb: 0.55, from: 8,
      chords: 'Am Bb Am E Dm Bb E Am',
      mel: ['a4/2 c5/1 b4/1', 'bb4/2 d5/1 c5/1', 'a4/1 e5/1 c5/2', 'g#4/2 b4/1 e5/1', 'd5/2 f5/1 e5/1', 'd5/1 bb4/1 f5/2', 'g#4/1 b4/1 d5/1 b4/1', 'a4/4'],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        organ(ch.map((n) => n - 12), t, beat * 3.9, 0.9, { att: beat * 0.5, rel: beat * 0.4, lp: 1500 })
        voice(midi(ch[0] - 24), t, beat * 4.2, { type: 'sawtooth', peak: 0.2, attack: beat * 1.5, lp: 260 })
        heartbeat(t + beat)
        if (bi % 2 === 0) bell(ch[0], t, 5, 0.8, 'church')
        if (bi % 8 === 7) thunder(t + beat * 0.4)
        if (bi % 8 === 5) howl(t + beat * 0.5, 330)
        if (bi % 3 === 1) whisper(t + beat * 1.6)
        if (bi % 4 === 1) creak(t + beat, beat)
        if (s >= 4) pad(ch, t, beat * 3, 0.45, { att: beat * 2, rel: beat * 1.5, lp: 520, vib: 8 })
        play(b, (n, at, d) => pluck(n, at, d, 1, 'harpsi'))
        if (s >= 12) play(b, (n, at, d) => bell(n + 12, at, d, 0.4, 'musicbox'))
      },
    }),
    track({
      title: 'Creaky Carnival', bpm: 92, wet: 0.18, verb: 0.3,
      chords: 'Dm A7 Dm Gm Bb A7 Dm A7',
      mel: [
        'd5/.5 f5/.5 a5/1 g5/.5 f5/.5 e5/1', 'c#5/.5 e5/.5 g5/1 f5/.5 e5/.5 c#5/1', 'd5/.5 f5/.5 a5/1 d6/1 c6/.5 bb5/.5', 'bb5/1 a5/.5 g5/.5 f5/1 d5/1',
        'd5/.5 f5/.5 bb5/1 a5/1 g5/1', 'e5/1 g5/1 c#6/1 a5/1', 'd6/.5 c6/.5 bb5/.5 a5/.5 g5/.5 f5/.5 e5/.5 d5/.5', 'e5/1.5 c#5/.5 a4/2',
      ],
      bar(b) {
        const { t, beat, ch, nx, bi } = b
        const s = bi % 16
        bass(ch[0] - 12, t, beat * 0.8, 1, 'pluck')
        bass(ch[2] - 12, t + beat * 2, beat * 0.8, 0.8, 'pluck')
        if (s % 2) bass(nx[0] - 12, t + beat * 3.5, beat * 0.4, 0.6, 'pluck')
        organ(ch, t + beat, beat * 0.35, 0.7, { att: 0.01, rel: 0.06, lp: 2000 })
        organ(ch, t + beat * 3, beat * 0.35, 0.7, { att: 0.01, rel: 0.06, lp: 2000 })
        play(b, (n, at, d) => pluck(n, at, d, 1, 'harpsi'))
        if (s >= 8) play(b, (n, at, d) => bell(n + 12, at, d, 0.45, 'musicbox'))
        if (s >= 4) { rim(t + beat, 0.6); rim(t + beat * 3, 0.6); hat(t + beat * 0.5, 0.5); hat(t + beat * 2.5, 0.5) }
        if (bi % 8 === 0) bell(ch[0] + 12, t, 5, 0.5, 'church')
        if (bi % 4 === 2) whisper(t + beat)
        if (bi % 8 === 7) { tom(t + beat * 2.5, 100, 0.7); tom(t + beat * 3, 85, 0.8); tom(t + beat * 3.5, 70, 0.9) }
        if (bi === 15) thunder(t + beat)
      },
    }),
    track({
      title: 'Moonlit Graveyard', bpm: 60, wet: 0.36, verb: 0.6,
      chords: 'Em C Am B7 Em Bb C B7',
      mel: ['e5/1 g5/1 b5/2', 'c6/1 b5/1 g5/2', 'a5/1 c6/1 e6/2', 'd#6/1 b5/1 f#5/2', 'e5/1 g5/1 b5/1 g5/1', 'bb5/1.5 f5/.5 d5/2', 'c6/1 e6/1 d6/1 b5/1', 'a5/1.5 f#5/.5 d#5/2'],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        pad(ch.map((n) => n - 12), t, beat * 3.4, 0.6, { att: beat * 1.6, rel: beat * 1.6, lp: 480, vib: 8 })
        bass(ch[0] - 24, t, beat * 4.2, 0.8, 'sub')
        play(b, (n, at, d) => bell(n, at, d, 1, 'musicbox'))
        if (s >= 4) pad(ch.map((n) => n + 12), t, beat * 3, 0.28, { wave: 'sine', voices: 2, spread: 14, att: beat * 1.8, rel: beat * 1.8, lp: 1800, vib: 12 })
        if (s >= 8) { heartbeat(t, 0.8); if (bi % 2) heartbeat(t + beat * 2, 0.6) }
        if (bi % 4 === 0) bell(ch[0] + 12, t + beat * 2, 5, 0.45, 'church')
        if (bi % 16 === 11) howl(t + beat * 0.5, 392)
        if (bi % 8 === 7) thunder(t + beat * 0.3)
        if (bi % 3 === 0) whisper(t + beat * 1.2)
        if (bi % 4 === 3) creak(t + beat * 0.5, beat)
        noise(t, beat * 4, 0.05, 'lowpass', 280, { brown: true, att: beat * 2, f1: 700 })
      },
    }),
  ],

  /* ---------- christmas: celesta & music box, sleigh bells, warm bass ---------- */
  christmas: [
    track({
      title: 'Jingle Bells', bpm: 116, wet: 0.2, verb: 0.3,
      chords: 'C C C C F C G C',
      mel: [
        'e5/1 e5/1 e5/2', 'e5/1 e5/1 e5/2', 'e5/1 g5/1 c5/1.5 d5/.5', 'e5/4',
        'f5/1 f5/1 f5/1 f5/1', 'f5/1 e5/1 e5/1 e5/.5 e5/.5', 'e5/1 d5/1 d5/1 e5/1', 'd5/2 g5/2',
      ],
      bar(b) {
        const { t, beat, ch, bi } = b
        const lap = Math.floor(bi / 8) % 4
        for (let i = 0; i < 8; i++) {
          if (lap === 2 && i % 2) continue
          if (i % 2) noise(t + i * beat * 0.5, 0.09, 0.09, 'highpass', 6500)
          else sleighBells(t + i * beat * 0.5, lap === 2 ? 0.6 : 1)
        }
        if (lap !== 2) {
          bass(ch[0] - 12, t, beat * 0.9, 1, 'pluck')
          bass(ch[2] - 12, t + beat * 2, beat * 0.9, 0.9, 'pluck')
          ;[1, 3].forEach((q) => strum(ch.map((n) => n + 12), t + beat * q, lap === 0 ? 0.55 : 0.4, 'harp', 0.012))
        }
        play(b, (n, at, d) => (lap === 2 ? piano(n, at, d, 0.8) : bell(n, at, d * 0.95 + 0.15, 1, 'celesta')))
        if (lap === 1 || lap === 3) play(b, (n, at, d) => bell(n + 12, at, d, 0.4, 'musicbox'))
        if (lap === 1 || lap === 2) pad(ch, t, beat * 3.2, 0.5, { att: beat * 0.8, rel: beat, lp: 1100, vib: 5 })
        if (lap === 3) { if (bi % 8 === 7) [84, 88, 91, 96].forEach((n, i) => bell(n, t + beat * (2 + i * 0.5), 0.5, 0.5, 'celesta')) }
      },
    }),
    track({
      title: 'Winter Lights', bpm: 72, wet: 0.24, verb: 0.5,
      chords: 'G Em Cmaj7 D Bm Em Am7 D',
      mel: [
        'd5/1 g5/1 b5/1.5 a5/.5', 'g5/1 e5/1 g5/2', 'e5/1 g5/1 c6/1.5 b5/.5', 'a5/2 f#5/1 d5/1',
        'd5/1 f#5/1 b5/2', 'a5/1 g5/1 e5/1 g5/1', 'c6/1 b5/1 a5/1 e5/1', 'd5/1.5 f#5/.5 a5/2',
      ],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        const seq = [0, 1, 2, 3, 2, 1, 2, 1]
        const acc = [1, 0.5, 0.5, 0.9, 0.5, 0.5, 0.9, 0.5]
        seq.forEach((k, i) => {
          const n = k === 3 ? ch[0] + 24 : ch[k] + 12
          pluck(n, t + i * beat * 0.5, beat, acc[i] * 0.75, 'harp')
        })
        bass(ch[0] - 12, t, beat * 3.4, 0.9)
        play(b, (n, at, d) => bell(n, at, d, 1, 'celesta'))
        if (s >= 8) play(b, (n, at, d) => bell(n + 12, at, d, 0.45, 'musicbox'))
        if (s >= 4) pad(ch, t, beat * 3, 0.55, { att: beat * 1.4, rel: beat * 1.4, lp: 950, vib: 6 })
        if (s >= 8) { sleighBells(t + beat * 2, 0.4); sleighBells(t + beat * 3, 0.3) }
        if (bi % 8 === 7) [88, 91, 95].forEach((n, i) => sparkle(t + beat * (2.2 + i * 0.4), n, 0.8))
      },
    }),
    track({
      title: 'Snowflake Shuffle', bpm: 124, wet: 0.14, verb: 0.25,
      chords: 'F Dm Gm C7 F D7 Gm C7',
      mel: [
        'f5/.5 r/.5 a5/.5 c6/.5 r/.5 a5/.5 f5/1', 'd5/.5 r/.5 f5/.5 a5/.5 r/.5 f5/.5 d5/1', 'g5/.5 bb5/.5 d6/1 c6/.5 bb5/.5 g5/1', 'e5/.5 g5/.5 bb5/1 a5/1 g5/1',
        'f5/.5 a5/.5 c6/1 f6/1 e6/.5 d6/.5', 'f#5/.5 a5/.5 c6/1 d6/.5 c6/.5 a5/1', 'bb5/1 a5/.5 g5/.5 f5/1 d5/1', 'g5/.5 a5/.5 bb5/.5 b5/.5 c6/2',
      ],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        const sw = beat * 0.08
        const walk = [ch[0], ch[1], ch[2], ch[1]]
        walk.forEach((n, i) => bass(n - 12, t + i * beat, beat * 0.9, i === 0 ? 1 : 0.75, 'pluck'))
        if (s < 8) play(b, (n, at, d) => { brass(n, at, d * 0.9, 0.8); bell(n + 12, at, d, 0.35, 'celesta') })
        else play(b, (n, at, d) => { piano(n, at, d, 1); if (s >= 12) flute(n + 12, at, d * 0.9, 0.5) })
        strum(ch.slice(0, 3).map((n) => n + 12), t + beat * 1.5 + sw, 0.55, 'guitar')
        strum(ch.slice(0, 3).map((n) => n + 12), t + beat * 3.5 + sw, 0.55, 'guitar')
        for (let i = 0; i < 8; i++) hat(t + i * beat * 0.5 + (i % 2 ? sw : 0), i % 2 ? 0.5 : 0.7)
        for (let i = 1; i < 8; i += 2) sleighBells(t + i * beat * 0.5 + sw, 0.5)
        kick(t, 0.45); kick(t + beat * 2, 0.4)
        rim(t + beat, 0.8); rim(t + beat * 3, 0.8)
        if (s >= 4) pad(ch, t, beat * 3.2, 0.4, { att: beat * 0.5, rel: beat, lp: 1200, vib: 5 })
        if (bi % 8 === 7) [0, 0.5].forEach((o) => snare(t + beat * (3 + o), 0.7))
      },
    }),
  ],

  /* ---------- space: glassy bells, evolving pads, deep sub, sparkles ---------- */
  space: [
    track({
      title: 'Drifting Starlight', bpm: 50, wet: 0.5, verb: 0.7,
      chords: 'Em Cmaj7 Dsus2 Bsus2',
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        const sec = Math.floor(s / 4)
        pad(ch, t, beat * 3.6, 0.7, { voices: 2, spread: 16, att: beat * 2, rel: beat * 2, lp: 600 + sec * 300, open: 0.4, vib: 4 })
        bass(ch[0] - 24, t, beat * 4.2, 0.9, 'sub')
        const sc = [76, 79, 81, 83, 86, 88]
        for (let i = 0; i < (s >= 4 ? 3 : 2); i++) bell(sc[Math.floor(hh(bi * 7 + i) * sc.length)], t + beat * (i * 1.3 + hh(bi + i * 3) * 1.2), beat * 3, 0.55, 'glass')
        if (s >= 8) for (let i = 0; i < 3; i++) sparkle(t + rnd(0, beat * 3.8), pick(sc) + 12, 0.7)
        if (s >= 8) noise(t, beat * 4, 0.025, 'highpass', 7000, { att: beat * 2 })
      },
    }),
    track({
      title: 'Nebula Drift', bpm: 62, wet: 0.42, verb: 0.6,
      chords: 'Dmadd9 Bbmaj7 Fadd9 Csus4',
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        const up = [ch[0], ch[1], ch[2], ch[3] ?? ch[0] + 12]
        for (let i = 0; i < 8; i++) {
          const k = i < 4 ? i : 7 - i
          bell(up[k] + 24, t + i * beat * 0.5, beat * 2, 0.55 + (i % 4 === 0 ? 0.2 : 0), 'glass')
        }
        bass(ch[0] - 24, t, beat * 1.9, 0.9, 'sub')
        bass(ch[0] - 24, t + beat * 2, beat * 1.9, 0.8, 'sub')
        if (s >= 4) pad(ch, t, beat * 3.4, 0.55, { wave: 'triangle', att: beat * 1.6, rel: beat * 1.8, lp: 1000, vib: 5 })
        if (s >= 8) { tom(t, 62, 0.6); tom(t + beat * 2, 62, 0.5); hat(t + beat * 1.5, 0.4); hat(t + beat * 3.5, 0.4) }
        if (bi % 8 === 7) noise(t, beat * 4, 0.12, 'bandpass', 500, { f1: 6000, att: beat * 3, q: 1 })
        if (s >= 12) sparkle(t + beat * 3, 100, 0.7)
      },
    }),
    track({
      title: 'Event Horizon', bpm: 44, wet: 0.55, verb: 0.75,
      chords: 'Cm Abmaj7 Fm G',
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        pad(ch.map((n) => n - 12), t, beat * 3.6, 0.8, { voices: 3, spread: 18, att: beat * 2, rel: beat * 2, lp: 300 + (s % 8) * 80, open: 0.4, vib: 3 })
        bass(ch[0] - 24, t, beat * 4.3, 1, 'sub')
        noise(t, beat * 4, 0.08, 'lowpass', 300, { brown: true, att: beat * 2, f1: 900 })
        if (s >= 4) { tom(t, 55, 0.7); if (bi % 2) tom(t + beat * 2, 55, 0.5) }
        if (bi % 2 === 1) glide(t, [[0, midi(ch[2] + 24)], [beat * 4, midi(ch[0] + 12)]], { peak: 0.13, att: beat * 1.5, rel: beat * 1.5, vib: 10, vibHz: 4 })
        if (bi % 2 === 0) bell(ch[0] + 12, t, 5, 0.5, 'glass')
        if (s >= 8) pad(ch.map((n) => n + 12), t + beat, beat * 2, 0.3, { wave: 'sine', voices: 2, att: beat, rel: beat * 1.5, lp: 1500, vib: 8 })
        if (bi % 8 === 7) noise(t, beat * 4, 0.12, 'bandpass', 400, { f1: 5000, att: beat * 3, q: 1.5 })
        if (s >= 12) sparkle(t + rnd(beat, beat * 3), pick([84, 87, 91, 96]), 0.6)
      },
    }),
  ],

  /* ---------- ocean: soft pads, marimba/kalimba, bubbles, whale calls, sonar ---------- */
  ocean: [
    track({
      title: 'Abyssal Calm', bpm: 56, wet: 0.5, verb: 0.65,
      chords: 'Dmadd9 Bbmaj7 Cadd9 Am7',
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        pad(ch, t, beat * 3.6, 0.7, { wave: 'sine', voices: 2, spread: 10, att: beat * 2, rel: beat * 2, lp: 1500, vib: 4 })
        pad(ch.slice(0, 2).map((n) => n - 12), t, beat * 3.6, 0.55, { wave: 'triangle', voices: 2, att: beat * 2.2, rel: beat * 2, lp: 420 })
        noise(t, beat * 4.4, 0.12, 'lowpass', 500, { brown: true, att: beat * 2, f1: 900 })
        for (let i = 0; i < 4; i++) bubble(t + hh(bi * 3 + i) * beat * 3.8)
        if (bi % 6 === 2) whale(t + beat, rnd(150, 200))
        if (bi % 8 === 4) sonar(t + beat)
        const pent = [74, 77, 79, 81, 84, 86]
        if (s >= 4) for (let i = 0; i < 3; i++) bell(pent[Math.floor(hh(bi * 5 + i) * pent.length)], t + beat * (i * 1.4 + 0.5), beat * 2, 0.7, 'kalimba')
        if (s >= 8) sparkle(t + rnd(0, beat * 3), pick([93, 96, 98]), 0.5)
      },
    }),
    track({
      title: 'Coral Garden', bpm: 84, wet: 0.28, verb: 0.4,
      chords: 'D A Bm G D A Bm G',
      mel: [
        'd5/.5 e5/.5 f#5/1 a5/1 f#5/1', 'e5/1 a5/1 e5/.5 f#5/.5 e5/1', 'd5/.5 f#5/.5 b5/1 a5/1 f#5/1', 'g5/1 b5/.5 a5/.5 g5/1 e5/1',
        'd5/.5 e5/.5 f#5/1 a5/1 d6/1', 'c#6/1 b5/.5 a5/.5 e5/2', 'd6/1 b5/1 f#5/1 b5/1', 'a5/1 g5/1 d5/2',
      ],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        play(b, (n, at, d) => bell(n, at, d, 1, 'marimba'))
        if (s >= 8) play(b, (n, at, d) => bell(n + 12, at, d, 0.4, 'kalimba'))
        ;[0, 1, 2, 1].forEach((k, i) => pluck(ch[k] + 12, t + i * beat, beat * 1.5, 0.55, 'harp'))
        bass(ch[0] - 12, t, beat * 2, 0.85)
        bass(ch[2] - 12, t + beat * 2.5, beat * 1.2, 0.6)
        pad(ch, t, beat * 3.4, 0.5, { wave: 'sine', voices: 2, att: beat, rel: beat * 1.2, lp: 1300, vib: 4 })
        if (bi % 2 === 0) bubble(t + hh(bi) * beat * 3.5)
        if (bi % 2 === 1) bubble(t + hh(bi + 9) * beat * 3.5)
        if (s >= 2) for (let i = 0; i < 8; i++) hat(t + i * beat * 0.5, i % 2 ? 0.35 : 0.5)
        if (s >= 4) { kick(t, 0.4); kick(t + beat * 2.5, 0.3); rim(t + beat * 3, 0.6) }
        if (bi % 8 === 7) whale(t, 190, 3)
      },
    }),
    track({
      title: 'Sunken Bells', bpm: 66, wet: 0.5, verb: 0.65,
      chords: 'Em C Am Bsus4 Em C Am Bsus4',
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        pad(ch.map((n) => n - 12), t, beat * 3.6, 0.65, { att: beat * 1.8, rel: beat * 1.8, lp: 450, vib: 6 })
        bass(ch[0] - 24, t, beat * 4, 0.8, 'sub')
        if (bi % 2 === 0) bell(ch[0] + 12, t + beat * 0.5, 5, 0.6, 'church', 800)
        if (bi % 2 === 1) { sonar(t + beat * 0.5, 1100); sonar(t + beat * 1.5, 1100) }
        if (s >= 4) [0, 1, 2, 3].forEach((i) => pluck(ch[i % 3] + 12 + (i === 3 ? 12 : 0), t + i * beat, beat * 1.4, 0.55, 'harp'))
        if (bi % 8 === 5) whale(t + beat * 0.5, 170, 3.4)
        for (let i = 0; i < 3; i++) bubble(t + hh(bi * 4 + i) * beat * 3.8)
        noise(t, beat * 4.4, 0.1, 'lowpass', 450, { brown: true, att: beat * 2, f1: 800 })
        if (s >= 8 && bi % 2 === 0) tom(t, 70, 0.5)
        if (s >= 8) sparkle(t + rnd(0, beat * 3), pick([88, 91, 95]), 0.5)
      },
    }),
  ],

  /* ---------- arcade: chiptune (square / triangle / noise) with drums ---------- */
  arcade: [
    track({
      title: 'Pixel Rush', bpm: 132, wet: 0.07, verb: 0.08, from: 4,
      chords: 'Am F C G Am F C G',
      mel: [
        'a5/.5 c6/.5 e6/1 c6/.5 a5/.5 e5/1', 'f5/.5 a5/.5 c6/1 a5/.5 f5/.5 c5/1', 'g5/.5 c6/.5 e6/1 g6/1 e6/1', 'd6/.5 b5/.5 g5/1 d5/1 g5/1',
        'a5/.5 c6/.5 e6/.5 a6/.5 g6/1 e6/1', 'f6/1 e6/.5 d6/.5 c6/1 a5/1', 'e6/.5 d6/.5 c6/.5 d6/.5 e6/1 g6/1', 'b5/1 d6/1 g6/2',
      ],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        const lead = s >= 4
        for (let i = 0; i < 16; i++) chip(ch[[0, 1, 2, 1][i % 4]] + 12 + (i >= 8 && bi % 2 && !lead ? 12 : 0), t + i * beat * 0.25, beat * 0.22, lead ? 0.5 : 0.8, 'square', 3600)
        for (let i = 0; i < 8; i++) voice(midi(ch[0] - 12 + (i % 4 === 3 ? 7 : 0)), t + i * beat * 0.5, beat * 0.4, { type: 'triangle', peak: 0.4, attack: 0.002 })
        play(b, (n, at, d) => { chip(n, at, d * 0.95, 1.4, 'square', 4800); if (s >= 12) chip(n - 12, at, d * 0.95, 0.9, 'triangle') })
        ;[0, 2].forEach((q) => kick(t + q * beat))
        ;[1, 3].forEach((q) => snare(t + q * beat, 0.9))
        for (let i = 0; i < 8; i++) hat(t + i * beat * 0.5 + beat * 0.25, 0.8)
        if (bi % 4 === 3) [2.5, 3, 3.5].forEach((q, i) => tom(t + q * beat, 140 - i * 20, 0.8))
      },
    }),
    track({
      title: 'Boss Fight', bpm: 150, wet: 0.06, verb: 0.08,
      chords: 'Em Em C D Em G C B',
      mel: [
        'e5/.5 e5/.5 g5/.5 e5/.5 b5/1 a5/1', 'g5/.5 e5/.5 b4/.5 e5/.5 g5/2', 'c6/.5 b5/.5 g5/.5 e5/.5 c6/2', 'd6/.5 c#6/.5 a5/.5 f#5/.5 d6/1 a5/1',
        'e6/1 b5/.5 e6/.5 g6/1 e6/1', 'd6/.5 b5/.5 g5/.5 b5/.5 d6/2', 'e6/1 c6/1 g5/1 c6/1', 'd#6/.5 f#6/.5 b6/1 f#6/.5 d#6/.5 b5/1',
      ],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        for (let i = 0; i < 16; i++) chip(ch[0] - 12 + (i % 4 === 2 ? 12 : i % 8 === 7 ? 7 : 0), t + i * beat * 0.25, beat * 0.2, 1.2, 'sawtooth', 600)
        play(b, (n, at, d) => { chip(n, at, d * 0.95, 1.3, 'square', 5000); chip(n + 0.12, at, d * 0.95, 0.6, 'sawtooth', 3000) })
        for (let q = 0; q < 4; q++) kick(t + q * beat, 0.55)
        ;[1, 3].forEach((q) => snare(t + q * beat, 1))
        for (let i = 0; i < 8; i++) hat(t + i * beat * 0.5 + beat * 0.25, 0.8, i === 7 && bi % 2 === 1)
        if (s >= 8) [0, 2].forEach((q) => chip(ch[1] + 12, t + q * beat, beat * 0.2, 0.9, 'square', 4000))
        if (bi % 4 === 3) [3, 3.25, 3.5, 3.75].forEach((q, i) => tom(t + q * beat, 170 - i * 25, 0.8))
        if (bi % 8 === 7) noise(t + beat * 2, beat * 2, 0.15, 'bandpass', 400, { f1: 5000, att: beat * 1.8, q: 1.2 })
      },
    }),
    track({
      title: 'Level Select', bpm: 108, wet: 0.08, verb: 0.1,
      chords: 'C Em F G Am F Dm G',
      mel: [
        'c6/1 e6/.5 g6/.5 e6/1 c6/1', 'b5/1 g5/.5 e5/.5 g5/2', 'a5/1 c6/.5 f6/.5 c6/1 a5/1', 'g5/1 b5/.5 d6/.5 g6/2',
        'e6/1 c6/.5 a5/.5 c6/1 e6/1', 'f6/1 e6/.5 d6/.5 c6/2', 'd6/1 a5/.5 f5/.5 a5/1 d6/1', 'g5/.5 a5/.5 b5/.5 c6/.5 d6/1 g6/1',
      ],
      bar(b) {
        const { t, beat, ch, nx, bi } = b
        const s = bi % 16
        ;[ch[0], ch[2], ch[0] + 12, ch[2]].forEach((n, i) => voice(midi(n - 24), t + i * beat, beat * 0.8, { type: 'triangle', peak: 0.45, attack: 0.003 }))
        voice(midi(nx[0] - 24 + 7), t + beat * 3.5, beat * 0.4, { type: 'triangle', peak: 0.3, attack: 0.003 })
        play(b, (n, at, d) => { chip(n, at, d * 0.95, 1.2, 'square', 4200); if (s >= 8) bell(n + 12, at, d, 0.5, 'marimba') })
        for (let i = 0; i < 8; i++) chip(ch[i % 3] + 12, t + i * beat * 0.5 + (i % 2 ? beat * 0.08 : 0), beat * 0.3, 0.45, 'triangle', 3000)
        kick(t, 0.5); kick(t + beat * 2, 0.45)
        snare(t + beat, 0.8); snare(t + beat * 3, 0.8)
        for (let i = 0; i < 8; i++) hat(t + i * beat * 0.5 + (i % 2 ? beat * 0.08 : 0), 0.6)
        if (bi % 4 === 3) [74, 79, 83, 86].forEach((n, i) => chip(n, t + beat * (3 + i * 0.25), beat * 0.2, 0.8, 'square', 5000))
        if (bi % 8 === 7) coin(t + beat * 0.5)
      },
    }),
  ],

  /* ---------- forest: guitar plucks, flute, bird calls, soft strings ---------- */
  forest: [
    track({
      title: 'Dawn Chorus', bpm: 72, wet: 0.28, verb: 0.45, from: 4,
      chords: 'G Em Cmaj7 D G Em C D',
      mel: [
        'g5/1 b5/1 d6/2', 'e6/1.5 d6/.5 b5/2', 'c6/1 e6/1 d6/1 b5/1', 'a5/2 f#5/1 a5/1',
        'g5/1 b5/.5 d6/.5 g6/2', 'e6/1 d6/1 b5/1 g5/1', 'e5/1 g5/1 c6/2', 'd6/1 c6/.5 b5/.5 a5/2',
      ],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        ;[0, 2, 1, 2, 0, 2, 1, 2].forEach((k, i) => pluck(ch[k] + 12, t + i * beat * 0.5, beat * 1.2, i % 4 === 0 ? 0.9 : 0.6, 'guitar'))
        bass(ch[0] - 12, t, beat * 1.8, 0.9, 'pluck')
        bass(ch[2] - 12, t + beat * 2, beat * 1.8, 0.7, 'pluck')
        play(b, (n, at, d) => flute(n, at, d * 0.95, 1))
        if (bi % 2 === 0) bird(t + rnd(beat, beat * 3), bi / 2)
        if (s >= 8) pad(ch, t, beat * 3, 0.5, { wave: 'triangle', att: beat * 1.4, rel: beat * 1.4, lp: 1100, vib: 6 })
        if (s >= 8) { tom(t, 85, 0.35); tom(t + beat * 2.5, 85, 0.3) }
        noise(t, beat * 4, 0.025, 'bandpass', 1400, { att: beat * 2 })
      },
    }),
    track({
      title: 'Mossy Creek', bpm: 90, wet: 0.2, verb: 0.35,
      chords: 'A G D A A G D E',
      mel: [
        'a5/.5 c#6/.5 e6/1 c#6/.5 a5/.5 e5/1', 'd6/1 b5/.5 g5/.5 b5/2', 'a5/.5 d6/.5 f#6/1 d6/1 a5/1', 'c#6/1.5 b5/.5 a5/2',
        'e5/.5 a5/.5 c#6/1 e6/1 c#6/1', 'd6/.5 e6/.5 d6/1 b5/1 g5/1', 'f#6/1 e6/.5 d6/.5 a5/2', 'g#5/1 b5/1 e6/2',
      ],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        const triad = ch.slice(0, 3).map((n) => n + 12)
        ;[0, 1.5, 2.5, 3].forEach((q, i) => strum(triad, t + q * beat, i === 0 ? 0.85 : 0.6))
        bass(ch[0] - 12, t, beat * 1.8, 0.9, 'pluck')
        bass(ch[2] - 12, t + beat * 2, beat * 1.8, 0.75, 'pluck')
        play(b, (n, at, d) => bell(n, at, d, 1, 'kalimba'))
        if (s >= 8) play(b, (n, at, d) => flute(n, at, d * 0.9, 0.55))
        if (s >= 4) for (let i = 0; i < 8; i++) hat(t + i * beat * 0.5, i % 2 ? 0.3 : 0.5)
        if (bi % 4 === 1) bird(t + rnd(beat, beat * 3), bi)
        if (bi % 3 === 0) bubble(t + rnd(0, beat * 3), rnd(600, 1000)) // water drops
        if (s >= 12) pad(ch, t, beat * 3, 0.4, { wave: 'triangle', att: beat, rel: beat * 1.2, lp: 1000, vib: 5 })
      },
    }),
    track({
      title: 'Fireflies', bpm: 60, wet: 0.34, verb: 0.55,
      chords: 'Bm G D A Bm G A D',
      mel: [
        'f#5/1 b5/1 d6/2', 'd6/1 b5/1 g5/2', 'a5/1 d6/1 f#6/2', 'e6/1.5 c#6/.5 a5/2',
        'b5/1 d6/1 f#6/1 d6/1', 'b5/1 g5/1 d5/2', 'e5/1 a5/1 c#6/2', 'd6/3 r/1',
      ],
      bar(b) {
        const { t, beat, ch, bi } = b
        const s = bi % 16
        play(b, (n, at, d) => bell(n, at, d, 1, 'kalimba'))
        ;[0, 1, 2, 1].forEach((k, i) => pluck(ch[k] + 12, t + i * beat, beat * 1.6, 0.5, 'harp'))
        bass(ch[0] - 12, t, beat * 3.4, 0.8, 'sub')
        if (s >= 4) pad(ch, t, beat * 3.4, 0.55, { att: beat * 1.6, rel: beat * 1.6, lp: 800, vib: 6 })
        crickets(t + rnd(0, beat * 2), 0.8)
        for (let i = 0; i < 2; i++) sparkle(t + rnd(0, beat * 3.6), pick([88, 91, 93, 96]), 0.6)
        if (bi % 4 === 3) hoot(t + beat)
        if (s >= 8) flute(ch[0] + 24, t + beat * 0.5, beat * 2.5, 0.35)
      },
    }),
  ],
}

/* --------------------------------- playback state --------------------------------- */

const THEMES = Object.keys(PLAYLISTS) as MusicTheme[]
const sel = Object.fromEntries(THEMES.map((th) => [th, 0])) as Record<MusicTheme, number>
const listeners = new Set<() => void>()
let np: NowPlaying = makeNowPlaying()
let timer: number | null = null
let playing: { theme: MusicTheme; index: number } | null = null
let nextBar = 0
let barIndex = 0

/** Music style: tempo multiplier (the notes keep their pitch; only the bar length changes) */
const TEMPO: Record<MusicStyle, number> = { calm: 0.88, normal: 1, energetic: 1.12 }

function makeNowPlaying(): NowPlaying {
  const th = settings.theme
  const list = PLAYLISTS[th]
  const index = sel[th] % list.length
  return { theme: th, index, count: list.length, title: list[index].title, next: list[(index + 1) % list.length].title }
}

/** rebuilds the cached nowPlaying() snapshot; notifies listeners when it changed */
function refreshNowPlaying() {
  const next = makeNowPlaying()
  if (next.theme === np.theme && next.index === np.index && next.title === np.title && next.next === np.next) return
  np = next
  listeners.forEach((cb) => { try { cb() } catch { /* a bad listener must not break audio */ } })
}

function applyMix(tr: Track, at: number) {
  if (!ctx) return
  if (echoSend) echoSend.gain.setTargetAtTime(tr.wet, at, 0.4)
  if (verbSend) verbSend.gain.setTargetAtTime(tr.verb, at, 0.4)
}

function applyStyle() {
  const st = settings.style
  drumGain = st === 'calm' ? 0.55 : st === 'energetic' ? 1.15 : 1
  drumSkip = st === 'calm' ? 0.3 : 0
}

/* equal-power fade curves (sin / cos): two overlapping tracks keep a steady loudness while they cross */
const CURVE_N = 32
const FADE_IN = new Float32Array(CURVE_N)
const FADE_OUT = new Float32Array(CURVE_N)
for (let i = 0; i < CURVE_N; i++) {
  const x = i / (CURVE_N - 1)
  FADE_IN[i] = Math.sin((x * Math.PI) / 2)
  FADE_OUT[i] = Math.cos((x * Math.PI) / 2)
}

/** a fresh bus for one playback session; it is silent until `at`, then fades in over `fade` seconds */
function makeSession(c: AudioContext, at: number, fade: number): GainNode {
  const g = c.createGain()
  const start = Math.max(at, c.currentTime + 0.001)
  g.gain.value = 0
  g.gain.setValueAtTime(0, c.currentTime)
  g.gain.setValueCurveAtTime(FADE_IN, start, Math.max(0.05, fade))
  g.connect(musicBus as GainNode)
  return g
}

/** fade a session out (equal-power) starting at `at` and unplug it afterwards */
function retire(s: GainNode, at: number, secs: number) {
  const c = ctx
  if (!c) return
  const d = Math.max(0.05, secs)
  try {
    if (at <= c.currentTime + 0.01) {
      const cur = Math.max(0, Math.min(1, s.gain.value))
      const now = c.currentTime
      s.gain.cancelScheduledValues(now)
      s.gain.setValueAtTime(cur, now)
      s.gain.setValueCurveAtTime(FADE_OUT.map((v) => v * cur), now + 0.001, d)
    } else {
      s.gain.cancelScheduledValues(at)
      s.gain.setValueCurveAtTime(FADE_OUT, at, d)
    }
  } catch { /* ignore */ }
  window.setTimeout(() => { try { s.disconnect() } catch { /* ignore */ } }, (Math.max(0, at - c.currentTime) + d + 0.5) * 1000)
}

function tick() {
  const c = ctx
  if (!c || !playing || c.state !== 'running') return
  const mul = TEMPO[settings.style] ?? 1
  if (nextBar < c.currentTime) nextBar = c.currentTime + 0.05 // tab was throttled: skip, don't burst
  while (nextBar < c.currentTime + LOOKAHEAD) {
    let tr = PLAYLISTS[playing.theme][playing.index]
    if (barIndex >= tr.bars) {
      // auto-advance: the next track of this theme starts XFADE seconds before this one ends and the two cross-fade
      const idx = (playing.index + 1) % PLAYLISTS[playing.theme].length
      const start = Math.max(c.currentTime + 0.05, nextBar - XFADE)
      const xf = Math.max(0.4, nextBar - start)
      const old = sess
      playing.index = idx
      sel[playing.theme] = idx
      barIndex = 0
      tr = PLAYLISTS[playing.theme][idx]
      if (old) retire(old, start, xf)
      sess = makeSession(c, start, xf)
      nextBar = start
      applyMix(tr, start)
      refreshNowPlaying()
    }
    const beat = 60 / (tr.bpm * mul)
    const ch = tr.prog[barIndex % tr.prog.length]
    const nx = tr.prog[(barIndex + 1) % tr.prog.length]
    const k = barIndex - tr.from
    const pass = tr.notes.length && k >= 0 ? Math.floor(k / tr.notes.length) : 0
    try {
      const m = tr.notes.length && k >= 0 ? varyMelody(tr.notes[k % tr.notes.length], tr.scale, pass, barIndex) : []
      tr.bar({ t: nextBar, beat, ch, nx, bi: barIndex, m, pass })
    } catch (e) {
      if (strict) throw e /* otherwise never let one bad bar stop the music */
    }
    barIndex++
    nextBar += beat * 4
  }
}

function startMusic() {
  const c = ensure()
  if (!c || c.state !== 'running' || !musicBus) return
  const theme = settings.theme
  const index = sel[theme] % PLAYLISTS[theme].length
  if (playing && playing.theme === theme && playing.index === index && timer !== null) return
  if (timer !== null) { window.clearInterval(timer); timer = null }
  // a scene change or skip cross-fades: the old session fades out while the new one fades in
  const old = sess
  if (old) retire(old, c.currentTime, SCENE_FADE)
  playing = { theme, index }
  barIndex = 0
  nextBar = c.currentTime + 0.2
  // every playback session gets its own bus so a stop/skip silences notes that were already scheduled
  sess = makeSession(c, nextBar, old ? SCENE_FADE : 1)
  applyMix(PLAYLISTS[theme][index], c.currentTime)
  applyStyle()
  tick()
  timer = window.setInterval(tick, 300)
}

/** stop the music; the fade is short (about a quarter of a second) so Focus mode / muting feels immediate */
function stopMusic() {
  if (timer !== null) { window.clearInterval(timer); timer = null }
  playing = null
  const s = sess
  sess = null
  if (s && ctx) {
    const now = ctx.currentTime
    try {
      const cur = Math.max(s.gain.value, 0.0001)
      s.gain.cancelScheduledValues(now)
      s.gain.setValueAtTime(cur, now)
      s.gain.setTargetAtTime(0.0001, now, 0.05)
    } catch { /* ignore */ }
    window.setTimeout(() => { try { s.disconnect() } catch { /* ignore */ } }, 900)
  }
}

function sync() {
  if (settings.music) startMusic()
  else stopMusic()
}

/** pause (suspend) the engine while the tab is hidden, resume on return */
function onVisibility() {
  const c = ctx
  if (!c) return
  if (document.hidden) {
    if (settings.pauseHidden && playing && c.state === 'running') {
      hiddenPaused = true
      void c.suspend().catch(() => {})
    }
  } else if (hiddenPaused) {
    hiddenPaused = false
    if (settings.music || settings.sfx) void c.resume().catch(() => {})
  }
}

const routeKey = () => (window.location.hash || '').split('?')[0]

function hookUnlock() {
  if (unlockHooked || typeof window === 'undefined') return
  unlockHooked = true
  const events = ['pointerdown', 'keydown', 'click', 'touchend'] as const
  const unlock = () => {
    unlocked = true
    ensure()
    window.setTimeout(sync, 60)
    if (ctx?.state === 'running') events.forEach((e) => window.removeEventListener(e, unlock))
  }
  events.forEach((e) => window.addEventListener(e, unlock))
  document.addEventListener('visibilitychange', onVisibility)
  // UI hover ticks (only when the "UI hover sounds" setting is on and the pointer is a mouse)
  let hoverEl: Element | null = null
  document.addEventListener('pointerover', (e) => {
    if (!settings.hover || !settings.sfx || (e as PointerEvent).pointerType !== 'mouse') return
    const el = (e.target as Element | null)?.closest?.('button, a, [role="button"], [role="tab"], [role="switch"]') ?? null
    if (!el || el === hoverEl) { hoverEl = el; return }
    hoverEl = el
    if (!(el as HTMLButtonElement).disabled) sfx('hover')
  }, true)
  // a subtle swoosh on page change (the app uses hash routes)
  let lastRoute = routeKey()
  window.addEventListener('hashchange', () => {
    const r = routeKey()
    if (r === lastRoute) return
    lastRoute = r
    sfx('swoosh')
  })
}

function skip(dir: 1 | -1) {
  const th = settings.theme
  const n = PLAYLISTS[th].length
  sel[th] = (sel[th] + dir + n) % n
  refreshNowPlaying()
  if (settings.music) sync()
}

export const audio = {
  sfx,
  configure(next: Partial<Settings>) {
    settings = { ...settings, ...next }
    hookUnlock()
    applyStyle()
    if (!settings.pauseHidden && hiddenPaused && ctx) {
      hiddenPaused = false
      void ctx.resume().catch(() => {})
    }
    applyVolume()
    refreshNowPlaying()
    sync()
  },
  /** next track of the current theme (wraps around) */
  next() { skip(1) },
  /** previous track of the current theme (wraps around) */
  prev() { skip(-1) },
  /** snapshot of the selected track; the same object is returned until something changes */
  nowPlaying(): NowPlaying { return np },
  /** called whenever nowPlaying() changes; returns an unsubscribe function */
  subscribe(cb: () => void): () => void {
    listeners.add(cb)
    return () => { listeners.delete(cb) }
  },
  /** fills `out` with frequency-band levels (0..255); false when no music is audible */
  levels(out: Uint8Array): boolean {
    if (!ctx || !analyser || !playing || ctx.state !== 'running') { out.fill(0); return false }
    analyser.getByteFrequencyData(freqBuf)
    for (let i = 0; i < out.length; i++) out[i] = i < freqBuf.length ? freqBuf[i] : 0
    return true
  },
  /** the app is going away: silence everything (a later configure() brings sound back, e.g. React StrictMode remounts) */
  shutdown() {
    settings = { ...settings, sfx: false, music: false, hover: false }
    stopMusic()
  },
}

/** pure helpers and scheduler hooks, exported only so the sanity script can check them without a browser */
export const __test = {
  midi, phrase, chord, scaleOf, varyMelody, stepFrom, PLAYLISTS, TEMPO, XFADE, SCENE_FADE, tick,
  setStrict(v: boolean) { strict = v },
  sel,
}
