import { useCallback, useEffect, useRef, useState } from 'react'
import { usePrefs } from '../state/prefs'
import { useRoute } from '../lib/router'
import { audio } from '../lib/audio'

// Opt-in Halloween jumpscares.
//  • Mild / Strong: appear on their own now and then (at most once every 3 minutes).
//  • Extreme: roughly 1 in 10 clicks (never more than once every 30 s) shows a heavy scare with a loud sting.
// Safety rules built in: everything is OFF by default and per-browser, only in Halloween mode, never on the
// money / log-in pages or inside dialogs/panels (so the off switch is always reachable), dismissable with a
// click or Esc, a one-tap "turn off", no strobing (a single dim flash), no motion with reduced-motion,
// and the sound goes through a limiter so it is loud but capped.

type Level = 'mild' | 'strong' | 'extreme'
const QUIET = ['/pro', '/wallet', '/login']
const GAP = 3 * 60_000
const EXTREME_GAP = 30_000
const FACES = ['👻', '💀', '🧟', '🕷️', '🧛', '🎃', '🦇', '👹']

/* ----------------------------- sound ----------------------------- */

function noiseSrc(c: AudioContext, dur: number) {
  const len = Math.max(1, Math.floor(c.sampleRate * dur))
  const b = c.createBuffer(1, len, c.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  const s = c.createBufferSource()
  s.buffer = b
  return s
}

/**
 * Synthesised human scream (chest voice, not a squeal). Built the way a voice works:
 *  • source: a glottal-style pulse wave (harmonics falling off ~1/n), pitched at 300–550 Hz — a real shout,
 *    not the 1–2 kHz whistle that sounds like a small animal;
 *  • a natural pitch contour with smooth random jitter, a fast rise, a strained peak and a hoarse fall,
 *    plus a brief voice "break" (pitch dips) like a real scream cracking;
 *  • roughness from fast amplitude modulation (~70 Hz), light overdrive and breath/throat noise;
 *  • the mouth: parallel formant filters whose frequencies rise as the jaw opens.
 */
function scream(c: AudioContext, out: AudioNode, t: number, dur: number, base: number, gain: number) {
  // 1) sharp inhale just before the voice
  {
    const n = noiseSrc(c, 0.2)
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9
    f.frequency.setValueAtTime(900, t - 0.18); f.frequency.linearRampToValueAtTime(2400, t - 0.01)
    const e = c.createGain()
    e.gain.setValueAtTime(0.0001, t - 0.18); e.gain.linearRampToValueAtTime(gain * 0.45, t - 0.02); e.gain.linearRampToValueAtTime(0.0001, t)
    n.connect(f); f.connect(e); e.connect(out); n.start(t - 0.18)
  }
  // 2) pitch curve (Hz), sampled 120×/s: contour + smooth random jitter + a voice break
  const steps = Math.max(8, Math.floor(dur * 120))
  const breakAt = 0.52 + Math.random() * 0.12
  const curve = new Float32Array(steps)
  let walk = 0
  for (let i = 0; i < steps; i++) {
    const x = i / (steps - 1)
    // rise fast to a peak by ~25%, hold and drift, then fall away
    const rise = x < 0.25 ? 0.82 + 0.78 * Math.sin((x / 0.25) * Math.PI * 0.5) : 1.6 - (x - 0.25) * 0.28
    const fall = x > 0.8 ? 1 - (x - 0.8) * 1.5 : 1
    walk = walk * 0.9 + (Math.random() - 0.5) * 0.045
    const brk = x > breakAt && x < breakAt + 0.05 ? 0.7 : 1
    curve[i] = base * rise * fall * brk * (1 + walk)
  }
  const voices: OscillatorNode[] = []
  const wave = (() => {
    const N = 40
    const real = new Float32Array(N); const imag = new Float32Array(N)
    for (let n = 1; n < N; n++) imag[n] = 1 / Math.pow(n, 1.15)
    return c.createPeriodicWave(real, imag)
  })()
  const src = c.createGain(); src.gain.value = 1
  for (const [mult, g] of [[1, 1], [1.006, 0.7], [0.5, 0.4]] as const) {  // main, slightly detuned twin (thickness), octave-down growl
    const o = c.createOscillator(); o.setPeriodicWave(wave)
    const scaled = new Float32Array(curve.length)
    for (let i = 0; i < curve.length; i++) scaled[i] = curve[i] * mult
    o.frequency.setValueCurveAtTime(scaled, t, dur)
    const vg = c.createGain(); vg.gain.value = g
    o.connect(vg); vg.connect(src); voices.push(o)
  }
  // 3) roughness: fast amplitude modulation + a little overdrive
  const rough = c.createGain(); rough.gain.value = 0.72
  const rl = c.createOscillator(); const rg = c.createGain(); rl.frequency.value = 68 + Math.random() * 20; rg.gain.value = 0.28
  rl.connect(rg); rg.connect(rough.gain); rl.start(t); rl.stop(t + dur + 0.1)
  const shaper = c.createWaveShaper()
  const sc = new Float32Array(1024)
  for (let i = 0; i < sc.length; i++) { const x = i / 512 - 1; sc[i] = Math.tanh(x * 3.2) }
  shaper.curve = sc
  src.connect(shaper); shaper.connect(rough)
  // 4) envelope: instant attack, held, hoarse decay
  const env = c.createGain()
  env.gain.setValueAtTime(0.0001, t)
  env.gain.exponentialRampToValueAtTime(gain, t + 0.04)
  env.gain.setValueAtTime(gain, t + dur * 0.62)
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  // 5) mouth: formants open (ah) as the pitch peaks and relax at the end
  for (const [f1, f2, q, g] of [[720, 1000, 4.5, 1], [1150, 1500, 5, 0.75], [2700, 3000, 6, 0.4], [3500, 3500, 6, 0.18]] as const) {
    const f = c.createBiquadFilter(); const fg = c.createGain()
    f.type = 'bandpass'; f.Q.value = q; fg.gain.value = g
    f.frequency.setValueAtTime(f1, t); f.frequency.linearRampToValueAtTime(f2, t + dur * 0.28); f.frequency.linearRampToValueAtTime(f1 * 1.05, t + dur)
    rough.connect(f); f.connect(fg); fg.connect(env)
  }
  // a little chest body below the formants
  const body = c.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 650
  const bodyG = c.createGain(); bodyG.gain.value = 0.35
  rough.connect(body); body.connect(bodyG); bodyG.connect(env)
  // 6) breath / throat noise under the voice, plus a rough burst at the break
  {
    const n = noiseSrc(c, dur)
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.6
    const g = c.createGain(); g.gain.value = 0.3
    n.connect(f); f.connect(g); g.connect(env); n.start(t)
    const nb = noiseSrc(c, 0.14)
    const bf = c.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 1800; bf.Q.value = 0.8
    const bg = c.createGain(); bg.gain.setValueAtTime(0.6, t + dur * breakAt); bg.gain.exponentialRampToValueAtTime(0.0001, t + dur * breakAt + 0.14)
    nb.connect(bf); bf.connect(bg); bg.connect(env); nb.start(t + dur * breakAt)
  }
  // 7) tame any shrillness, then out
  const tame = c.createBiquadFilter(); tame.type = 'lowpass'; tame.frequency.value = 5200
  env.connect(tame); tame.connect(out)
  for (const o of voices) { o.start(t); o.stop(t + dur + 0.05) }
}

let sctx: AudioContext | null = null
function playScare(level: Level, volume: number, withScream = true) {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    sctx ??= new Ctor()
    const c = sctx
    if (c.state === 'suspended') void c.resume()
    const t = c.currentTime
    const out = c.createGain()
    out.gain.value = Math.min(1, Math.max(0, volume)) * (level === 'extreme' ? 0.95 : level === 'strong' ? 0.55 : 0.28)
    const lim = c.createDynamicsCompressor() // keeps it loud but capped
    lim.threshold.value = -10; lim.ratio.value = 14; lim.attack.value = 0.002
    out.connect(lim)
    lim.connect(c.destination)
    const tone = (f: number, g: number, dur: number, type: OscillatorType, glide?: number, at = 0, vib = 0) => {
      const o = c.createOscillator(); const e = c.createGain()
      o.type = type; o.frequency.setValueAtTime(f, t + at)
      if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + at + dur)
      if (vib) { const l = c.createOscillator(); const lg = c.createGain(); l.frequency.value = vib; lg.gain.value = f * 0.04; l.connect(lg); lg.connect(o.frequency); l.start(t + at); l.stop(t + at + dur + 0.05) }
      e.gain.setValueAtTime(0.0001, t + at); e.gain.exponentialRampToValueAtTime(g, t + at + 0.015); e.gain.exponentialRampToValueAtTime(0.0001, t + at + dur)
      o.connect(e); e.connect(out); o.start(t + at); o.stop(t + at + dur + 0.05)
    }
    const burst = (dur: number, g: number, freq: number, at = 0, type: BiquadFilterType = 'bandpass') => {
      const len = Math.floor(c.sampleRate * dur)
      const b = c.createBuffer(1, len, c.sampleRate)
      const d = b.getChannelData(0)
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
      const s = c.createBufferSource(); s.buffer = b
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq
      const e = c.createGain(); e.gain.setValueAtTime(g, t + at); e.gain.exponentialRampToValueAtTime(0.0001, t + at + dur)
      s.connect(f); f.connect(e); e.connect(out); s.start(t + at)
    }
    if (level === 'mild') {
      burst(0.7, 0.6, 700)
      tone(180, 0.5, 0.9, 'sine', 70)
    } else if (level === 'strong') {
      burst(0.6, 1.0, 2500)
      tone(233, 0.45, 0.9, 'sawtooth'); tone(247, 0.45, 0.9, 'sawtooth'); tone(349, 0.35, 0.9, 'sawtooth', 300)
      tone(90, 0.9, 0.8, 'sine', 40)
    } else {
      // extreme: a rising dread swell, then a screech, a dissonant cluster and a sub-bass boom
      burst(0.9, 1.2, 3000, 0.04)
      tone(233, 0.6, 1.4, 'sawtooth', undefined, 0.04); tone(247, 0.6, 1.4, 'sawtooth', undefined, 0.04); tone(311, 0.5, 1.4, 'sawtooth', undefined, 0.04); tone(370, 0.45, 1.4, 'sawtooth', 340, 0.04)
      tone(70, 1.4, 1.2, 'sine', 32, 0.04)
      if (withScream) {
        scream(c, out, t + 0.26, 1.8, 330, 1.0) // main voice
        scream(c, out, t + 0.3, 1.7, 285, 0.6) // a second, lower voice for body
        scream(c, out, t + 1.95, 1.1, 360, 0.8) // second, shorter scream
      }
      burst(1.4, 0.35, 200, 0.1, 'lowpass')
    }
  } catch { /* audio unavailable */ }
}

function whisper(volume: number) {
  try {
    const u = new SpeechSynthesisUtterance('behind you')
    u.pitch = 0; u.rate = 0.45; u.volume = Math.min(1, Math.max(0, volume))
    window.speechSynthesis.cancel(); window.speechSynthesis.speak(u)
  } catch { /* speech unavailable */ }
}

let customScream: Promise<string | null> | null = null
/** Looks for a real recording in public/scares/ (scream.mp3, scream.ogg, scream.wav or scream.m4a). */
function loadCustomScream(): Promise<string | null> {
  customScream ??= (async () => {
    for (const n of ['scream.mp3', 'scream.ogg', 'scream.wav', 'scream.m4a']) {
      const url = `./scares/${n}`
      const ok = await new Promise<boolean>((res) => {
        const a = new Audio()
        const done = (v: boolean) => { a.removeAttribute('src'); res(v) }
        const timer = window.setTimeout(() => done(false), 2500)
        a.oncanplaythrough = () => { window.clearTimeout(timer); done(true) }
        a.onerror = () => { window.clearTimeout(timer); done(false) }
        a.preload = 'auto'; a.src = url
      })
      if (ok) return url
    }
    return null
  })()
  return customScream
}

/* ----------------------------- pictures ----------------------------- */

// Your own images: put files named 1.jpg, 2.jpg, 3.jpg, 1.png, 2.png, 1.webp … in public/scares/.
let customImages: Promise<string[]> | null = null
function loadCustom(): Promise<string[]> {
  customImages ??= Promise.all(['1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg', '1.png', '2.png', '3.png', '1.webp', '2.webp'].map((n) => new Promise<string | null>((res) => {
    const img = new Image()
    img.onload = () => res(`./scares/${n}`)
    img.onerror = () => res(null)
    img.src = `./scares/${n}`
  }))).then((l) => l.filter((x): x is string => !!x))
  return customImages
}

/** A smooth value-noise layer, used to give skin a mottled, uneven texture. */
function noiseLayer(W: number, H: number, cell: number): HTMLCanvasElement {
  const s = document.createElement('canvas')
  s.width = Math.ceil(W / cell); s.height = Math.ceil(H / cell)
  const g = s.getContext('2d')!
  const im = g.createImageData(s.width, s.height)
  for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255 }
  g.putImageData(im, 0, 0)
  return s
}

/**
 * A pale, underlit, corpse-like face: lit from below so the forehead and eye sockets fall into shadow, mottled
 * skin, sunken sockets with wide bloodshot wet eyes that stare straight at you, a stretched-open mouth with
 * uneven stained teeth and a dark throat, veins, cracks, a dark drip and long matted hair.
 */
function drawFace(c: HTMLCanvasElement) {
  const W = (c.width = 900); const H = (c.height = 900)
  const g = c.getContext('2d'); if (!g) return
  const R = Math.random
  const qb = (p0: number, c0: number, p1: number, t: number) => (1 - t) * (1 - t) * p0 + 2 * (1 - t) * t * c0 + t * t * p1
  // dark room with a faint red haze
  g.fillStyle = '#040102'; g.fillRect(0, 0, W, H)
  const haze = g.createRadialGradient(W / 2, H * 0.5, 60, W / 2, H * 0.5, H * 0.7)
  haze.addColorStop(0, '#2a0a0a'); haze.addColorStop(1, '#000'); g.fillStyle = haze; g.fillRect(0, 0, W, H)
  // hair hanging behind the head
  g.lineCap = 'round'
  for (let i = 0; i < 90; i++) {
    const x0 = 190 + R() * 520; const y0 = 60 + R() * 60
    g.strokeStyle = `rgba(${6 + R() * 10},${4 + R() * 6},${4 + R() * 6},0.95)`; g.lineWidth = 2 + R() * 5
    g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(x0 + (R() - 0.5) * 220, 300, x0 + (R() - 0.5) * 260, 600, x0 + (R() - 0.5) * 300, 780 + R() * 120); g.stroke()
  }
  // head: gaunt skull shape
  const head = new Path2D('M450 70 C700 70 735 330 692 520 C668 650 600 845 450 852 C300 845 232 650 208 520 C165 330 200 70 450 70 Z')
  g.save(); g.clip(head)
  const skin = g.createRadialGradient(450, 720, 40, 450, 560, 620)
  skin.addColorStop(0, '#d8d0c0'); skin.addColorStop(0.35, '#a79f90'); skin.addColorStop(0.7, '#4b453d'); skin.addColorStop(1, '#14110f')
  g.fillStyle = skin; g.fillRect(0, 0, W, H)
  // mottled skin
  g.globalCompositeOperation = 'overlay'
  for (const [cell, a] of [[110, 0.55], [38, 0.45], [12, 0.35], [3, 0.3]] as const) { g.globalAlpha = a; g.imageSmoothingEnabled = true; g.drawImage(noiseLayer(W, H, cell), 0, 0, W, H) }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'
  // sickly green-grey tint in the shadows
  g.fillStyle = 'rgba(40,60,40,0.18)'; g.fillRect(0, 0, W, H)
  // shadow from the brow, hollow cheeks, shadowed temples
  const brow = g.createLinearGradient(0, 70, 0, 380); brow.addColorStop(0, 'rgba(0,0,0,0.85)'); brow.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = brow; g.fillRect(0, 70, W, 320)
  for (const sx of [-1, 1]) {
    const hg = g.createRadialGradient(450 + sx * 165, 575, 6, 450 + sx * 165, 575, 120); hg.addColorStop(0, 'rgba(0,0,0,0.6)'); hg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = hg; g.fillRect(0, 0, W, H)
    const tg = g.createRadialGradient(450 + sx * 215, 330, 10, 450 + sx * 215, 330, 120); tg.addColorStop(0, 'rgba(0,0,0,0.55)'); tg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = tg; g.fillRect(0, 0, W, H)
  }
  // forehead wrinkles
  g.strokeStyle = 'rgba(20,12,10,0.4)'; g.lineWidth = 2
  for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(330, 195 + k * 24); g.quadraticCurveTo(450, 180 + k * 24 - 14, 570, 195 + k * 24); g.stroke() }
  // nose
  const nb = g.createLinearGradient(430, 0, 470, 0); nb.addColorStop(0, 'rgba(0,0,0,0.5)'); nb.addColorStop(1, 'rgba(255,255,255,0.12)')
  g.fillStyle = nb; g.beginPath(); g.moveTo(438, 380); g.lineTo(462, 380); g.lineTo(476, 508); g.lineTo(424, 508); g.closePath(); g.fill()
  g.fillStyle = 'rgba(0,0,0,0.85)'
  g.beginPath(); g.ellipse(430, 520, 11, 18, 0.3, 0, Math.PI * 2); g.ellipse(470, 520, 11, 18, -0.3, 0, Math.PI * 2); g.fill()
  // eyes: sunken sockets, wide bloodshot wet eyeballs, tiny pupils
  for (const sx of [-1, 1]) {
    const ex = 450 + sx * 122; const ey = 360
    const sock = g.createRadialGradient(ex, ey, 10, ex, ey, 100); sock.addColorStop(0, 'rgba(0,0,0,0.95)'); sock.addColorStop(0.6, 'rgba(10,2,2,0.75)'); sock.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = sock; g.beginPath(); g.ellipse(ex, ey + 4, 104, 76, 0, 0, Math.PI * 2); g.fill()
    g.save(); g.beginPath(); g.ellipse(ex, ey, 56, 36, sx * -0.08, 0, Math.PI * 2); g.clip()
    const ball = g.createRadialGradient(ex, ey - 6, 4, ex, ey, 58); ball.addColorStop(0, '#f2e9d2'); ball.addColorStop(0.7, '#d8c9a2'); ball.addColorStop(1, '#8f4f3a')
    g.fillStyle = ball; g.fillRect(ex - 60, ey - 40, 120, 80)
    g.strokeStyle = 'rgba(170,10,10,0.7)'; g.lineWidth = 1.2
    for (let v = 0; v < 22; v++) { const a = R() * Math.PI * 2; const r0 = 56; g.beginPath(); g.moveTo(ex + Math.cos(a) * r0, ey + Math.sin(a) * r0 * 0.65); g.quadraticCurveTo(ex + Math.cos(a + 0.2) * 38, ey + Math.sin(a + 0.2) * 24, ex + Math.cos(a) * (14 + R() * 12), ey + Math.sin(a) * (10 + R() * 8)); g.stroke() }
    const ix = ex - sx * 3; const iy = ey + 2
    const iris = g.createRadialGradient(ix, iy, 3, ix, iy, 21); iris.addColorStop(0, '#000'); iris.addColorStop(0.35, '#1a0c05'); iris.addColorStop(1, '#4a2a12')
    g.fillStyle = iris; g.beginPath(); g.arc(ix, iy, 21, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#000'; g.beginPath(); g.arc(ix, iy, 8, 0, Math.PI * 2); g.fill()
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(ix - 7, iy - 8, 3.5, 0, Math.PI * 2); g.fill()
    g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.arc(ix + 8, iy + 7, 2, 0, Math.PI * 2); g.fill()
    // heavy upper lid shadow + wet lower rim
    const lid = g.createLinearGradient(0, ey - 38, 0, ey - 6); lid.addColorStop(0, 'rgba(8,2,2,0.95)'); lid.addColorStop(1, 'rgba(8,2,2,0)'); g.fillStyle = lid; g.fillRect(ex - 60, ey - 40, 120, 36)
    g.restore()
    g.strokeStyle = 'rgba(5,0,0,0.9)'; g.lineWidth = 3; g.beginPath(); g.ellipse(ex, ey, 56, 36, sx * -0.08, Math.PI * 1.05, Math.PI * 1.95); g.stroke()
    g.strokeStyle = 'rgba(255,200,200,0.35)'; g.lineWidth = 2; g.beginPath(); g.ellipse(ex, ey + 1, 53, 33, sx * -0.08, Math.PI * 0.1, Math.PI * 0.9); g.stroke()
    // dark veins creeping from the sockets
    g.strokeStyle = 'rgba(40,10,25,0.45)'; g.lineWidth = 1.5
    for (let v = 0; v < 9; v++) { let x = ex + (R() - 0.5) * 90; let y = ey + 30 + R() * 20; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 5; s++) { x += (R() - 0.5) * 16; y += 8 + R() * 12; g.lineTo(x, y) } g.stroke() }
  }
  g.restore()
  // mouth: stretched wide open, dark throat
  const U = [320, 450, 580]; const upY = [622, 572, 622]; const loY = [622, 880, 622]
  const mouth = new Path2D()
  mouth.moveTo(U[0], upY[0]); mouth.quadraticCurveTo(U[1], upY[1], U[2], upY[2]); mouth.quadraticCurveTo(U[1], loY[1], U[0], loY[0]); mouth.closePath()
  g.save(); g.clip(head)
  const inside = g.createRadialGradient(450, 700, 10, 450, 700, 170); inside.addColorStop(0, '#000'); inside.addColorStop(0.7, '#1a0303'); inside.addColorStop(1, '#4a0a0a')
  g.fillStyle = inside; g.fill(mouth)
  g.save(); g.clip(mouth)
  const tongue = g.createRadialGradient(450, 780, 8, 450, 780, 100); tongue.addColorStop(0, '#7a2222'); tongue.addColorStop(1, '#2a0606')
  g.fillStyle = tongue; g.beginPath(); g.ellipse(450, 790, 96, 48, 0, 0, Math.PI * 2); g.fill()
  g.fillStyle = 'rgba(255,170,160,0.22)'; g.beginPath(); g.ellipse(440, 775, 40, 10, -0.1, 0, Math.PI * 2); g.fill()
  // teeth: uneven, stained, some broken
  const tooth = (x: number, y: number, w: number, h: number, up: boolean) => {
    const hue = g.createLinearGradient(0, y, 0, y + (up ? h : -h)); hue.addColorStop(0, '#6d5a36'); hue.addColorStop(0.4, '#c8b98d'); hue.addColorStop(1, up ? '#a5946a' : '#9d8c62')
    g.fillStyle = hue; g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x + w / 2, y); g.lineTo(x + w * 0.28 + (R() - 0.5) * 6, y + (up ? h : -h)); g.lineTo(x - w * 0.28 + (R() - 0.5) * 6, y + (up ? h : -h) * (0.85 + R() * 0.15)); g.closePath(); g.fill()
    g.strokeStyle = 'rgba(20,6,4,0.7)'; g.lineWidth = 1.5; g.stroke()
  }
  for (let i = 0; i < 11; i++) { const t = 0.1 + (i / 10) * 0.8; tooth(qb(U[0], U[1], U[2], t), qb(upY[0], upY[1], upY[2], t) - 2, 20 + R() * 9, 34 + R() * 30 + (i === 3 || i === 7 ? 14 : 0), true) }
  for (let i = 0; i < 10; i++) { const t = 0.12 + (i / 9) * 0.76; tooth(qb(U[0], U[1], U[2], t), qb(loY[0], loY[1], loY[2], t) + 2, 18 + R() * 8, 24 + R() * 24, false) }
  // drool
  g.strokeStyle = 'rgba(225,225,215,0.35)'; g.lineWidth = 2
  for (const t of [0.3, 0.52, 0.66]) { const x = qb(U[0], U[1], U[2], t); const y = qb(upY[0], upY[1], upY[2], t) + 44; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 3, y + 40, x - 2, y + 70 + R() * 30); g.stroke() }
  g.restore()
  // lips: thin, split, grey-purple
  g.strokeStyle = 'rgba(58,26,34,0.95)'; g.lineWidth = 9
  g.beginPath(); g.moveTo(U[0], upY[0]); g.quadraticCurveTo(U[1], upY[1] - 6, U[2], upY[2]); g.stroke()
  g.beginPath(); g.moveTo(U[0], loY[0]); g.quadraticCurveTo(U[1], loY[1] + 6, U[2], loY[2]); g.stroke()
  // a dark drip from the corner of the mouth
  const drip = g.createLinearGradient(0, 620, 0, 850); drip.addColorStop(0, 'rgba(70,4,4,0.9)'); drip.addColorStop(1, 'rgba(70,4,4,0)')
  g.strokeStyle = drip; g.lineWidth = 7; g.beginPath(); g.moveTo(330, 628); g.quadraticCurveTo(322, 720, 334, 840); g.stroke()
  // cracks across the skin
  g.strokeStyle = 'rgba(25,10,8,0.55)'; g.lineWidth = 1.4
  for (let k = 0; k < 26; k++) { let x = 230 + R() * 440; let y = 120 + R() * 600; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 6; s++) { x += (R() - 0.5) * 34; y += 10 + R() * 18; g.lineTo(x, y) } g.stroke() }
  g.restore()
  // long matted hair falling over the forehead and the sides of the face
  for (let i = 0; i < 110; i++) {
    const side = i % 2 ? 1 : -1; const x0 = 450 + side * (150 + R() * 130); const y0 = 66 + R() * 40
    g.strokeStyle = `rgba(${5 + R() * 10},${3 + R() * 6},${3 + R() * 6},${0.7 + R() * 0.3})`; g.lineWidth = 1.5 + R() * 3.5
    g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(x0 + side * R() * 30, 200, x0 + side * (20 + R() * 70), 420, x0 + side * (30 + R() * 90), 560 + R() * 300); g.stroke()
  }
  finishFx(g, c)
}

function finishFx(g: CanvasRenderingContext2D, c: HTMLCanvasElement) {
  const W = c.width; const H = c.height
  for (let k = 0; k < 6; k++) { const y = Math.random() * H; const h = 6 + Math.random() * 34; g.drawImage(c, 0, y, W, h, (Math.random() - 0.5) * 50, y, W, h) }
  const img = g.getImageData(0, 0, W, H)
  for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 40; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n }
  g.putImageData(img, 0, 0)
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.22, W / 2, H / 2, H * 0.72)
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.94)'); g.fillStyle = v; g.fillRect(0, 0, W, H)
}

/** A backlit figure at the end of a dark corridor, with limbs far too long. */
function drawFigure(c: HTMLCanvasElement) {
  const W = (c.width = 900); const H = (c.height = 900)
  const g = c.getContext('2d'); if (!g) return
  g.fillStyle = '#05080a'; g.fillRect(0, 0, W, H)
  g.fillStyle = '#0d1416'
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W * 0.36, H * 0.28); g.lineTo(W * 0.36, H * 0.74); g.lineTo(0, H); g.fill()
  g.beginPath(); g.moveTo(W, 0); g.lineTo(W * 0.64, H * 0.28); g.lineTo(W * 0.64, H * 0.74); g.lineTo(W, H); g.fill()
  g.fillStyle = '#080c0e'; g.beginPath(); g.moveTo(0, H); g.lineTo(W * 0.36, H * 0.74); g.lineTo(W * 0.64, H * 0.74); g.lineTo(W, H); g.fill()
  const lg = g.createRadialGradient(W / 2, H * 0.5, 10, W / 2, H * 0.5, W * 0.4)
  lg.addColorStop(0, '#fff6d8'); lg.addColorStop(0.35, '#e7d49a'); lg.addColorStop(1, 'rgba(60,50,20,0)')
  g.fillStyle = lg; g.fillRect(W * 0.3, H * 0.2, W * 0.4, H * 0.58)
  g.fillStyle = '#ece0b6'; g.fillRect(W * 0.36, H * 0.28, W * 0.28, H * 0.46)
  g.strokeStyle = '#000'; g.fillStyle = '#000'; g.lineCap = 'round'; g.lineJoin = 'round'
  const cx = W / 2
  g.beginPath(); g.ellipse(cx + 6, H * 0.36, 26, 38, 0.18, 0, Math.PI * 2); g.fill()
  g.lineWidth = 16; g.beginPath(); g.moveTo(cx, H * 0.4); g.lineTo(cx - 4, H * 0.47); g.stroke()
  g.lineWidth = 46; g.beginPath(); g.moveTo(cx - 4, H * 0.47); g.lineTo(cx, H * 0.6); g.stroke()
  for (const sx of [-1, 1]) {
    g.lineWidth = 11
    g.beginPath(); g.moveTo(cx + sx * 22, H * 0.48); g.quadraticCurveTo(cx + sx * 150, H * 0.58, cx + sx * 140, H * 0.9); g.stroke()
    g.lineWidth = 3
    for (let f = 0; f < 5; f++) { g.beginPath(); g.moveTo(cx + sx * 140, H * 0.9); g.lineTo(cx + sx * (118 + f * 14), H * 0.98 + f * 3); g.stroke() }
    g.lineWidth = 12
    g.beginPath(); g.moveTo(cx + sx * 10, H * 0.6); g.lineTo(cx + sx * 24, H * 0.74); g.stroke()
  }
  g.save(); g.shadowColor = '#fff'; g.shadowBlur = 22; g.fillStyle = '#fff'
  g.beginPath(); g.ellipse(cx - 6, H * 0.35, 5, 8, 0.1, 0, Math.PI * 2); g.ellipse(cx + 18, H * 0.355, 5, 8, 0.1, 0, Math.PI * 2); g.fill(); g.restore()
  finishFx(g, c)
}

/** Darkness full of eyes, around one enormous grin. */
function drawEyes(c: HTMLCanvasElement) {
  const W = (c.width = 900); const H = (c.height = 900)
  const g = c.getContext('2d'); if (!g) return
  g.fillStyle = '#020000'; g.fillRect(0, 0, W, H)
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2; const r = Math.sqrt(Math.random()) * W * 0.44
    const x = W / 2 + Math.cos(a) * r; const y = H * 0.42 + Math.sin(a) * r * 0.8; const s = 7 + Math.random() * 15
    for (const dx of [-1, 1]) {
      const ex = x + dx * s * 1.7
      g.save(); g.shadowColor = '#ff2a1a'; g.shadowBlur = 16; g.fillStyle = '#f4e9d4'
      g.beginPath(); g.ellipse(ex, y, s, s * 0.6, dx * 0.1, 0, Math.PI * 2); g.fill(); g.restore()
      g.fillStyle = '#b00000'; g.beginPath(); g.ellipse(ex + dx * 1.5, y, s * 0.42, s * 0.52, 0, 0, Math.PI * 2); g.fill()
      g.fillStyle = '#000'; g.beginPath(); g.ellipse(ex + dx * 1.5, y, s * 0.12, s * 0.5, 0, 0, Math.PI * 2); g.fill()
    }
  }
  g.fillStyle = '#000'; g.strokeStyle = '#d8d0bf'; g.lineWidth = 4
  g.beginPath(); g.moveTo(W * 0.1, H * 0.7); g.quadraticCurveTo(W / 2, H * 1.15, W * 0.9, H * 0.7); g.quadraticCurveTo(W / 2, H * 0.86, W * 0.1, H * 0.7); g.fill(); g.stroke()
  g.fillStyle = '#e4dcc8'
  for (let i = 0; i < 26; i++) {
    const t = i / 25; const x = W * (0.12 + t * 0.76)
    const yTop = H * 0.7 + Math.sin(t * Math.PI) * H * 0.04 + 4
    g.beginPath(); g.moveTo(x - 11, yTop); g.lineTo(x + 11, yTop); g.lineTo(x, yTop + 30 + (i % 4) * 9); g.closePath(); g.fill()
    const yBot = H * 0.7 + Math.sin(t * Math.PI) * H * 0.28 - 4
    g.beginPath(); g.moveTo(x - 10, yBot); g.lineTo(x + 10, yBot); g.lineTo(x, yBot - 26 - ((i + 2) % 4) * 9); g.closePath(); g.fill()
  }
  finishFx(g, c)
}

const DRAWERS = [drawFace, drawFace, drawFigure, drawEyes]

function MonsterCanvas({ variant, still }: { variant: number; still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { if (!ref.current) return; try { DRAWERS[variant % DRAWERS.length](ref.current) } catch { drawEyes(ref.current) } }, [variant])
  return <canvas ref={ref} aria-hidden="true" style={{ maskImage: 'radial-gradient(closest-side, #000 60%, transparent 100%)', WebkitMaskImage: 'radial-gradient(closest-side, #000 60%, transparent 100%)', height: '86vmin', width: '86vmin', maxWidth: '100%', filter: 'contrast(1.35) saturate(1.25) drop-shadow(-4px 0 0 rgb(255 0 0 / .45)) drop-shadow(4px 0 0 rgb(0 255 255 / .35))', animation: still ? 'none' : 'scare-lunge 1.6s ease-out forwards, scare-twitch 0.18s steps(2) infinite' }} />
}

/* ----------------------------- component ----------------------------- */

export function Jumpscares() {
  const { prefs, setScares } = usePrefs()
  const { path } = useRoute()
  const [scare, setScare] = useState<{ face: string; img: string | null; level: Level; variant: number } | null>(null)
  const [building, setBuilding] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [small, setSmall] = useState<{ face: string; x: number; y: number; rot: number } | null>(null)
  const last = useRef(0)
  const token = useRef(0)
  const aud = useRef<HTMLAudioElement | null>(null)
  const pathRef = useRef(path)
  pathRef.current = path
  const level = prefs.scares as Level
  const on = prefs.halloween && prefs.scares !== 'off' && !prefs.focus
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const restoreMusic = useCallback(() => audio.configure({ music: prefs.music && !prefs.focus }), [prefs.music, prefs.focus])
  const dismiss = useCallback(() => {
    token.current++
    setBuilding(false)
    setWaiting(false)
    setSmall(null)
    setScare(null)
    window.speechSynthesis?.cancel()
    aud.current?.pause()
    restoreMusic()
  }, [restoreMusic])

  const fire = useCallback(async (lv: Level, force = false) => {
    last.current = Date.now()
    const my = ++token.current
    const custom = lv === 'extreme' ? await loadCustom() : []
    const customSnd = lv === 'extreme' ? await loadCustomScream() : null
    const show = () => {
      if (token.current !== my) return
      setBuilding(false)
      setSmall(null)
      setScare({ face: FACES[Math.floor(Math.random() * FACES.length)], img: custom.length ? custom[Math.floor(Math.random() * custom.length)] : null, level: lv, variant: Math.floor(Math.random() * DRAWERS.length) })
      if (prefs.sfx) {
        playScare(lv, prefs.volume, !customSnd)
        if (customSnd) { const a = new Audio(customSnd); a.volume = Math.min(1, Math.max(0, prefs.volume)); aud.current = a; void a.play().catch(() => {}) }
        else if (lv === 'extreme') whisper(prefs.volume)
      }
      window.setTimeout(() => { if (token.current === my) { setScare(null); restoreMusic() } }, lv === 'extreme' ? 2700 : lv === 'strong' ? 1500 : 1200)
    }
    // Stage 1: a small "BOO" that announces itself. Stage 2: a pause (Esc cancels it), then the real one appears
    // at once over the live page, with the sound.
    setSmall({ face: FACES[Math.floor(Math.random() * FACES.length)], x: 10 + Math.random() * 55, y: 14 + Math.random() * 45, rot: (Math.random() - 0.5) * 30 })
    setWaiting(true)
    if (prefs.sfx) playScare('mild', prefs.volume)
    const pause = lv === 'extreme' ? 3200 : 1400
    window.setTimeout(() => { if (token.current === my) setSmall(null) }, Math.min(pause - 200, 1500))
    window.setTimeout(() => {
      if (token.current !== my) return
      setWaiting(false)
      // never while a panel/dialog is open, on the money / log-in pages, or when the tab is hidden
      if (!force && (QUIET.includes(pathRef.current) || document.hidden || document.querySelector('[role="dialog"], [role="alertdialog"]'))) return
      if (lv === 'extreme') audio.configure({ music: false })
      show()
    }, pause)
  }, [prefs.sfx, prefs.volume, restoreMusic])

  // Mild / Strong: now and then, on a timer
  useEffect(() => {
    if (!on || level === 'extreme') return
    let id = 0
    const schedule = (ms: number) => {
      id = window.setTimeout(() => {
        const blocked = QUIET.includes(pathRef.current) || document.hidden || Date.now() - last.current < GAP
        if (blocked) return schedule(25_000)
        void fire(level)
        schedule(90_000 + Math.random() * 120_000)
      }, ms)
    }
    schedule(20_000 + Math.random() * 25_000)
    return () => window.clearTimeout(id)
  }, [on, level, fire])

  // Extreme: about 1 click in 10 (after a grace period, and never inside dialogs/panels/the header)
  useEffect(() => {
    if (!on || level !== 'extreme') return
    last.current = Date.now()
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      if (!t || t.closest('[role="dialog"], [role="alertdialog"], aside[aria-label="Sidebar"], header')) return
      if (QUIET.includes(pathRef.current) || Date.now() - last.current < EXTREME_GAP) return
      if (Math.random() < 0.1) void fire('extreme')
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [on, level, fire])

  useEffect(() => {
    const onPrev = () => { if (prefs.scares !== 'off' && !prefs.focus) void fire(level, true) }
    window.addEventListener('mythiq:scare-preview', onPrev)
    return () => window.removeEventListener('mythiq:scare-preview', onPrev)
  }, [prefs.scares, prefs.focus, level, fire])

  useEffect(() => {
    if (!scare && !building && !small && !waiting) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && dismiss()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scare, building, small, waiting, dismiss])

  if (building) {
    return <div role="alertdialog" aria-label="Something is coming. Click to cancel." onClick={dismiss} className="fixed inset-0 z-[130] cursor-none bg-black" style={{ animation: 'scare-dim 1.3s ease-in both' }} />
  }
  if (small && !scare) {
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[130]">
        <div style={{ position: 'absolute', left: `${small.x}vw`, top: `${small.y}vh`, textAlign: 'center', animation: reduce ? 'none' : 'scare-zoom .18s cubic-bezier(.2,1.6,.4,1) both' }}>
          <span aria-hidden="true" style={{ display: 'block', fontSize: '18vmin', lineHeight: 1, transform: `rotate(${small.rot}deg)`, filter: 'drop-shadow(0 0 24px rgb(255 40 40 / .7))' }}>{small.face}</span>
          <p className="font-display text-3xl font-black tracking-wide text-white" style={{ textShadow: '0 2px 12px #000, 0 0 18px #f00' }}>BOO!</p>
          <p className="text-sm font-medium text-white/90" style={{ textShadow: '0 1px 6px #000' }}>It’s a jumpscare…</p>
        </div>
      </div>
    )
  }
  if (!scare) return null
  const heavy = scare.level === 'extreme'
  return (
    <div role="alertdialog" aria-label="Jumpscare" onClick={dismiss} className={`fixed inset-0 z-[130] flex cursor-pointer flex-col items-center justify-center overflow-hidden ${heavy ? '' : 'bg-black'}`} style={reduce ? undefined : { animation: scare.level === 'extreme' ? 'scare-shake 0.28s linear 9' : scare.level === 'strong' ? 'scare-shake 0.5s linear' : undefined }}>
      <div style={{ animation: reduce || heavy ? 'none' : 'scare-zoom 0.3s cubic-bezier(.2,1.4,.4,1) both' }}>
        {heavy && scare.img ? (
          <img src={scare.img} alt="" style={{ maskImage: 'radial-gradient(closest-side, #000 60%, transparent 100%)', WebkitMaskImage: 'radial-gradient(closest-side, #000 60%, transparent 100%)', maxHeight: '90vh', maxWidth: '96vw', objectFit: 'contain', animation: reduce ? 'none' : 'scare-lunge 1.6s ease-out forwards' }} />
        ) : heavy ? (
          <MonsterCanvas variant={scare.variant} still={reduce} />
        ) : (
          <span style={{ fontSize: '42vmin', lineHeight: 1, filter: 'drop-shadow(0 0 40px rgb(255 40 40 / 0.6))' }} aria-hidden>{scare.face}</span>
        )}
      </div>
      {heavy && <div className="pointer-events-none absolute inset-0 opacity-25 mix-blend-overlay" style={{ backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='2'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")", animation: reduce ? 'none' : 'static-shift 0.25s steps(3) infinite' }} />}
      {heavy && (
        <>
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style={{ animation: reduce ? 'none' : 'crack-in 0.01s linear 0.12s both', opacity: reduce ? 0 : undefined }}>
            <g stroke="#fff" strokeWidth="0.25" fill="none" opacity="0.85" strokeLinecap="round" strokeLinejoin="round">
              <path d="M52 48 L46 34 L50 22 L44 8 L45 0 M46 34 L34 30 L30 18 M52 48 L66 42 L74 28 L72 12 M66 42 L80 46 L92 40 M52 48 L58 64 L50 78 L56 100 M58 64 L72 70 L86 84 M50 78 L36 84 L24 96 M52 48 L36 54 L22 50 L10 58 L0 56" />
              <path d="M30 18 L22 14 M74 28 L84 20 M86 84 L96 90 M24 96 L14 100" strokeWidth="0.15" />
            </g>
          </svg>
          <p className="pointer-events-none absolute top-[7%] font-display text-3xl font-black uppercase tracking-[0.35em] text-red-600 sm:text-5xl" style={{ textShadow: '0 0 18px #f00, 3px 0 0 #0ff', animation: reduce ? 'none' : 'crack-in 0.25s ease-out 0.3s both' }} aria-hidden="true">I see you</p>
        </>
      )}
      {!heavy && <p className="mt-4 font-display text-4xl font-bold tracking-widest text-white">BOO!</p>}
      {scare.level !== 'mild' && !reduce && <div className="pointer-events-none absolute inset-0 bg-red-700" style={{ animation: 'scare-flash 0.25s ease-out 1 both' }} />}
      <button onClick={(e) => { e.stopPropagation(); setScares('off'); dismiss() }} className="absolute bottom-6 rounded-full border border-white/40 bg-black/60 px-5 py-2 text-sm text-white/90 hover:bg-white/10">Turn jumpscares off</button>
    </div>
  )
}
