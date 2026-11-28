// Fly & Drive: the map. Pure data and maths (no DOM, no canvas), so the engine can be tested headless.
// Terrain lives in a coarse grid (sea / grass / road) so "what am I driving on?" is one array lookup.

export const WORLD = 4000
export const CELL = 20
export const GN = WORLD / CELL
export const RING_COUNT = 10

export const T_SEA = 0
export const T_GRASS = 1
export const T_ROAD = 2

export const ROAD_HALF = 40

export interface Blob { cx: number; cy: number; rx: number; ry: number; p1: number; p2: number }
/** the airfield: a straight strip from (x0, y0) to (x1, y1); dx/dy is the unit direction, half the half-width */
export interface Runway { x0: number; y0: number; x1: number; y1: number; dx: number; dy: number; len: number; half: number; heading: number }
export interface House { x: number; y: number; w: number; h: number; roof: number }

export interface World {
  grid: Uint8Array
  blobs: Blob[]
  /** island outlines, x/y interleaved */
  islands: Float32Array[]
  /** road polylines, x/y interleaved */
  roads: Float32Array[]
  roadClosed: boolean[]
  /** the 10 ring centres (they sit on the main road loop), x/y interleaved */
  rings: Float32Array
  /** x, y, radius */
  trees: Float32Array
  houses: House[]
  /** x, y, radius, drift speed */
  clouds: Float32Array
  /** per player: x, y, heading */
  starts: Float32Array
  runway: Runway
  /** per player plane start on the runway threshold: x, y, heading */
  planeStarts: Float32Array
}

/** small seeded random generator (mulberry32) so every game has the same map */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const blobRadius = (b: Blob, th: number) => 1 + 0.08 * Math.sin(2 * th + b.p1) + 0.05 * Math.sin(3 * th + b.p2)

function insideBlob(b: Blob, x: number, y: number): boolean {
  const nx = (x - b.cx) / b.rx
  const ny = (y - b.cy) / b.ry
  const d2 = nx * nx + ny * ny
  if (d2 > 1.3) return false
  const r = blobRadius(b, Math.atan2(ny, nx))
  return d2 < r * r
}

function blobPolygon(b: Blob, n: number): Float32Array {
  const out = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2
    const r = blobRadius(b, th)
    out[i * 2] = b.cx + Math.cos(th) * b.rx * r
    out[i * 2 + 1] = b.cy + Math.sin(th) * b.ry * r
  }
  return out
}

/** is (x, y) on the runway (optionally grown by `margin` world units)? */
export function onRunway(r: Runway, x: number, y: number, margin = 0): boolean {
  const px = x - r.x0
  const py = y - r.y0
  const a = px * r.dx + py * r.dy
  if (a < -margin || a > r.len + margin) return false
  const b = -px * r.dy + py * r.dx
  return b <= r.half + margin && b >= -r.half - margin
}

function makeRunway(x0: number, y0: number, x1: number, y1: number, half: number): Runway {
  const len = Math.hypot(x1 - x0, y1 - y0)
  return { x0, y0, x1, y1, dx: (x1 - x0) / len, dy: (y1 - y0) / len, len, half, heading: Math.atan2(y1 - y0, x1 - x0) }
}

function stampRunway(grid: Uint8Array, r: Runway) {
  const x0 = Math.max(0, Math.floor((Math.min(r.x0, r.x1) - r.half * 2) / CELL))
  const x1 = Math.min(GN - 1, Math.floor((Math.max(r.x0, r.x1) + r.half * 2) / CELL))
  const y0 = Math.max(0, Math.floor((Math.min(r.y0, r.y1) - r.half * 2) / CELL))
  const y1 = Math.min(GN - 1, Math.floor((Math.max(r.y0, r.y1) + r.half * 2) / CELL))
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (onRunway(r, (cx + 0.5) * CELL, (cy + 0.5) * CELL, CELL * 0.6)) grid[cy * GN + cx] = T_ROAD
    }
  }
}

export function terrainAt(w: World, x: number, y: number): number {
  if (!(x >= 0 && y >= 0 && x < WORLD && y < WORLD)) return T_SEA
  return w.grid[((y / CELL) | 0) * GN + ((x / CELL) | 0)]
}

function stampCircle(grid: Uint8Array, x: number, y: number, r: number) {
  const x0 = Math.max(0, Math.floor((x - r) / CELL))
  const x1 = Math.min(GN - 1, Math.floor((x + r) / CELL))
  const y0 = Math.max(0, Math.floor((y - r) / CELL))
  const y1 = Math.min(GN - 1, Math.floor((y + r) / CELL))
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      const dx = (cx + 0.5) * CELL - x
      const dy = (cy + 0.5) * CELL - y
      if (dx * dx + dy * dy <= r * r) grid[cy * GN + cx] = T_ROAD
    }
  }
}

function stampRoad(grid: Uint8Array, pts: Float32Array, closed: boolean) {
  const n = pts.length / 2
  const segs = closed ? n : n - 1
  for (let i = 0; i < segs; i++) {
    const ax = pts[i * 2]
    const ay = pts[i * 2 + 1]
    const j = (i + 1) % n
    const bx = pts[j * 2]
    const by = pts[j * 2 + 1]
    const len = Math.hypot(bx - ax, by - ay)
    const steps = Math.max(1, Math.ceil(len / 8))
    for (let s = 0; s <= steps; s++) stampCircle(grid, ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps, ROAD_HALF)
  }
}

const cr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)

const SAMPLES = 14

export function buildWorld(seed = 7): World {
  const rand = rng(seed)
  const grid = new Uint8Array(GN * GN)

  // islands: one big one in the middle and four small ones in the corners
  const blobs: Blob[] = [
    { cx: 2000, cy: 2000, rx: 1450, ry: 1400, p1: 0.6, p2: 2.1 },
    { cx: 520, cy: 620, rx: 300, ry: 260, p1: 1.1, p2: 0.4 },
    { cx: 3480, cy: 520, rx: 330, ry: 270, p1: 2.6, p2: 1.3 },
    { cx: 3450, cy: 3470, rx: 320, ry: 300, p1: 0.2, p2: 3.0 },
    { cx: 560, cy: 3420, rx: 300, ry: 280, p1: 4.0, p2: 0.9 },
  ]
  for (let cy = 0; cy < GN; cy++) {
    for (let cx = 0; cx < GN; cx++) {
      const x = (cx + 0.5) * CELL
      const y = (cy + 0.5) * CELL
      for (const b of blobs) if (insideBlob(b, x, y)) { grid[cy * GN + cx] = T_GRASS; break }
    }
  }
  const islands = blobs.map((b) => blobPolygon(b, 160))

  // the race road: a smooth loop through the 10 ring centres
  const rings = new Float32Array(RING_COUNT * 2)
  for (let i = 0; i < RING_COUNT; i++) {
    const th = -Math.PI / 2 + (i / RING_COUNT) * Math.PI * 2
    const r = 900 + 220 * rand()
    rings[i * 2] = 2000 + Math.cos(th) * r
    rings[i * 2 + 1] = 2000 + Math.sin(th) * r
  }
  const loop = new Float32Array(RING_COUNT * SAMPLES * 2)
  for (let i = 0; i < RING_COUNT; i++) {
    const i0 = (i + RING_COUNT - 1) % RING_COUNT
    const i2 = (i + 1) % RING_COUNT
    const i3 = (i + 2) % RING_COUNT
    for (let s = 0; s < SAMPLES; s++) {
      const t = s / SAMPLES
      const k = (i * SAMPLES + s) * 2
      loop[k] = cr(rings[i0 * 2], rings[i * 2], rings[i2 * 2], rings[i3 * 2], t)
      loop[k + 1] = cr(rings[i0 * 2 + 1], rings[i * 2 + 1], rings[i2 * 2 + 1], rings[i3 * 2 + 1], t)
    }
  }
  const streetH = new Float32Array([1300, 2000, 2700, 2000])
  const streetV = new Float32Array([2000, 1300, 2000, 2700])
  const roads = [loop, streetH, streetV]
  const roadClosed = [true, false, false]
  roads.forEach((r, i) => stampRoad(grid, r, roadClosed[i]))

  // the airfield: a 171 m strip across the north-west of the big island (1 world unit = 1/8 m)
  const runway = makeRunway(930, 930, 1900, 1900, 72)
  stampRunway(grid, runway)
  const planeStarts = new Float32Array(6)
  for (let p = 0; p < 2; p++) {
    const side = p === 0 ? -1 : 1
    planeStarts[p * 3] = runway.x0 + runway.dx * 46 - runway.dy * 35 * side
    planeStarts[p * 3 + 1] = runway.y0 + runway.dy * 46 + runway.dx * 35 * side
    planeStarts[p * 3 + 2] = runway.heading
  }

  const w: World = { grid, blobs, islands, roads, roadClosed, rings, trees: new Float32Array(0), houses: [], clouds: new Float32Array(0), starts: new Float32Array(6), runway, planeStarts }

  // a little town along the two streets
  const houses: House[] = []
  const onGrass = (x: number, y: number) => terrainAt(w, x, y) === T_GRASS
  const tryHouse = (x: number, y: number) => {
    const hw = 48 + Math.floor(rand() * 16)
    const hh = 44 + Math.floor(rand() * 12)
    const ok = onGrass(x, y) && onGrass(x - hw / 2, y - hh / 2) && onGrass(x + hw / 2, y - hh / 2) && onGrass(x - hw / 2, y + hh / 2) && onGrass(x + hw / 2, y + hh / 2)
    if (ok) houses.push({ x, y, w: hw, h: hh, roof: Math.floor(rand() * 6) })
  }
  for (let x = 1400; x <= 2600; x += 110) {
    if (Math.abs(x - 2000) < 170) continue
    tryHouse(x, 2000 - 105)
    tryHouse(x, 2000 + 105)
  }
  for (let y = 1400; y <= 2600; y += 110) {
    if (Math.abs(y - 2000) < 170) continue
    tryHouse(2000 - 105, y)
    tryHouse(2000 + 105, y)
  }
  w.houses = houses

  // trees on grass, never on a road or inside a house
  const treeList: number[] = []
  for (let a = 0; a < 3500 && treeList.length < 700 * 3; a++) {
    const x = 60 + rand() * (WORLD - 120)
    const y = 60 + rand() * (WORLD - 120)
    const r = 14 + rand() * 12
    if (!onGrass(x, y) || !onGrass(x + r + 6, y) || !onGrass(x - r - 6, y) || !onGrass(x, y + r + 6) || !onGrass(x, y - r - 6)) continue
    let bad = false
    for (const h of houses) if (Math.abs(h.x - x) < h.w / 2 + r + 8 && Math.abs(h.y - y) < h.h / 2 + r + 8) { bad = true; break }
    if (!bad) treeList.push(x, y, r)
  }
  w.trees = Float32Array.from(treeList)

  // drifting clouds
  const clouds = new Float32Array(16 * 4)
  for (let i = 0; i < 16; i++) {
    clouds[i * 4] = rand() * WORLD
    clouds[i * 4 + 1] = rand() * WORLD
    clouds[i * 4 + 2] = 60 + rand() * 80
    clouds[i * 4 + 3] = 6 + rand() * 9
  }
  w.clouds = clouds

  // start grid: a little before ring 0, two lanes, pointing at ring 0
  const last = (RING_COUNT * SAMPLES - 4) * 2
  const nxt = (RING_COUNT * SAMPLES - 3) * 2
  const hx = loop[nxt] - loop[last]
  const hy = loop[nxt + 1] - loop[last + 1]
  const heading = Math.atan2(hy, hx)
  const len = Math.hypot(hx, hy) || 1
  const px = -hy / len
  const py = hx / len
  for (let p = 0; p < 2; p++) {
    const side = p === 0 ? 1 : -1
    w.starts[p * 3] = loop[last] + px * 26 * side
    w.starts[p * 3 + 1] = loop[last + 1] + py * 26 * side
    w.starts[p * 3 + 2] = heading
  }
  return w
}
