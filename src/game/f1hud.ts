// Fly & Drive 3D: the F1 telemetry overlay, drawn on a transparent 2D canvas over the WebGL view.
// Speed / gear / revs / DRS / fuel, a tyre diagram (temperature + tread), engine and brake temperatures, lap timing
// with a live delta to the best lap, the running order, the start lights, pit-stop progress, warnings and a mini-map.

import { fmtLap } from './fmt'
import {
  COMPOUND, FUEL_MAX, RPM_MAX, TYRE_HI, TYRE_LO, W_BRAKES, W_ENGINE, W_FUEL_LOW, W_FUEL_OUT, W_PUNCTURE, W_TYRE_COLD,
  W_TYRE_HOT, W_TYRE_WORN, fuelLaps, pitOffsetAt, type Circuit,
} from './f1'
import type { F1Session } from './f1race'
import { TAU, bar, fBig, fMid, fSmall, fTiny, glass, panel, pill, rrect, setFonts, tempColor } from './draw'

const WARN_RED = 'rgba(220,40,50,0.92)'
const WARN_AMBER = 'rgba(214,138,20,0.92)'
const INFO = 'rgba(30,40,70,0.9)'
const DRS_GREEN = '#35d07a'
const WHEEL_SHORT = ['FL', 'FR', 'RL', 'RR']

export interface F1Hud {
  draw(ctx: CanvasRenderingContext2D, s: F1Session, w: number, h: number, dpr: number, opts: HudOpts): void
  /** call when the player completes a lap (keeps the best-lap trace for the live delta) */
  lap(s: F1Session): void
}
export interface HudOpts { calm: boolean; lift: number; cam: string; quality: string; fps: number; voice: string }

export function createF1Hud(C: Circuit): F1Hud {
  // mini-map path (built once)
  const track = new Path2D()
  track.moveTo(C.px[0], C.py[0])
  for (let i = 1; i < C.n; i++) track.lineTo(C.px[i], C.py[i])
  track.closePath()
  const pit = new Path2D()
  let first = true
  for (let k = -C.n; k <= C.n; k++) {
    const rs = k * C.step
    if (rs < C.pitIn0 || rs > C.pitOut1 || Math.abs(rs) > C.len / 2) continue
    const i = ((k % C.n) + C.n) % C.n
    const off = pitOffsetAt(C, rs)
    const x = C.px[i] - C.ty[i] * off
    const y = C.py[i] + C.tx[i] * off
    if (first) { pit.moveTo(x, y); first = false } else pit.lineTo(x, y)
  }
  // live delta: time into the lap at each sample, for this lap and the best one
  const cur = new Float32Array(C.n).fill(-1)
  const best = new Float32Array(C.n).fill(-1)
  let hasBest = false

  function lap(s: F1Session) {
    const f = s.cars[0].f1
    if (f.lastLap > 0 && f.lastLap <= f.bestLap + 1e-6) { best.set(cur); hasBest = true }
    cur.fill(-1)
  }

  function draw(ctx: CanvasRenderingContext2D, s: F1Session, W: number, H: number, dpr: number, o: HudOpts) {
    const u = Math.max(0.62, Math.min(1.3, Math.min(W / dpr / 1050, H / dpr / 640))) * dpr
    setFonts(u)
    const me = s.cars[0]
    const f = me.f1
    const pad = 12 * u
    const blink = o.calm ? 1 : Math.sin(s.clock * 9) > -0.2 ? 1 : 0.45
    const spec = COMPOUND[f.compound]
    const race = s.cfg.mode === 'race'
    ctx.textBaseline = 'alphabetic'
    if (f.lapStart >= 0 && s.phase !== 'countdown') cur[f.seg] = s.time - f.lapStart

    // ---- card 1: speed, gear, revs, DRS, next tyres, fuel
    const px = pad
    const py = pad
    const pw = 212 * u
    const ph = 128 * u
    glass(ctx, px, py, pw, ph, 12 * u, u)
    ctx.fillStyle = me.color
    panel(ctx, px + 4 * u, py + 10 * u, 3 * u, ph - 20 * u, 1.5 * u)
    ctx.textAlign = 'left'
    ctx.font = fSmall
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.fillText(`#${me.num} · ${o.cam}`, px + 16 * u, py + 20 * u)
    ctx.fillStyle = spec.color
    ctx.beginPath(); ctx.arc(px + pw - 64 * u, py + 16 * u, 5 * u, 0, TAU); ctx.fill()
    ctx.font = fTiny
    ctx.fillStyle = '#ffffff'
    ctx.fillText(spec.label.toUpperCase(), px + pw - 55 * u, py + 20 * u)
    ctx.font = fBig
    const kmh = String(Math.round(Math.abs(f.u) * 3.6))
    ctx.fillText(kmh, px + 16 * u, py + 56 * u)
    const kw = ctx.measureText(kmh).width
    ctx.font = fSmall
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    ctx.fillText('km/h', px + 21 * u + kw, py + 56 * u)
    const gbx = px + pw - 52 * u
    ctx.fillStyle = 'rgba(255,255,255,0.1)'
    panel(ctx, gbx, py + 28 * u, 38 * u, 34 * u, 8 * u)
    ctx.font = fBig
    ctx.textAlign = 'center'
    ctx.fillStyle = f.rpm > RPM_MAX - 600 ? '#7fb2ff' : '#ffffff'
    ctx.fillText(f.reverse ? 'R' : f.u < 0.3 && f.gear <= 1 ? 'N' : String(f.gear), gbx + 19 * u, py + 56 * u)
    ctx.textAlign = 'left'
    const segs = 15
    const lit = Math.round(((f.rpm - 4000) / (RPM_MAX - 4000)) * segs)
    const sw = (pw - 32 * u) / segs
    const flash = f.rpm > RPM_MAX - 250 && !o.calm && Math.sin(s.clock * 40) > 0
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i >= lit ? 'rgba(255,255,255,0.12)' : flash ? '#5aa0ff' : i < 8 ? '#3fd36f' : i < 12 ? '#ff4a4a' : '#5aa0ff'
      panel(ctx, px + 16 * u + i * sw, py + 66 * u, sw - 2 * u, 6 * u, 2 * u)
    }
    const dx = px + 16 * u
    const dy = py + 80 * u
    ctx.lineWidth = 1.5 * u
    if (f.drs) { ctx.fillStyle = DRS_GREEN; panel(ctx, dx, dy, 40 * u, 17 * u, 4 * u) }
    rrect(ctx, dx, dy, 40 * u, 17 * u, 4 * u)
    ctx.strokeStyle = f.drs || f.drsAvail ? DRS_GREEN : 'rgba(255,255,255,0.25)'
    ctx.stroke()
    ctx.font = fTiny
    ctx.textAlign = 'center'
    ctx.fillStyle = f.drs ? '#0b2a18' : f.drsAvail ? DRS_GREEN : 'rgba(255,255,255,0.4)'
    ctx.fillText('DRS', dx + 20 * u, dy + 12 * u)
    ctx.textAlign = 'left'
    ctx.fillStyle = 'rgba(255,255,255,0.7)'
    ctx.fillText('NEXT PIT TYRES (T)', dx + 48 * u, dy + 7.5 * u)
    ctx.fillStyle = COMPOUND[f.next].color
    ctx.beginPath(); ctx.arc(dx + 52 * u, dy + 14 * u, 3.5 * u, 0, TAU); ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillText(COMPOUND[f.next].label.toUpperCase(), dx + 60 * u, dy + 17 * u)
    const fl = fuelLaps(f)
    const lowFuel = (f.warn & (W_FUEL_LOW | W_FUEL_OUT)) !== 0
    ctx.fillStyle = lowFuel ? '#ff8080' : 'rgba(255,255,255,0.7)'
    ctx.fillText(`FUEL ${f.fuel.toFixed(1)} kg${fl > 0 ? ` · ~${fl.toFixed(1)} laps` : ''}`, px + 16 * u, py + 110 * u)
    bar(ctx, px + 16 * u, py + 114 * u, pw - 32 * u, 5 * u, f.fuel / FUEL_MAX, lowFuel ? '#ff5050' : '#5fd08a')

    // ---- card 2: tyres, engine, brakes
    const ty = py + ph + 8 * u
    const th = 138 * u
    glass(ctx, px, ty, pw, th, 12 * u, u)
    ctx.font = fTiny
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    ctx.fillText('TYRES  °C / TREAD', px + 12 * u, ty + 16 * u)
    const ccx = px + pw / 2
    const ccy = ty + 58 * u
    ctx.fillStyle = 'rgba(255,255,255,0.14)'
    panel(ctx, ccx - 9 * u, ccy - 30 * u, 18 * u, 60 * u, 6 * u)
    for (let i = 0; i < 4; i++) {
      const front = i < 2
      const left = i % 2 === 0
      const tx = ccx + (left ? -26 * u : 12 * u)
      const tyy = ccy + (front ? -32 * u : 6 * u)
      const T = f.temp[i]
      ctx.fillStyle = f.wear[i] <= 0 ? '#555' : tempColor(T, TYRE_LO, TYRE_HI)
      panel(ctx, tx, tyy, 14 * u, 26 * u, 4 * u)
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      const worn = (1 - Math.max(0, f.wear[i]) / 100) * 26 * u
      if (worn > 0.5) panel(ctx, tx, tyy, 14 * u, worn, 4 * u)
      ctx.font = fSmall
      ctx.textAlign = left ? 'right' : 'left'
      const lx = left ? tx - 6 * u : tx + 20 * u
      ctx.fillStyle = '#ffffff'
      ctx.fillText(`${Math.round(T)}°`, lx, tyy + 11 * u)
      ctx.font = fTiny
      ctx.fillStyle = f.wear[i] < 25 ? '#ff8080' : 'rgba(255,255,255,0.7)'
      ctx.fillText(f.wear[i] <= 0 ? 'FLAT' : `${Math.round(f.wear[i])}%`, lx, tyy + 23 * u)
      ctx.fillStyle = 'rgba(255,255,255,0.4)'
      ctx.textAlign = left ? 'left' : 'right'
      ctx.fillText(WHEEL_SHORT[i], left ? px + 12 * u : px + pw - 12 * u, tyy + 17 * u)
    }
    ctx.textAlign = 'left'
    const gw = (pw - 36 * u) / 2
    const by = ty + th - 24 * u
    ctx.font = fTiny
    ctx.fillStyle = f.engT > 115 ? '#ff8080' : 'rgba(255,255,255,0.7)'
    ctx.fillText(`ENGINE ${Math.round(f.engT)}°C`, px + 12 * u, by)
    bar(ctx, px + 12 * u, by + 5 * u, gw, 5 * u, (f.engT - 60) / 80, tempColor(f.engT, 80, 110))
    ctx.fillStyle = f.brakeT > 950 ? '#ff8080' : 'rgba(255,255,255,0.7)'
    ctx.fillText(`BRAKES ${Math.round(f.brakeT)}°C`, px + 24 * u + gw, by)
    bar(ctx, px + 24 * u + gw, by + 5 * u, gw, 5 * u, f.brakeT / 1200, tempColor(f.brakeT, 350, 900))

    // ---- card 3: position + lap timing (top right)
    const lw = 176 * u
    const lh = (race ? 118 : 100) * u
    const lx = W - lw - pad
    const ly = pad
    glass(ctx, lx, ly, lw, lh, 12 * u, u)
    let yy = ly + 18 * u
    if (race) {
      const pos = s.order.indexOf(0) + 1
      ctx.font = fMid
      ctx.fillStyle = '#ffffff'
      ctx.fillText(`P${pos}`, lx + 12 * u, yy + 2 * u)
      ctx.font = fTiny
      ctx.fillStyle = 'rgba(255,255,255,0.6)'
      ctx.textAlign = 'right'
      ctx.fillText(`OF ${s.cars.length} · LAP ${Math.min(s.cfg.laps, f.laps + 1)} / ${s.cfg.laps}`, lx + lw - 12 * u, yy)
      ctx.textAlign = 'left'
      yy += 22 * u
    } else {
      ctx.font = fTiny
      ctx.fillStyle = 'rgba(255,255,255,0.6)'
      ctx.fillText(`PRACTICE · LAP ${f.laps + 1}${f.lapStart < 0 ? ' (OUT LAP)' : ''}`, lx + 12 * u, yy)
      yy += 4 * u
    }
    ctx.font = fMid
    ctx.fillStyle = '#ffffff'
    const curT = f.lapStart >= 0 && s.phase !== 'countdown' ? s.time - f.lapStart : 0
    ctx.fillText(curT > 0 ? fmtLap(curT) : '0:00.000', lx + 12 * u, yy + 20 * u)
    if (hasBest && best[f.seg] >= 0 && cur[f.seg] >= 0) {
      const d = cur[f.seg] - best[f.seg]
      ctx.font = fSmall
      ctx.textAlign = 'right'
      ctx.fillStyle = d <= 0 ? '#3fd36f' : '#ff6a6a'
      ctx.fillText(`${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`, lx + lw - 12 * u, yy + 19 * u)
      ctx.textAlign = 'left'
    }
    ctx.font = fTiny
    ctx.fillStyle = 'rgba(255,255,255,0.7)'
    ctx.fillText(`LAST  ${fmtLap(f.lastLap)}`, lx + 12 * u, yy + 40 * u)
    ctx.fillStyle = f.bestLap > 0 ? '#c38bff' : 'rgba(255,255,255,0.7)'
    ctx.fillText(`BEST  ${fmtLap(f.bestLap)}`, lx + 12 * u, yy + 56 * u)

    // ---- timing tower (race)
    let towerBottom = ly + lh
    if (race && s.cars.length > 1) {
      const rowH = 17 * u
      const tw = lw
      const thh = rowH * s.cars.length + 10 * u
      const tyy = ly + lh + 8 * u
      glass(ctx, lx, tyy, tw, thh, 10 * u, u)
      for (let k = 0; k < s.order.length; k++) {
        const ci = s.order[k]
        const c = s.cars[ci]
        const ry = tyy + 5 * u + k * rowH
        if (ci === 0) { ctx.fillStyle = 'rgba(255,255,255,0.12)'; panel(ctx, lx + 4 * u, ry, tw - 8 * u, rowH, 4 * u) }
        ctx.font = fTiny
        ctx.fillStyle = 'rgba(255,255,255,0.65)'
        ctx.fillText(String(k + 1), lx + 10 * u, ry + 12 * u)
        ctx.fillStyle = c.color
        panel(ctx, lx + 24 * u, ry + 3 * u, 3 * u, rowH - 6 * u, 1 * u)
        ctx.fillStyle = '#ffffff'
        ctx.fillText(c.short, lx + 32 * u, ry + 12 * u)
        ctx.textAlign = 'right'
        let txt = ''
        if (c.f1.dnf) txt = 'OUT'
        else if (c.f1.pitT > 0 || c.f1.inPit) txt = 'PIT'
        else if (c.finished) txt = 'FINISH'
        else if (k === 0) txt = `L${Math.min(s.cfg.laps, c.f1.laps + 1)}`
        else {
          const lead = s.cars[s.order[0]].f1
          const gapM = (lead.prog - c.f1.prog) / 8
          txt = gapM > s.circuit.len / 8 ? `+${Math.floor(gapM / (s.circuit.len / 8))}L` : `+${(gapM / Math.max(25, Math.abs(lead.u))).toFixed(1)}`
        }
        ctx.fillStyle = txt === 'PIT' ? '#ffd23f' : 'rgba(255,255,255,0.75)'
        ctx.fillText(txt, lx + tw - 10 * u, ry + 12 * u)
        ctx.textAlign = 'left'
      }
      towerBottom = tyy + thh
    }
    void towerBottom

    // ---- start lights (countdown)
    const cx = W / 2
    if (s.phase === 'countdown') {
      const bw = 46 * u
      const gap = 10 * u
      const total = bw * 5 + gap * 4
      const sx = cx - total / 2
      const sy = H * 0.12
      for (let k = 0; k < 5; k++) {
        const x0 = sx + k * (bw + gap)
        ctx.fillStyle = 'rgba(12,12,16,0.88)'
        panel(ctx, x0, sy, bw, bw * 2.05, 8 * u)
        for (let r = 0; r < 2; r++) {
          ctx.fillStyle = s.lights > k ? '#ff2020' : '#3a1212'
          ctx.beginPath(); ctx.arc(x0 + bw / 2, sy + bw * 0.55 + r * bw * 0.95, bw * 0.34, 0, TAU); ctx.fill()
        }
      }
      ctx.font = fSmall
      ctx.textAlign = 'center'
      ctx.fillStyle = '#ffffff'
      ctx.fillText(s.lights < 5 ? 'Hold the revs… (W)' : 'Wait for lights out!', cx, sy + bw * 2.05 + 22 * u)
      ctx.textAlign = 'left'
    }

    // ---- pit stop progress
    if (f.pitT > 0) {
      const cw = 260 * u
      const chh = 70 * u
      const cy = H * 0.3
      glass(ctx, cx - cw / 2, cy, cw, chh, 14 * u, u)
      ctx.textAlign = 'center'
      ctx.font = fMid
      ctx.fillStyle = '#ffffff'
      ctx.fillText(`PIT STOP  ${(f.pitTotal - f.pitT).toFixed(1)} s`, cx, cy + 26 * u)
      ctx.font = fTiny
      ctx.fillStyle = 'rgba(255,255,255,0.75)'
      ctx.fillText(`Fitting ${COMPOUND[f.next].label} tyres · refuelling · T to change`, cx, cy + 44 * u)
      bar(ctx, cx - cw / 2 + 16 * u, cy + 52 * u, cw - 32 * u, 6 * u, 1 - f.pitT / f.pitTotal, '#ffd23f')
      ctx.textAlign = 'left'
    }

    // ---- warnings (centre top, below the lights)
    let wy = pad + (s.phase === 'countdown' ? H * 0.12 + 130 * u : 6 * u)
    const wcx = Math.max(cx, (px + pw + lx) / 2)
    const wm = f.warn
    const P = (t: string, c: string, a = 1) => { pill(ctx, wcx, wy, t, c, u, a); wy += 30 * u }
    if (wm & W_FUEL_OUT) P(f.dnf ? 'OUT OF FUEL · RETIRED' : 'OUT OF FUEL', WARN_RED, blink)
    if (wm & W_PUNCTURE) P('PUNCTURE · box this lap (B)', WARN_RED, blink)
    if (wm & W_ENGINE) P(f.engT > 120 ? 'ENGINE OVERHEATING · power cut' : 'ENGINE HOT · lift and coast', WARN_RED, f.engT > 120 ? blink : 1)
    if (wm & W_BRAKES) P('BRAKES FADING · brake earlier', WARN_RED, blink)
    if (wm & W_FUEL_LOW) P('LOW FUEL · box soon (B)', WARN_AMBER)
    if (wm & W_TYRE_HOT) P('TYRES OVERHEATING', WARN_AMBER)
    if (wm & W_TYRE_WORN && !(wm & W_PUNCTURE)) P('TYRES WORN · box (B)', WARN_AMBER)
    if (wm & W_TYRE_COLD && s.phase === 'racing' && f.pitT <= 0) P('COLD TYRES · low grip', 'rgba(50,110,200,0.9)')
    if (f.pilot && f.pitT <= 0) P('PIT LANE · the car drives itself to the box', INFO)
    else if (f.pitReq) P('BOX THIS LAP · B to cancel', 'rgba(150,110,20,0.92)')
    else if (f.limiter && f.pitT <= 0) P('PIT LIMITER 80 km/h · stop in your box', INFO)
    if (f.drsAvail && !f.drs && s.phase === 'racing') P('DRS AVAILABLE · Space', 'rgba(30,140,80,0.9)')
    if (o.voice) P(o.voice, 'rgba(60,40,110,0.9)')

    // ---- mini-map (bottom right)
    const mw = 168 * u
    const spanX = C.maxX - C.minX
    const spanY = C.maxY - C.minY
    const sc = mw / spanX
    const mh = spanY * sc
    const mx = W - mw - pad
    const my = H - mh - pad - o.lift
    glass(ctx, mx - 6 * u, my - 6 * u, mw + 12 * u, mh + 12 * u, 12 * u, u)
    ctx.save()
    ctx.translate(mx, my)
    ctx.scale(sc, sc)
    ctx.translate(-C.minX, -C.minY)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'
    ctx.lineWidth = (2 * u) / sc
    ctx.stroke(pit)
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth = (3.2 * u) / sc
    ctx.stroke(track)
    ctx.fillStyle = '#ffd23f'
    ctx.beginPath(); ctx.arc(C.px[0], C.py[0], (3 * u) / sc, 0, TAU); ctx.fill()
    for (let j = s.cars.length - 1; j >= 0; j--) {
      const c = s.cars[j]
      ctx.fillStyle = c.color
      ctx.strokeStyle = j === 0 ? '#ffffff' : 'rgba(0,0,0,0.6)'
      ctx.lineWidth = (1.5 * u) / sc
      ctx.beginPath(); ctx.arc(c.x, c.y, ((j === 0 ? 5 : 3.6) * u) / sc, 0, TAU); ctx.fill(); ctx.stroke()
    }
    ctx.restore()

    // ---- footer: quality / fps
    ctx.font = fTiny
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.textAlign = 'left'
    ctx.fillText(`${o.quality.toUpperCase()} · ${Math.round(o.fps)} FPS`, pad, H - pad - o.lift)
  }

  return { draw, lap }
}
