// Fly & Drive: everything is drawn in code with flat colours (no images). One canvas, one viewport per player.
// Hot-path rules: no allocation per frame (paths are built once in createScene, arrays are module constants).

import { RING_COUNT, WORLD, type World } from './world'
import { fmtTime, TRAIL, type Game, type Vehicle } from './engine'

const FONT = '"Space Grotesk", "Segoe UI", system-ui, sans-serif'
const C = {
  sea: '#2aa6d6', seaMark: 'rgba(255,255,255,0.16)', shallow: 'rgba(110,222,232,0.38)', sand: '#f3dca1', grass: '#7bd05e',
  roadEdge: '#434a58', road: '#5d6575', roadLine: '#f6e58a', border: 'rgba(255,255,255,0.22)',
  treeDark: '#3a9647', treeLight: '#5dbb5a', wall: '#f7efd9', gap: '#0c1020',
}
const ROOFS = ['#e25c4b', '#4b8be2', '#e2b84b', '#8d5be2', '#3fb98a', '#e27fb0']
const DASH = [30, 26]
const NODASH: number[] = []
const TAU = Math.PI * 2

export interface Scene { islands: Path2D; roads: Path2D; mini: HTMLCanvasElement | null }

export function createScene(world: World): Scene {
  const islands = new Path2D()
  for (const poly of world.islands) {
    islands.moveTo(poly[0], poly[1])
    for (let i = 2; i < poly.length; i += 2) islands.lineTo(poly[i], poly[i + 1])
    islands.closePath()
  }
  const roads = new Path2D()
  world.roads.forEach((r, k) => {
    roads.moveTo(r[0], r[1])
    for (let i = 2; i < r.length; i += 2) roads.lineTo(r[i], r[i + 1])
    if (world.roadClosed[k]) roads.closePath()
  })
  let mini: HTMLCanvasElement | null = null
  try {
    mini = document.createElement('canvas')
    mini.width = 192
    mini.height = 192
    const m = mini.getContext('2d')
    if (m) {
      m.scale(192 / WORLD, 192 / WORLD)
      m.fillStyle = C.sea
      m.fillRect(0, 0, WORLD, WORLD)
      m.fillStyle = C.grass
      m.fill(islands)
      m.lineJoin = 'round'
      m.lineWidth = 90
      m.strokeStyle = C.roadEdge
      m.stroke(roads)
    }
  } catch { mini = null }
  return { islands, roads, mini }
}

/* ------------------------------------ helpers ------------------------------------ */

let fontU = 0
let fSmall = ''
let fMid = ''
let fBig = ''
let fHuge = ''
function setFonts(u: number) {
  if (u === fontU) return
  fontU = u
  fSmall = `600 ${Math.round(12 * u)}px ${FONT}`
  fMid = `700 ${Math.round(16 * u)}px ${FONT}`
  fBig = `700 ${Math.round(30 * u)}px ${FONT}`
  fHuge = `800 ${Math.round(72 * u)}px ${FONT}`
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r)
  else ctx.rect(x, y, w, h)
  ctx.fill()
}

/* ------------------------------------ world layers ------------------------------------ */

function drawWaves(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, t: number) {
  const S = 190
  ctx.fillStyle = C.seaMark
  ctx.beginPath()
  for (let gy = Math.floor(y0 / S); gy <= Math.floor(y1 / S); gy++) {
    for (let gx = Math.floor(x0 / S); gx <= Math.floor(x1 / S); gx++) {
      const h = Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453
      const f = h - Math.floor(h)
      const ox = f * 120 + Math.sin(t * 0.8 + gx + gy) * 8
      const oy = ((f * 7.3) % 1) * 120
      ctx.rect(gx * S + ox, gy * S + oy, 30 + f * 22, 4)
    }
  }
  ctx.fill()
}

function drawGround(ctx: CanvasRenderingContext2D, sc: Scene, x0: number, y0: number, x1: number, y1: number, t: number) {
  ctx.fillStyle = C.sea
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
  drawWaves(ctx, x0, y0, x1, y1, t)
  // soft world border so the bounce at the edge makes sense
  ctx.strokeStyle = C.border
  ctx.lineWidth = 6
  ctx.setLineDash(DASH)
  ctx.strokeRect(120, 120, WORLD - 240, WORLD - 240)
  ctx.setLineDash(NODASH)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = C.shallow
  ctx.lineWidth = 130
  ctx.stroke(sc.islands)
  ctx.strokeStyle = C.sand
  ctx.lineWidth = 38
  ctx.stroke(sc.islands)
  ctx.fillStyle = C.grass
  ctx.fill(sc.islands)
  ctx.strokeStyle = C.roadEdge
  ctx.lineWidth = 88
  ctx.stroke(sc.roads)
  ctx.strokeStyle = C.road
  ctx.lineWidth = 76
  ctx.stroke(sc.roads)
  ctx.strokeStyle = C.roadLine
  ctx.lineWidth = 4
  ctx.setLineDash(DASH)
  ctx.stroke(sc.roads)
  ctx.setLineDash(NODASH)
}

function drawTown(ctx: CanvasRenderingContext2D, world: World, x0: number, y0: number, x1: number, y1: number) {
  for (let i = 0; i < world.houses.length; i++) {
    const h = world.houses[i]
    if (h.x + h.w < x0 || h.x - h.w > x1 || h.y + h.h < y0 || h.y - h.h > y1) continue
    ctx.fillStyle = 'rgba(0,0,0,0.18)'
    ctx.fillRect(h.x - h.w / 2 + 6, h.y - h.h / 2 + 8, h.w, h.h)
    ctx.fillStyle = C.wall
    ctx.fillRect(h.x - h.w / 2, h.y - h.h / 2, h.w, h.h)
    ctx.fillStyle = ROOFS[h.roof]
    ctx.fillRect(h.x - h.w / 2 + 4, h.y - h.h / 2 + 4, h.w - 8, h.h - 8)
    ctx.fillStyle = 'rgba(255,255,255,0.28)'
    ctx.fillRect(h.x - h.w / 2 + 4, h.y - 2, h.w - 8, 4)
  }
}

function drawTrees(ctx: CanvasRenderingContext2D, world: World, x0: number, y0: number, x1: number, y1: number) {
  const t = world.trees
  ctx.fillStyle = C.treeDark
  ctx.beginPath()
  for (let i = 0; i < t.length; i += 3) {
    const r = t[i + 2]
    if (t[i] < x0 - r || t[i] > x1 + r || t[i + 1] < y0 - r || t[i + 1] > y1 + r) continue
    ctx.moveTo(t[i] + r, t[i + 1])
    ctx.arc(t[i], t[i + 1], r, 0, TAU)
  }
  ctx.fill()
  ctx.fillStyle = C.treeLight
  ctx.beginPath()
  for (let i = 0; i < t.length; i += 3) {
    const r = t[i + 2]
    if (t[i] < x0 - r || t[i] > x1 + r || t[i + 1] < y0 - r || t[i + 1] > y1 + r) continue
    ctx.moveTo(t[i] - r * 0.2 + r * 0.62, t[i + 1] - r * 0.2)
    ctx.arc(t[i] - r * 0.2, t[i + 1] - r * 0.2, r * 0.62, 0, TAU)
  }
  ctx.fill()
}

function cloudPath(ctx: CanvasRenderingContext2D, world: World, x0: number, y0: number, x1: number, y1: number, dx: number, dy: number) {
  const c = world.clouds
  ctx.beginPath()
  for (let i = 0; i < c.length; i += 4) {
    const x = c[i] + dx
    const y = c[i + 1] + dy
    const r = c[i + 2]
    if (x < x0 - r * 2 || x > x1 + r * 2 || y < y0 - r * 2 || y > y1 + r * 2) continue
    ctx.moveTo(x - r * 0.6 + r * 0.7, y + r * 0.1)
    ctx.arc(x - r * 0.6, y + r * 0.1, r * 0.7, 0, TAU)
    ctx.moveTo(x + r, y - r * 0.2)
    ctx.arc(x, y - r * 0.2, r, 0, TAU)
    ctx.moveTo(x + r * 0.65 + r * 0.65, y + r * 0.1)
    ctx.arc(x + r * 0.65, y + r * 0.1, r * 0.65, 0, TAU)
  }
}

function drawRings(ctx: CanvasRenderingContext2D, g: Game, x0: number, y0: number, x1: number, y1: number) {
  const rings = g.world.rings
  const vs = g.vehicles
  const pulse = g.cfg.calm ? 0 : Math.sin(g.clock * 5) * 4
  ctx.lineCap = 'butt'
  for (let i = 0; i < RING_COUNT; i++) {
    const x = rings[i * 2]
    const y = rings[i * 2 + 1]
    if (x < x0 - 90 || x > x1 + 90 || y < y0 - 90 || y > y1 + 90) continue
    let hit = false
    for (let j = 0; j < vs.length; j++) {
      const v = vs[j]
      if (v.finished || v.collected % RING_COUNT !== i) continue
      hit = true
      const r = 56 + pulse - j * 12
      ctx.strokeStyle = v.color
      ctx.globalAlpha = 0.2
      ctx.lineWidth = 28
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke()
      ctx.globalAlpha = 0.45
      ctx.lineWidth = 16
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke()
      ctx.globalAlpha = 1
      ctx.lineWidth = 7
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke()
    }
    if (!hit) {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'
      ctx.lineWidth = 7
      ctx.beginPath(); ctx.arc(x, y, 54, 0, TAU); ctx.stroke()
    }
    ctx.fillStyle = hit ? '#ffffff' : 'rgba(255,255,255,0.7)'
    ctx.font = fBigWorld
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(i + 1), x, y + 2)
  }
  ctx.globalAlpha = 1
}
const fBigWorld = `800 34px ${FONT}`

/* ------------------------------------ vehicles ------------------------------------ */

function drawPlane(ctx: CanvasRenderingContext2D, v: Vehicle, t: number, shadow: boolean) {
  const wing = 1 - 0.25 * Math.abs(v.bank)
  if (shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)'
    ctx.beginPath(); ctx.ellipse(0, 0, 27, 7, 0, 0, TAU); ctx.fill()
    ctx.fillRect(-6, -30 * wing, 14, 60 * wing)
    ctx.fillRect(-28, -12, 9, 24)
    return
  }
  ctx.fillStyle = '#f4f6fb'
  ctx.fillRect(-6, -31 * wing, 15, 62 * wing)
  ctx.fillRect(-29, -13, 10, 26)
  ctx.fillStyle = v.color
  ctx.fillRect(-6, -31 * wing, 15, 8 * wing)
  ctx.fillRect(-6, 23 * wing, 15, 8 * wing)
  ctx.beginPath(); ctx.ellipse(0, 0, 28, 7.5, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = '#bfe6ff'
  ctx.beginPath(); ctx.ellipse(6, 0, 6, 4, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = 'rgba(30,30,40,0.5)'
  const spin = Math.sin(t * 90) * 11
  ctx.fillRect(27, -spin - 1, 3, spin * 2 + 2)
  if (v.boostT > 0) {
    ctx.fillStyle = '#ffd86b'
    ctx.beginPath(); ctx.moveTo(-30, -5); ctx.lineTo(-52 - Math.sin(t * 60) * 5, 0); ctx.lineTo(-30, 5); ctx.fill()
  }
}

function drawCar(ctx: CanvasRenderingContext2D, v: Vehicle, t: number) {
  ctx.fillStyle = '#20232c'
  ctx.fillRect(-17, -15, 10, 5); ctx.fillRect(9, -15, 10, 5)
  ctx.fillRect(-17, 10, 10, 5); ctx.fillRect(9, 10, 10, 5)
  ctx.fillStyle = v.color
  ctx.fillRect(-23, -11, 46, 22)
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  ctx.fillRect(-23, -11, 46, 5)
  ctx.fillStyle = 'rgba(0,0,0,0.22)'
  ctx.fillRect(-9, -8, 13, 16)
  ctx.fillStyle = '#bfe6ff'
  ctx.fillRect(5, -8, 8, 16)
  ctx.fillStyle = '#fff3b0'
  ctx.fillRect(21, -10, 3, 5); ctx.fillRect(21, 5, 3, 5)
  if (v.boostT > 0) {
    ctx.fillStyle = '#ffd86b'
    ctx.beginPath(); ctx.moveTo(-23, -6); ctx.lineTo(-44 - Math.sin(t * 60) * 5, 0); ctx.lineTo(-23, 6); ctx.fill()
  }
}

function drawVehicles(ctx: CanvasRenderingContext2D, g: Game, viewer: number) {
  const vs = g.vehicles
  // plane contrails first (under everything)
  if (!g.cfg.calm) {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'
    ctx.lineWidth = 6
    for (let j = 0; j < vs.length; j++) {
      const v = vs[j]
      if (v.kind !== 'plane' || v.trailN < 2) continue
      ctx.beginPath()
      const start = (v.trailI - v.trailN + TRAIL) % TRAIL
      for (let k = 0; k < v.trailN; k++) {
        const idx = (start + k) % TRAIL
        if (k === 0) ctx.moveTo(v.trail[idx * 2], v.trail[idx * 2 + 1])
        else ctx.lineTo(v.trail[idx * 2], v.trail[idx * 2 + 1])
      }
      ctx.lineTo(v.x, v.y)
      ctx.stroke()
    }
  }
  for (let j = 0; j < vs.length; j++) {
    const v = vs[j]
    ctx.save()
    if (v.kind === 'plane') {
      ctx.translate(v.x + 16, v.y + 24)
      ctx.rotate(v.heading)
      drawPlane(ctx, v, g.clock, true)
    } else {
      ctx.translate(v.x + 5, v.y + 7)
      ctx.rotate(v.heading)
      ctx.fillStyle = 'rgba(0,0,0,0.25)'
      ctx.fillRect(-23, -11, 46, 22)
    }
    ctx.restore()
  }
  for (let j = 0; j < vs.length; j++) {
    const v = vs[j]
    ctx.save()
    ctx.translate(v.x, v.y)
    ctx.rotate(v.heading)
    if (v.kind === 'plane') drawPlane(ctx, v, g.clock, false)
    else drawCar(ctx, v, g.clock)
    ctx.restore()
    ctx.font = fMidWorld
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = v.color
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'
    ctx.lineWidth = 4
    if (vs.length > 1) {
      const label = j === 0 ? 'P1' : 'P2'
      ctx.strokeText(label, v.x, v.y - 40)
      ctx.fillText(label, v.x, v.y - 40)
    }
  }
  void viewer
}
const fMidWorld = `700 18px ${FONT}`

/* ------------------------------------ HUD ------------------------------------ */

function drawHud(ctx: CanvasRenderingContext2D, sc: Scene, g: Game, pi: number, x: number, y: number, w: number, h: number, u: number) {
  const v = g.vehicles[pi]
  const race = g.cfg.mode === 'race'
  const pad = 10 * u
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  // info panel
  const ph = (race ? 96 : 78) * u
  ctx.fillStyle = 'rgba(10,12,26,0.6)'
  panel(ctx, x + pad, y + pad, 176 * u, ph, 12 * u)
  ctx.fillStyle = v.color
  ctx.beginPath(); ctx.arc(x + pad + 14 * u, y + pad + 17 * u, 5 * u, 0, TAU); ctx.fill()
  ctx.font = fSmall
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillText(`${v.name} · ${v.kind === 'plane' ? 'Plane' : 'Car'}`, x + pad + 26 * u, y + pad + 21 * u)
  ctx.font = fBig
  ctx.fillStyle = '#ffffff'
  const kmh = String(Math.round(Math.abs(v.speed) * 0.45))
  ctx.fillText(kmh, x + pad + 12 * u, y + pad + 52 * u)
  ctx.font = fSmall
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.fillText('km/h', x + pad + 16 * u + kmh.length * 17 * u, y + pad + 52 * u)
  // boost bar
  const ready = v.boostCd <= 0
  const frac = v.boostT > 0 ? 1 : Math.max(0, Math.min(1, 1 - v.boostCd / (v.kind === 'plane' ? 4.5 : 4)))
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  panel(ctx, x + pad + 12 * u, y + pad + 62 * u, 152 * u, 6 * u, 3 * u)
  ctx.fillStyle = ready ? '#ffd86b' : 'rgba(255,255,255,0.6)'
  panel(ctx, x + pad + 12 * u, y + pad + 62 * u, Math.max(6 * u, 152 * u * frac), 6 * u, 3 * u)
  if (race) {
    ctx.font = fSmall
    ctx.fillStyle = '#ffffff'
    const lap = Math.min(g.cfg.laps, Math.floor(v.collected / RING_COUNT) + 1)
    const shown = Math.min(RING_COUNT, v.finished ? RING_COUNT : (v.collected % RING_COUNT))
    ctx.fillText(`Rings ${shown}/${RING_COUNT}${g.cfg.laps > 1 ? `  ·  Lap ${lap}/${g.cfg.laps}` : ''}`, x + pad + 12 * u, y + pad + 86 * u)
  }

  // arrow to the next ring
  if (race && !v.finished && g.phase !== 'countdown') {
    const k = (v.collected % RING_COUNT) * 2
    const dx = g.world.rings[k] - v.x
    const dy = g.world.rings[k + 1] - v.y
    const d = Math.hypot(dx, dy)
    if (d > 260) {
      const a = Math.atan2(dy, dx)
      const R = Math.min(w, h) * 0.22
      ctx.save()
      ctx.translate(x + w / 2 + Math.cos(a) * R, y + h / 2 + Math.sin(a) * R)
      ctx.rotate(a)
      ctx.fillStyle = v.color
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'
      ctx.lineWidth = 3 * u
      ctx.beginPath(); ctx.moveTo(11 * u, 0); ctx.lineTo(-8 * u, -9 * u); ctx.lineTo(-4 * u, 0); ctx.lineTo(-8 * u, 9 * u); ctx.closePath()
      ctx.stroke(); ctx.fill()
      ctx.restore()
    }
  }

  // mini-map
  if (sc.mini) {
    const ms = 118 * u
    const mx = x + w - ms - pad
    const my = y + h - ms - pad
    ctx.fillStyle = 'rgba(10,12,26,0.6)'
    panel(ctx, mx - 4 * u, my - 4 * u, ms + 8 * u, ms + 8 * u, 10 * u)
    ctx.drawImage(sc.mini, mx, my, ms, ms)
    const s = ms / WORLD
    if (race) {
      const t0 = g.vehicles[0]
      for (let i = 0; i < RING_COUNT; i++) {
        const mine = !v.finished && v.collected % RING_COUNT === i
        const other = g.vehicles.length > 1 && t0 !== v && !t0.finished && t0.collected % RING_COUNT === i
        ctx.fillStyle = mine ? '#ffffff' : other ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.4)'
        const r = (mine ? 3.2 : 2) * u
        ctx.beginPath(); ctx.arc(mx + g.world.rings[i * 2] * s, my + g.world.rings[i * 2 + 1] * s, r, 0, TAU); ctx.fill()
      }
    }
    for (let j = 0; j < g.vehicles.length; j++) {
      const o = g.vehicles[j]
      ctx.fillStyle = o.color
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.5 * u
      ctx.beginPath(); ctx.arc(mx + o.x * s, my + o.y * s, (j === pi ? 4.5 : 3.5) * u, 0, TAU); ctx.fill(); ctx.stroke()
    }
  }

  // countdown / GO
  if (g.phase === 'countdown' || (race && g.time < 0.9 && g.phase === 'racing')) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = fHuge
    const label = g.phase === 'countdown' ? String(Math.max(1, Math.ceil(g.countdown - 0.4))) : 'GO!'
    ctx.lineWidth = 8 * u
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'
    ctx.fillStyle = g.phase === 'countdown' ? '#ffffff' : '#ffd86b'
    ctx.strokeText(label, x + w / 2, y + h * 0.36)
    ctx.fillText(label, x + w / 2, y + h * 0.36)
  }
}

/* ------------------------------------ one viewport ------------------------------------ */

function drawView(ctx: CanvasRenderingContext2D, sc: Scene, g: Game, pi: number, x: number, y: number, w: number, h: number) {
  const v = g.vehicles[pi]
  const span = v.kind === 'plane' ? 900 : 700
  const zoom = Math.max(0.25, Math.min(w, h) / span)
  const hw = w / zoom / 2
  const hh = h / zoom / 2
  const x0 = v.camX - hw
  const x1 = v.camX + hw
  const y0 = v.camY - hh
  const y1 = v.camY + hh
  const u = Math.max(0.7, Math.min(1.5, Math.min(w, h) / 560))

  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.translate(x + w / 2, y + h / 2)
  ctx.scale(zoom, zoom)
  ctx.translate(-v.camX, -v.camY)

  drawGround(ctx, sc, x0, y0, x1, y1, g.cfg.calm ? 0 : g.clock)
  drawTown(ctx, g.world, x0, y0, x1, y1)
  drawTrees(ctx, g.world, x0, y0, x1, y1)
  // cloud shadows on the ground
  ctx.fillStyle = 'rgba(10,40,70,0.13)'
  cloudPath(ctx, g.world, x0, y0, x1, y1, 70, 95)
  ctx.fill()
  if (g.cfg.mode === 'race') drawRings(ctx, g, x0, y0, x1, y1)
  drawVehicles(ctx, g, pi)
  if (v.kind === 'plane') {
    ctx.fillStyle = 'rgba(255,255,255,0.62)'
    cloudPath(ctx, g.world, x0, y0, x1, y1, 0, 0)
    ctx.fill()
  }
  ctx.restore()

  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  drawHud(ctx, sc, g, pi, x, y, w, h, u)
  ctx.restore()
}

/** Draws the whole frame. `W`/`H` are canvas pixels. */
export function drawGame(ctx: CanvasRenderingContext2D, sc: Scene, g: Game, W: number, H: number, dpr: number) {
  setFonts(Math.max(0.7, Math.min(1.5, Math.min(W, H) / 560)))
  ctx.fillStyle = C.gap
  ctx.fillRect(0, 0, W, H)
  const n = g.vehicles.length
  if (n === 1) drawView(ctx, sc, g, 0, 0, 0, W, H)
  else {
    const gap = Math.round(4 * dpr)
    if (W >= H * 1.1) {
      const vw = Math.floor((W - gap) / 2)
      drawView(ctx, sc, g, 0, 0, 0, vw, H)
      drawView(ctx, sc, g, 1, vw + gap, 0, W - vw - gap, H)
    } else {
      const vh = Math.floor((H - gap) / 2)
      drawView(ctx, sc, g, 0, 0, 0, W, vh)
      drawView(ctx, sc, g, 1, 0, vh + gap, W, H - vh - gap)
    }
  }
  // shared timer, top centre
  const u = Math.max(0.7, Math.min(1.5, Math.min(W, H) / 560))
  const label = g.cfg.mode === 'race' ? (g.phase === 'countdown' ? 'Get ready' : fmtTime(g.time)) : 'Free roam'
  ctx.font = fMid
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const tw = Math.max(96 * u, ctx.measureText(label).width + 28 * u)
  ctx.fillStyle = 'rgba(10,12,26,0.72)'
  panel(ctx, W / 2 - tw / 2, 8 * u, tw, 30 * u, 15 * u)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(label, W / 2, 23.5 * u)
}
