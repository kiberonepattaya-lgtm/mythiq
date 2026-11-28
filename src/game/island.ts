// Fly & Drive 3D: the island for the plane. Pure data and maths (no three.js, no DOM) so the flight model can be
// tested headless. Metres; three.js axes: x east, y up, z south (north is -z). Sea level is y = 0.
//
//   - a 16 × 16 km heightmap: an island with rolling farmland, forest, beaches and mountains in the north
//   - a 1400 × 30 m paved runway (09/27) at 14 m elevation with taxiway and apron, flattened into the terrain,
//     with clear approaches over low ground at both ends
//   - trees, a village, cumulus clouds, a ring course, and a spatial index for collisions with trees and houses

import { rng } from './rng'

export const HALF = 8000
export const GRID = 257
export const CELL = (2 * HALF) / (GRID - 1)

export interface Runway {
  /** threshold ends (west and east), centre z, width, elevation, heading of the 09 direction (compass rad) */
  x0: number
  x1: number
  z: number
  width: number
  elev: number
  len: number
}

export interface Cloud { x: number; y: number; z: number; rx: number; ry: number; rz: number }
export interface Ring { x: number; y: number; z: number; nx: number; ny: number; nz: number; r: number }
export interface House { x: number; y: number; z: number; rot: number; w: number; d: number; h: number; roof: number }

export interface Island {
  h: Float32Array
  runway: Runway
  /** taxiway (parallel, north) and apron rectangles: x0, x1, z0, z1 */
  paved: Float32Array
  /** trees: x, y, z, height */
  trees: Float32Array
  houses: House[]
  clouds: Cloud[]
  rings: Ring[]
  /** spatial hash of obstacles for collisions: cell -> list of [kind, index] */
  obstacles: Map<number, number[]>
}

/* ------------------------------------ noise ------------------------------------ */

function hash(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function vnoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = hash(ix, iz, seed)
  const b = hash(ix + 1, iz, seed)
  const c = hash(ix, iz + 1, seed)
  const d = hash(ix + 1, iz + 1, seed)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

export function fbm(x: number, z: number, oct: number, seed: number): number {
  let s = 0
  let amp = 0.5
  let f = 1
  let norm = 0
  for (let o = 0; o < oct; o++) {
    s += vnoise(x * f, z * f, seed + o * 17) * amp
    norm += amp
    amp *= 0.5
    f *= 2.03
  }
  return s / norm
}

function ridged(x: number, z: number, oct: number, seed: number): number {
  let s = 0
  let amp = 0.5
  let f = 1
  let norm = 0
  for (let o = 0; o < oct; o++) {
    const n = 1 - Math.abs(vnoise(x * f, z * f, seed + o * 31) * 2 - 1)
    s += n * n * amp
    norm += amp
    amp *= 0.5
    f *= 2.1
  }
  return s / norm
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/* ------------------------------------ build ------------------------------------ */

export const RUNWAY: Runway = { x0: -2600, x1: -1200, z: 400, width: 30, elev: 14, len: 1400 }
export const TAXI_Z = RUNWAY.z - 110
export const APRON = [-2050, -1750, TAXI_Z - 150, TAXI_Z - 12]

function rawHeight(x: number, z: number): number {
  const ang = Math.atan2(z, x)
  const warp = 1 + 0.16 * Math.sin(ang * 3 + 0.7) + 0.09 * Math.sin(ang * 5 + 2.1) + 0.12 * (fbm(x / 2600, z / 2600, 3, 5) - 0.5)
  const d = Math.hypot(x * 0.95, z * 1.05) / (5400 * warp)
  const land = smooth(1.06, 0.72, d)
  const hills = fbm(x / 1900, z / 1900, 5, 11)
  const north = smooth(500, -3500, z)
  const mount = ridged(x / 2600, z / 2600, 5, 23)
  let h = land * (6 + 120 * hills * hills + 820 * north * mount * mount * smooth(0.95, 0.45, d))
  // beaches: a flat sandy band at the coast; sea floor drops away offshore
  h -= (1 - land) * 70
  h += (fbm(x / 400, z / 400, 3, 41) - 0.5) * 8 * land
  return h
}

export function buildIsland(seed = 7): Island {
  const h = new Float32Array(GRID * GRID)
  const R = RUNWAY
  for (let j = 0; j < GRID; j++) {
    const z = -HALF + j * CELL
    for (let i = 0; i < GRID; i++) {
      const x = -HALF + i * CELL
      let y = rawHeight(x, z)
      // airfield: flatten the runway strip, taxiway and apron to the field elevation
      const dx = Math.max(R.x0 - 260 - x, 0, x - R.x1 - 260)
      const dz = Math.max(Math.abs(z - (R.z - 70)) - 210, 0)
      const dd = Math.hypot(dx, dz)
      const k = smooth(500, 60, dd)
      if (k > 0) y = y + (R.elev - y) * k
      // keep both approaches clear: the ground stays well under a 3° glide path for 4 km
      for (const [tx, dir] of [[R.x0, -1], [R.x1, 1]] as const) {
        const along = (x - tx) * dir
        const off = Math.abs(z - R.z)
        const wide = 450 + along * 0.15
        if (along > 0 && along < 5000 && off < wide) {
          const cap = R.elev + Math.max(0, along - 200) * 0.025
          if (y > cap) y -= (y - cap) * smooth(wide, wide - 250, off)
        }
      }
      h[j * GRID + i] = y
    }
  }
  const isl: Island = {
    h, runway: R,
    paved: new Float32Array([
      R.x0 + 80, R.x1 - 80, TAXI_Z - 8, TAXI_Z + 8,
      APRON[0], APRON[1], APRON[2], APRON[3],
      // connectors between the runway and the taxiway (both ends and the middle)
      R.x0 + 72, R.x0 + 96, TAXI_Z, R.z,
      R.x1 - 96, R.x1 - 72, TAXI_Z, R.z,
      (R.x0 + R.x1) / 2 - 12, (R.x0 + R.x1) / 2 + 12, TAXI_Z, R.z,
    ]),
    trees: new Float32Array(0), houses: [], clouds: [], rings: [], obstacles: new Map(),
  }
  const rand = rng(seed)

  // village north-east of the field
  const houses: House[] = []
  for (let k = 0; k < 220 && houses.length < 70; k++) {
    const a = rand() * Math.PI * 2
    const r = 60 + Math.sqrt(rand()) * 380
    const x = -400 + Math.cos(a) * r * 1.3
    const z = 1000 + Math.sin(a) * r
    const y = heightAt(isl, x, z)
    if (y < 4 || slope(isl, x, z) > 0.18) continue
    if (houses.some((o) => Math.hypot(o.x - x, o.z - z) < 22)) continue
    houses.push({ x, y, z, rot: Math.round(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.3, w: 8 + rand() * 6, d: 7 + rand() * 5, h: 4 + rand() * 3, roof: Math.floor(rand() * 4) })
  }
  // farms scattered around
  for (let k = 0; k < 600 && houses.length < 110; k++) {
    const x = (rand() * 2 - 1) * 5000
    const z = (rand() * 2 - 1) * 4500
    const y = heightAt(isl, x, z)
    if (y < 6 || y > 160 || slope(isl, x, z) > 0.12 || onAirfield(isl, x, z, 250)) continue
    houses.push({ x, y, z, rot: rand() * Math.PI, w: 9 + rand() * 8, d: 8 + rand() * 6, h: 5 + rand() * 3, roof: Math.floor(rand() * 4) })
  }
  isl.houses = houses

  // trees: forests where the forest noise is high, single trees elsewhere on grass
  const trees: number[] = []
  for (let k = 0; k < 60000 && trees.length < 9000 * 4; k++) {
    const x = (rand() * 2 - 1) * 6200
    const z = (rand() * 2 - 1) * 6200
    const y = heightAt(isl, x, z)
    if (y < 3.5 || y > 520) continue
    const forest = fbm(x / 900, z / 900, 4, 77)
    if (forest < 0.5 && rand() > 0.04) continue
    if (slope(isl, x, z) > 0.55) continue
    if (onAirfield(isl, x, z, 200)) continue
    let nearHouse = false
    for (const o of houses) if (Math.abs(o.x - x) < 20 && Math.abs(o.z - z) < 20) { nearHouse = true; break }
    if (nearHouse) continue
    trees.push(x, y, z, 8 + rand() * 9)
  }
  isl.trees = Float32Array.from(trees)

  // fair-weather cumulus, bases around 800-950 m
  const clouds: Cloud[] = []
  for (let k = 0; k < 34; k++) {
    const base = 800 + rand() * 160
    const rx = 260 + rand() * 420
    const rz = 260 + rand() * 420
    const ry = 90 + rand() * 120
    clouds.push({ x: (rand() * 2 - 1) * 7200, y: base + ry, z: (rand() * 2 - 1) * 7200, rx, ry, rz })
  }
  isl.clouds = clouds

  // ring course: a loop round the island, low over the hills
  const rings: Ring[] = []
  const N = 10
  for (let k = 0; k < N; k++) {
    const a = -Math.PI * 0.95 + (k / N) * Math.PI * 2
    const x = Math.cos(a) * 3300 - 300
    const z = Math.sin(a) * 2800 + 300
    const g = Math.max(0, heightAt(isl, x, z))
    rings.push({ x, y: g + 170 + (k % 3) * 70, z, nx: 0, ny: 0, nz: 0, r: 30 })
  }
  for (let k = 0; k < N; k++) {
    const a = rings[k]
    const b = rings[(k + 1) % N]
    const p = rings[(k + N - 1) % N]
    const dx = b.x - p.x, dy = (b.y - p.y) * 0.3, dz = b.z - p.z
    const l = Math.hypot(dx, dy, dz) || 1
    a.nx = dx / l; a.ny = dy / l; a.nz = dz / l
  }
  isl.rings = rings

  // obstacle index (100 m cells): kind 0 = tree, 1 = house
  for (let t = 0; t < isl.trees.length / 4; t++) addObstacle(isl, isl.trees[t * 4], isl.trees[t * 4 + 2], 0, t)
  for (let t = 0; t < houses.length; t++) addObstacle(isl, houses[t].x, houses[t].z, 1, t)
  return isl
}

const cellKey = (x: number, z: number) => (Math.floor((x + HALF) / 100) * 1000) + Math.floor((z + HALF) / 100)
function addObstacle(isl: Island, x: number, z: number, kind: number, idx: number) {
  const k = cellKey(x, z)
  let list = isl.obstacles.get(k)
  if (!list) { list = []; isl.obstacles.set(k, list) }
  list.push(kind, idx)
}

/** does a point at height y hit a tree or a house? returns a description or '' */
export function hitObstacle(isl: Island, x: number, y: number, z: number): string {
  for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
    const list = isl.obstacles.get(cellKey(x + ox * 100, z + oz * 100))
    if (!list) continue
    for (let i = 0; i < list.length; i += 2) {
      if (list[i] === 0) {
        const t = list[i + 1] * 4
        const tx = isl.trees[t], ty = isl.trees[t + 1], tz = isl.trees[t + 2], th = isl.trees[t + 3]
        if (y < ty + th && (x - tx) * (x - tx) + (z - tz) * (z - tz) < (th * 0.28) * (th * 0.28)) return 'flew into the trees'
      } else {
        const o = isl.houses[list[i + 1]]
        const c = Math.cos(o.rot), s = Math.sin(o.rot)
        const lx = (x - o.x) * c - (z - o.z) * s
        const lz = (x - o.x) * s + (z - o.z) * c
        if (y < o.y + o.h + 2 && Math.abs(lx) < o.w / 2 && Math.abs(lz) < o.d / 2) return 'hit a building'
      }
    }
  }
  return ''
}

/** terrain height (m) at x, z with bilinear filtering; deep sea outside the map */
export function heightAt(isl: Island, x: number, z: number): number {
  const fx = (x + HALF) / CELL
  const fz = (z + HALF) / CELL
  if (fx < 0 || fz < 0 || fx >= GRID - 1 || fz >= GRID - 1) return -80
  const i = Math.floor(fx)
  const j = Math.floor(fz)
  const tx = fx - i
  const tz = fz - j
  const a = isl.h[j * GRID + i]
  const b = isl.h[j * GRID + i + 1]
  const c = isl.h[(j + 1) * GRID + i]
  const d = isl.h[(j + 1) * GRID + i + 1]
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz
}

export function slope(isl: Island, x: number, z: number): number {
  const e = 20
  return Math.hypot(heightAt(isl, x + e, z) - heightAt(isl, x - e, z), heightAt(isl, x, z + e) - heightAt(isl, x, z - e)) / (2 * e)
}

/** 0 = not paved, 1 = runway, 2 = taxiway / apron */
export function pavedAt(isl: Island, x: number, z: number, margin = 0): number {
  const R = isl.runway
  if (x >= R.x0 - margin && x <= R.x1 + margin && Math.abs(z - R.z) <= R.width / 2 + margin) return 1
  const p = isl.paved
  for (let i = 0; i < p.length; i += 4) if (x >= p[i] - margin && x <= p[i + 1] + margin && z >= p[i + 2] - margin && z <= p[i + 3] + margin) return 2
  return 0
}

export function onAirfield(isl: Island, x: number, z: number, margin: number): boolean {
  const R = isl.runway
  return x > R.x0 - margin && x < R.x1 + margin && z > R.z - 260 - margin * 0.3 && z < R.z + 60 + margin * 0.3
}
