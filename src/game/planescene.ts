// Fly & Drive 3D: the island scene for the plane. Terrain (heightmap mesh with a painted 16 km texture and a
// close-up detail texture), sea, airfield (runway markings, taxiway, apron, lights, PAPI, windsock, hangars,
// tower, parked aircraft), forests and villages (instanced), volumetric-looking cumulus (sorted billboards you can
// fly into), the ring course, the aircraft and its cameras.

import * as THREE from 'three'
import { CELL, GRID, HALF, APRON, TAXI_Z, fbm, heightAt, type Island } from './island'
import type { Aircraft, Wind } from './aircraft'
import { buildPlane, posePlane, type PlaneModel } from './plane3d'
import { ghostify } from './ghost'
import {
  Billboards, blobTexture, boxAt, canvas2d, glowTexture, makeSky, makeStars, merge, noiseTexture, paint, puffTexture, rng,
  textTexture, texture, type Quality,
} from './gfx'

export const PLANE_CAMS = ['Chase', 'Cockpit', 'Tail cam', 'Tower'] as const

export interface PlaneWorldState {
  wind: Wind
  /** next ring index (race), -1 = none; rings passed */
  nextRing: number
  ringsOn: boolean
  time: number
}

export interface PlaneView {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  /** 0..1: how deep the camera is inside a cloud (for the HUD) */
  camCloud: number
  setQuality(q: Quality): void
  update(a: Aircraft, st: PlaneWorldState, dt: number, cam: number, calm: boolean): void
  /** show the ghost aircraft at x, y, z + quaternion x, y, z, w, or hide it with null */
  setGhost(p: number[] | null): void
  render(r: THREE.WebGLRenderer): void
  dispose(): void
}

/* ------------------------------------ terrain texture ------------------------------------ */

const terrainCache = new Map<number, HTMLCanvasElement>()

function terrainCanvas(isl: Island, T: number): HTMLCanvasElement {
  const hit = terrainCache.get(T)
  if (hit) return hit
  const [c, x] = canvas2d(T, T)
  const img = x.createImageData(T, T)
  const d = img.data
  const fieldCols = [[96, 138, 58], [124, 150, 66], [150, 132, 86], [176, 160, 92], [84, 120, 50], [138, 160, 84], [112, 96, 70]]
  const ca = Math.cos(0.42), sa = Math.sin(0.42)
  const px = (2 * HALF) / T
  for (let py = 0; py < T; py++) {
    const z = -HALF + (py + 0.5) * px
    for (let pxi = 0; pxi < T; pxi++) {
      const wx = -HALF + (pxi + 0.5) * px
      const h = heightAt(isl, wx, z)
      const hx = heightAt(isl, wx + px, z) - h
      const hz = heightAt(isl, wx, z + px) - h
      const slope = Math.hypot(hx, hz) / px
      const n = fbm(wx / 260, z / 260, 2, 3)
      let r: number, g: number, b: number
      if (h < -0.5) {
        const k = Math.min(1, -h / 35)
        r = 196 - 150 * k; g = 186 - 110 * k; b = 140 - 40 * k
      } else if (h < 2.2) {
        r = 218 + n * 20; g = 204 + n * 18; b = 156 + n * 14
      } else {
        const forest = fbm(wx / 900, z / 900, 4, 77)
        // grass base
        r = 86 + n * 26; g = 124 + n * 30; b = 56 + n * 12
        if (forest > 0.5) {
          const k = Math.min(1, (forest - 0.5) * 8)
          const sp = fbm(wx / 18, z / 18, 2, 9)
          r = r * (1 - k) + (38 + sp * 30) * k
          g = g * (1 - k) + (70 + sp * 34) * k
          b = b * (1 - k) + (34 + sp * 16) * k
        } else if (h < 170 && slope < 0.12) {
          // farmland patchwork: rotated fields with hedges between them
          const u = (wx * ca - z * sa) / 230
          const v = (wx * sa + z * ca) / 170
          const fu = Math.floor(u), fv = Math.floor(v)
          const id = Math.abs(Math.imul(fu * 73856093 ^ fv * 19349663, 2654435761)) % fieldCols.length
          const fc = fieldCols[id]
          const edge = Math.min(u - fu, 1 - (u - fu), v - fv, 1 - (v - fv))
          const k = 0.75 * (fbm(wx / 1400, z / 1400, 2, 13) > 0.35 ? 1 : 0)
          r = r * (1 - k) + fc[0] * k; g = g * (1 - k) + fc[1] * k; b = b * (1 - k) + fc[2] * k
          if (edge < 0.03 && k > 0) { r *= 0.6; g *= 0.72; b *= 0.6 }
          // furrows
          const fur = Math.sin(u * 90 + (id * 1.3)) * 0.04
          r *= 1 + fur; g *= 1 + fur; b *= 1 + fur
        }
        if (slope > 0.42 || h > 380) {
          const k = Math.min(1, Math.max((slope - 0.42) * 3, (h - 380) / 120))
          r = r * (1 - k) + (122 + n * 30) * k; g = g * (1 - k) + (114 + n * 26) * k; b = b * (1 - k) + (102 + n * 22) * k
        }
        if (h > 470) {
          const k = Math.min(1, (h - 470) / 60) * (slope < 0.8 ? 1 : 0.4)
          r = r * (1 - k) + 236 * k; g = g * (1 - k) + 240 * k; b = b * (1 - k) + 245 * k
        }
      }
      const o = (py * T + pxi) * 4
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255
    }
  }
  x.putImageData(img, 0, 0)
  // the airfield grass is mown short (lighter)
  const R = isl.runway
  const toPx = (v: number) => ((v + HALF) / (2 * HALF)) * T
  x.fillStyle = 'rgba(150,190,110,0.35)'
  x.fillRect(toPx(R.x0 - 150), toPx(R.z - 260), toPx(R.x1 + 150) - toPx(R.x0 - 150), toPx(R.z + 60) - toPx(R.z - 260))
  // a few roads: airfield to the village and round the coast
  x.strokeStyle = 'rgba(90,88,84,0.9)'
  x.lineWidth = Math.max(1, (7 / (2 * HALF)) * T)
  x.beginPath()
  x.moveTo(toPx(APRON[1]), toPx(APRON[2]))
  x.bezierCurveTo(toPx(-1400), toPx(-200), toPx(-900), toPx(700), toPx(-400), toPx(1000))
  x.lineTo(toPx(1800), toPx(1600))
  x.stroke()
  terrainCache.set(T, c)
  return c
}

/** the painted terrain (any size already built), for the mini-map */
export function terrainImage(): HTMLCanvasElement | null {
  for (const c of terrainCache.values()) return c
  return null
}

/* ------------------------------------ the view ------------------------------------ */

export function createPlaneView(isl: Island, q0: Quality, livery: string, rings: boolean, night = false): PlaneView {
  let q = q0
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 30000)
  const sunDir = new THREE.Vector3(-0.35, 0.72, -0.45).normalize()
  const sky = night ? makeSky(25000, '#030818', '#13204a', sunDir) : makeSky(25000, '#2b6cc4', '#cadff0', sunDir)
  scene.add(sky.mesh)
  if (night) {
    // no sun disc, a dark horizon and stars
    const u = (sky.mesh.material as THREE.ShaderMaterial).uniforms
    u.sunDir.value.set(0, -1, 0)
    u.ground.value.set('#0b1126')
    sky.mesh.add(makeStars(q0.detail === 0 ? 200 : 450))
  }
  const fogColor = new THREE.Color(night ? '#0f1a3c' : '#c9dcec')
  // what the fog turns into inside a cloud
  const white = new THREE.Color(night ? '#1c2748' : '#e8ecf0')
  const fogK = night ? 0.85 : 1
  const fog = new THREE.Fog(fogColor.getHex(), 400, 9000)
  scene.fog = fog
  const disposables: { dispose(): void }[] = []
  const tex = <T extends THREE.Texture>(t: T) => { disposables.push(t); return t }

  const hemi = night ? new THREE.HemisphereLight('#6f86c8', '#222c46', 0.75) : new THREE.HemisphereLight('#d3e4ff', '#5d6b48', 1.3)
  scene.add(hemi)
  const sun = night ? new THREE.DirectionalLight('#9db4ff', 0.6) : new THREE.DirectionalLight('#fff3df', 2.7)
  const sc = sun.shadow.camera as THREE.OrthographicCamera
  sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 300
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.04
  scene.add(sun, sun.target)

  /* ---------- terrain ---------- */
  const step = q.detail === 0 ? 2 : 1
  const seg = (GRID - 1) / step
  const tg = new THREE.PlaneGeometry(2 * HALF, 2 * HALF, seg, seg)
  tg.rotateX(-Math.PI / 2)
  {
    const p = tg.getAttribute('position') as THREE.BufferAttribute
    for (let iy = 0; iy <= seg; iy++) for (let ix = 0; ix <= seg; ix++) {
      const k = iy * (seg + 1) + ix
      p.setY(k, isl.h[iy * step * GRID + ix * step])
    }
    tg.computeVertexNormals()
  }
  const T = q.detail === 2 ? 2048 : 1024
  const tTex = tex(texture(terrainCanvas(isl, T), false))
  tTex.anisotropy = 8
  const detail = tex(noiseTexture(256, [128, 128, 128], 70, 31, 30))
  const terrainMat = new THREE.MeshLambertMaterial({ map: tTex })
  terrainMat.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detail }
    sh.fragmentShader = 'uniform sampler2D detailMap;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        float dd = length(vViewPosition);
        vec3 det = texture2D(detailMap, vMapUv * 700.0).rgb * 0.6 + texture2D(detailMap, vMapUv * 97.0).rgb * 0.4;
        diffuseColor.rgb *= mix(vec3(1.0), det * 2.0, 0.5 * (1.0 - smoothstep(120.0, 2200.0, dd)));
      }`)
  }
  const terrain = new THREE.Mesh(tg, terrainMat)
  terrain.receiveShadow = true
  scene.add(terrain)
  void CELL

  // sea (follows the camera so it looks endless; slightly see-through over the shallows)
  const seaNormal = (() => {
    const S = 128
    const [cv, x] = canvas2d(S, S)
    const img = x.createImageData(S, S)
    const rand = rng(91)
    const hgt = new Float32Array(S * S)
    for (let i = 0; i < S * S; i++) hgt[i] = rand()
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < S * S; i++) hgt[i] = (hgt[i] + hgt[(i + 1) % (S * S)] + hgt[(i + S) % (S * S)]) / 3
    for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
      const i = y * S + xx
      const dx = hgt[y * S + ((xx + 1) % S)] - hgt[i]
      const dy = hgt[((y + 1) % S) * S + xx] - hgt[i]
      img.data[i * 4] = 128 + dx * 600; img.data[i * 4 + 1] = 128 + dy * 600; img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 255
    }
    x.putImageData(img, 0, 0)
    const t = texture(cv, true, false)
    t.repeat.set(900, 900)
    return t
  })()
  tex(seaNormal)
  const seaMat = new THREE.MeshPhongMaterial({ color: '#1d5f86', specular: '#c9dbe8', shininess: 70, transparent: true, opacity: 0.86, normalMap: q.detail ? seaNormal : null, normalScale: new THREE.Vector2(0.35, 0.35), depthWrite: false })
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(64000, 64000), seaMat)
  sea.rotation.x = -Math.PI / 2
  sea.renderOrder = 1
  scene.add(sea)

  /* ---------- airfield ---------- */
  const R = isl.runway
  const asph = tex(noiseTexture(128, [72, 74, 78], 20, 61, 0))
  asph.repeat.set(R.len / 20, 2)
  const rw = new THREE.Mesh(new THREE.PlaneGeometry(R.len + 20, R.width + 6), new THREE.MeshLambertMaterial({ map: asph, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }))
  rw.rotation.x = -Math.PI / 2
  rw.position.set((R.x0 + R.x1) / 2, R.elev + 0.05, R.z)
  rw.receiveShadow = true
  scene.add(rw)
  // taxiway, connectors, apron
  const tw: THREE.BufferGeometry[] = []
  const P = isl.paved
  for (let i = 0; i < P.length; i += 4) {
    const g = new THREE.PlaneGeometry(P[i + 1] - P[i], P[i + 3] - P[i + 2])
    g.rotateX(-Math.PI / 2)
    g.translate((P[i] + P[i + 1]) / 2, R.elev + 0.04 + i * 0.0005, (P[i + 2] + P[i + 3]) / 2)
    tw.push(paint(g, i === 4 ? '#9a9ea4' : '#5d6066'))
  }
  const taxi = new THREE.Mesh(merge(tw), new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }))
  taxi.receiveShadow = true
  scene.add(taxi)
  // markings: edge lines, threshold piano keys, centreline, aiming points, touchdown zone, taxi lines
  {
    const W: THREE.BufferGeometry[] = []
    const Y: THREE.BufferGeometry[] = []
    const y = R.elev + 0.08
    const quad = (list: THREE.BufferGeometry[], x0: number, x1: number, z0: number, z1: number, yy = y) => {
      const g = new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0))
      g.rotateX(-Math.PI / 2)
      g.translate((x0 + x1) / 2, yy, (z0 + z1) / 2)
      list.push(paint(g, '#ffffff'))
    }
    const hw = R.width / 2
    quad(W, R.x0, R.x1, R.z - hw, R.z - hw + 0.9)
    quad(W, R.x0, R.x1, R.z + hw - 0.9, R.z + hw)
    for (const [tx, dir] of [[R.x0, 1], [R.x1, -1]] as const) {
      const at = (d: number) => tx + dir * d
      quad(W, at(1), at(2.8), R.z - hw + 1, R.z + hw - 1)
      for (const o of [2.2, 5.8, 9.4, 13.0]) for (const s of [-1, 1]) quad(W, at(6), at(36), R.z + s * o - 0.9, R.z + s * o + 0.9)
      for (const s of [-1, 1]) quad(W, at(300), at(345), R.z + s * 6.5 - 2.5, R.z + s * 6.5 + 2.5)
      for (const d of [150, 450, 600]) for (const s of [-1, 1]) for (const k of [0, 1]) quad(W, at(d), at(d + 22.5), R.z + s * (4 + k * 3) - 0.9, R.z + s * (4 + k * 3) + 0.9)
    }
    for (let d = 90; d < R.len - 90; d += 50) quad(W, R.x0 + d, R.x0 + d + 30, R.z - 0.45, R.z + 0.45)
    // taxiway centreline + hold lines (yellow)
    quad(Y, R.x0 + 80, R.x1 - 80, TAXI_Z - 0.15, TAXI_Z + 0.15, R.elev + 0.07)
    const mk = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })
    const marks = new THREE.Mesh(merge(W), mk)
    marks.receiveShadow = true
    scene.add(marks)
    const ym = new THREE.Mesh(merge(Y), new THREE.MeshLambertMaterial({ color: '#e8b923', polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }))
    scene.add(ym)
    // runway numbers 09 / 27
    for (const [tx, dir, label] of [[R.x0, 1, '09'], [R.x1, -1, '27']] as const) {
      const t = tex(textTexture(label, 128, 256, '#ffffff', null, 'bold', 0.62))
      const g = new THREE.PlaneGeometry(9, 18)
      g.rotateX(-Math.PI / 2)
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }))
      m.position.set(tx + dir * 52, y, R.z)
      // the top of the text points down the runway, away from the threshold
      m.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2
      scene.add(m)
    }
  }

  // hangars, terminal, tower, windsock, parked aircraft
  const ap = { x0: APRON[0], x1: APRON[1], z0: APRON[2], z1: APRON[3] }
  {
    const g: THREE.BufferGeometry[] = []
    const y0 = R.elev
    for (const hx of [ap.x0 + 40, ap.x0 + 100]) {
      g.push(paint(boxAt(hx - 22, y0, ap.z0 - 30, hx + 22, y0 + 7, ap.z0 - 2), '#a9b0b9'))
      const roof = new THREE.CylinderGeometry(22, 22, 28, 16, 1, false, -Math.PI / 2, Math.PI)
      roof.rotateX(Math.PI / 2)
      roof.scale(1, 0.32, 1)
      roof.translate(hx, y0 + 7, ap.z0 - 16)
      g.push(paint(roof, '#8a929c'))
      g.push(paint(boxAt(hx - 18, y0, ap.z0 - 2.1, hx + 18, y0 + 6.2, ap.z0 - 1.9), '#3b4048'))
    }
    g.push(paint(boxAt(ap.x1 - 90, y0, ap.z0 - 24, ap.x1 - 20, y0 + 8, ap.z0 - 4), '#d9dde2'))
    g.push(paint(boxAt(ap.x1 - 88, y0 + 3, ap.z0 - 4.2, ap.x1 - 22, y0 + 6.5, ap.z0 - 3.9), '#41607f'))
    const tower = new THREE.CylinderGeometry(2.4, 3, 18, 10)
    tower.translate(ap.x1 - 10, y0 + 9, ap.z0 - 14)
    g.push(paint(tower, '#e6e8eb'))
    const cab = new THREE.CylinderGeometry(4.2, 3.6, 3.4, 10)
    cab.translate(ap.x1 - 10, y0 + 19.7, ap.z0 - 14)
    g.push(paint(cab, '#2c4560'))
    const cap = new THREE.CylinderGeometry(4.6, 4.6, 0.6, 10)
    cap.translate(ap.x1 - 10, y0 + 21.7, ap.z0 - 14)
    g.push(paint(cap, '#d0d3d8'))
    const b = new THREE.Mesh(merge(g), new THREE.MeshLambertMaterial({ vertexColors: true }))
    b.castShadow = true
    b.receiveShadow = true
    scene.add(b)
  }
  const towerEye = new THREE.Vector3(ap.x1 - 10, R.elev + 20.5, ap.z0 - 9)
  for (const [px, pz, rot, col] of [[ap.x0 + 160, ap.z1 - 25, 0.3, '#1b3d8f'], [ap.x0 + 190, ap.z1 - 30, -0.2, '#0f6b3a']] as const) {
    const m = buildPlane(col, 0)
    m.root.position.set(px, R.elev + 1.0, pz)
    m.root.rotation.y = Math.PI / 2 + rot
    m.cockpit.visible = false
    m.disc.visible = false
    scene.add(m.root)
  }
  // windsock
  const sockPivot = new THREE.Group()
  {
    const sx = R.x0 + 330
    const sz = R.z - 48
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 7, 6), new THREE.MeshLambertMaterial({ color: '#d8d8d8' }))
    pole.position.set(sx, R.elev + 3.5, sz)
    scene.add(pole)
    sockPivot.position.set(sx, R.elev + 7, sz)
    const [cv, x] = canvas2d(64, 8)
    for (let i = 0; i < 5; i++) { x.fillStyle = i % 2 ? '#f4f4f4' : '#ff6a1a'; x.fillRect((i * 64) / 5, 0, 64 / 5, 8) }
    const st = tex(texture(cv, false))
    const cone = new THREE.CylinderGeometry(0.45, 0.2, 3.6, 12, 1, true)
    cone.rotateZ(-Math.PI / 2)
    cone.translate(1.8, 0, 0)
    // remap uv along the sock length
    const uv = cone.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - uv.getY(i), uv.getX(i))
    const sock = new THREE.Mesh(cone, new THREE.MeshLambertMaterial({ map: st, side: THREE.DoubleSide }))
    sockPivot.add(sock)
    scene.add(sockPivot)
  }

  /* ---------- runway lights, approach lights, PAPI (glowing billboards) ---------- */
  const lightList: { x: number; y: number; z: number; r: number; g: number; b: number; s: number; kind: number }[] = []
  const pushL = (x: number, z: number, col: [number, number, number], s: number, kind = 0, y = R.elev + 0.5) => lightList.push({ x, y, z, r: col[0], g: col[1], b: col[2], s, kind })
  const WL: [number, number, number] = [1, 0.95, 0.82]
  for (let d = 0; d <= R.len; d += 60) for (const s of [-1, 1]) pushL(R.x0 + d, R.z + s * (R.width / 2 + 1.5), WL, 0.6)
  for (let k = -3; k <= 3; k++) { pushL(R.x0 - 2, R.z + k * 4, [0.2, 1, 0.35], 0.7); pushL(R.x1 + 2, R.z + k * 4, [0.2, 1, 0.35], 0.7) }
  const approachPosts: THREE.BufferGeometry[] = []
  for (const [tx, dir] of [[R.x0, -1], [R.x1, 1]] as const) {
    for (let k = 1; k <= 10; k++) {
      const x = tx + dir * k * 60
      const gy = Math.max(R.elev, heightAt(isl, x, R.z)) + 1.6
      for (let j = -2; j <= 2; j++) pushL(x, R.z + j * 3.2, WL, 0.7, k, gy)
      approachPosts.push(paint(boxAt(x - 0.15, gy - 1.8, R.z - 7, x + 0.15, gy - 1.6, R.z + 7), '#55585e'))
      approachPosts.push(paint(boxAt(x - 0.12, gy - 4, R.z - 0.12, x + 0.12, gy - 1.6, R.z + 0.12), '#55585e'))
    }
  }
  scene.add(new THREE.Mesh(merge(approachPosts), new THREE.MeshLambertMaterial({ vertexColors: true })))
  const PAPI_SET = [3.5, 3.17, 2.83, 2.5]
  for (let k = 0; k < 4; k++) pushL(R.x0 + 300, R.z - R.width / 2 - 12 - k * 9, [1, 1, 1], 1.0, 100 + k, R.elev + 0.8)
  for (let k = 0; k < 4; k++) pushL(R.x1 - 300, R.z + R.width / 2 + 12 + k * 9, [1, 1, 1], 1.0, 200 + k, R.elev + 0.8)
  const lights = new Billboards(lightList.length, tex(glowTexture()), THREE.AdditiveBlending, false)
  lightList.forEach((l, i) => {
    lights.pos[i * 3] = l.x; lights.pos[i * 3 + 1] = l.y; lights.pos[i * 3 + 2] = l.z
    lights.col[i * 3] = l.r; lights.col[i * 3 + 1] = l.g; lights.col[i * 3 + 2] = l.b
    lights.size[i * 2] = l.s
    lights.alpha[i] = 1
  })
  lights.count = lightList.length
  lights.commit()
  lights.mesh.renderOrder = 3
  scene.add(lights.mesh)

  /* ---------- trees and houses (instanced) ---------- */
  const treeCount = isl.trees.length / 4
  const treeGeo = merge([
    paint(new THREE.CylinderGeometry(0.12, 0.2, 0.35, 5).translate(0, 0.17, 0), '#4f3b2a'),
    paint(new THREE.ConeGeometry(0.34, 0.7, 6).translate(0, 0.62, 0), '#2d5a2a'),
    paint(new THREE.ConeGeometry(0.25, 0.45, 6).translate(0, 0.9, 0), '#376a2f'),
  ])
  const trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), treeCount)
  {
    const m4 = new THREE.Matrix4()
    const qq = new THREE.Quaternion()
    const yA = new THREE.Vector3(0, 1, 0)
    const col = new THREE.Color()
    const rand = rng(5)
    // nearest-first is not needed; spread the order so a lower count still covers the island evenly
    for (let k = 0; k < treeCount; k++) {
      const t = isl.trees
      const hgt = t[k * 4 + 3]
      qq.setFromAxisAngle(yA, rand() * 6.28)
      m4.compose(new THREE.Vector3(t[k * 4], t[k * 4 + 1] - 0.3, t[k * 4 + 2]), qq, new THREE.Vector3(hgt * 0.8, hgt, hgt * 0.8))
      trees.setMatrixAt(k, m4)
      col.setHSL(0.22 + rand() * 0.1, 0.4, 0.7 + rand() * 0.35)
      trees.setColorAt(k, col)
    }
  }
  scene.add(trees)
  const houses = isl.houses
  const wallGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const roofGeo = (() => {
    const s = new THREE.Shape()
    s.moveTo(-0.55, 0); s.lineTo(0, 0.5); s.lineTo(0.55, 0); s.closePath()
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.04, bevelEnabled: false })
    g.translate(0, 0, -0.52)
    return g
  })()
  const walls = new THREE.InstancedMesh(wallGeo, new THREE.MeshLambertMaterial({ color: '#ffffff' }), houses.length)
  const roofs = new THREE.InstancedMesh(roofGeo, new THREE.MeshLambertMaterial({ color: '#ffffff' }), houses.length)
  {
    const m4 = new THREE.Matrix4()
    const qq = new THREE.Quaternion()
    const yA = new THREE.Vector3(0, 1, 0)
    const roofCols = ['#9c3b2c', '#5b4b44', '#3f4a5a', '#8a5a2b'].map((c) => new THREE.Color(c))
    const wallCols = ['#efe6d6', '#f4f1ea', '#e3d2b8', '#d9dde2'].map((c) => new THREE.Color(c))
    houses.forEach((o, k) => {
      qq.setFromAxisAngle(yA, o.rot)
      m4.compose(new THREE.Vector3(o.x, o.y - 0.5, o.z), qq, new THREE.Vector3(o.w, o.h + 0.5, o.d))
      walls.setMatrixAt(k, m4)
      walls.setColorAt(k, wallCols[k % 4])
      m4.compose(new THREE.Vector3(o.x, o.y + o.h, o.z), qq, new THREE.Vector3(o.w, o.w * 0.55, o.d))
      roofs.setMatrixAt(k, m4)
      roofs.setColorAt(k, roofCols[o.roof])
    })
  }
  walls.castShadow = true
  scene.add(walls, roofs)

  /* ---------- clouds ---------- */
  const clusters = isl.clouds
  const puffOf: number[] = []
  const puffLocal: number[] = []
  const puffSize: number[] = []
  const puffShade: number[] = []
  {
    const rand = rng(23)
    clusters.forEach((c, ci) => {
      const n = Math.round(16 + ((c.rx * c.rz) / 160000) * 26)
      for (let k = 0; k < n; k++) {
        const a = rand() * Math.PI * 2
        const rr = Math.sqrt(rand()) * 0.8
        const lx = Math.cos(a) * rr * c.rx
        const lz = Math.sin(a) * rr * c.rz
        const top = (1 - rr * rr) * c.ry
        const ly = -c.ry * 0.55 + rand() * (top + c.ry * 0.3)
        puffOf.push(ci)
        puffLocal.push(lx, ly, lz)
        puffSize.push((0.55 + rand() * 0.5) * Math.min(c.rx, c.rz) * 0.75)
        puffShade.push(Math.min(1, 0.74 + 0.3 * ((ly + c.ry * 0.55) / (c.ry * 1.4))))
      }
    })
  }
  const PN = puffOf.length
  const cloudBB = new Billboards(PN, tex(puffTexture()))
  if (night) cloudBB.setDim(0.16)
  cloudBB.mesh.renderOrder = 2
  scene.add(cloudBB.mesh)
  const order = new Int32Array(PN)
  for (let i = 0; i < PN; i++) order[i] = i
  const dist = new Float32Array(PN)
  let sortT = 0
  const writeClouds = (cx: number, cy: number, cz: number, sort: boolean) => {
    // keep a quality-dependent share (every n-th puff) and draw far to near
    const keep = q.detail === 0 ? 2 : 1
    let n = 0
    if (sort) {
      for (let i = 0; i < PN; i++) {
        const c = clusters[puffOf[i]]
        const dx = c.x + puffLocal[i * 3] - cx, dy = c.y + puffLocal[i * 3 + 1] - cy, dz = c.z + puffLocal[i * 3 + 2] - cz
        dist[i] = dx * dx + dy * dy + dz * dz
      }
      order.sort((a, b) => dist[b] - dist[a])
    }
    for (let k = 0; k < PN; k++) {
      const i = order[k]
      if (keep > 1 && i % keep) continue
      const c = clusters[puffOf[i]]
      cloudBB.pos[n * 3] = c.x + puffLocal[i * 3]
      cloudBB.pos[n * 3 + 1] = c.y + puffLocal[i * 3 + 1]
      cloudBB.pos[n * 3 + 2] = c.z + puffLocal[i * 3 + 2]
      cloudBB.size[n * 2] = puffSize[i] * (keep > 1 ? 1.25 : 1)
      cloudBB.size[n * 2 + 1] = i * 0.7
      const s = puffShade[i]
      cloudBB.col[n * 3] = s; cloudBB.col[n * 3 + 1] = s; cloudBB.col[n * 3 + 2] = Math.min(1, s * 1.04)
      cloudBB.alpha[n] = 0.9
      n++
    }
    cloudBB.count = n
    cloudBB.commit()
  }

  /* ---------- rings ---------- */
  const ringMeshes: THREE.Mesh[] = []
  const ringNext = new THREE.MeshLambertMaterial({ color: '#ffd23f', emissive: '#ff9a00', emissiveIntensity: 0.8 })
  const ringLater = new THREE.MeshLambertMaterial({ color: '#7fb2ff', emissive: '#1d4fa0', emissiveIntensity: 0.4, transparent: true, opacity: 0.55 })
  const ringDone = new THREE.MeshLambertMaterial({ color: '#43d66b', transparent: true, opacity: 0.25 })
  if (rings) {
    for (const r of isl.rings) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r.r, 1.3, 8, 48), ringLater)
      m.position.set(r.x, r.y, r.z)
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(r.nx, r.ny, r.nz))
      scene.add(m)
      ringMeshes.push(m)
    }
  }

  /* ---------- the aircraft ---------- */
  const plane: PlaneModel = buildPlane(livery, q.detail)
  scene.add(plane.root)
  // night: a warm cabin lamp over the panel and a landing light in the nose (skipped on low quality)
  const cabinLamp = new THREE.PointLight('#ffd9a0', 1.1, 6, 2)
  cabinLamp.position.set(0.1, 1.0, 0)
  const landingLight = new THREE.SpotLight('#fff2d6', 5200, 450, 0.2, 0.55, 2)
  landingLight.position.set(1.6, -0.1, 0)
  landingLight.target.position.set(60, -7, 0)
  if (night) {
    plane.root.add(cabinLamp, landingLight, landingLight.target)
    cabinLamp.visible = landingLight.visible = q.detail > 0
  }
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(9, 11).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex(blobTexture()), transparent: true, depthWrite: false, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }))
  scene.add(blob)

  const ghost = buildPlane('#7fe9ff', 0)
  ghost.cockpit.visible = false
  ghost.disc.visible = false
  ghostify(ghost.root)
  ghost.root.visible = false
  scene.add(ghost.root)
  function setGhost(p: number[] | null) {
    if (!p) { ghost.root.visible = false; return }
    ghost.root.visible = true
    ghost.root.position.set(p[0], p[1], p[2])
    ghost.root.quaternion.set(p[3], p[4], p[5], p[6]).normalize()
  }

  /* ---------- camera ---------- */
  const camPos = new THREE.Vector3()
  const camLook = new THREE.Vector3()
  let camInit = false
  let lastCam = -1
  let shakeT = 0
  const tmp = new THREE.Vector3()
  const fwd = new THREE.Vector3()
  const qCam = new THREE.Quaternion()
  const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2)
  const qPitchDown = new THREE.Quaternion()
  const xAxis = new THREE.Vector3(1, 0, 0)
  let camCloud = 0
  let flashT = 0

  function setQuality(nq: Quality) {
    q = nq
    const far = q.far * 2
    camera.far = far * 1.2
    camera.updateProjectionMatrix()
    fog.near = far * 0.08 * fogK
    fog.far = far * fogK
    cabinLamp.visible = landingLight.visible = night && q.detail > 0
    trees.count = Math.max(1, Math.round(treeCount * q.density))
    sun.castShadow = q.shadows
    writeClouds(camera.position.x, camera.position.y, camera.position.z, q.detail > 0)
  }
  setQuality(q)

  function update(a: Aircraft, st: PlaneWorldState, dt: number, cam: number, calm: boolean) {
    // aircraft pose
    plane.root.position.copy(a.pos)
    plane.root.quaternion.copy(a.q)
    posePlane(plane, a.elev, a.ail, a.rud, a.flapPos, a.crashT > 0 ? 0 : a.rpm, dt)
    plane.root.visible = true
    plane.cockpit.visible = cam === 1
    plane.glass.visible = cam !== 1
    const g = Math.max(0, heightAt(isl, a.pos.x, a.pos.z))
    const hAbove = a.pos.y - g
    blob.visible = hAbove < 160 && a.crashT <= 0
    blob.position.set(a.pos.x, g + 0.12, a.pos.z)
    blob.rotation.y = -a.heading + Math.PI / 2
    ;(blob.material as THREE.MeshBasicMaterial).opacity = (q.shadows ? 0.3 : 0.6) * Math.max(0, 1 - hAbove / 160)

    // windsock: points downwind, lifts with the wind speed (fully out at ~15 kt)
    const w = st.wind
    sockPivot.rotation.set(0, 0, 0)
    sockPivot.rotation.y = Math.atan2(-w.z, w.x)
    sockPivot.rotateZ(-(1 - Math.min(1, w.speed / 7.7)) * 1.2 + (calm ? 0 : Math.sin(st.time * 3.1) * 0.03 * Math.min(1, w.speed / 4)))

    // rings
    for (let i = 0; i < ringMeshes.length; i++) {
      ringMeshes[i].material = !st.ringsOn ? ringDone : i === st.nextRing ? ringNext : i < st.nextRing ? ringDone : ringLater
      if (i === st.nextRing && !calm) ringMeshes[i].rotateZ(dt * 0.6)
    }

    // ---- camera
    if (cam !== lastCam) { camInit = false; lastCam = cam }
    fwd.set(1, 0, 0).applyQuaternion(a.q)
    let fov = 62
    if (cam === 0) {
      // chase: behind along the heading and pitch (horizon stays level), smoothed
      const hl = Math.hypot(fwd.x, fwd.z) || 1
      const pitch = Math.max(-0.6, Math.min(0.6, Math.asin(Math.max(-1, Math.min(1, fwd.y)))))
      const bx = fwd.x / hl, bz = fwd.z / hl
      const dist = 15
      tmp.set(a.pos.x - bx * dist * Math.cos(pitch), a.pos.y - Math.sin(pitch) * dist + 3.4, a.pos.z - bz * dist * Math.cos(pitch))
      const gy = Math.max(0, heightAt(isl, tmp.x, tmp.z)) + 1.5
      if (tmp.y < gy) tmp.y = gy
      if (!camInit) camPos.copy(tmp)
      camPos.lerp(tmp, Math.min(1, dt * 5))
      camLook.copy(a.pos).addScaledVector(fwd, 8)
      camera.position.copy(camPos)
      camera.up.set(0, 1, 0)
      camera.lookAt(camLook)
      fov = 58 + Math.min(10, a.ias / 9)
    } else if (cam === 1 || cam === 2) {
      // cockpit (left seat) or tail camera, rigid with the airframe
      if (cam === 1) tmp.set(0.05, 0.68, -0.3)
      else tmp.set(-6.4, 2.6, 0)
      const lean = cam === 1 && !calm ? Math.max(-0.04, Math.min(0.06, (a.gload - 1) * -0.012)) : 0
      tmp.y += lean
      tmp.applyQuaternion(a.q).add(a.pos)
      camera.position.copy(tmp)
      qPitchDown.setFromAxisAngle(xAxis, cam === 1 ? -0.1 : -0.12)
      qCam.copy(a.q).multiply(qYaw).multiply(qPitchDown)
      camera.quaternion.copy(qCam)
      fov = cam === 1 ? 72 : 64
    } else {
      // tower: watches the aircraft with a zoom lens
      camera.position.copy(towerEye)
      camera.up.set(0, 1, 0)
      camera.lookAt(a.pos)
      const d = towerEye.distanceTo(a.pos)
      fov = Math.max(2.5, Math.min(60, ((2 * Math.atan(16 / d)) * 180) / Math.PI))
    }
    camInit = true
    // turbulence and rough ground shake the view (off in calm mode)
    if (!calm && cam !== 3) {
      shakeT += dt
      const amp = Math.min(0.06, Math.abs(a.turbY) * 0.01 + (a.onGround ? Math.min(0.02, Math.hypot(a.vel.x, a.vel.z) * 0.0006) * (a.surface ? 0.5 : 2) : 0) + (a.stall ? 0.02 : 0))
      camera.position.y += amp * Math.sin(shakeT * 37)
      camera.position.x += amp * 0.6 * Math.sin(shakeT * 29 + 1)
    }
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix() }

    // clouds: white-out when the camera is inside one
    let inside = 0
    const cp = camera.position
    for (const c of clusters) {
      const dx = (cp.x - c.x) / c.rx, dy = (cp.y - c.y) / c.ry, dz = (cp.z - c.z) / c.rz
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 < 1) inside = Math.max(inside, Math.min(1, (1 - d2) * 3.5))
    }
    camCloud += (inside - camCloud) * Math.min(1, dt * 4)
    const far = q.far * 2 * fogK
    fog.near = far * 0.08 * (1 - camCloud)
    fog.far = far + (30 - far) * Math.pow(camCloud, 0.6)
    fog.color.copy(fogColor).lerp(white, camCloud)

    sortT -= dt
    writeClouds(cp.x, cp.y, cp.z, q.detail > 0 && sortT <= 0)
    if (sortT <= 0) sortT = 0.35

    // lights: keep a minimum size on screen, hide beyond the fog; PAPI colours from the viewer's angle
    flashT += dt
    const strobe = Math.floor((flashT * 2 % 1) * 12)
    for (let i = 0; i < lightList.length; i++) {
      const l = lightList[i]
      const dx = l.x - cp.x, dy = l.y - cp.y, dz = l.z - cp.z
      const d = Math.hypot(dx, dy, dz)
      lights.size[i * 2] = Math.max(l.s, d * 0.0035) * (night ? 1.7 : 1)
      let al = d > fog.far ? 0 : 1 - camCloud
      if (l.kind >= 1 && l.kind <= 10) al *= l.kind === 11 - strobe ? 1 : 0.75
      if (l.kind >= 100) {
        const set = PAPI_SET[l.kind % 100]
        const horiz = Math.hypot(dx, dz)
        const ang = (Math.atan2(cp.y - l.y, horiz) * 180) / Math.PI
        // visible only from the approach side
        const approachSide = l.kind < 200 ? cp.x < l.x : cp.x > l.x
        const isWhite = ang > set
        lights.col[i * 3] = 1
        lights.col[i * 3 + 1] = isWhite ? 1 : 0.12
        lights.col[i * 3 + 2] = isWhite ? 1 : 0.1
        if (!approachSide) al = 0
        lights.size[i * 2] = Math.max(1, d * 0.005) * (night ? 1.5 : 1)
      }
      lights.alpha[i] = al
    }
    lights.commit()

    sea.position.set(Math.round(cp.x / 400) * 400, 0, Math.round(cp.z / 400) * 400)
    sun.target.position.copy(a.pos)
    sun.position.copy(a.pos).addScaledVector(sunDir, 150)
    sky.mesh.position.copy(cp)
  }

  function render(r: THREE.WebGLRenderer) {
    r.shadowMap.needsUpdate = true
    r.render(scene, camera)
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

  return { scene, camera, get camCloud() { return camCloud }, setQuality, update, setGhost, render, dispose }
}
