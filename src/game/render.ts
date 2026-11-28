// Fly & Drive: everything is drawn in code (no images). One canvas, one viewport per player.
// Hot-path rules: no allocation per frame. Paths, patterns, glow sprites and gradients are built once and cached;
// particles and skid marks live in fixed typed-array pools. Light comes from the top-left, shadows fall down-right.

import { RING_COUNT, T_GRASS, T_ROAD, T_SEA, WORLD, rng, type World } from './world'
import { BOOST_COOLDOWN, fmtTime, TRAIL, type Game, type Vehicle } from './engine'
import { CLOUD_BASE, CLOUD_TOP } from './flight'
import type { Circuit } from './f1'
import { FONT, TAU, drawGlow, fBig, fHuge, fMid, fSmall, fTiny, glass, panel, rrect, setFonts } from './draw'
import { createF1Scene, drawCircuit, drawF1Car, drawF1Hud, drawF1Mini, type F1Scene } from './f1render'
import { drawPlaneHud, planeLift } from './planehud'
const C = {
  sea: '#2495ca', seaMark: 'rgba(255,255,255,0.16)', seaBand: 'rgba(80,205,232,0.32)',
  shallow: 'rgba(120,228,236,0.42)', foam: 'rgba(255,255,255,0.55)', sand: '#f3dca1', wetSand: '#e3c789', grass: '#7bd05e',
  roadEdge: '#434a58', road: '#5d6575', roadLine: '#f6e58a', roadSheen: 'rgba(255,255,255,0.05)', border: 'rgba(255,255,255,0.22)',
  treeShadow: 'rgba(16,48,20,0.26)', treeDark: '#348a41', treeMid: '#4aa94f', treeLight: '#79cf66',
  wall: '#f7efd9', gap: '#0c1020',
}
const ROOFS = ['#e25c4b', '#4b8be2', '#e2b84b', '#8d5be2', '#3fb98a', '#e27fb0']
const DASH = [30, 26]
const FOAM_DASH = [22, 34]
const NODASH: number[] = []
const RW_DASH = [36, 28]

export interface Scene {
  islands: Path2D
  roads: Path2D
  mini: HTMLCanvasElement | null
  /** grass texture, made lazily from the drawing context */
  grass?: CanvasPattern | null
  /** the F1 circuit's cached paths (F1 sessions only) */
  f1: F1Scene | null
}

export function createScene(world: World, circuit: Circuit | null = null): Scene {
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
      const rw = world.runway
      m.strokeStyle = '#2f343f'
      m.lineWidth = rw.half * 2.4
      m.lineCap = 'butt'
      m.beginPath(); m.moveTo(rw.x0, rw.y0); m.lineTo(rw.x1, rw.y1); m.stroke()
    }
  } catch { mini = null }
  return { islands, roads, mini, f1: circuit ? createF1Scene(circuit) : null }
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

function emitFrom(j: number, kind: number, rate: number, dt: number, x: number, y: number, c: number, s: number, v: Vehicle, wo = 11) {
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
      // rear wheels sit `wo` units either side of the centre line
      const px = -s * wo * side
      const py = c * wo * side
      const out = kind === P_SPLASH ? 55 : 18
      spawn(kind, x + px + jx, y + py + jy,
        v.vx * 0.12 - c * 20 + (px / wo) * out * Math.random(), v.vy * 0.12 - s * 20 + (py / wo) * out * Math.random(),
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
    const f = v.f1
    if (f) {
      // F1: rear tyres smoke when they slide or spin, fronts when they lock; dust on the grass
      const spd = Math.abs(v.speed)
      const bx = v.x - c * 13
      const by = v.y - s * 13
      const rearSlide = Math.max(f.slide[2], f.slide[3])
      const sliding = f.surface !== 2 && (rearSlide > 0.35 || f.lock) && spd > 40
      if (f.surface === 2 && spd > 40) emitFrom(j, P_DUST, 10 + spd * 0.06, dt, bx, by, c, s, v, 7)
      else if (sliding) emitFrom(j, P_SMOKE, 10 + rearSlide * 22, dt, f.lock ? v.x + c * 15 : bx, f.lock ? v.y + s * 15 : by, c, s, v, 7)
      const lx = bx - s * 7
      const ly = by + c * 7
      const rx = bx + s * 7
      const ry = by - c * 7
      const w = j * 4
      if (sliding && wheelOn[j]) {
        addSkid(wheels[w], wheels[w + 1], lx, ly, g.clock)
        addSkid(wheels[w + 2], wheels[w + 3], rx, ry, g.clock)
      }
      wheels[w] = lx; wheels[w + 1] = ly; wheels[w + 2] = rx; wheels[w + 3] = ry
      wheelOn[j] = sliding
      if (f.hitCd > 0.4) emitFrom(j, P_SPARK, 300, dt, v.x, v.y, c, s, v)
    }
    const a = v.air
    if (a && a.crashT > 0) emitFrom(j, P_SMOKE, 14, dt, v.x, v.y, 0, -1, v, 4)
    if (v.boostT > 0) emitFrom(j, P_SPARK, 50, dt, v.x - c * 24, v.y - s * 24, c, s, v)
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

const rwFont = `800 40px ${FONT}`
/** the airfield: asphalt strip, edge and centre lines, threshold "piano keys", runway numbers and a windsock */
function drawRunway(ctx: CanvasRenderingContext2D, g: Game, x0: number, y0: number, x1: number, y1: number) {
  const r = g.world.runway
  if (Math.max(r.x0, r.x1) + 200 < x0 || Math.min(r.x0, r.x1) - 200 > x1 || Math.max(r.y0, r.y1) + 200 < y0 || Math.min(r.y0, r.y1) - 200 > y1) return
  const L = r.len
  const H = r.half
  ctx.save()
  ctx.translate(r.x0, r.y0)
  ctx.rotate(r.heading)
  ctx.fillStyle = 'rgba(20,40,20,0.18)'
  ctx.fillRect(-14, -H - 12, L + 28, H * 2 + 24)
  ctx.fillStyle = '#b9b39d'
  ctx.fillRect(-10, -H - 7, L + 20, H * 2 + 14)
  ctx.fillStyle = '#3b4049'
  ctx.fillRect(0, -H, L, H * 2)
  ctx.fillStyle = 'rgba(255,255,255,0.05)'
  ctx.fillRect(0, -H * 0.4, L, H * 0.8)
  ctx.fillStyle = '#f2f2f2'
  ctx.fillRect(0, -H + 4, L, 3)
  ctx.fillRect(0, H - 7, L, 3)
  for (let end = 0; end < 2; end++) {
    const bx = end === 0 ? 8 : L - 8 - 34
    for (let k = 0; k < 8; k++) {
      const yy = -H + 12 + k * ((H * 2 - 24) / 8) + 1
      if (Math.abs(yy + 3) < 8) continue
      ctx.fillRect(bx, yy, 34, 6)
    }
    // touchdown zone bars
    const tz = end === 0 ? 150 : L - 150 - 40
    ctx.fillRect(tz, -H + 16, 40, 9)
    ctx.fillRect(tz, H - 25, 40, 9)
  }
  ctx.strokeStyle = '#f2f2f2'
  ctx.lineWidth = 3
  ctx.setLineDash(RW_DASH)
  ctx.beginPath(); ctx.moveTo(110, 0); ctx.lineTo(L - 110, 0); ctx.stroke()
  ctx.setLineDash(NODASH)
  // runway numbers = heading / 10 (north is up)
  ctx.font = rwFont
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f2f2f2'
  ctx.save(); ctx.translate(75, 0); ctx.rotate(Math.PI / 2); ctx.fillText(RW_NUM[0], 0, 0); ctx.restore()
  ctx.save(); ctx.translate(L - 75, 0); ctx.rotate(-Math.PI / 2); ctx.fillText(RW_NUM[1], 0, 0); ctx.restore()
  ctx.restore()
  // windsock beside the threshold: points where the wind blows to, fills out with wind speed
  const wx = r.x0 + r.dx * 120 + r.dy * (H + 40)
  const wy = r.y0 + r.dy * 120 - r.dx * (H + 40)
  const w = g.wind
  const k = Math.min(1, w.speed / 8)
  ctx.save()
  ctx.translate(wx, wy)
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.beginPath(); ctx.arc(3, 4, 4, 0, TAU); ctx.fill()
  ctx.fillStyle = '#d8d8d8'
  ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, TAU); ctx.fill()
  ctx.rotate(Math.atan2(w.vy, w.vx))
  const len = 14 + 22 * k
  for (let sg = 0; sg < 4; sg++) {
    ctx.fillStyle = sg % 2 === 0 ? '#ff6a2a' : '#ffffff'
    const a0 = (sg / 4) * len
    const a1 = ((sg + 1) / 4) * len
    const h0 = 6 - 2.5 * (sg / 4)
    const h1 = 6 - 2.5 * ((sg + 1) / 4)
    ctx.beginPath(); ctx.moveTo(a0, -h0); ctx.lineTo(a1, -h1); ctx.lineTo(a1, h1); ctx.lineTo(a0, h0); ctx.fill()
  }
  ctx.restore()
}
const RW_NUM = ['13', '31']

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

function drawTrees(ctx: CanvasRenderingContext2D, t: Float32Array, x0: number, y0: number, x1: number, y1: number) {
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
function drawClouds(ctx: CanvasRenderingContext2D, world: World, cx: number, cy: number, hw: number, hh: number, lift: number, alpha: number) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(lift, lift)
  ctx.translate(-cx, -cy)
  ctx.globalAlpha = Math.min(1, alpha / 0.62)
  const qw = hw / lift
  const qh = hh / lift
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
  ctx.globalAlpha = 1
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
  const a = v.air
  const wreck = !!a && a.crashT > 0
  if (wreck) {
    // a wreck: scorched ground, a dull broken plane and flickering fire
    ctx.fillStyle = 'rgba(30,25,20,0.45)'
    ctx.beginPath(); ctx.ellipse(0, 0, 42, 30, 0.4, 0, TAU); ctx.fill()
    ctx.rotate(0.5)
    ctx.globalAlpha = 0.75
  }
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
  if (wreck) {
    ctx.globalAlpha = 1
    drawGlow(ctx, '#ff8a3c', 0, 0, 34 + Math.sin(t * 23) * 4, 0.8)
    return
  }
  // propeller: a blurred disc when it turns fast, a slow blade when idling, still when the engine is dead
  const pw = a ? (a.fuel > 0 ? 0.25 + a.power : 0) : 1
  if (pw > 0.3) {
    ctx.fillStyle = 'rgba(255,255,255,0.22)'
    ctx.beginPath(); ctx.ellipse(28.5, 0, 2, 12, 0, 0, TAU); ctx.fill()
  }
  ctx.fillStyle = 'rgba(30,30,40,0.55)'
  const spin = pw > 0 ? Math.sin(t * (20 + 70 * pw)) * 11 : 11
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
      // the higher it flies, the further away (and smaller, fainter) its shadow falls
      const k = planeLift(v.air ? v.air.alt : 0)
      ctx.translate(v.x + 5 + 90 * k, v.y + 7 + 130 * k)
      ctx.rotate(v.heading)
      const sc = 1 - 0.35 * k
      ctx.scale(sc, sc)
      ctx.globalAlpha = 1 - 0.55 * k
      drawPlane(ctx, v, g.clock, true)
      ctx.globalAlpha = 1
    } else if (v.kind === 'f1') {
      ctx.translate(v.x + 3, v.y + 4)
      ctx.rotate(v.heading)
      ctx.fillStyle = 'rgba(0,0,0,0.22)'
      rrect(ctx, -22, -9, 44, 18, 6); ctx.fill()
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
    if (v.kind === 'plane') {
      // closer to the camera when high up
      const sc = 1 + 0.4 * planeLift(v.air ? v.air.alt : 0)
      ctx.scale(sc, sc)
      drawPlane(ctx, v, g.clock, false)
    } else if (v.kind === 'f1') drawF1Car(ctx, v, g.clock)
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

function drawHud(ctx: CanvasRenderingContext2D, sc: Scene, g: Game, pi: number, x: number, y: number, w: number, h: number, u: number, lift: number) {
  const v = g.vehicles[pi]
  const race = g.cfg.mode === 'race'
  const pad = 10 * u
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  if (v.f1) {
    drawF1Hud(ctx, g, pi, x, y, w, h, u, lift)
    if (sc.f1) drawF1Mini(ctx, sc.f1, g, pi, x, y, w, h, u, lift)
    drawCountdown(ctx, g, x, y, w, h, u)
    return
  }
  if (v.air) drawPlaneHud(ctx, g, pi, x, y, w, h, u, lift)
  else drawCarInfo(ctx, g, v, x + pad, y + pad, u, race)
  drawRingArrow(ctx, g, v, x, y, w, h, u, race)
  if (sc.mini) drawMini(ctx, sc.mini, g, pi, x + w - 118 * u - pad, y + h - 118 * u - pad - lift, 118 * u, u, race)
  drawCountdown(ctx, g, x, y, w, h, u)
}

function drawCarInfo(ctx: CanvasRenderingContext2D, g: Game, v: Vehicle, px: number, py: number, u: number, race: boolean) {
  const ph = (race ? 96 : 78) * u
  glass(ctx, px, py, 176 * u, ph, 12 * u, u)
  // player colour accent along the left edge
  ctx.fillStyle = v.color
  panel(ctx, px + 4 * u, py + 10 * u, 3 * u, ph - 20 * u, 1.5 * u)
  drawGlow(ctx, v.color, px + 18 * u, py + 17 * u, 10 * u, 0.7)
  ctx.beginPath(); ctx.arc(px + 18 * u, py + 17 * u, 4.5 * u, 0, TAU); ctx.fill()
  ctx.font = fSmall
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillText(`${v.name} · Car`, px + 30 * u, py + 21 * u)
  ctx.font = fBig
  ctx.fillStyle = '#ffffff'
  const kmh = String(Math.round(Math.abs(v.speed) * 0.45))
  ctx.fillText(kmh, px + 16 * u, py + 52 * u)
  ctx.font = fSmall
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.fillText('km/h', px + 20 * u + kmh.length * 17 * u, py + 52 * u)
  // boost bar
  const ready = v.boostCd <= 0
  const frac = v.boostT > 0 ? 1 : Math.max(0, Math.min(1, 1 - v.boostCd / BOOST_COOLDOWN))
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
}

/** arrow to the next ring */
function drawRingArrow(ctx: CanvasRenderingContext2D, g: Game, v: Vehicle, x: number, y: number, w: number, h: number, u: number, race: boolean) {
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
}

function drawMini(ctx: CanvasRenderingContext2D, mini: HTMLCanvasElement, g: Game, pi: number, mx: number, my: number, ms: number, u: number, race: boolean) {
  const v = g.vehicles[pi]
  {
    glass(ctx, mx - 5 * u, my - 5 * u, ms + 10 * u, ms + 10 * u, 12 * u, u)
    ctx.save()
    rrect(ctx, mx, my, ms, ms, 8 * u)
    ctx.clip()
    ctx.drawImage(mini, mx, my, ms, ms)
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
}

/** countdown / GO, with a little pop on each number */
function drawCountdown(ctx: CanvasRenderingContext2D, g: Game, x: number, y: number, w: number, h: number, u: number) {
  const race = g.cfg.mode === 'race'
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

function drawView(ctx: CanvasRenderingContext2D, sc: Scene, g: Game, pi: number, x: number, y: number, w: number, h: number, dpr: number) {
  const v = g.vehicles[pi]
  const plane = v.kind === 'plane'
  const alt = v.air ? v.air.alt : 0
  // higher = see more of the ground; a faster F1 car = look further ahead
  const span = plane ? 900 + Math.min(700, alt * 2.2) : v.f1 ? 640 + Math.min(620, Math.abs(v.speed) * 0.85) : 700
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

  const above = alt > CLOUD_TOP
  if (sc.f1 && g.circuit) {
    drawCircuit(ctx, sc.f1, g, sc.grass || C.grass, x0, y0, x1, y1)
    drawSkids(ctx, g, x0, y0, x1, y1)
    drawTrees(ctx, g.circuit.trees, x0, y0, x1, y1)
    drawParticles(ctx, g, x0, y0, x1, y1)
  } else {
    drawGround(ctx, sc, x0, y0, x1, y1, g.cfg.calm ? 0 : g.clock)
    drawRunway(ctx, g, x0, y0, x1, y1)
    drawSkids(ctx, g, x0, y0, x1, y1)
    drawTown(ctx, g.world, x0, y0, x1, y1)
    drawTrees(ctx, g.world.trees, x0, y0, x1, y1)
    drawParticles(ctx, g, x0, y0, x1, y1)
    // cloud shadows on the ground
    ctx.fillStyle = 'rgba(10,40,70,0.12)'
    cloudPath(ctx, g.world, x0, y0, x1, y1, 70, 95)
    ctx.fill()
    if (g.cfg.mode === 'race') drawRings(ctx, g, x0, y0, x1, y1)
    // above the cloud tops the layer lies under the plane
    if (plane && above) drawClouds(ctx, g.world, v.camX, v.camY, hw, hh, 1, 0.9)
  }
  drawVehicles(ctx, g, pi)
  if (plane && !above) drawClouds(ctx, g.world, v.camX, v.camY, hw, hh, CLOUD_LIFT, alt > CLOUD_BASE - 60 ? 0.85 : 0.62)
  ctx.restore()

  // screen-space vignette (haze when flying, a soft darkening when driving)
  ctx.translate(x, y)
  ctx.fillStyle = vignette(ctx, pi, w, h, plane)
  ctx.fillRect(0, 0, w, h)
  // inside a cloud: white-out, only the instruments are left
  if (v.air && v.air.cloud > 0.02) {
    ctx.globalAlpha = Math.min(0.93, v.air.cloud * 0.93)
    ctx.fillStyle = '#e9eef4'
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 1
  }
  ctx.translate(-x, -y)
  const lift = g.cfg.touch && pi === 0 ? 150 * dpr : 0
  drawHud(ctx, sc, g, pi, x, y, w, h, u, lift)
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
  if (n === 1) drawView(ctx, sc, g, 0, 0, 0, W, H, dpr)
  else {
    const gap = Math.round(4 * dpr)
    if (W >= H * 1.1) {
      const vw = Math.floor((W - gap) / 2)
      drawView(ctx, sc, g, 0, 0, 0, vw, H, dpr)
      drawView(ctx, sc, g, 1, vw + gap, 0, W - vw - gap, H, dpr)
    } else {
      const vh = Math.floor((H - gap) / 2)
      drawView(ctx, sc, g, 0, 0, 0, W, vh, dpr)
      drawView(ctx, sc, g, 1, 0, vh + gap, W, H - vh - gap, dpr)
    }
  }
  // shared timer, top centre
  const u = Math.max(0.7, Math.min(1.5, Math.min(W, H) / 560))
  const label = g.cfg.mode === 'race' ? (g.phase === 'countdown' ? 'Get ready' : fmtTime(g.time)) : g.circuit ? 'Practice' : 'Free roam'
  ctx.font = fMid
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const tw = Math.max(96 * u, ctx.measureText(label).width + 28 * u)
  glass(ctx, W / 2 - tw / 2, 8 * u, tw, 30 * u, 15 * u, u)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(label, W / 2, 23.5 * u)
}
