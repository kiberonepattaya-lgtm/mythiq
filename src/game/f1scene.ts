// Fly & Drive 3D: the F1 circuit and everything drawn in it. Built once from the circuit samples in f1.ts
// (1 world unit = 1/8 m; here everything is metres, the sim's 2D (x, y) becomes three.js (x, z), y is up).
//
// Flat ground layers (grass, gravel, asphalt, kerbs, paint) are drawn first, in order, without writing depth, so
// they can never z-fight; everything standing on them (walls, cars, grandstands, trees) is normal 3D.

import * as THREE from 'three'
import {
  COMPOUND, KERB, PIT_HALF, TRACK_HALF, U, pitOffsetAt, relS, type Circuit,
} from './f1'
import { getPlan } from './f1ai'
import type { F1Session, RaceCar } from './f1race'
import { WHEEL_R, buildCar, poseCar, type CarModel } from './car3d'
import { ghostify } from './ghost'
import {
  Particles, blobTexture, boxAt, canvas2d, closeLayer, makeBeamTexture, makeSky, makeStars, merge, noiseTexture, paint, puffTexture, renderTwoPass,
  rng, textTexture, texture, type Quality,
} from './gfx'

export const F1_CAMS = ['Chase', 'Far chase', 'Cockpit', 'T-cam'] as const

const M = 1 / U
const TH = TRACK_HALF * M // 7 m
const KW = KERB * M // 1.375 m

/* ------------------------------------ strip builder ------------------------------------ */

class Strip {
  pos: number[] = []
  uv: number[] = []
  idx: number[] = []
  private open = false
  /** add a row from A to B; consecutive rows are joined into quads unless cut() was called */
  row(ax: number, ay: number, az: number, bx: number, by: number, bz: number, v: number, ua = 0, ub = 1) {
    const base = this.pos.length / 3
    this.pos.push(ax, ay, az, bx, by, bz)
    this.uv.push(ua, v, ub, v)
    if (this.open) this.idx.push(base - 2, base - 1, base, base - 1, base + 1, base)
    this.open = true
  }
  cut() { this.open = false }
  build(flat: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.idx)
    if (flat) {
      const nrm = new Float32Array(this.pos.length)
      for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
    } else g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}

/* ------------------------------------ textures ------------------------------------ */

function asphaltTexture(lines: boolean): THREE.CanvasTexture {
  const W = 256
  const H = 256
  const [c, x] = canvas2d(W, H)
  const img = x.createImageData(W, H)
  const rand = rng(11)
  for (let i = 0; i < W * H; i++) {
    const n = 62 + (rand() - 0.5) * 34 + (rand() < 0.02 ? 30 : 0)
    img.data[i * 4] = n
    img.data[i * 4 + 1] = n + 1
    img.data[i * 4 + 2] = n + 4
    img.data[i * 4 + 3] = 255
  }
  x.putImageData(img, 0, 0)
  // rubber laid down in the middle of the track
  x.globalAlpha = 0.18
  x.fillStyle = '#000'
  x.fillRect(W * 0.3, 0, W * 0.4, H)
  x.globalAlpha = 1
  if (lines) {
    x.fillStyle = '#f2f2f2'
    x.fillRect(0, 0, W * 0.018, H)
    x.fillRect(W * 0.982, 0, W * 0.018, H)
  }
  return texture(c)
}

function kerbTexture(): THREE.CanvasTexture {
  const [c, x] = canvas2d(32, 64)
  x.fillStyle = '#d9262b'
  x.fillRect(0, 0, 32, 32)
  x.fillStyle = '#f4f4f4'
  x.fillRect(0, 32, 32, 32)
  x.fillStyle = 'rgba(0,0,0,0.12)'
  x.fillRect(0, 0, 3, 64)
  return texture(c)
}

const ADS = [['MYTHIQ', '#1d2a6b'], ['FLY & DRIVE', '#c8102e'], ['REALITY IS STRANGER', '#111'], ['MYTHIQ', '#00806f'], ['PIT LANE TOURS', '#1b3d8f']]
function wallTexture(): THREE.CanvasTexture {
  const W = 1024
  const H = 64
  const [c, x] = canvas2d(W, H)
  const pw = W / ADS.length
  ADS.forEach(([t, bg], i) => {
    x.fillStyle = bg
    x.fillRect(i * pw, 0, pw, H)
    x.fillStyle = '#fff'
    x.font = 'italic bold 30px "Segoe UI", system-ui, sans-serif'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillText(t, i * pw + pw / 2, H / 2 + 2)
    x.fillStyle = 'rgba(255,255,255,0.35)'
    x.fillRect(i * pw, 0, 2, H)
  })
  x.fillStyle = '#d8d8d8'
  x.fillRect(0, H - 6, W, 6)
  return texture(c)
}

function fenceTexture(): THREE.CanvasTexture {
  const [c, x] = canvas2d(64, 64)
  x.clearRect(0, 0, 64, 64)
  x.strokeStyle = 'rgba(70,74,80,0.95)'
  x.lineWidth = 2
  for (let i = -64; i < 128; i += 12) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 64, 64); x.stroke()
    x.beginPath(); x.moveTo(i + 64, 0); x.lineTo(i, 64); x.stroke()
  }
  x.fillStyle = '#4a4d52'
  x.fillRect(0, 0, 5, 64)
  x.fillRect(0, 0, 64, 4)
  return texture(c, true)
}

function crowdTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 64
  const [c, x] = canvas2d(W, H)
  x.fillStyle = '#3b3f48'
  x.fillRect(0, 0, W, H)
  const rand = rng(3)
  const cols = ['#e8c7a0', '#c98b5f', '#8a5a3c', '#f1d6b8']
  const shirts = ['#d33', '#36c', '#fc3', '#3a6', '#fff', '#f80', '#a3d', '#111', '#0bc']
  for (let i = 0; i < 260; i++) {
    const px = rand() * W
    const py = 10 + rand() * (H - 20)
    x.fillStyle = shirts[Math.floor(rand() * shirts.length)]
    x.fillRect(px - 3, py, 6, 9)
    x.fillStyle = cols[Math.floor(rand() * cols.length)]
    x.beginPath(); x.arc(px, py - 2, 3, 0, Math.PI * 2); x.fill()
  }
  return texture(c)
}

function facadeTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 128
  const [c, x] = canvas2d(W, H)
  x.fillStyle = '#d9dde3'
  x.fillRect(0, 0, W, H)
  // big garage door opening with the dim workshop inside
  x.fillStyle = '#23262c'
  x.fillRect(W * 0.12, H * 0.38, W * 0.76, H * 0.62)
  x.fillStyle = '#3a3f48'
  x.fillRect(W * 0.14, H * 0.42, W * 0.72, H * 0.1)
  // upper windows (hospitality)
  x.fillStyle = '#5b7da6'
  x.fillRect(W * 0.04, H * 0.06, W * 0.92, H * 0.2)
  x.fillStyle = 'rgba(255,255,255,0.25)'
  for (let i = 0; i < 6; i++) x.fillRect(W * (0.04 + i * 0.155), H * 0.06, 2, H * 0.2)
  x.fillStyle = '#9aa1ab'
  x.fillRect(0, 0, 3, H)
  return texture(c)
}

function checkerTexture(): THREE.CanvasTexture {
  const [c, x] = canvas2d(64, 8)
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) {
    x.fillStyle = (i + j) % 2 === 0 ? '#f4f4f4' : '#151515'
    x.fillRect(i * 4, j * 4, 4, 4)
  }
  const t = texture(c, false)
  t.magFilter = THREE.NearestFilter
  return t
}

/* ------------------------------------ circuit helpers ------------------------------------ */

function sample(C: Circuit, s: number) {
  return ((Math.round(s / C.step) % C.n) + C.n) % C.n
}

/** world (x, z) in metres at sample i with lateral offset d (m) */
const px = (C: Circuit, i: number, d: number) => C.px[i] * M - C.ty[i] * d
const pz = (C: Circuit, i: number, d: number) => C.py[i] * M + C.tx[i] * d

/** a ground ribbon between lateral offsets a(i) and b(i) over samples [i0, i1] (wrapping, inclusive) */
function ribbon(C: Circuit, i0: number, count: number, a: (i: number) => number, b: (i: number) => number, y: (i: number, side: 0 | 1) => number, vScale: number, keep: (i: number) => boolean = () => true): THREE.BufferGeometry {
  const st = new Strip()
  for (let k = 0; k <= count; k++) {
    const i = (i0 + k) % C.n
    if (!keep(i)) { st.cut(); continue }
    const da = a(i)
    const db = b(i)
    const v = ((i0 + k) * C.step * M) / vScale
    st.row(px(C, i, da), y(i, 0), pz(C, i, da), px(C, i, db), y(i, 1), pz(C, i, db), v)
  }
  return st.build(true)
}

function groundMat(map: THREE.Texture, order: number, color = '#ffffff'): THREE.MeshLambertMaterial {
  void order
  return new THREE.MeshLambertMaterial({ map, color, depthWrite: false })
}

function groundMesh(g: THREE.BufferGeometry, m: THREE.Material, order: number): THREE.Mesh {
  const mesh = new THREE.Mesh(g, m)
  mesh.renderOrder = order
  mesh.receiveShadow = true
  return mesh
}

/* ------------------------------------ the view ------------------------------------ */

interface CarView {
  model: CarModel
  blob: THREE.Mesh
  spin: number
  /** last skid-mark point per wheel (x, z) and whether it is valid */
  skid: Float32Array
  skidOn: Uint8Array
  compound: string
}

export interface F1View {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  setQuality(q: Quality): void
  update(s: F1Session, dt: number, cam: number, calm: boolean): void
  /** show the ghost car at a sim position (x, y, heading), or hide it with null */
  setGhost(p: number[] | null): void
  render(r: THREE.WebGLRenderer): void
  dispose(): void
}

export function createF1View(s: F1Session, q0: Quality, night = false): F1View {
  const C = s.circuit
  let q = q0
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, q.far)
  const sunDir = new THREE.Vector3(0.45, 0.82, 0.32).normalize()
  const sky = night ? makeSky(9000, '#030818', '#15204a', sunDir) : makeSky(9000, '#2f6fc9', '#d3e4f2', sunDir)
  scene.add(sky.mesh)
  if (night) {
    // no sun disc, a dark horizon and a scatter of stars
    const u = (sky.mesh.material as THREE.ShaderMaterial).uniforms
    u.sunDir.value.set(0, -1, 0)
    u.ground.value.set('#0b1126')
    sky.mesh.add(makeStars(q.detail === 0 ? 160 : 380))
  }
  // at night the view is shorter: the dark swallows the far end of the circuit
  const fogK = night ? 0.65 : 1
  scene.fog = new THREE.Fog(sky.horizon.getHex(), q.far * 0.3 * fogK, q.far * fogK)

  // lights (a dim bluish "moon" at night; the cars bring their own headlight pools)
  const hemi = night ? new THREE.HemisphereLight('#6f86c8', '#222c46', 0.7) : new THREE.HemisphereLight('#cfe2ff', '#56663f', 1.35)
  hemi.layers.enableAll()
  scene.add(hemi)
  const sun = night ? new THREE.DirectionalLight('#9db4ff', 0.55) : new THREE.DirectionalLight('#fff1dc', 2.6)
  sun.layers.enableAll()
  sun.shadow.camera.layers.enableAll()
  const sc = sun.shadow.camera as THREE.OrthographicCamera
  sc.left = -28; sc.right = 28; sc.top = 28; sc.bottom = -28; sc.near = 1; sc.far = 220
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(sun)
  scene.add(sun.target)

  const disposables: { dispose(): void }[] = []
  const tex = <T extends THREE.Texture>(t: T) => { disposables.push(t); return t }

  /* ---------- ground layers ---------- */
  const cxm = (C.minX + C.maxX) / 2 * M
  const czm = (C.minY + C.maxY) / 2 * M
  const spanX = (C.maxX - C.minX) * M + 1400
  const spanZ = (C.maxY - C.minY) * M + 1400
  const grassT = tex(noiseTexture(256, [74, 118, 52], 26, 4, 18))
  grassT.repeat.set(spanX / 9, spanZ / 9)
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(spanX, spanZ), groundMat(grassT, -20))
  grass.rotation.x = -Math.PI / 2
  grass.position.set(cxm, 0, czm)
  grass.renderOrder = -20
  grass.receiveShadow = true
  scene.add(grass)

  // mowing stripes near the track: a lighter band either side
  const n = C.n
  const lighter = groundMat(tex(noiseTexture(128, [86, 134, 60], 22, 8)), -19)
  scene.add(groundMesh(ribbon(C, 0, n, (i) => -C.wallL[i] * M, (i) => C.wallR[i] * M, () => 0, 6), lighter, -19))

  // gravel traps on the outside of the tight corners
  const gravelM = groundMat(tex(noiseTexture(128, [196, 178, 140], 40, 9)), -18)
  const tight = (i: number) => Math.abs(C.curv[i]) > 1 / (95 * U)
  {
    const keepL = (i: number) => { for (let d = -6; d <= 10; d++) if (tight((i + d + n) % n) && C.curv[(i + d + n) % n] > 0) return true; return false }
    const keepR = (i: number) => { for (let d = -6; d <= 10; d++) if (tight((i + d + n) % n) && C.curv[(i + d + n) % n] < 0) return true; return false }
    scene.add(groundMesh(ribbon(C, 0, n, (i) => -Math.min(26, C.wallL[i] * M - 2.5), () => -(TH + KW + 1.2), () => 0, 5, keepL), gravelM, -18))
    scene.add(groundMesh(ribbon(C, 0, n, () => TH + KW + 1.2, (i) => Math.min(26, C.wallR[i] * M - 2.5), () => 0, 5, keepR), gravelM, -18))
  }

  // asphalt run-off strip just outside the kerbs
  const runoffM = groundMat(tex(asphaltTexture(false)), -17, '#9aa0a8')
  scene.add(groundMesh(ribbon(C, 0, n, () => -(TH + KW + 1.2), () => -TH, () => 0, 14), runoffM, -17))
  scene.add(groundMesh(ribbon(C, 0, n, () => TH, () => TH + KW + 1.2, () => 0, 14), runoffM, -17))

  // the track
  const asphaltM = groundMat(tex(asphaltTexture(true)), -16)
  scene.add(groundMesh(ribbon(C, 0, n, () => -TH, () => TH, () => 0.02, 14), asphaltM, -16))

  // pit lane + apron in front of the garages
  const pitM = groundMat(tex(asphaltTexture(true)), -15, '#c3c7cf')
  const apronM = groundMat(tex(noiseTexture(128, [150, 152, 156], 14, 21)), -15)
  const pitRange: number[] = []
  for (let k = -n; k <= n; k++) {
    const rs = k * C.step
    if (rs >= C.pitIn0 - C.step && rs <= C.pitOut1 + C.step && Math.abs(rs) <= C.len / 2) pitRange.push(k)
  }
  {
    const st = new Strip()
    const ap = new Strip()
    for (const k of pitRange) {
      const i = ((k % n) + n) % n
      const rs = k * C.step
      const off = pitOffsetAt(C, Math.max(C.pitIn0, Math.min(C.pitOut1, rs))) * M
      const v = (rs * M) / 14
      st.row(px(C, i, off - PIT_HALF * M), 0.02, pz(C, i, off - PIT_HALF * M), px(C, i, off + PIT_HALF * M), 0.02, pz(C, i, off + PIT_HALF * M), v)
      if (rs > C.pitIn1 && rs < C.pitOut0) {
        const p = C.pitOff * M
        const a1 = Math.min(p * 1.52, p - PIT_HALF * M * Math.sign(-p))
        const a2 = Math.max(p * 1.52, p - PIT_HALF * M * Math.sign(-p))
        ap.row(px(C, i, a1), 0.02, pz(C, i, a1), px(C, i, a2), 0.02, pz(C, i, a2), v / 2)
      }
    }
    scene.add(groundMesh(st.build(true), pitM, -15))
    scene.add(groundMesh(ap.build(true), apronM, -15))
  }

  // kerbs: raised red and white strips on the corners
  const kerbM = new THREE.MeshLambertMaterial({ map: tex(kerbTexture()), depthWrite: false })
  for (const side of [-1, 1]) {
    const st = new Strip()
    for (let i = 0; i <= n; i++) {
      const j = i % n
      if (!C.kerb[j]) { st.cut(); continue }
      const v = (i * C.step * M) / 2
      const a = side * TH
      const b = side * (TH + KW)
      if (side > 0) st.row(px(C, j, a), 0.03, pz(C, j, a), px(C, j, b), 0.1, pz(C, j, b), v)
      else st.row(px(C, j, b), 0.1, pz(C, j, b), px(C, j, a), 0.03, pz(C, j, a), v, 1, 0)
    }
    const g = st.build(false)
    scene.add(groundMesh(g, kerbM, -14))
  }

  /* ---------- paint: start line, grid, DRS, pit markings ---------- */
  const paintM = (map: THREE.Texture | null, color = '#ffffff', transparent = false) => {
    const m = new THREE.MeshLambertMaterial({ color, map, depthWrite: false, transparent })
    return m
  }
  const decal = (s0: number, d: number, len: number, wid: number, mat: THREE.Material, rot = 0) => {
    const i = sample(C, s0)
    const g = new THREE.PlaneGeometry(len, wid)
    g.rotateX(-Math.PI / 2)
    const mesh = new THREE.Mesh(g, mat)
    mesh.position.set(px(C, i, d), 0.025, pz(C, i, d))
    mesh.rotation.y = -Math.atan2(C.ty[i], C.tx[i]) + rot
    mesh.renderOrder = -13
    mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }
  const white = paintM(null)
  decal(0, 0, TH * 2, 1.4, paintM(tex(checkerTexture())), Math.PI / 2)
  // grid slots: a short line across + two side lines per car
  for (let p = 0; p < s.cars.length; p++) {
    const gx = C.starts[p * 3] * M
    const gz = C.starts[p * 3 + 1] * M
    const h = C.starts[p * 3 + 2]
    const grp = new THREE.Group()
    grp.position.set(gx, 0.025, gz)
    grp.rotation.y = -h
    const mk = (x: number, z: number, w: number, d: number) => {
      const g = new THREE.PlaneGeometry(w, d)
      g.rotateX(-Math.PI / 2)
      const m = new THREE.Mesh(g, white)
      m.position.set(x, 0, z)
      m.renderOrder = -13
      grp.add(m)
    }
    mk(3.2, 0, 0.18, 2.3)
    mk(2.5, -1.15, 1.4, 0.15)
    mk(2.5, 1.15, 1.4, 0.15)
    scene.add(grp)
  }
  // DRS activation lines, painted letters and a board beside the track
  const drsText = paintM(tex(textTexture('DRS', 256, 96, '#ffffff', null, 'bold', 0.8)), '#ffffff', true)
  const drsBoard = new THREE.MeshLambertMaterial({ map: tex(textTexture('DRS', 128, 64, '#111', '#ffffff', 'bold', 0.7)) })
  for (let z = 0; z < C.drs.length; z += 2) {
    const sAct = C.drs[z]
    decal(sAct, 0, 0.25, TH * 2, white)
    decal(sAct + 14 * U, 0, 7, 2.6, drsText, -Math.PI / 2)
    const i = sample(C, sAct)
    const side = C.wallR[i] > C.wallL[i] ? 1 : -1
    const post = new THREE.Mesh(boxAt(-0.06, 0, -0.06, 0.06, 2.2, 0.06), new THREE.MeshLambertMaterial({ color: '#888' }))
    const bx = px(C, i, side * (TH + KW + 2.5))
    const bz = pz(C, i, side * (TH + KW + 2.5))
    post.position.set(bx, 0, bz)
    scene.add(post)
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), drsBoard)
    board.position.set(bx, 2.4, bz)
    board.rotation.y = -Math.atan2(C.ty[i], C.tx[i]) - Math.PI / 2
    scene.add(board)
  }
  // pit lane: limiter lines, "80", and the boxes of the cars in this session
  const yellow = paintM(null, '#ffd23f')
  decal(C.pitIn1 - 8 * U, C.pitOff * M, 0.3, PIT_HALF * M * 2, white)
  decal(C.pitOut0 + 8 * U, C.pitOff * M, 0.3, PIT_HALF * M * 2, white)
  decal(C.pitIn1 - 2 * U, C.pitOff * M, 5, 3, paintM(tex(textTexture('80', 128, 96, '#ffd23f', null)), '#ffffff', true), -Math.PI / 2)
  for (let p = 0; p < s.cars.length; p++) {
    const car = s.cars[p]
    const t = tex(textTexture(String(car.num), 128, 96, car.color, null, 'italic 800'))
    const box = decal(C.boxes[p], C.pitOff * M - 1.5, 6.5, 3.4, paintM(null, car.color, true))
    ;(box.material as THREE.MeshLambertMaterial).opacity = 0.45
    decal(C.boxes[p], C.pitOff * M - 1.5, 2.6, 2, paintM(t, '#ffffff', true), -Math.PI / 2)
  }
  void yellow

  /* ---------- 3D: barriers, catch fences, pit wall, garages, grandstand, gantry, trees ---------- */
  const wallM = new THREE.MeshLambertMaterial({ map: tex(wallTexture()) })
  const fenceM = new THREE.MeshLambertMaterial({ map: tex(fenceTexture()), alphaTest: 0.5, side: THREE.DoubleSide })
  const fences: THREE.Mesh[] = []
  const pitSide = Math.sign(C.pitOff)
  const isPitStretch = (i: number) => {
    const rs = relS(C, i * C.step)
    return rs > C.pitIn0 - 10 * U && rs < C.pitOut1 + 10 * U
  }
  for (const side of [-1, 1]) {
    const w = new Strip()
    const f = new Strip()
    for (let k = 0; k <= n; k++) {
      const i = k % n
      if (side === pitSide && isPitStretch(i)) { w.cut(); f.cut(); continue }
      const d = side * (side < 0 ? C.wallL[i] : C.wallR[i]) * M
      const x = px(C, i, d)
      const z = pz(C, i, d)
      // u runs backwards on the right-hand barrier so the adverts read the right way round from the track
      const v = (side * -1 * k * C.step * M) / 26
      // the face points at the track: order the row so the normal faces inward
      if (side > 0) w.row(x, 0, z, x, 1.05, z, v, 0, 1)
      else w.row(x, 1.05, z, x, 0, z, v, 1, 0)
      f.row(x, 1.05, z, x, 3.6, z, (k * C.step * M) / 2.4, 0, 1)
    }
    const wg = w.build(false)
    // u/v swapped: the texture runs along the wall
    const uv = wg.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) { const a = uv.getX(i); uv.setXY(i, uv.getY(i), a) }
    const wall = new THREE.Mesh(wg, wallM)
    wall.receiveShadow = true
    scene.add(wall)
    const fg = f.build(false)
    const fuv = fg.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < fuv.count; i++) { const a = fuv.getX(i); fuv.setXY(i, fuv.getY(i), a * 1.06) }
    const fence = new THREE.Mesh(fg, fenceM)
    fences.push(fence)
    scene.add(fence)
  }

  // pit wall with a low fence
  {
    const parts: THREE.BufferGeometry[] = []
    let prev: [number, number] | null = null
    for (const k of pitRange) {
      const rs = k * C.step
      if (rs < C.pitIn1 + 4 * U || rs > C.pitOut0 - 4 * U) { prev = null; continue }
      const i = ((k % n) + n) % n
      const x = px(C, i, C.pitWall * M)
      const z = pz(C, i, C.pitWall * M)
      if (prev) {
        const len = Math.hypot(x - prev[0], z - prev[1])
        const g = new THREE.BoxGeometry(len + 0.05, 1.1, 0.6)
        g.rotateY(-Math.atan2(z - prev[1], x - prev[0]))
        g.translate((x + prev[0]) / 2, 0.55, (z + prev[1]) / 2)
        parts.push(paint(g, '#c9ccd2'))
      }
      prev = [x, z]
    }
    const pw = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true }))
    pw.castShadow = true
    pw.receiveShadow = true
    scene.add(pw)
  }

  // garages: one bay per 16 m along the pit straight, facade facing the pit lane
  {
    const body: THREE.BufferGeometry[] = []
    const front = new Strip()
    const dFront = (C.pitOff * M) * 1.52
    const dBack = dFront + Math.sign(C.pitOff) * 18
    let first = true
    for (const k of pitRange) {
      const rs = k * C.step
      if (rs < C.pitIn1 || rs > C.pitOut0) continue
      const i = ((k % n) + n) % n
      const ax = px(C, i, dFront), az = pz(C, i, dFront)
      const v = (rs - C.boxes[0] + 8 * U) * M / 16
      if (pitSide < 0) front.row(ax, 9, az, ax, 0, az, v, 1, 0)
      else front.row(ax, 0, az, ax, 9, az, v, 0, 1)
      if (first || k % 4 === 0) {
        const bx = px(C, i, (dFront + dBack) / 2), bz = pz(C, i, (dFront + dBack) / 2)
        const g = new THREE.BoxGeometry(C.step * M * 4 + 0.3, 9, 17.8)
        g.rotateY(-Math.atan2(C.ty[i], C.tx[i]))
        g.translate(bx, 4.5, bz)
        body.push(paint(g, '#b9bec6'))
        // roof overhang
        const r = new THREE.BoxGeometry(C.step * M * 4 + 0.3, 0.4, 4)
        r.rotateY(-Math.atan2(C.ty[i], C.tx[i]))
        const ox = px(C, i, dFront + Math.sign(C.pitOff) * -1.5), oz = pz(C, i, dFront + Math.sign(C.pitOff) * -1.5)
        r.translate(ox, 9.2, oz)
        body.push(paint(r, '#7d848f'))
        first = false
      }
    }
    const fg = front.build(false)
    const uv = fg.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) { const a = uv.getX(i); uv.setXY(i, uv.getY(i), a) }
    const facade = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ map: tex(facadeTexture()), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
    scene.add(facade)
    const garages = new THREE.Mesh(merge(body), new THREE.MeshLambertMaterial({ vertexColors: true }))
    garages.receiveShadow = true
    scene.add(garages)
  }

  // main grandstand opposite the pits: stepped rows with a crowd, a roof on columns
  {
    const st = C.stand
    const L = st[2] * M
    const rows = 12
    const depth = 1.6
    const rise = 0.62
    const i0 = 0
    const outward = -pitSide
    const g: THREE.BufferGeometry[] = []
    const crowd: THREE.BufferGeometry[] = []
    for (let r = 0; r < rows; r++) {
      const z0 = r * depth
      const y0 = 1.5 + r * rise
      g.push(paint(boxAt(-L / 2, 0, z0, L / 2, y0, z0 + depth), '#8e96a3'))
      const top = new THREE.PlaneGeometry(L, depth * 0.9)
      top.rotateX(-Math.PI / 2)
      top.translate(0, y0 + 0.02, z0 + depth / 2)
      const uv = top.getAttribute('uv') as THREE.BufferAttribute
      for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * (L / 30))
      crowd.push(top)
    }
    const backZ = rows * depth
    const topY = 1.5 + rows * rise
    g.push(paint(boxAt(-L / 2, 0, backZ, L / 2, topY + 5, backZ + 0.6), '#6d7480'))
    g.push(paint(boxAt(-L / 2 - 1, topY + 4.6, -1, L / 2 + 1, topY + 5.2, backZ + 0.6), '#e9ecf0'))
    for (let c = 0; c <= 8; c++) g.push(paint(boxAt(-L / 2 + (c * L) / 8 - 0.2, 0, -0.6, -L / 2 + (c * L) / 8 + 0.2, topY + 4.6, -0.2), '#e9ecf0'))
    const grp = new THREE.Group()
    const stand = new THREE.Mesh(merge(g), new THREE.MeshLambertMaterial({ vertexColors: true }))
    stand.castShadow = true
    stand.receiveShadow = true
    grp.add(stand)
    const cm = new THREE.MeshLambertMaterial({ map: tex(crowdTexture()) })
    grp.add(new THREE.Mesh(mergePlanes(crowd), cm))
    // local Z points away from the track
    const tx = C.tx[i0], ty = C.ty[i0]
    const nx = -ty * outward, nz = tx * outward
    grp.position.set(st[0] * M - nx * 6, 0, st[1] * M - nz * 6)
    const m4 = new THREE.Matrix4().makeBasis(new THREE.Vector3(tx, 0, ty), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, nz))
    grp.quaternion.setFromRotationMatrix(m4)
    scene.add(grp)
  }

  // start gantry with five pairs of red lights
  const lampOn = new THREE.MeshBasicMaterial({ color: '#ff1a1a' })
  const lampOff = new THREE.MeshLambertMaterial({ color: '#2a0d0d' })
  const lamps: THREE.Mesh[] = []
  {
    const i = 0
    const grp = new THREE.Group()
    grp.position.set(px(C, i, 0), 0, pz(C, i, 0))
    grp.rotation.y = -Math.atan2(C.ty[i], C.tx[i])
    const parts: THREE.BufferGeometry[] = []
    const half = TH + 2.2
    parts.push(paint(boxAt(-0.3, 0, -half - 0.3, 0.3, 7.2, -half + 0.3), '#3a3e46'))
    parts.push(paint(boxAt(-0.3, 0, half - 0.3, 0.3, 7.2, half + 0.3), '#3a3e46'))
    parts.push(paint(boxAt(-0.35, 6.2, -half, 0.35, 7.0, half), '#3a3e46'))
    for (let k = 0; k < 5; k++) parts.push(paint(boxAt(-0.42, 4.7, -2.3 + k * 1.15 - 0.4, -0.3, 6.2, -2.3 + k * 1.15 + 0.4), '#111317'))
    const gm = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true }))
    gm.castShadow = true
    grp.add(gm)
    const lg = new THREE.CircleGeometry(0.17, 14)
    lg.rotateY(-Math.PI / 2)
    for (let k = 0; k < 5; k++) for (let r = 0; r < 2; r++) {
      const l = new THREE.Mesh(lg, lampOff)
      l.position.set(-0.43, 5.1 + r * 0.55, -2.3 + k * 1.15)
      grp.add(l)
      lamps.push(l)
    }
    scene.add(grp)
  }

  // braking boards (150 / 100 / 50 m) before the slow corners
  {
    const plan = getPlan(C)
    const texs = [150, 100, 50].map((d) => tex(textTexture(String(d), 128, 128, '#111', '#ffffff', 'bold', 0.5)))
    const boardMats = texs.map((t) => new THREE.MeshLambertMaterial({ map: t }))
    const post = new THREE.MeshLambertMaterial({ color: '#9aa0a8' })
    let lastAt = -1e9
    for (let i = 0; i < n; i++) {
      const a = plan.vmax[i]
      const b = plan.vmax[(i + n - 40) % n]
      // the start of a big braking zone: speed plan falls by more than 25 % over the next 40 samples
      const ahead = plan.vmax[(i + 30) % n]
      if (!(a > 70 && ahead < a * 0.72 && b >= a * 0.98)) continue
      if (i - lastAt < 80) continue
      lastAt = i
      const side = C.wallR[i] > C.wallL[i] ? 1 : -1
      for (let k = 0; k < 3; k++) {
        const j = (i + Math.round(((k * 50) * U) / C.step)) % n
        const d = side * (TH + KW + 3)
        const pm = new THREE.Mesh(boxAt(-0.05, 0, -0.05, 0.05, 1.2, 0.05), post)
        pm.position.set(px(C, j, d), 0, pz(C, j, d))
        scene.add(pm)
        const bm = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), boardMats[k])
        bm.position.set(px(C, j, d), 1.6, pz(C, j, d))
        bm.rotation.y = -Math.atan2(C.ty[j], C.tx[j]) - Math.PI / 2
        scene.add(bm)
      }
    }
  }

  // trees (instanced): trunk + two-tier crown in one geometry
  const treeMesh = (() => {
    const t = C.trees
    const count = t.length / 3
    const trunk = paint(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 6).translate(0, 1.2, 0), '#5a4330')
    const c1 = paint(new THREE.ConeGeometry(2.2, 4.2, 7).translate(0, 3.8, 0), '#2f5a2a')
    const c2 = paint(new THREE.ConeGeometry(1.6, 3.2, 7).translate(0, 5.6, 0), '#3b6c31')
    const geo = merge([trunk, c1, c2])
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), count)
    const rand = rng(77)
    const m4 = new THREE.Matrix4()
    const qq = new THREE.Quaternion()
    const sv = new THREE.Vector3()
    const col = new THREE.Color()
    for (let k = 0; k < count; k++) {
      const r = t[k * 3 + 2] * M
      const sc = r / 2.4
      qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6.28)
      sv.set(sc, sc * (0.85 + rand() * 0.4), sc)
      m4.compose(new THREE.Vector3(t[k * 3] * M, 0, t[k * 3 + 1] * M), qq, sv)
      mesh.setMatrixAt(k, m4)
      col.setHSL(0.25 + rand() * 0.08, 0.35, 0.75 + rand() * 0.25)
      mesh.setColorAt(k, col)
    }
    mesh.castShadow = false
    scene.add(mesh)
    return mesh
  })()

  // distant hills all round (fogged)
  {
    const R0 = 1100
    const R1 = 4200
    const seg = 96
    const rings = 10
    const geo = new THREE.BufferGeometry()
    const pos: number[] = []
    const col: number[] = []
    const idx: number[] = []
    const rand = rng(19)
    const ph = [rand() * 6, rand() * 6, rand() * 6]
    for (let r = 0; r <= rings; r++) {
      const t = r / rings
      const rad = R0 + (R1 - R0) * t
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2
        const h = t * t * (90 + 70 * Math.sin(a * 3 + ph[0]) + 45 * Math.sin(a * 7 + ph[1]) + 25 * Math.sin(a * 13 + ph[2])) - 2
        pos.push(cxm + Math.cos(a) * rad, Math.max(-2, h), czm + Math.sin(a) * rad)
        const g = 0.32 + 0.12 * t
        col.push(0.22 * (1 - t) + 0.3 * t, g, 0.18 + 0.2 * t)
      }
    }
    for (let r = 0; r < rings; r++) for (let k = 0; k < seg; k++) {
      const a = r * seg + k
      const b = r * seg + ((k + 1) % seg)
      idx.push(a, b, a + seg, b, b + seg, a + seg)
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })))
  }

  /* ---------- cars ---------- */
  const blobT = tex(blobTexture())
  const blobMat = new THREE.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false, opacity: 0.85 })
  const blobGeo = new THREE.PlaneGeometry(6.0, 2.5)
  blobGeo.rotateX(-Math.PI / 2)
  const cars: CarView[] = s.cars.map((c: RaceCar) => {
    const model = buildCar(c.color, c.accent, c.num, c.f1.compound, q.detail)
    scene.add(model.root)
    const blob = new THREE.Mesh(blobGeo, blobMat)
    blob.renderOrder = -12
    scene.add(blob)
    return { model, blob, spin: 0, skid: new Float32Array(8), skidOn: new Uint8Array(4), compound: c.f1.compound }
  })

  /* ---------- ghost car (best lap replay) ---------- */
  const ghost = buildCar('#7fe9ff', '#ffffff', 0, 'medium', 0)
  ghostify(ghost.root)
  ghost.root.visible = false
  scene.add(ghost.root)
  let ghostSpin = 0
  function setGhost(p: number[] | null) {
    if (!p) { ghost.root.visible = false; return }
    ghost.root.visible = true
    ghost.root.position.set(p[0] * M, 0, p[1] * M)
    ghost.root.rotation.set(0, 0, 0)
    ghost.root.rotateY(-p[2])
    ghostSpin -= 0.5
    poseCar(ghost, ghostSpin, 0, 0, 0, false)
  }

  /* ---------- skid marks + smoke ---------- */
  const SKID_MAX = 1400
  const skidGeo = new THREE.PlaneGeometry(1, 1)
  skidGeo.rotateX(-Math.PI / 2)
  const skidMat = new THREE.MeshBasicMaterial({ color: '#0b0b0b', transparent: true, opacity: 0.42, depthWrite: false })
  const skids = new THREE.InstancedMesh(skidGeo, skidMat, SKID_MAX)
  skids.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  skids.count = 0
  skids.renderOrder = -11
  skids.frustumCulled = false
  scene.add(skids)
  let skidN = 0
  let skidHead = 0
  const sm4 = new THREE.Matrix4()
  const sq = new THREE.Quaternion()
  const sv3 = new THREE.Vector3()
  const yAxis = new THREE.Vector3(0, 1, 0)
  const addSkid = (x0: number, z0: number, x1: number, z1: number, w: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0)
    if (len < 0.05) return
    sq.setFromAxisAngle(yAxis, -Math.atan2(z1 - z0, x1 - x0))
    sv3.set(len + 0.05, 1, w)
    sm4.compose(new THREE.Vector3((x0 + x1) / 2, 0.03, (z0 + z1) / 2), sq, sv3)
    skids.setMatrixAt(skidHead, sm4)
    skidHead = (skidHead + 1) % SKID_MAX
    if (skidN < SKID_MAX) skidN++
    skids.count = skidN
    skids.instanceMatrix.needsUpdate = true
  }

  const smoke = new Particles(900, tex(puffTexture()))
  smoke.limit = q.particles
  if (night) smoke.bb.setDim(0.3)
  // headlights: a soft additive pool of light on the road ahead of each car (rivals only when not on low quality)
  const beams: THREE.Mesh[] = []
  if (night) {
    const beamTex = tex(makeBeamTexture())
    const beamMat = new THREE.MeshBasicMaterial({ map: beamTex, color: '#fff0cc', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7, fog: false })
    const beamGeo = new THREE.PlaneGeometry(30, 15)
    beamGeo.rotateX(-Math.PI / 2)
    for (let i = 0; i < s.cars.length; i++) {
      const b = new THREE.Mesh(beamGeo, beamMat)
      b.renderOrder = -10
      b.frustumCulled = false
      scene.add(b)
      beams.push(b)
    }
  }
  scene.add(smoke.bb.mesh)

  /* ---------- camera state ---------- */
  let camYaw = s.cars[0].heading
  const camPos = new THREE.Vector3()
  const camLook = new THREE.Vector3()
  let camInit = false
  let fov = 60
  let lastCam = -1
  let shakeT = 0
  const lookTmp = new THREE.Vector3()
  const wheelLocal = [[2.0, -0.8], [2.0, 0.8], [-1.6, -0.78], [-1.6, 0.78]]

  function setQuality(nq: Quality) {
    q = nq
    camera.far = q.far * 1.05
    camera.updateProjectionMatrix()
    const fog = scene.fog as THREE.Fog
    fog.near = q.far * 0.3 * fogK
    fog.far = q.far * fogK
    for (const f of fences) f.visible = q.detail >= 1
    treeMesh.count = Math.max(1, Math.round((C.trees.length / 3) * Math.max(0.5, q.density)))
    smoke.limit = q.particles
    for (let i = 1; i < beams.length; i++) beams[i].visible = q.detail >= 1
    blobMat.opacity = q.shadows ? 0.55 : 0.85
    sun.castShadow = q.shadows
  }
  setQuality(q)

  function update(sess: F1Session, dt: number, camMode: number, calm: boolean) {
    const t = sess.clock
    // lights on the gantry
    for (let k = 0; k < 5; k++) {
      const on = sess.phase === 'countdown' && sess.lights > k
      lamps[k * 2].material = on ? lampOn : lampOff
      lamps[k * 2 + 1].material = on ? lampOn : lampOff
    }

    for (let i = 0; i < sess.cars.length; i++) {
      const c = sess.cars[i]
      const f = c.f1
      const v = cars[i]
      const x = c.x * M
      const z = c.y * M
      const root = v.model.root
      root.position.set(x, 0, z)
      // body: yaw plus a little roll / pitch from the load transfer
      root.rotation.set(0, 0, 0)
      root.rotateY(-c.heading)
      root.rotateX(Math.max(-0.02, Math.min(0.02, -f.ay * 0.0009)))
      root.rotateZ(Math.max(-0.015, Math.min(0.015, -f.ax * 0.0006)))
      if (f.surface === 1 && Math.abs(f.u) > 5 && !calm) root.position.y = 0.012 * Math.sin(t * 60 + i)
      if (v.compound !== f.compound) { v.model.setCompound(f.compound); v.compound = f.compound }
      v.spin -= (f.u / WHEEL_R) * dt
      if (v.spin < -1000) v.spin += Math.PI * 200
      const rain = f.limiter ? Math.sin(t * 12) > 0 : false
      poseCar(v.model, v.spin, f.delta, f.drs ? 1 : 0, f.brakeT, rain)
      v.blob.position.set(x, 0.02, z)
      v.blob.rotation.y = -c.heading
      if (night) {
        // the 30 m pool is centred 17 m ahead of the car's middle, so it starts under the nose and reaches about 32 m
        const b = beams[i]
        const hx = Math.cos(c.heading)
        const hz = Math.sin(c.heading)
        b.position.set(x + hx * 17, 0.05, z + hz * 17)
        b.rotation.y = -c.heading
      }

      // skid marks and smoke from sliding wheels
      const ch = Math.cos(c.heading)
      const sh = Math.sin(c.heading)
      for (let w = 0; w < 4; w++) {
        const lx = wheelLocal[w][0]
        const lz = wheelLocal[w][1]
        const wx = x + lx * ch - lz * sh
        const wz = z + lx * sh + lz * ch
        const sliding = f.slide[w] > 0.45 && Math.abs(f.u) > 2 && f.surface !== 2
        if (sliding) {
          if (v.skidOn[w]) {
            const ox = v.skid[w * 2], oz = v.skid[w * 2 + 1]
            if ((wx - ox) * (wx - ox) + (wz - oz) * (wz - oz) > 0.36) {
              addSkid(ox, oz, wx, wz, w < 2 ? 0.3 : 0.4)
              v.skid[w * 2] = wx; v.skid[w * 2 + 1] = wz
            }
          } else { v.skid[w * 2] = wx; v.skid[w * 2 + 1] = wz; v.skidOn[w] = 1 }
          if (!calm && Math.random() < f.slide[w] * 0.7) {
            smoke.spawn(wx, 0.3, wz, f.vx * 0.25 + (Math.random() - 0.5), 0.6 + Math.random() * 0.6, f.vy * 0.25 + (Math.random() - 0.5), 0.9, 2.2, 1.6 + Math.random(), 0.42 * f.slide[w], 0.88)
          }
        } else v.skidOn[w] = 0
        // dust off the grass / gravel
        if (!calm && f.surface === 2 && Math.abs(f.u) > 6 && w >= 2 && Math.random() < 0.5) {
          smoke.spawn(wx, 0.3, wz, f.vx * 0.2, 0.8, f.vy * 0.2, 1.1, 2.6, 1.4, 0.35, 0.62)
        }
      }
    }
    smoke.update(dt)

    // ---- camera
    const me = sess.cars[0]
    const f = me.f1
    const v0 = cars[0]
    const close = camMode === 2 || camMode === 3
    if (camMode !== lastCam) {
      closeLayer(v0.model.root, close)
      v0.model.helmet.visible = camMode !== 2
      lastCam = camMode
      camInit = false
    }
    const x = me.x * M
    const z = me.y * M
    const ch = Math.cos(me.heading)
    const sh = Math.sin(me.heading)
    const kmh = Math.abs(f.u) * 3.6
    let dyaw = me.heading - camYaw
    while (dyaw > Math.PI) dyaw -= Math.PI * 2
    while (dyaw < -Math.PI) dyaw += Math.PI * 2
    camYaw += dyaw * Math.min(1, dt * (close ? 30 : 5.5))
    const cy = Math.cos(camYaw)
    const sy = Math.sin(camYaw)
    let targetFov = 60
    if (camMode === 0 || camMode === 1) {
      const dist = camMode === 0 ? 6.4 : 10.5
      const hgt = camMode === 0 ? 1.85 : 3.2
      const want = lookTmp.set(x - cy * dist, hgt, z - sy * dist)
      if (!camInit) camPos.copy(want)
      camPos.lerp(want, Math.min(1, dt * 9))
      camLook.set(x + ch * 4, 0.75, z + sh * 4)
      targetFov = (camMode === 0 ? 56 : 52) + Math.min(20, kmh / 16)
    } else {
      // driver's eyes / camera pod, rigid with the car; the head leans a little with g-forces
      const lx = camMode === 2 ? 0.3 : -0.12
      const ly = camMode === 2 ? 0.84 : 1.13
      const lean = camMode === 2 ? Math.max(-0.05, Math.min(0.05, f.ay * 0.0022)) : 0
      camPos.set(x + lx * ch - lean * sh, ly - Math.abs(lean) * 0.2, z + lx * sh + lean * ch)
      camLook.set(x + ch * 30, ly - 0.55, z + sh * 30)
      targetFov = (camMode === 2 ? 70 : 64) + Math.min(14, kmh / 24)
    }
    camInit = true
    fov += (targetFov - fov) * Math.min(1, dt * 3)
    camera.position.copy(camPos)
    // shake: speed, kerbs, grass, bumps (off in calm mode)
    if (!calm) {
      shakeT += dt
      let amp = Math.max(0, (kmh - 160) / 180) * 0.012
      if (f.surface === 1) amp += 0.02
      if (f.surface === 2) amp += 0.03
      if (amp > 0) {
        camera.position.x += amp * (Math.sin(shakeT * 47) + 0.5 * Math.sin(shakeT * 83))
        camera.position.y += amp * (Math.sin(shakeT * 59 + 1) + 0.5 * Math.sin(shakeT * 97))
      }
    }
    camera.lookAt(camLook)
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix() }

    // sun shadow follows the player's car
    sun.target.position.set(x + ch * 6, 0, z + sh * 6)
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 120)
    sky.mesh.position.copy(camera.position)
  }

  function render(r: THREE.WebGLRenderer) {
    const close = lastCam === 2 || lastCam === 3
    renderTwoPass(r, scene, camera, close, 0.3, 0.04)
  }

  function dispose() {
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (mat) for (const x of Array.isArray(mat) ? mat : [mat]) x.dispose()
    })
    for (const d of disposables) d.dispose()
  }

  // pre-compile on the first frame is enough; keep the compound colours referenced for tree-shaking clarity
  void COMPOUND
  return { scene, camera, setQuality, update, setGhost, render, dispose }
}

/** merge planes that keep their uv (crowd rows) */
function mergePlanes(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts = list.map((g) => g.toNonIndexed())
  let total = 0
  for (const p of parts) total += p.getAttribute('position').count
  const pos = new Float32Array(total * 3)
  const nrm = new Float32Array(total * 3)
  const uv = new Float32Array(total * 2)
  let o = 0
  for (const p of parts) {
    const c = p.getAttribute('position').count
    pos.set(p.getAttribute('position').array as Float32Array, o * 3)
    nrm.set(p.getAttribute('normal').array as Float32Array, o * 3)
    uv.set(p.getAttribute('uv').array as Float32Array, o * 2)
    o += c
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}
