// Fly & Drive: everything is drawn in code (no images). One canvas, one viewport per player.
// Hot-path rules: no allocation per frame. Paths, patterns, glow sprites and gradients are built once and cached;
// particles and skid marks live in fixed typed-array pools. Light comes from the top-left, shadows fall down-right.

import { RING_COUNT, T_GRASS, T_ROAD, T_SEA, WORLD, rng, type World } from './world'
import { fmtTime, TRAIL, type Game, type Vehicle } from './engine'

const FONT = '"Space Grotesk", "Segoe UI", system-ui, sans-serif'
const C = {
  sea: '#2495ca', seaMark: 'rgba(255,255,255,0.16)', seaBand: 'rgba(80,205,232,0.32)',
  shallow: 'rgba(120,228,236,0.42)', foam: 'rgba(255,255,255,0.55)', sand: '#f3dca1', wetSand: '#e3c789', grass: '#7bd05e',
  roadEdge: '#434a58', road: '#5d6575', roadLine: '#f6e58a', roadSheen: 'rgba(255,255,255,0.05)', border: 'rgba(255,255,255,0.22)',
  treeShadow: 'rgba(16,48,20,0.26)', treeDark: '#348a41', treeMid: '#4aa94f', treeLight: '#79cf66',
  wall: '#f7efd9', gap: '#0c1020', hud: 'rgba(12,14,32,0.7)', hudLine: 'rgba(255,255,255,0.12)', hudHi: 'rgba(255,255,255,0.07)',
}
const ROOFS = ['#e25c4b', '#4b8be2', '#e2b84b', '#8d5be2', '#3fb98a', '#e27fb0']
const DASH = [30, 26]
const FOAM_DASH = [22, 34]
const NODASH: number[] = []
const TAU = Math.PI * 2

export interface Scene {
  islands: Path2D
  roads: Path2D
  mini: HTMLCanvasElement | null
  /** grass texture, made lazily from the drawing context */
  grass?: CanvasPattern | null
}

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
      const sea = m.createLinearGradient(0, 0, 192, 192)
      sea.addColorStop(0, '#34b4e0')
      sea.addColorStop(1, '#1f86bf')
      m.fillStyle = sea
      m.fillRect(0, 0, 192, 192)
      m.scale(192 / WORLD, 192 / WORLD)
      m.lineJoin = 'round'
      m.strokeStyle = C.shallow
      m.lineWidth = 160
      m.stroke(islands)
      m.strokeStyle = C.sand
      m.lineWidth = 70
      m.stroke(islands)
      m.fillStyle = C.grass
      m.fill(islands)
      m.lineWidth = 90
      m.strokeStyle = '#6b7384'
      m.stroke(roads)
      m.fillStyle = 'rgba(255,255,255,0.55)'
      for (const h of world.houses) m.fillRect(h.x - h.w / 2, h.y - h.h / 2, h.w, h.h)
    }
  } catch { mini = null }
  return { islands, roads, mini }
}

/** a 128px grass tile with soft blades and the odd flower, deterministic */
function makeGrass(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  try {
    const cv = document.createElement('canvas')
    cv.width = 128
    cv.height = 128
    const t = cv.getContext('2d')
    if (!t) return null
    const r = rng(11)
    t.fillStyle = C.grass
    t.fillRect(0, 0, 128, 128)
    const tones = ['rgba(40,120,40,0.14)', 'rgba(170,230,120,0.18)', 'rgba(60,140,50,0.12)']
    for (let i = 0; i < 70; i++) {
      t.fillStyle = tones[i % 3]
      t.beginPath()
      t.ellipse(r() * 128, r() * 128, 3 + r() * 9, 2 + r() * 5, r() * Math.PI, 0, TAU)
      t.fill()
    }
    const flowers = ['#fff6c9', '#ffd2e6', '#ffffff']
    for (let i = 0; i < 6; i++) {
      t.fillStyle = flowers[i % 3]
      t.beginPath()
      t.arc(4 + r() * 120, 4 + r() * 120, 1.6, 0, TAU)
      t.fill()
    }
    return ctx.createPattern(cv, 'repeat')
  } catch { return null }
}

/* ------------------------------------ cached sprites ------------------------------------ */

const glowCache = new Map<string, HTMLCanvasElement | null>()
/** a soft round glow in `color`, drawn with drawImage (much cheaper than shadowBlur) */
function glow(color: string): HTMLCanvasElement | null {
  const hit = glowCache.get(color)
  if (hit !== undefined) return hit
  let cv: HTMLCanvasElement | null = null
  try {
    cv = document.createElement('canvas')
    cv.width = 64
    cv.height = 64
    const x = cv.getContext('2d')
    if (x) {
      x.fillStyle = color
      x.fillRect(0, 0, 64, 64)
      x.globalCompositeOperation = 'destination-in'
      const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32)
      gr.addColorStop(0, 'rgba(255,255,255,1)')
      gr.addColorStop(0.35, 'rgba(255,255,255,0.45)')
      gr.addColorStop(1, 'rgba(255,255,255,0)')
      x.fillStyle = gr
      x.fillRect(0, 0, 64, 64)
    } else cv = null
  } catch { cv = null }
  glowCache.set(color, cv)
  return cv
}

function drawGlow(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, r: number, a: number) {
  const s = glow(color)
  if (!s || a <= 0) return
  ctx.globalAlpha = a
  ctx.drawImage(s, x - r, y - r, r * 2, r * 2)
  ctx.globalAlpha = 1
}

/** screen-space vignette per viewport, rebuilt only when the size or vehicle kind changes */
interface Vig { w: number; h: number; plane: boolean; g: CanvasGradient | null }
const vigs: Vig[] = [{ w: 0, h: 0, plane: false, g: null }, { w: 0, h: 0, plane: false, g: null }]
function vignette(ctx: CanvasRenderingContext2D, pi: number, w: number, h: number, plane: boolean): CanvasGradient {
  const c = vigs[pi]
  if (c.g && c.w === w && c.h === h && c.plane === plane) return c.g
  const R = Math.hypot(w, h) / 2
  const g = ctx.createRadialGradient(w / 2, h / 2, R * 0.45, w / 2, h / 2, R)
  if (plane) {
    // a little altitude haze at the edges
    g.addColorStop(0, 'rgba(225,240,255,0)')
    g.addColorStop(1, 'rgba(225,240,255,0.26)')
  } else {
    g.addColorStop(0, 'rgba(8,16,40,0)')
    g.addColorStop(1, 'rgba(8,16,40,0.32)')
  }
  c.w = w; c.h = h; c.plane = plane; c.g = g
  return g
}

/* ------------------------------------ helpers ------------------------------------ */

let fontU = 0
let fTiny = ''
let fSmall = ''
let fMid = ''
let fBig = ''
let fHuge = ''
function setFonts(u: number) {
  if (u === fontU) return
  fontU = u
  fTiny = `700 ${Math.round(9.5 * u)}px ${FONT}`
  fSmall = `600 ${Math.round(12 * u)}px ${FONT}`
  fMid = `700 ${Math.round(16 * u)}px ${FONT}`
  fBig = `700 ${Math.round(30 * u)}px ${FONT}`
  fHuge = `800 ${Math.round(72 * u)}px ${FONT}`
}

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r)
  else ctx.rect(x, y, w, h)
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  rrect(ctx, x, y, w, h, r)
  ctx.fill()
}

/** a HUD card: dark glass, hairline border, faint top sheen */
function glass(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, u: number) {
  rrect(ctx, x, y, w, h, r)
  ctx.fillStyle = C.hud
  ctx.fill()
  ctx.strokeStyle = C.hudLine
  ctx.lineWidth = Math.max(1, u)
  ctx.stroke()
  ctx.fillStyle = C.hudHi
  rrect(ctx, x + 2 * u, y + 2 * u, w - 4 * u, Math.min(h * 0.42, 22 * u), Math.max(0, r - 2 * u))
  ctx.fill()
}

/* ------------------------------------ particles & skid marks ------------------------------------ */
// Pools are module-level typed arrays; nothing is allocated per frame. Updated once per frame from the game clock,
// so pausing freezes them and both split-screen views see the same particles.

const PMAX = 220
const PS = 8 // x, y, vx, vy, age, life, size, kind
const parts = new Float32Array(PMAX * PS)
let pNext = 0
const P_DUST = 0
const P_SMOKE = 1
const P_SPLASH = 2
const P_SPARK = 3
const PCOL = ['#d9c28e', '#eef0f5', '#effcff', '#ffd86b']
const PALPHA = [0.5, 0.42, 0.75, 0.9]
const PGROW = [1.7, 2.3, 0.5, -0.6]

const SKMAX = 280
const SKS = 5 // x0, y0, x1, y1, born
const skids = new Float32Array(SKMAX * SKS)
let skNext = 0
const SKID_LIFE = 4.5
const wheels = new Float32Array(2 * 4)
const wheelOn = [false, false]
const emitAcc = new Float32Array(2 * 4)

let fxGame: Game | null = null
let fxClock = 0

function spawn(kind: number, x: number, y: number, vx: number, vy: number, life: number, size: number) {
  const o = pNext * PS
  parts[o] = x; parts[o + 1] = y; parts[o + 2] = vx; parts[o + 3] = vy
  parts[o + 4] = 0; parts[o + 5] = life; parts[o + 6] = size; parts[o + 7] = kind
  pNext = (pNext + 1) % PMAX
}

function addSkid(x0: number, y0: number, x1: number, y1: number, born: number) {
  const o = skNext * SKS
  skids[o] = x0; skids[o + 1] = y0; skids[o + 2] = x1; skids[o + 3] = y1; skids[o + 4] = born
  skNext = (skNext + 1) % SKMAX
}

function emitFrom(j: number, kind: number, rate: number, dt: number, x: number, y: number, c: number, s: number, v: Vehicle) {
  const k = j * 4 + kind
  emitAcc[k] = Math.min(4, emitAcc[k] + rate * dt)
  while (emitAcc[k] >= 1) {
    emitAcc[k] -= 1
    const side = Math.random() < 0.5 ? -1 : 1
    const jx = (Math.random() - 0.5) * 6
    const jy = (Math.random() - 0.5) * 6
    if (kind === P_SPARK) {
      const sp = 90 + Math.random() * 80
      spawn(kind, x + jx, y + jy, -c * sp + (Math.random() - 0.5) * 60, -s * sp + (Math.random() - 0.5) * 60, 0.22 + Math.random() * 0.15, 2.2 + Math.random() * 1.5)
    } else {
      // rear wheels sit 11 units either side of the centre line
      const px = -s * 11 * side
      const py = c * 11 * side
      const out = kind === P_SPLASH ? 55 : 18
      spawn(kind, x + px + jx, y + py + jy,
        v.vx * 0.12 - c * 20 + (px / 11) * out * Math.random(), v.vy * 0.12 - s * 20 + (py / 11) * out * Math.random(),
        kind === P_SPLASH ? 0.45 : kind === P_DUST ? 0.75 : 0.95, kind === P_SPLASH ? 2.6 : 5 + Math.random() * 3)
    }
  }
}

function updateFx(g: Game) {
  if (fxGame !== g) {
    fxGame = g
    fxClock = g.clock
    parts.fill(0)
    skids.fill(0)
    emitAcc.fill(0)
    wheelOn[0] = wheelOn[1] = false
    return
  }
  const dt = g.clock - fxClock
  fxClock = g.clock
  if (!(dt > 0) || dt > 0.25 || g.cfg.calm) return

  const drag = 1 - Math.min(1, 2.4 * dt)
  for (let i = 0; i < PMAX; i++) {
    const o = i * PS
    if (parts[o + 4] >= parts[o + 5]) continue
    parts[o + 4] += dt
    parts[o] += parts[o + 2] * dt
    parts[o + 1] += parts[o + 3] * dt
    parts[o + 2] *= drag
    parts[o + 3] *= drag
  }

  const vs = g.vehicles
  for (let j = 0; j < vs.length; j++) {
    const v = vs[j]
    const c = Math.cos(v.heading)
    const s = Math.sin(v.heading)
    if (v.kind === 'car') {
      const spd = Math.abs(v.speed)
      const slide = Math.abs(v.lat)
      const bx = v.x - c * 17
      const by = v.y - s * 17
      if (v.terrain === T_SEA && spd + slide > 15) emitFrom(j, P_SPLASH, 30, dt, bx, by, c, s, v)
      else if (v.terrain === T_GRASS && spd > 45) emitFrom(j, P_DUST, 8 + spd * 0.09, dt, bx, by, c, s, v)
      else if (v.terrain === T_ROAD && slide > 55 && spd > 50) emitFrom(j, P_SMOKE, 8 + slide * 0.12, dt, bx, by, c, s, v)
      // skid marks from both rear wheels while drifting on tarmac
      const skidding = v.terrain === T_ROAD && slide > 60 && spd > 50
      const lx = bx - s * 11
      const ly = by + c * 11
      const rx = bx + s * 11
      const ry = by - c * 11
      const w = j * 4
      if (skidding && wheelOn[j]) {
        addSkid(wheels[w], wheels[w + 1], lx, ly, g.clock)
        addSkid(wheels[w + 2], wheels[w + 3], rx, ry, g.clock)
      }
      wheels[w] = lx; wheels[w + 1] = ly; wheels[w + 2] = rx; wheels[w + 3] = ry
      wheelOn[j] = skidding
    }
    if (v.boostT > 0) {
      const back = v.kind === 'plane' ? 32 : 24
      emitFrom(j, P_SPARK, 50, dt, v.x - c * back, v.y - s * back, c, s, v)
    }
  }
}

function drawSkids(ctx: CanvasRenderingContext2D, g: Game, x0: number, y0: number, x1: number, y1: number) {
  if (g.cfg.calm) return
  ctx.lineCap = 'butt'
  ctx.lineWidth = 4.5
  const now = g.clock
  for (let b = 0; b < 3; b++) {
    const a0 = (b * SKID_LIFE) / 3
    const a1 = ((b + 1) * SKID_LIFE) / 3
    let any = false
    ctx.beginPath()
    for (let i = 0; i < SKMAX; i++) {
      const o = i * SKS
      const born = skids[o + 4]
      if (born <= 0) continue
      const age = now - born
      if (age < a0 || age >= a1) continue
      const sx = skids[o]
      const sy = skids[o + 1]
      if (sx < x0 - 20 || sx > x1 + 20 || sy < y0 - 20 || sy > y1 + 20) continue
      ctx.moveTo(sx, sy)
      ctx.lineTo(skids[o + 2], skids[o + 3])
      any = true
    }
    if (!any) continue
    ctx.strokeStyle = b === 0 ? 'rgba(25,25,32,0.3)' : b === 1 ? 'rgba(25,25,32,0.19)' : 'rgba(25,25,32,0.09)'
    ctx.stroke()
  }
}

function drawParticles(ctx: CanvasRenderingContext2D, g: Game, x0: number, y0: number, x1: number, y1: number) {
  if (g.cfg.calm) return
  let last = -1
  for (let i = 0; i < PMAX; i++) {
    const o = i * PS
    const age = parts[o + 4]
    const life = parts[o + 5]
    if (age >= life) continue
    const x = parts[o]
    const y = parts[o + 1]
    if (x < x0 - 30 || x > x1 + 30 || y < y0 - 30 || y > y1 + 30) continue
    const k = parts[o + 7]
    const t = age / life
    const r = Math.max(0.5, parts[o + 6] * (1 + t * PGROW[k]))
    if (k !== last) { ctx.fillStyle = PCOL[k]; last = k }
    ctx.globalAlpha = (1 - t) * PALPHA[k]
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.fill()
  }
  ctx.globalAlpha = 1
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
      const len = 30 + f * 22
      const bx = gx * S + ox
      const by = gy * S + oy
      // a soft crest: a long thin lozenge
      ctx.moveTo(bx, by + 2)
      ctx.quadraticCurveTo(bx + len / 2, by - 2.5, bx + len, by + 2)
      ctx.quadraticCurveTo(bx + len / 2, by + 3.5, bx, by + 2)
    }
  }
  ctx.fill()
}

function drawGround(ctx: CanvasRenderingContext2D, sc: Scene, x0: number, y0: number, x1: number, y1: number, t: number) {
  ctx.fillStyle = C.sea
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
  // deeper water far from land; a wide lighter band hugs the islands
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = C.seaBand
  ctx.lineWidth = 420
  ctx.stroke(sc.islands)
  drawWaves(ctx, x0, y0, x1, y1, t)
  // soft world border so the bounce at the edge makes sense
  ctx.strokeStyle = C.border
  ctx.lineWidth = 6
  ctx.setLineDash(DASH)
  ctx.strokeRect(120, 120, WORLD - 240, WORLD - 240)
  ctx.strokeStyle = C.shallow
  ctx.lineWidth = 140
  ctx.setLineDash(NODASH)
  ctx.stroke(sc.islands)
  // rolling surf line
  ctx.strokeStyle = C.foam
  ctx.lineWidth = 58
  ctx.setLineDash(FOAM_DASH)
  ctx.lineDashOffset = -t * 9
  ctx.stroke(sc.islands)
  ctx.setLineDash(NODASH)
  ctx.lineDashOffset = 0
  ctx.strokeStyle = C.wetSand
  ctx.lineWidth = 46
  ctx.stroke(sc.islands)
  ctx.strokeStyle = C.sand
  ctx.lineWidth = 36
  ctx.stroke(sc.islands)
  ctx.fillStyle = sc.grass || C.grass
  ctx.fill(sc.islands)
  // roads: soft shadow, kerb, tarmac, a faint centre sheen, dashed line
  ctx.strokeStyle = 'rgba(20,40,20,0.16)'
  ctx.lineWidth = 100
  ctx.stroke(sc.roads)
  ctx.strokeStyle = C.roadEdge
  ctx.lineWidth = 88
  ctx.stroke(sc.roads)
  ctx.strokeStyle = C.road
  ctx.lineWidth = 76
  ctx.stroke(sc.roads)
  ctx.strokeStyle = C.roadSheen
  ctx.lineWidth = 40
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
    const l = h.x - h.w / 2
    const t = h.y - h.h / 2
    // long soft shadow, down-right
    ctx.fillStyle = 'rgba(10,30,10,0.12)'
    ctx.fillRect(l + 10, t + 13, h.w, h.h)
    ctx.fillStyle = 'rgba(10,30,10,0.16)'
    ctx.fillRect(l + 5, t + 7, h.w, h.h)
    ctx.fillStyle = C.wall
    ctx.fillRect(l, t, h.w, h.h)
    // gabled roof: lit top half, shaded bottom half, bright ridge
    ctx.fillStyle = ROOFS[h.roof]
    ctx.fillRect(l + 4, t + 4, h.w - 8, h.h - 8)
    ctx.fillStyle = 'rgba(255,255,255,0.14)'
    ctx.fillRect(l + 4, t + 4, h.w - 8, h.h / 2 - 4)
    ctx.fillStyle = 'rgba(0,0,0,0.16)'
    ctx.fillRect(l + 4, h.y, h.w - 8, h.h / 2 - 4)
    ctx.fillStyle = 'rgba(255,255,255,0.4)'
    ctx.fillRect(l + 4, h.y - 1.5, h.w - 8, 3)
    // chimney
    ctx.fillStyle = 'rgba(60,40,40,0.55)'
    ctx.fillRect(l + h.w * 0.68, t + 8, 7, 7)
  }
}

function drawTrees(ctx: CanvasRenderingContext2D, world: World, x0: number, y0: number, x1: number, y1: number) {
  const t = world.trees
  // shadows, then three tones of canopy: dark base, mid, sunlit cap (top-left)
  for (let pass = 0; pass < 4; pass++) {
    ctx.fillStyle = pass === 0 ? C.treeShadow : pass === 1 ? C.treeDark : pass === 2 ? C.treeMid : C.treeLight
    const ox = pass === 0 ? 0.35 : pass === 1 ? 0 : pass === 2 ? -0.14 : -0.3
    const oy = pass === 0 ? 0.5 : pass === 1 ? 0 : pass === 2 ? -0.14 : -0.32
    const k = pass === 0 ? 1.02 : pass === 1 ? 1 : pass === 2 ? 0.72 : 0.36
    ctx.beginPath()
    for (let i = 0; i < t.length; i += 3) {
      const r = t[i + 2]
      if (t[i] < x0 - r * 1.5 || t[i] > x1 + r || t[i + 1] < y0 - r * 1.5 || t[i + 1] > y1 + r) continue
      const cx = t[i] + r * ox
      const cy = t[i + 1] + r * oy
      ctx.moveTo(cx + r * k, cy)
      ctx.arc(cx, cy, r * k, 0, TAU)
    }
    ctx.fill()
  }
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

const CLOUD_LIFT = 1.2

/** clouds float above the ground, so they are scaled around the camera and slide past faster (parallax) */
function drawClouds(ctx: CanvasRenderingContext2D, world: World, cx: number, cy: number, hw: number, hh: number) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(CLOUD_LIFT, CLOUD_LIFT)
  ctx.translate(-cx, -cy)
  const qw = hw / CLOUD_LIFT
  const qh = hh / CLOUD_LIFT
  const x0 = cx - qw
  const x1 = cx + qw
  const y0 = cy - qh
  const y1 = cy + qh
  ctx.fillStyle = 'rgba(196,212,232,0.5)'
  cloudPath(ctx, world, x0, y0, x1, y1, 8, 12)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.62)'
  cloudPath(ctx, world, x0, y0, x1, y1, 0, 0)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  cloudPath(ctx, world, x0, y0, x1, y1, -10, -14)
  ctx.fill()
  ctx.restore()
}

function drawRings(ctx: CanvasRenderingContext2D, g: Game, x0: number, y0: number, x1: number, y1: number) {
  const rings = g.world.rings
  const vs = g.vehicles
  const pulse = g.cfg.calm ? 0 : Math.sin(g.clock * 5) * 4
  ctx.lineCap = 'butt'
  for (let i = 0; i < RING_COUNT; i++) {
    const x = rings[i * 2]
    const y = rings[i * 2 + 1]
    if (x < x0 - 110 || x > x1 + 110 || y < y0 - 110 || y > y1 + 110) continue
    let hit = false
    for (let j = 0; j < vs.length; j++) {
      const v = vs[j]
      if (v.finished || v.collected % RING_COUNT !== i) continue
      hit = true
      const r = 56 + pulse - j * 12
      drawGlow(ctx, v.color, x, y, r * 1.75, 0.55)
      ctx.strokeStyle = v.color
      ctx.globalAlpha = 0.4
      ctx.lineWidth = 16
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke()
      ctx.globalAlpha = 1
      ctx.lineWidth = 7
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke()
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'
      ctx.lineWidth = 2
      ctx.beginPath(); ctx.arc(x, y, r - 1.5, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke()
    }
    if (!hit) {
      ctx.strokeStyle = 'rgba(0,30,60,0.18)'
      ctx.lineWidth = 7
      ctx.beginPath(); ctx.arc(x + 5, y + 7, 54, 0, TAU); ctx.stroke()
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'
      ctx.beginPath(); ctx.arc(x, y, 54, 0, TAU); ctx.stroke()
    }
    ctx.font = fBigWorld
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.fillText(String(i + 1), x + 2, y + 4)
    ctx.fillStyle = hit ? '#ffffff' : 'rgba(255,255,255,0.75)'
    ctx.fillText(String(i + 1), x, y + 2)
  }
  ctx.globalAlpha = 1
}
const fBigWorld = `800 34px ${FONT}`

/* ------------------------------------ vehicles ------------------------------------ */

function drawFlame(ctx: CanvasRenderingContext2D, back: number, half: number, len: number, t: number) {
  const flick = Math.sin(t * 60) * 5
  drawGlow(ctx, '#ffb347', back - 10, 0, 22, 0.75)
  ctx.fillStyle = '#ffb347'
  ctx.beginPath(); ctx.moveTo(back, -half); ctx.lineTo(back - len - flick, 0); ctx.lineTo(back, half); ctx.fill()
  ctx.fillStyle = '#fff1b8'
  ctx.beginPath(); ctx.moveTo(back, -half * 0.5); ctx.lineTo(back - len * 0.55 - flick * 0.5, 0); ctx.lineTo(back, half * 0.5); ctx.fill()
}

function drawPlane(ctx: CanvasRenderingContext2D, v: Vehicle, t: number, shadow: boolean) {
  const wing = 1 - 0.25 * Math.abs(v.bank)
  if (shadow) {
    ctx.fillStyle = 'rgba(0,20,40,0.2)'
    ctx.beginPath(); ctx.ellipse(0, 0, 27, 7, 0, 0, TAU); ctx.fill()
    ctx.fillRect(-6, -30 * wing, 14, 60 * wing)
    ctx.fillRect(-28, -12, 9, 24)
    return
  }
  if (v.boostT > 0) drawFlame(ctx, -29, 5, 22, t)
  // tailplane and wings, with a shaded trailing edge and hairline outline
  ctx.fillStyle = '#f4f6fb'
  ctx.strokeStyle = 'rgba(20,30,50,0.28)'
  ctx.lineWidth = 1
  rrect(ctx, -29, -13, 10, 26, 3); ctx.fill(); ctx.stroke()
  rrect(ctx, -6, -31 * wing, 15, 62 * wing, 4); ctx.fill(); ctx.stroke()
  ctx.fillStyle = 'rgba(30,40,70,0.13)'
  ctx.fillRect(-6, -29 * wing, 5, 58 * wing)
  ctx.fillRect(-29, -12, 4, 24)
  ctx.fillStyle = v.color
  ctx.fillRect(-5.5, -30.5 * wing, 14, 7 * wing)
  ctx.fillRect(-5.5, 23.5 * wing, 14, 7 * wing)
  // fuselage: colour body, darker rim, bright spine for a rounded look
  ctx.beginPath(); ctx.ellipse(0, 0, 28, 7.5, 0, 0, TAU); ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.22)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.32)'
  ctx.beginPath(); ctx.ellipse(-2, 0, 22, 2.4, 0, 0, TAU); ctx.fill()
  // tail fin seen from above
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.fillRect(-29, -1.2, 10, 2.4)
  // canopy with a glint
  ctx.fillStyle = '#9fd4f5'
  ctx.beginPath(); ctx.ellipse(7, 0, 6.5, 4.2, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.beginPath(); ctx.ellipse(8.5, -1.4, 2.4, 1.1, 0, 0, TAU); ctx.fill()
  // propeller disc + blade
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  ctx.beginPath(); ctx.ellipse(28.5, 0, 2, 12, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = 'rgba(30,30,40,0.55)'
  const spin = Math.sin(t * 90) * 11
  ctx.fillRect(27, -spin - 1, 3, spin * 2 + 2)
  // blinking wing-tip lights (red left, green right)
  const blink = Math.sin(t * 6) > 0.2 ? 1 : 0.35
  ctx.globalAlpha = blink
  ctx.fillStyle = '#ff4d4d'
  ctx.beginPath(); ctx.arc(1.5, -30 * wing, 2, 0, TAU); ctx.fill()
  ctx.fillStyle = '#4dff88'
  ctx.beginPath(); ctx.arc(1.5, 30 * wing, 2, 0, TAU); ctx.fill()
  ctx.globalAlpha = 1
}

function drawCar(ctx: CanvasRenderingContext2D, v: Vehicle, t: number) {
  if (v.boostT > 0) drawFlame(ctx, -22, 6, 20, t)
  // tyres
  ctx.fillStyle = '#1b1d24'
  ctx.fillRect(-17, -15, 10, 5); ctx.fillRect(9, -15, 10, 5)
  ctx.fillRect(-17, 10, 10, 5); ctx.fillRect(9, 10, 10, 5)
  // body
  ctx.fillStyle = v.color
  rrect(ctx, -23, -11, 46, 22, 6); ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.28)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  // rounded-panel shading: bright spine down the middle, darker flanks
  ctx.fillStyle = 'rgba(255,255,255,0.2)'
  ctx.fillRect(-20, -4, 40, 8)
  ctx.fillStyle = 'rgba(0,0,0,0.12)'
  ctx.fillRect(-20, -11, 40, 3); ctx.fillRect(-20, 8, 40, 3)
  // cabin: roof, windscreen with a glint, rear window
  ctx.fillStyle = 'rgba(0,0,0,0.2)'
  rrect(ctx, -10, -8, 15, 16, 3); ctx.fill()
  ctx.fillStyle = '#9fd4f5'
  rrect(ctx, 5, -8, 8, 16, 2); ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.fillRect(9, -6, 2, 5)
  ctx.fillStyle = '#6fa8c8'
  ctx.fillRect(-13, -7, 3, 14)
  // lights: head (front, +x) and tail (back)
  ctx.fillStyle = '#fff3b0'
  ctx.fillRect(20.5, -10, 3, 5); ctx.fillRect(20.5, 5, 3, 5)
  ctx.fillStyle = '#ff5a5a'
  ctx.fillRect(-23.5, -9, 2.5, 4); ctx.fillRect(-23.5, 5, 2.5, 4)
}

function drawVehicles(ctx: CanvasRenderingContext2D, g: Game, viewer: number) {
  const vs = g.vehicles
  // plane contrails first (under everything): a wide soft pass and a bright core
  if (!g.cfg.calm) {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.42)'
      ctx.lineWidth = pass === 0 ? 16 : 5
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
  }
  for (let j = 0; j < vs.length; j++) {
    const v = vs[j]
    ctx.save()
    if (v.kind === 'plane') {
      ctx.translate(v.x + 16, v.y + 24)
      ctx.rotate(v.heading)
      drawPlane(ctx, v, g.clock, true)
    } else {
      ctx.translate(v.x + 4, v.y + 6)
      ctx.rotate(v.heading)
      ctx.fillStyle = 'rgba(0,0,0,0.13)'
      rrect(ctx, -26, -14, 52, 28, 9); ctx.fill()
      ctx.fillStyle = 'rgba(0,0,0,0.2)'
      rrect(ctx, -23, -11, 46, 22, 6); ctx.fill()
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
    if (vs.length > 1) {
      const label = j === 0 ? 'P1' : 'P2'
      ctx.font = fMidWorld
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = 'rgba(10,12,26,0.62)'
      panel(ctx, v.x - 17, v.y - 58, 34, 24, 12)
      ctx.fillStyle = v.color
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
  const px = x + pad
  const py = y + pad
  const ph = (race ? 96 : 78) * u
  glass(ctx, px, py, 176 * u, ph, 12 * u, u)
  // player colour accent along the left edge
  ctx.fillStyle = v.color
  panel(ctx, px + 4 * u, py + 10 * u, 3 * u, ph - 20 * u, 1.5 * u)
  drawGlow(ctx, v.color, px + 18 * u, py + 17 * u, 10 * u, 0.7)
  ctx.beginPath(); ctx.arc(px + 18 * u, py + 17 * u, 4.5 * u, 0, TAU); ctx.fill()
  ctx.font = fSmall
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillText(`${v.name} · ${v.kind === 'plane' ? 'Plane' : 'Car'}`, px + 30 * u, py + 21 * u)
  ctx.font = fBig
  ctx.fillStyle = '#ffffff'
  const kmh = String(Math.round(Math.abs(v.speed) * 0.45))
  ctx.fillText(kmh, px + 16 * u, py + 52 * u)
  ctx.font = fSmall
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.fillText('km/h', px + 20 * u + kmh.length * 17 * u, py + 52 * u)
  // boost bar
  const ready = v.boostCd <= 0
  const frac = v.boostT > 0 ? 1 : Math.max(0, Math.min(1, 1 - v.boostCd / (v.kind === 'plane' ? 4.5 : 4)))
  const bx = px + 16 * u
  const by = py + 62 * u
  const bw = 148 * u
  ctx.font = fTiny
  ctx.textAlign = 'right'
  ctx.fillStyle = ready ? '#ffd86b' : 'rgba(255,255,255,0.45)'
  ctx.fillText(v.boostT > 0 ? 'BOOST!' : ready ? 'READY' : 'BOOST', bx + bw, py + 52 * u)
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  panel(ctx, bx, by, bw, 6 * u, 3 * u)
  const fw = Math.max(6 * u, bw * frac)
  if (ready) drawGlow(ctx, '#ffd86b', bx + fw - 3 * u, by + 3 * u, 14 * u, g.cfg.calm ? 0.5 : 0.4 + 0.2 * Math.sin(g.clock * 4))
  ctx.fillStyle = ready ? '#ffd86b' : 'rgba(255,255,255,0.6)'
  panel(ctx, bx, by, fw, 6 * u, 3 * u)
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  panel(ctx, bx + 2 * u, by + 1 * u, Math.max(2 * u, fw - 4 * u), 1.5 * u, 1 * u)
  if (race) {
    ctx.font = fSmall
    ctx.fillStyle = '#ffffff'
    const lap = Math.min(g.cfg.laps, Math.floor(v.collected / RING_COUNT) + 1)
    const shown = Math.min(RING_COUNT, v.finished ? RING_COUNT : (v.collected % RING_COUNT))
    ctx.fillText(`Rings ${shown}/${RING_COUNT}${g.cfg.laps > 1 ? `  ·  Lap ${lap}/${g.cfg.laps}` : ''}`, bx, py + 86 * u)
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
      const ax = x + w / 2 + Math.cos(a) * R
      const ay = y + h / 2 + Math.sin(a) * R
      drawGlow(ctx, v.color, ax, ay, 22 * u, 0.45)
      ctx.save()
      ctx.translate(ax, ay)
      ctx.rotate(a)
      ctx.fillStyle = v.color
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 2.5 * u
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
    glass(ctx, mx - 5 * u, my - 5 * u, ms + 10 * u, ms + 10 * u, 12 * u, u)
    ctx.save()
    rrect(ctx, mx, my, ms, ms, 8 * u)
    ctx.clip()
    ctx.drawImage(sc.mini, mx, my, ms, ms)
    const s = ms / WORLD
    if (race) {
      const t0 = g.vehicles[0]
      for (let i = 0; i < RING_COUNT; i++) {
        const mine = !v.finished && v.collected % RING_COUNT === i
        const other = g.vehicles.length > 1 && t0 !== v && !t0.finished && t0.collected % RING_COUNT === i
        const rx = mx + g.world.rings[i * 2] * s
        const ry = my + g.world.rings[i * 2 + 1] * s
        if (mine) drawGlow(ctx, '#ffffff', rx, ry, 9 * u, 0.8)
        ctx.fillStyle = mine ? '#ffffff' : other ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.4)'
        const r = (mine ? 3.2 : 2) * u
        ctx.beginPath(); ctx.arc(rx, ry, r, 0, TAU); ctx.fill()
      }
    }
    for (let j = 0; j < g.vehicles.length; j++) {
      const o = g.vehicles[j]
      const ox = mx + o.x * s
      const oy = my + o.y * s
      // heading tick
      ctx.strokeStyle = o.color
      ctx.lineWidth = 2 * u
      ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + Math.cos(o.heading) * 9 * u, oy + Math.sin(o.heading) * 9 * u); ctx.stroke()
      ctx.fillStyle = o.color
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.5 * u
      ctx.beginPath(); ctx.arc(ox, oy, (j === pi ? 4.5 : 3.5) * u, 0, TAU); ctx.fill(); ctx.stroke()
    }
    ctx.restore()
  }

  // countdown / GO, with a little pop on each number
  if (g.phase === 'countdown' || (race && g.time < 0.9 && g.phase === 'racing')) {
    const counting = g.phase === 'countdown'
    const label = counting ? String(Math.max(1, Math.ceil(g.countdown - 0.4))) : 'GO!'
    let pop = 1
    if (!g.cfg.calm) {
      const f = counting ? (g.countdown - 0.4) - Math.floor(g.countdown - 0.4) : 1 - g.time / 0.9
      pop = 1 + 0.35 * f * f * f
    }
    const cx = x + w / 2
    const cy = y + h * 0.36
    drawGlow(ctx, counting ? '#ffffff' : '#ffd86b', cx, cy, 110 * u * pop, 0.28)
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(pop, pop)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = fHuge
    ctx.lineJoin = 'round'
    ctx.lineWidth = 9 * u
    ctx.strokeStyle = 'rgba(8,10,24,0.55)'
    ctx.fillStyle = counting ? '#ffffff' : '#ffd86b'
    ctx.strokeText(label, 0, 0)
    ctx.fillText(label, 0, 0)
    ctx.restore()
  }
}

/* ------------------------------------ one viewport ------------------------------------ */

function drawView(ctx: CanvasRenderingContext2D, sc: Scene, g: Game, pi: number, x: number, y: number, w: number, h: number) {
  const v = g.vehicles[pi]
  const plane = v.kind === 'plane'
  const span = plane ? 900 : 700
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
  ctx.save()
  ctx.translate(x + w / 2, y + h / 2)
  ctx.scale(zoom, zoom)
  ctx.translate(-v.camX, -v.camY)

  drawGround(ctx, sc, x0, y0, x1, y1, g.cfg.calm ? 0 : g.clock)
  drawSkids(ctx, g, x0, y0, x1, y1)
  drawTown(ctx, g.world, x0, y0, x1, y1)
  drawTrees(ctx, g.world, x0, y0, x1, y1)
  drawParticles(ctx, g, x0, y0, x1, y1)
  // cloud shadows on the ground
  ctx.fillStyle = 'rgba(10,40,70,0.12)'
  cloudPath(ctx, g.world, x0, y0, x1, y1, 70, 95)
  ctx.fill()
  if (g.cfg.mode === 'race') drawRings(ctx, g, x0, y0, x1, y1)
  drawVehicles(ctx, g, pi)
  if (plane) drawClouds(ctx, g.world, v.camX, v.camY, hw, hh)
  ctx.restore()

  // screen-space vignette (haze when flying, a soft darkening when driving)
  ctx.translate(x, y)
  ctx.fillStyle = vignette(ctx, pi, w, h, plane)
  ctx.fillRect(0, 0, w, h)
  ctx.translate(-x, -y)
  drawHud(ctx, sc, g, pi, x, y, w, h, u)
  ctx.restore()
}

/** Draws the whole frame. `W`/`H` are canvas pixels. */
export function drawGame(ctx: CanvasRenderingContext2D, sc: Scene, g: Game, W: number, H: number, dpr: number) {
  setFonts(Math.max(0.7, Math.min(1.5, Math.min(W, H) / 560)))
  if (sc.grass === undefined) sc.grass = makeGrass(ctx)
  updateFx(g)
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
  glass(ctx, W / 2 - tw / 2, 8 * u, tw, 30 * u, 15 * u, u)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(label, W / 2, 23.5 * u)
}
