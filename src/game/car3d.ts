// Fly & Drive 3D: a 2022-style Formula 1 car built from primitives (no model files).
// Local frame: +X forward, +Y up, +Z to the driver's right; the origin is on the ground under the centre of mass
// (front axle 2.0 m ahead, rear axle 1.6 m behind, like the simulation). 5.6 m long, 2.0 m wide.
// Most of the body is one vertex-coloured mesh (one draw call); the wheels, DRS flap, brake discs and rain light
// are separate so they can move or glow.

import * as THREE from 'three'
import { COMPOUND, type Compound } from './f1'
import { boxAt, canvas2d, loft, merge, paint, texture } from './gfx'

export const WHEEL_R = 0.36
const FRONT_X = 2.0
const REAR_X = -1.6
const TRACK_F = 0.8
const TRACK_R = 0.78

export interface CarModel {
  root: THREE.Group
  /** steering pivots (front only turn) and spinning parts, FL FR RL RR */
  pivots: THREE.Object3D[]
  spins: THREE.Object3D[]
  brakes: THREE.MeshStandardMaterial
  flap: THREE.Object3D
  helmet: THREE.Object3D
  rain: THREE.MeshBasicMaterial
  side: THREE.MeshStandardMaterial
  setCompound(c: Compound): void
  /** wheel rotation angle (rad) and steering (rad, + right) */
  spin: number
}

/* ---------- shared textures (one per compound), built lazily ---------- */

const sideTex = new Map<Compound, THREE.CanvasTexture>()

/** tyre sidewall + rim seen from the side: black rubber, compound stripe with lettering, dark rim with slots */
function sidewall(c: Compound): THREE.CanvasTexture {
  const hit = sideTex.get(c)
  if (hit) return hit
  const S = 256
  const [cv, x] = canvas2d(S, S)
  const m = S / 2
  const R = m - 2
  x.clearRect(0, 0, S, S)
  // rubber
  x.fillStyle = '#121214'
  x.beginPath(); x.arc(m, m, R, 0, Math.PI * 2); x.fill()
  // compound stripe
  x.strokeStyle = COMPOUND[c].color
  x.lineWidth = S * 0.035
  x.beginPath(); x.arc(m, m, R * 0.82, 0, Math.PI * 2); x.stroke()
  // lettering (shows the wheel turning)
  x.fillStyle = '#e8e8e8'
  x.font = `italic bold ${Math.round(S * 0.07)}px "Segoe UI", system-ui, sans-serif`
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  for (let k = 0; k < 2; k++) {
    x.save()
    x.translate(m, m)
    x.rotate(k * Math.PI)
    const word = k === 0 ? 'MYTHIQ' : COMPOUND[c].label.toUpperCase()
    const span = 0.8
    for (let i = 0; i < word.length; i++) {
      x.save()
      x.rotate(-span / 2 + (i / Math.max(1, word.length - 1)) * span)
      x.fillText(word[i], 0, -R * 0.92)
      x.restore()
    }
    x.restore()
  }
  // rim (18 inch): dark wheel with five slots (transparent so the brake disc shows through)
  const rr = R * 0.63
  x.fillStyle = '#25272c'
  x.beginPath(); x.arc(m, m, rr, 0, Math.PI * 2); x.fill()
  x.strokeStyle = '#8a8f98'
  x.lineWidth = S * 0.012
  x.beginPath(); x.arc(m, m, rr - S * 0.01, 0, Math.PI * 2); x.stroke()
  x.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    x.beginPath()
    x.ellipse(m + Math.cos(a) * rr * 0.55, m + Math.sin(a) * rr * 0.55, rr * 0.22, rr * 0.13, a, 0, Math.PI * 2)
    x.fill()
  }
  x.globalCompositeOperation = 'source-over'
  x.fillStyle = '#c9a227'
  x.beginPath(); x.arc(m, m, S * 0.04, 0, Math.PI * 2); x.fill()
  const t = texture(cv, false)
  sideTex.set(c, t)
  return t
}

const numTex = new Map<string, THREE.CanvasTexture>()
function numberTexture(n: number, fg: string): THREE.CanvasTexture {
  const key = `${n}|${fg}`
  const hit = numTex.get(key)
  if (hit) return hit
  const [cv, x] = canvas2d(128, 96)
  x.fillStyle = fg
  x.font = 'italic 800 78px "Segoe UI", system-ui, sans-serif'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillText(String(n), 64, 52)
  const t = texture(cv, false)
  numTex.set(key, t)
  return t
}

/* ---------- geometry ---------- */

const mirrorZ = (g: THREE.BufferGeometry) => { const m = g.clone(); m.scale(1, 1, -1); flipWinding(m); return m }
function flipWinding(g: THREE.BufferGeometry) {
  const geo = g
  if (geo.index) {
    const a = geo.index.array as Uint16Array | Uint32Array
    for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t }
  } else {
    const p = geo.getAttribute('position') as THREE.BufferAttribute
    const n = geo.getAttribute('normal') as THREE.BufferAttribute | undefined
    const c = geo.getAttribute('color') as THREE.BufferAttribute | undefined
    for (let i = 0; i < p.count; i += 3) {
      for (const at of [p, n, c]) {
        if (!at) continue
        for (let k = 0; k < at.itemSize; k++) {
          const a1 = at.array[(i + 1) * at.itemSize + k]
          ;(at.array as Float32Array)[(i + 1) * at.itemSize + k] = at.array[(i + 2) * at.itemSize + k]
          ;(at.array as Float32Array)[(i + 2) * at.itemSize + k] = a1
        }
      }
    }
  }
  geo.computeVertexNormals()
}

/** a thin wing element: an aerofoil-ish slab from x0 (leading edge) to x1, spanning z0..z1, tilted by `aoa` */
function wingEl(x0: number, x1: number, y: number, z0: number, z1: number, thick: number, aoa: number): THREE.BufferGeometry {
  const chord = x0 - x1
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.quadraticCurveTo(chord * 0.25, thick, chord * 0.55, thick * 0.7)
  shape.lineTo(chord, 0.004)
  shape.lineTo(chord, -0.004)
  shape.quadraticCurveTo(chord * 0.3, -thick * 0.25, 0, 0)
  const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: 6 })
  // shape x runs from the leading edge backwards
  g.scale(-1, 1, 1)
  flipWinding(g)
  g.rotateZ(aoa)
  g.translate(x0, y, z0)
  return g
}

function tube(points: [number, number, number][], r: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])))
  return new THREE.TubeGeometry(curve, 24, r, 6, false)
}

/** a strut between two points */
function rod(a: [number, number, number], b: [number, number, number], r: number): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a)
  const vb = new THREE.Vector3(...b)
  const len = va.distanceTo(vb)
  const g = new THREE.CylinderGeometry(r, r, len, 5, 1, true)
  g.translate(0, len / 2, 0)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize())
  g.applyQuaternion(q)
  g.translate(va.x, va.y, va.z)
  return g
}

const CARBON = '#17181c'
const CARBON2 = '#24262b'

let wheelGeo: { tread: THREE.BufferGeometry; treadR: THREE.BufferGeometry; disc: THREE.BufferGeometry; brake: THREE.BufferGeometry } | null = null
function wheelGeometries() {
  if (wheelGeo) return wheelGeo
  const make = (w: number) => {
    // rounded tread: lathe profile (radius, axial) around Y, then laid on its side (axle along Z)
    const pts: THREE.Vector2[] = []
    const R = WHEEL_R
    const sh = 0.045
    const N = 5
    for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI / 2; pts.push(new THREE.Vector2(R - sh + Math.sin(a) * sh, -w / 2 + sh - Math.cos(a) * sh)) }
    for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI / 2; pts.push(new THREE.Vector2(R - sh + Math.cos(a) * sh, w / 2 - sh + Math.sin(a) * sh)) }
    const g = new THREE.LatheGeometry(pts, 22)
    g.rotateX(Math.PI / 2)
    return g
  }
  const disc = new THREE.CircleGeometry(WHEEL_R - 0.012, 24)
  const brake = new THREE.CylinderGeometry(0.15, 0.15, 0.04, 16)
  brake.rotateX(Math.PI / 2)
  wheelGeo = { tread: make(0.305), treadR: make(0.405), disc, brake }
  return wheelGeo
}

export function buildCar(color: string, accent: string, num: number, compound: Compound, quality: 0 | 1 | 2): CarModel {
  const root = new THREE.Group()
  const parts: THREE.BufferGeometry[] = []
  const add = (g: THREE.BufferGeometry, c: string) => parts.push(paint(g, c))
  const both = (g: THREE.BufferGeometry, c: string) => { add(g, c); add(mirrorZ(g), c) }
  const seg = quality === 0 ? 12 : 18

  // survival cell + nose
  add(loft([
    { x: 3.02, y: 0.27, w: 0.05, h: 0.035, e: 2.2 },
    { x: 2.85, y: 0.29, w: 0.09, h: 0.06, e: 2.4 },
    { x: 2.4, y: 0.35, w: 0.15, h: 0.1, e: 2.6, flat: 0.7 },
    { x: 1.8, y: 0.43, w: 0.21, h: 0.15, e: 2.8, flat: 0.6 },
    { x: 1.2, y: 0.47, w: 0.27, h: 0.2, e: 3, flat: 0.6 },
    { x: 0.75, y: 0.5, w: 0.33, h: 0.21, e: 3.2, flat: 0.6 },
    { x: 0.0, y: 0.5, w: 0.38, h: 0.22, e: 3.2, flat: 0.6 },
    { x: -0.3, y: 0.5, w: 0.33, h: 0.2, e: 3, flat: 0.6 },
  ], seg), color)
  // sidepods: wide intakes, undercut, tapering to the coke-bottle rear
  add(loft([
    { x: 0.55, y: 0.38, w: 0.5, h: 0.11, e: 4, flat: 0.8 },
    { x: 0.45, y: 0.38, w: 0.74, h: 0.16, e: 4, flat: 0.6 },
    { x: -0.1, y: 0.4, w: 0.76, h: 0.18, e: 3.6, flat: 0.55 },
    { x: -0.7, y: 0.4, w: 0.6, h: 0.17, e: 3, flat: 0.6 },
    { x: -1.3, y: 0.37, w: 0.33, h: 0.13, e: 2.6, flat: 0.7 },
    { x: -1.75, y: 0.36, w: 0.2, h: 0.1, e: 2.4 },
    { x: -2.0, y: 0.38, w: 0.12, h: 0.07, e: 2.2 },
  ], seg), color)
  // sidepod intake mouths (dark)
  both(boxAt(0.5, 0.3, 0.42, 0.565, 0.47, 0.72), CARBON)
  // engine cover + airbox, rising behind the driver's head and sweeping down to the rear wing
  add(loft([
    { x: 0.05, y: 0.78, w: 0.13, h: 0.15, e: 2.4 },
    { x: -0.25, y: 0.76, w: 0.2, h: 0.2, e: 2.6 },
    { x: -0.8, y: 0.65, w: 0.22, h: 0.17, e: 2.8 },
    { x: -1.4, y: 0.55, w: 0.14, h: 0.12, e: 2.6 },
    { x: -1.9, y: 0.45, w: 0.06, h: 0.06, e: 2.2 },
  ], seg), color)
  // airbox opening + roll hoop + T-cam
  add(boxAt(0.04, 0.82, -0.08, 0.07, 0.95, 0.08), CARBON)
  add(boxAt(-0.2, 0.96, -0.05, 0.02, 1.0, 0.05), CARBON)
  // shark fin
  add(boxAt(-1.75, 0.56, -0.006, -0.55, 0.88, 0.006), color)
  // accent stripe along the sidepods and the nose
  both(boxAt(-1.0, 0.565, 0.18, 0.45, 0.58, 0.62), accent)
  add(boxAt(1.4, 0.645, -0.06, 2.4, 0.66, 0.06), accent)
  // floor with the edge wings, plank
  add(boxAt(-1.95, 0.05, -0.82, 1.45, 0.08, 0.82), CARBON)
  both(boxAt(-1.4, 0.08, 0.74, 0.5, 0.14, 0.84), CARBON2)
  // cockpit opening (dark) + headrest
  add(loft([
    { x: 0.85, y: 0.67, w: 0.12, h: 0.035, e: 2 },
    { x: 0.6, y: 0.7, w: 0.25, h: 0.04, e: 2.5 },
    { x: 0.15, y: 0.71, w: 0.26, h: 0.04, e: 3 },
    { x: 0.0, y: 0.71, w: 0.2, h: 0.03, e: 3 },
  ], 12), '#0a0a0c')
  // driver: helmet + visor
  const helmetG = new THREE.SphereGeometry(0.125, 14, 10)
  helmetG.scale(1.1, 1, 0.95)
  helmetG.translate(0.3, 0.8, 0)
  const helmetParts = [paint(helmetG, accent), paint(boxAt(0.4, 0.79, -0.09, 0.44, 0.835, 0.09), '#101820')]
  // halo: titanium hoop around the head and the centre pillar
  add(tube([[-0.02, 0.62, -0.3], [0.05, 0.83, -0.31], [0.35, 0.89, -0.29], [0.66, 0.89, -0.16], [0.76, 0.88, 0], [0.66, 0.89, 0.16], [0.35, 0.89, 0.29], [0.05, 0.83, 0.31], [-0.02, 0.62, 0.3]], 0.024), CARBON2)
  add(tube([[0.76, 0.88, 0], [0.86, 0.8, 0], [0.98, 0.64, 0]], 0.028), CARBON2)
  // mirrors
  both(boxAt(0.93, 0.66, 0.46, 1.0, 0.71, 0.58), CARBON)
  both(rod([0.95, 0.55, 0.3], [0.96, 0.67, 0.5], 0.012), CARBON)
  // front wing: four elements sweeping up at the ends, endplates, nose pylons
  for (let e = 0; e < 4; e++) {
    const x0 = 3.05 - e * 0.13
    const y = 0.07 + e * 0.035
    both(wingEl(x0, x0 - 0.2, y, 0.12, 0.92, 0.025, -0.08 - e * 0.12), e === 3 ? accent : CARBON)
  }
  add(wingEl(3.05, 2.8, 0.07, -0.12, 0.12, 0.025, -0.05), CARBON)
  both(boxAt(2.45, 0.04, 0.9, 3.1, 0.3, 0.92), CARBON)
  both(rod([2.75, 0.29, 0.04], [2.8, 0.1, 0.08], 0.012), CARBON)
  // rear wing: endplates, main plane, beam wing, swan-neck pylon (the DRS flap is separate)
  both(boxAt(-2.5, 0.32, 0.5, -1.95, 1.0, 0.52), CARBON)
  add(wingEl(-2.0, -2.32, 0.86, -0.5, 0.5, 0.04, -0.12), CARBON)
  add(wingEl(-2.0, -2.2, 0.44, -0.38, 0.38, 0.03, -0.1), CARBON)
  add(rod([-2.0, 0.45, 0], [-2.15, 0.86, 0], 0.02), CARBON)
  // diffuser
  add(boxAt(-2.15, 0.05, -0.55, -1.9, 0.28, 0.55), CARBON)
  // suspension (wishbones and push / pull rods)
  const sus = (wx: number, wz: number) => {
    const s = Math.sign(wz)
    parts.push(paint(rod([wx + 0.15, 0.42, 0.25 * s], [wx, 0.42, wz - 0.12 * s], 0.014), CARBON))
    parts.push(paint(rod([wx - 0.2, 0.43, 0.25 * s], [wx, 0.42, wz - 0.12 * s], 0.014), CARBON))
    parts.push(paint(rod([wx + 0.15, 0.25, 0.22 * s], [wx, 0.26, wz - 0.12 * s], 0.014), CARBON))
    parts.push(paint(rod([wx - 0.2, 0.25, 0.22 * s], [wx, 0.26, wz - 0.12 * s], 0.014), CARBON))
    parts.push(paint(rod([wx - 0.05, 0.27, wz - 0.12 * s], [wx - 0.3, 0.55, 0.2 * s], 0.012), CARBON))
  }
  sus(FRONT_X, TRACK_F); sus(FRONT_X, -TRACK_F); sus(REAR_X, TRACK_R); sus(REAR_X, -TRACK_R)

  const bodyMat = quality === 0
    ? new THREE.MeshLambertMaterial({ vertexColors: true })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.25 })
  const body = new THREE.Mesh(merge(parts), bodyMat)
  body.castShadow = true
  root.add(body)
  // the driver's helmet is separate so the cockpit camera (inside it) can hide it
  const helmet = new THREE.Mesh(merge(helmetParts), bodyMat)
  helmet.castShadow = true
  root.add(helmet)

  // car number on the engine cover sides
  const numMat = new THREE.MeshBasicMaterial({ map: numberTexture(num, '#ffffff'), transparent: true, depthWrite: false })
  for (const s of [-1, 1]) {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.27), numMat)
    q.position.set(-0.75, 0.68, s * 0.226)
    q.rotation.y = s > 0 ? 0 : Math.PI
    q.rotation.z = s > 0 ? -0.06 : 0.06
    root.add(q)
  }

  // DRS flap: hinged at its trailing edge, the leading edge lifts to open the slot
  const flapPivot = new THREE.Group()
  flapPivot.position.set(-2.42, 0.99, 0)
  const flapGeo = wingEl(0.22, 0, 0, -0.5, 0.5, 0.03, 0)
  flapGeo.rotateZ(-0.45)
  const flap = new THREE.Mesh(flapGeo, new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4 }))
  flap.castShadow = true
  flapPivot.add(flap)
  root.add(flapPivot)

  // rain light
  const rain = new THREE.MeshBasicMaterial({ color: '#330404' })
  const rl = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.12), rain)
  rl.position.set(-2.17, 0.36, 0)
  root.add(rl)

  // wheels
  const W = wheelGeometries()
  const treadMat = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.92, metalness: 0 })
  const side = new THREE.MeshStandardMaterial({ map: sidewall(compound), roughness: 0.8, alphaTest: 0.5, side: THREE.DoubleSide })
  const brakes = new THREE.MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.6, emissive: new THREE.Color('#ff4a10'), emissiveIntensity: 0 })
  const pivots: THREE.Object3D[] = []
  const spins: THREE.Object3D[] = []
  const wheels: [number, number, boolean][] = [[FRONT_X, -TRACK_F, true], [FRONT_X, TRACK_F, true], [REAR_X, -TRACK_R, false], [REAR_X, TRACK_R, false]]
  for (const [wx, wz, front] of wheels) {
    const pivot = new THREE.Group()
    pivot.position.set(wx, WHEEL_R, wz)
    const spin = new THREE.Group()
    const w = front ? 0.305 : 0.405
    const tread = new THREE.Mesh(front ? W.tread : W.treadR, treadMat)
    tread.castShadow = true
    spin.add(tread)
    for (const s of [-1, 1]) {
      const d = new THREE.Mesh(W.disc, side)
      d.position.z = (s * w) / 2 - s * 0.004
      if (s < 0) d.rotation.y = Math.PI
      spin.add(d)
    }
    pivot.add(spin)
    const brake = new THREE.Mesh(W.brake, brakes)
    brake.position.z = -Math.sign(wz) * 0.02
    pivot.add(brake)
    root.add(pivot)
    pivots.push(pivot)
    spins.push(spin)
  }

  return {
    root, pivots, spins, brakes, flap: flapPivot, helmet, rain, side, spin: 0,
    setCompound(c: Compound) { side.map = sidewall(c); side.needsUpdate = true },
  }
}

/** pose the moving parts: wheel spin (rad), steering (rad, + right), DRS (0..1), brake temp (°C), rain light */
export function poseCar(m: CarModel, spin: number, steer: number, drs: number, brakeT: number, rain: boolean) {
  for (let i = 0; i < 4; i++) m.spins[i].rotation.z = spin
  m.pivots[0].rotation.y = -steer
  m.pivots[1].rotation.y = -steer
  m.flap.rotation.z = drs * 0.42
  const glow = brakeT > 520 ? Math.min(2.4, (brakeT - 520) / 260) : 0
  m.brakes.emissiveIntensity = glow
  m.rain.color.set(rain ? '#ff2020' : '#330404')
}
