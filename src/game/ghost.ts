// Ghost replays: the best run of a track is recorded at 10 Hz, saved on this device and replayed as a see-through
// copy of the vehicle next to the player. Pure data + a helper to make a model look like a ghost.

import type * as THREE from 'three'

const STORE = 'mythiq:ghosts:v1'
const RATE = 10
const MAX_FRAMES = 6000

export interface GhostData { ms: number; stride: number; rate: number; data: number[] }

/** collects one run: `push(t, ...values)` at most RATE times a second */
export class GhostRecorder {
  data: number[] = []
  private next = 0
  constructor(readonly stride: number) {}
  reset() { this.data = []; this.next = 0 }
  push(t: number, ...v: number[]) {
    if (t < this.next || this.data.length / this.stride >= MAX_FRAMES) return
    this.next = t + 1 / RATE
    for (let i = 0; i < this.stride; i++) this.data.push(Math.round((v[i] ?? 0) * 1000) / 1000)
  }
  get frames() { return this.data.length / this.stride }
}

function readAll(): Record<string, GhostData> {
  try {
    const raw = localStorage.getItem(STORE)
    const o = raw ? JSON.parse(raw) : {}
    return o && typeof o === 'object' ? o : {}
  } catch { return {} }
}

export function loadGhost(key: string): GhostData | null {
  const g = readAll()[key]
  return g && Array.isArray(g.data) && g.data.length >= g.stride * 2 && g.ms > 0 ? g : null
}

/** keeps the run only if it beats the stored one; returns true when saved */
export function saveGhost(key: string, ms: number, rec: GhostRecorder): boolean {
  if (rec.frames < 5 || !(ms > 0)) return false
  const all = readAll()
  const old = all[key]
  if (old && old.ms <= ms) return false
  all[key] = { ms, stride: rec.stride, rate: RATE, data: rec.data.slice() }
  try { localStorage.setItem(STORE, JSON.stringify(all)); return true } catch { return false }
}

export const ghostMs = (key: string): number | null => loadGhost(key)?.ms ?? null

/** reads a recorded run at time t (seconds); false after the end or before the start */
export class GhostPlayer {
  private cur: number[]
  constructor(readonly g: GhostData) { this.cur = new Array(g.stride).fill(0) }
  /** interpolated values; angle slots (listed in `angles`) are blended the short way round */
  at(t: number, angles: number[] = []): number[] | null {
    const { data, stride, rate } = this.g
    const n = data.length / stride
    const f = t * rate
    if (f < 0 || f > n - 1) return null
    const i = Math.floor(f)
    const k = f - i
    const a = i * stride
    const b = Math.min(n - 1, i + 1) * stride
    for (let j = 0; j < stride; j++) {
      const p = data[a + j]
      let q = data[b + j]
      if (angles.includes(j)) {
        let d = q - p
        while (d > Math.PI) d -= 2 * Math.PI
        while (d < -Math.PI) d += 2 * Math.PI
        q = p + d
      }
      this.cur[j] = p + (q - p) * k
    }
    return this.cur
  }
}

/** make a model see-through and tinted (clones its materials, so the shared ones stay as they are) */
export function ghostify(root: THREE.Object3D, tint = '#7fe9ff') {
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.castShadow = false
    m.receiveShadow = false
    const make = (mat: THREE.Material): THREE.Material => {
      const c = mat.clone() as THREE.Material & { color?: THREE.Color; emissive?: THREE.Color; map?: unknown }
      c.transparent = true
      c.opacity = 0.34
      c.depthWrite = false
      if (c.color) c.color.set(tint)
      if (c.emissive) c.emissive.set(tint).multiplyScalar(0.25)
      return c
    }
    m.material = Array.isArray(m.material) ? m.material.map(make) : make(m.material)
    m.renderOrder = 5
  })
}
