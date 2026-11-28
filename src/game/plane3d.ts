// Fly & Drive 3D: a high-wing four-seat light aircraft built from primitives. Local frame = the flight model's body
// axes: +X forward, +Y up, +Z right, origin at the centre of gravity (main wheels touch the ground 1.02 m below it).
// Control surfaces (ailerons, flaps, elevator, rudder) and the propeller are separate objects so they can move.

import * as THREE from 'three'
import { boxAt, loft, merge, paint } from './gfx'

export interface PlaneModel {
  root: THREE.Group
  ailL: THREE.Object3D
  ailR: THREE.Object3D
  flapL: THREE.Object3D
  flapR: THREE.Object3D
  elev: THREE.Object3D
  rudder: THREE.Object3D
  prop: THREE.Object3D
  blades: THREE.Object3D
  disc: THREE.Mesh
  cockpit: THREE.Group
  glass: THREE.Mesh
  propAngle: number
}

const WHITE = '#f2f3f5'
const TRIM = '#c8102e'
const DARK = '#2a2d33'
const GLASS = '#2c3e55'

/** a flat slab: chord from xLe to xTe, span z0..z1 at height y (with optional dihedral rise over the span) */
function slab(xLe: number, xTe: number, y: number, z0: number, z1: number, thick: number, rise = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(xLe - xTe, thick, z1 - z0, 1, 1, 1)
  g.translate((xLe + xTe) / 2, y, (z0 + z1) / 2)
  if (rise) {
    const p = g.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + (Math.abs(p.getZ(i)) / Math.max(Math.abs(z0), Math.abs(z1))) * rise)
    g.computeVertexNormals()
  }
  return g
}

function strut(a: [number, number, number], b: [number, number, number], r: number): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a)
  const vb = new THREE.Vector3(...b)
  const len = va.distanceTo(vb)
  const g = new THREE.CylinderGeometry(r, r, len, 6, 1, true)
  g.translate(0, len / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()))
  g.translate(va.x, va.y, va.z)
  return g
}

/** a control surface hinged at its leading edge: returns the pivot (rotate .rotation.z for ailerons / flaps / elevator) */
function surface(mat: THREE.Material, xHinge: number, chord: number, y: number, z0: number, z1: number, thick: number): THREE.Group {
  const pivot = new THREE.Group()
  pivot.position.set(xHinge, y, (z0 + z1) / 2)
  const g = slab(0, -chord, 0, -(z1 - z0) / 2, (z1 - z0) / 2, thick)
  const m = new THREE.Mesh(g, mat)
  m.castShadow = true
  pivot.add(m)
  return pivot
}

export function buildPlane(livery = TRIM, quality: 0 | 1 | 2 = 1): PlaneModel {
  const root = new THREE.Group()
  const parts: THREE.BufferGeometry[] = []
  const add = (g: THREE.BufferGeometry, c: string) => parts.push(paint(g, c))
  const seg = quality === 0 ? 12 : 18

  // fuselage: spinner, cowling, cabin, tail cone
  add(loft([
    { x: 2.15, y: 0.02, w: 0.36, h: 0.36, e: 2.4 },
    { x: 1.8, y: 0.06, w: 0.48, h: 0.5, e: 2.8, flat: 0.9 },
    { x: 1.1, y: 0.15, w: 0.55, h: 0.66, e: 3.2, flat: 0.85 },
    { x: 0.2, y: 0.2, w: 0.58, h: 0.74, e: 3.4, flat: 0.85 },
    { x: -0.9, y: 0.24, w: 0.52, h: 0.62, e: 3.2, flat: 0.85 },
    { x: -2.4, y: 0.36, w: 0.32, h: 0.38, e: 2.8 },
    { x: -4.4, y: 0.5, w: 0.16, h: 0.2, e: 2.4 },
    { x: -5.95, y: 0.55, w: 0.07, h: 0.11, e: 2.2 },
  ], seg), WHITE)
  // spinner
  const spin = new THREE.ConeGeometry(0.2, 0.42, 12)
  spin.rotateZ(-Math.PI / 2)
  spin.translate(2.35, 0.02, 0)
  add(spin, livery)
  // cheat line stripes along the fuselage sides
  for (const s of [-1, 1]) {
    const st = loft([
      { x: 1.9, y: 0.06, w: 0.5, h: 0.05, e: 6 },
      { x: 0.2, y: 0.06, w: 0.595, h: 0.05, e: 6 },
      { x: -2.4, y: 0.2, w: 0.33, h: 0.045, e: 6 },
      { x: -4.6, y: 0.4, w: 0.17, h: 0.035, e: 6 },
    ], 8)
    if (s > 0) add(st, livery)
  }
  // windows (dark glass) as slightly proud panels on the cabin: a separate mesh, hidden in the cockpit view
  const glassParts: THREE.BufferGeometry[] = []
  glassParts.push(paint(loft([
    { x: 1.05, y: 0.64, w: 0.4, h: 0.08, e: 4 },
    { x: 0.7, y: 0.78, w: 0.55, h: 0.1, e: 4 },
    { x: 0.55, y: 0.82, w: 0.56, h: 0.08, e: 4 },
  ], seg), GLASS))
  for (const s of [-1, 1]) {
    glassParts.push(paint(boxAt(-1.2, 0.42, s * 0.6 - 0.02, 0.6, 0.78, s * 0.6 + 0.02), GLASS))
    add(boxAt(-0.35, 0.4, s * 0.6 - 0.025, -0.25, 0.8, s * 0.6 + 0.025), WHITE)
  }
  // wing: one piece over the cabin with 1.5° dihedral; tips in the livery colour; fixed parts only (surfaces separate)
  const WING_Y = 0.95
  add(slab(0.55, -0.7, WING_Y, -2.9, 2.9, 0.16, 0.06), WHITE)
  for (const s of [-1, 1]) {
    const z0 = s < 0 ? -5.5 : 2.9
    const z1 = s < 0 ? -2.9 : 5.5
    add(slab(0.5, -0.62, WING_Y, z0, z1, 0.14, 0.14), WHITE)
    add(slab(0.5, -0.92, WING_Y + 0.14 * (s < 0 ? 1 : 1) + 0.0, s < 0 ? -5.55 : 5.4, s < 0 ? -5.4 : 5.55, 0.15), livery)
    // struts from the lower fuselage to the wing
    parts.push(paint(strut([0.15, -0.45, s * 0.55], [0.0, WING_Y - 0.06, s * 2.75], 0.04), WHITE))
  }
  // tail: horizontal stabiliser (fixed part), fin with livery
  add(slab(-4.95, -5.55, 0.58, -1.7, 1.7, 0.08), WHITE)
  const fin = new THREE.Shape()
  fin.moveTo(-4.4, 0.6)
  fin.lineTo(-5.55, 1.95)
  fin.lineTo(-6.0, 1.95)
  fin.lineTo(-5.98, 0.6)
  fin.closePath()
  const finG = new THREE.ExtrudeGeometry(fin, { depth: 0.08, bevelEnabled: false })
  finG.translate(0, 0, -0.04)
  add(finG, WHITE)
  add(boxAt(-5.9, 1.55, -0.045, -5.0, 1.75, 0.045), livery)
  // landing gear: spring-steel legs, wheel pants, nose strut
  for (const s of [-1, 1]) {
    parts.push(paint(strut([-0.3, -0.35, s * 0.5], [-0.38, -0.8, s * 1.22], 0.035), DARK))
    const pant = new THREE.SphereGeometry(0.22, 10, 8)
    pant.scale(2.2, 1.1, 0.75)
    pant.translate(-0.33, -0.8, s * 1.25)
    add(pant, livery)
  }
  parts.push(paint(strut([1.45, -0.3, 0], [1.45, -0.82, 0], 0.04), DARK))
  const npant = new THREE.SphereGeometry(0.19, 10, 8)
  npant.scale(1.8, 1.05, 0.7)
  npant.translate(1.48, -0.82, 0)
  add(npant, livery)
  // wheels (seen under the pants)
  for (const [x, z] of [[-0.38, -1.25], [-0.38, 1.25], [1.45, 0]]) {
    const w = new THREE.CylinderGeometry(0.2, 0.2, 0.14, 12)
    w.rotateX(Math.PI / 2)
    w.translate(x, -0.82, z)
    add(w, '#151515')
  }
  // exhaust + antenna + beacon
  add(boxAt(1.4, -0.42, 0.18, 1.6, -0.36, 0.24), DARK)
  add(boxAt(-1.6, 0.6, -0.01, -1.4, 0.95, 0.01), DARK)
  add(boxAt(-5.9, 1.95, -0.04, -5.75, 2.02, 0.04), '#d22')

  const mat = quality === 0
    ? new THREE.MeshLambertMaterial({ vertexColors: true })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15 })
  const body = new THREE.Mesh(merge(parts), mat)
  body.castShadow = true
  root.add(body)
  const glass = new THREE.Mesh(merge(glassParts), mat)
  root.add(glass)

  // moving surfaces
  const sMat = quality === 0 ? new THREE.MeshLambertMaterial({ color: WHITE }) : new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.45 })
  const ailL = surface(sMat, -0.62, 0.3, WING_Y + 0.12, -5.35, -3.0, 0.06)
  const ailR = surface(sMat, -0.62, 0.3, WING_Y + 0.12, 3.0, 5.35, 0.06)
  const flapL = surface(sMat, -0.62, 0.36, WING_Y + 0.06, -2.9, -0.62, 0.06)
  const flapR = surface(sMat, -0.62, 0.36, WING_Y + 0.06, 0.62, 2.9, 0.06)
  const elev = surface(sMat, -5.55, 0.48, 0.58, -1.7, 1.7, 0.05)
  root.add(ailL, ailR, flapL, flapR, elev)
  const rudder = new THREE.Group()
  rudder.position.set(-5.98, 0.6, 0)
  const rg = boxAt(-0.42, 0, -0.035, 0, 1.3, 0.035)
  const rm = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ color: livery }))
  rm.castShadow = true
  rudder.add(rm)
  root.add(rudder)

  // propeller: two blades, and a blurred disc that takes over at high rpm
  const prop = new THREE.Group()
  prop.position.set(2.45, 0.02, 0)
  const blades = new THREE.Group()
  const bladeMat = new THREE.MeshLambertMaterial({ color: '#1a1a1a' })
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(boxAt(-0.03, 0.08 * s, -0.06, 0.03, 0.95 * s, 0.06), bladeMat)
    b.rotation.x = 0.25 * s
    blades.add(b)
    const tip = new THREE.Mesh(boxAt(-0.031, 0.82 * s, -0.061, 0.031, 0.95 * s, 0.061), new THREE.MeshLambertMaterial({ color: '#ffd23f' }))
    blades.add(tip)
  }
  prop.add(blades)
  const discG = new THREE.CircleGeometry(0.95, 32)
  discG.rotateY(Math.PI / 2)
  const disc = new THREE.Mesh(discG, new THREE.MeshBasicMaterial({ color: '#202020', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }))
  prop.add(disc)
  root.add(prop)

  // cockpit interior: panel, glare shield, yoke, window frames (shown in every view; cheap)
  const cockpit = new THREE.Group()
  const cp: THREE.BufferGeometry[] = []
  cp.push(paint(boxAt(0.72, 0.0, -0.62, 0.86, 0.45, 0.62), '#3a3d44'))
  cp.push(paint(boxAt(0.6, 0.45, -0.62, 0.9, 0.49, 0.62), '#1c1d21'))
  // instrument faces (six round dials) on the pilot's side
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    const d = new THREE.CircleGeometry(0.055, 16)
    d.rotateY(-Math.PI / 2)
    d.translate(0.715, 0.37 - r * 0.13, -0.45 + c * 0.13)
    cp.push(paint(d, '#0c0c0e'))
    const ring = new THREE.RingGeometry(0.052, 0.06, 16)
    ring.rotateY(-Math.PI / 2)
    ring.translate(0.714, 0.37 - r * 0.13, -0.45 + c * 0.13)
    cp.push(paint(ring, '#9aa0a8'))
  }
  // yoke
  cp.push(paint(strut([0.72, 0.24, -0.3], [0.45, 0.24, -0.3], 0.018), '#111'))
  cp.push(paint(boxAt(0.43, 0.18, -0.44, 0.47, 0.3, -0.16), '#111'))
  // window frame pillars + door frame + overhead wing root
  for (const s of [-1, 1]) {
    cp.push(paint(strut([0.95, 0.52, s * 0.52], [0.5, 0.92, s * 0.58], 0.018), '#d9dadd'))
    cp.push(paint(strut([0.0, 0.42, s * 0.6], [0.0, 0.9, s * 0.6], 0.03), '#d9dadd'))
  }
  cp.push(paint(boxAt(-0.9, 0.93, -0.58, 0.35, 0.95, 0.58), '#cfd1d5'))
  const cMesh = new THREE.Mesh(merge(cp), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
  cockpit.add(cMesh)
  root.add(cockpit)

  return { root, ailL, ailR, flapL, flapR, elev, rudder, prop, blades, disc, cockpit, glass, propAngle: 0 }
}

/** pose the control surfaces (-1..1 inputs, flap 0..1) and spin the propeller */
export function posePlane(m: PlaneModel, elev: number, ail: number, rud: number, flap: number, rpm: number, dt: number) {
  m.ailR.rotation.z = -ail * 0.35
  m.ailL.rotation.z = ail * 0.35
  m.flapL.rotation.z = flap * 0.52
  m.flapR.rotation.z = flap * 0.52
  m.elev.rotation.z = -elev * 0.4
  m.rudder.rotation.y = rud * 0.4
  m.propAngle = (m.propAngle + (rpm / 60) * Math.PI * 2 * dt) % (Math.PI * 2)
  // above ~900 rpm the eye sees a disc, not blades (stroboscopic stepping avoided)
  const fast = rpm > 900
  m.blades.visible = !fast || rpm < 1300
  m.blades.rotation.x = fast ? m.propAngle * 0.07 : m.propAngle
  ;(m.disc.material as THREE.MeshBasicMaterial).opacity = fast ? Math.min(0.32, (rpm - 900) / 2000) : 0
}
