// Fly & Drive 3D: shared three.js plumbing. Renderer + quality presets (with an automatic FPS-based step-down),
// procedural canvas textures, a gradient sky dome, a billboard particle system (smoke, clouds), a loft helper for
// smooth bodies, and two-pass rendering for cockpit views (so the near plane can be tiny without z-fighting far away).

import * as THREE from 'three'
import { rng } from './rng'

export { rng }

/* ------------------------------------ quality ------------------------------------ */

export type QualityName = 'low' | 'medium' | 'high'
export type QualityPref = 'auto' | QualityName
export const QUALITY_NAMES: readonly QualityName[] = ['low', 'medium', 'high']

export interface Quality {
  name: QualityName
  /** render scale relative to CSS pixels (capped by the device pixel ratio for medium / high) */
  scale: number
  shadows: boolean
  shadowSize: number
  /** draw distance (m): camera far plane and the end of the fog */
  far: number
  /** max live particles (smoke, spray) */
  particles: number
  /** share of trees / houses / cloud puffs drawn */
  density: number
  /** extra details: fences, more cloud puffs, sorted transparency */
  detail: 0 | 1 | 2
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { name: 'low', scale: 0.7, shadows: false, shadowSize: 0, far: 1500, particles: 120, density: 0.35, detail: 0 },
  medium: { name: 'medium', scale: 1, shadows: true, shadowSize: 1024, far: 3200, particles: 380, density: 0.7, detail: 1 },
  high: { name: 'high', scale: 2, shadows: true, shadowSize: 2048, far: 7000, particles: 900, density: 1, detail: 2 },
}

/** A first guess before any frame is measured: GPU name, CPU cores, screen. */
export function guessQuality(gl: WebGLRenderingContext | WebGL2RenderingContext | null, touch: boolean): QualityName {
  let gpu = ''
  try {
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    if (gl && ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
  } catch { /* privacy settings can hide it */ }
  const g = gpu.toLowerCase()
  const cores = navigator.hardwareConcurrency || 4
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) return 'low'
  if (touch) return /apple|adreno \(tm\) [6-9]|mali-g7[1-9]|mali-g[6-9]\d\d/.test(g) && cores >= 6 ? 'medium' : 'low'
  if (cores <= 2 || mem <= 2) return 'low'
  if (/intel/.test(g)) return /iris|arc|xe/.test(g) && cores >= 8 ? 'medium' : 'low'
  if (/nvidia|geforce|rtx|gtx|radeon|amd|apple m\d/.test(g)) return cores >= 4 ? 'high' : 'medium'
  return cores >= 8 ? 'medium' : 'low'
}

/**
 * Watches the frame rate and steps the quality down when it stays below the target.
 * Call tick(now) every rendered frame; it returns the new quality name when a change is due.
 */
export class AutoQuality {
  enabled: boolean
  private t0 = 0
  private frames = 0
  private warm = 0
  private lowStrikes = 0
  fps = 60
  constructor(enabled: boolean) { this.enabled = enabled }
  reset(now: number) { this.t0 = now; this.frames = 0; this.warm = now + 1500 }
  tick(now: number, current: QualityName): QualityName | null {
    if (!this.t0) this.reset(now)
    if (now < this.warm) { this.t0 = now; this.frames = 0; return null }
    this.frames++
    const span = now - this.t0
    if (span < 3000) return null
    this.fps = (this.frames * 1000) / span
    this.t0 = now
    this.frames = 0
    if (!this.enabled) return null
    if (this.fps < 45) {
      this.lowStrikes++
      const i = QUALITY_NAMES.indexOf(current)
      if (i > 0 && (this.fps < 36 || this.lowStrikes >= 2)) {
        this.lowStrikes = 0
        this.warm = now + 1200
        return QUALITY_NAMES[i - 1]
      }
    } else this.lowStrikes = 0
    return null
  }
}

export function makeRenderer(canvas: HTMLCanvasElement, antialias: boolean, logDepth = false): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance', stencil: false, alpha: false, logarithmicDepthBuffer: logDepth })
  r.outputColorSpace = THREE.SRGBColorSpace
  r.toneMapping = THREE.ACESFilmicToneMapping
  r.toneMappingExposure = 1.05
  r.shadowMap.type = THREE.PCFSoftShadowMap
  r.shadowMap.autoUpdate = false
  return r
}

/** applies pixel ratio and shadow settings for a quality level */
export function applyQuality(r: THREE.WebGLRenderer, q: Quality, sun: THREE.DirectionalLight | null) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  r.setPixelRatio(q.name === 'low' ? q.scale * Math.min(1.25, dpr) : Math.min(dpr, q.scale))
  r.shadowMap.enabled = q.shadows
  if (sun) {
    sun.castShadow = q.shadows
    if (q.shadows && sun.shadow.mapSize.x !== q.shadowSize) {
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
  }
}

/* ------------------------------------ canvas textures ------------------------------------ */

export function canvas2d(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const x = c.getContext('2d')
  if (!x) throw new Error('2D canvas unavailable')
  return [c, x]
}

export function texture(c: HTMLCanvasElement, repeat = true, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c)
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping }
  t.anisotropy = 8
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  return t
}

/** speckled noise texture around a base colour (asphalt, grass, gravel, sand) */
export function noiseTexture(size: number, base: [number, number, number], spread: number, seed: number, blotches = 0): THREE.CanvasTexture {
  const [c, x] = canvas2d(size, size)
  const img = x.createImageData(size, size)
  const rand = rng(seed)
  for (let i = 0; i < size * size; i++) {
    const n = (rand() - 0.5) * spread
    img.data[i * 4] = Math.max(0, Math.min(255, base[0] + n))
    img.data[i * 4 + 1] = Math.max(0, Math.min(255, base[1] + n))
    img.data[i * 4 + 2] = Math.max(0, Math.min(255, base[2] + n * 0.9))
    img.data[i * 4 + 3] = 255
  }
  x.putImageData(img, 0, 0)
  for (let b = 0; b < blotches; b++) {
    const r = size * (0.05 + rand() * 0.15)
    const cx = rand() * size
    const cy = rand() * size
    x.globalAlpha = 0.06 + rand() * 0.06
    x.fillStyle = rand() < 0.5 ? '#000' : '#fff'
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      x.beginPath(); x.arc(cx + dx * size, cy + dy * size, r, 0, Math.PI * 2); x.fill()
    }
  }
  x.globalAlpha = 1
  return texture(c)
}

/** soft round puff with a little noise: smoke and cloud particles */
export function puffTexture(): THREE.CanvasTexture {
  const S = 128
  const [c, x] = canvas2d(S, S)
  const rand = rng(5)
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2
    const d = rand() * S * 0.2
    const r = S * (0.16 + rand() * 0.16)
    const px = S / 2 + Math.cos(a) * d
    const py = S / 2 + Math.sin(a) * d
    const g = x.createRadialGradient(px, py, 0, px, py, r)
    g.addColorStop(0, 'rgba(255,255,255,0.32)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.fillRect(0, 0, S, S)
  }
  return texture(c, false, false)
}

/** a bright point with a soft halo: runway and approach lights */
export function glowTexture(): THREE.CanvasTexture {
  const S = 64
  const [c, x] = canvas2d(S, S)
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.18, 'rgba(255,255,255,0.9)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.25)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, S, S)
  return texture(c, false, false)
}

/** soft dark ellipse for the contact shadow under a vehicle */
export function blobTexture(): THREE.CanvasTexture {
  const S = 64
  const [c, x] = canvas2d(S, S)
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0, 'rgba(0,0,0,0.75)')
  g.addColorStop(0.55, 'rgba(0,0,0,0.5)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  x.fillStyle = g
  x.fillRect(0, 0, S, S)
  return texture(c, false, false)
}

/** a text label texture (signs, painted markings, numbers) */
export function textTexture(text: string, w: number, h: number, fg: string, bg: string | null, font = 'bold', scale = 0.72): THREE.CanvasTexture {
  const [c, x] = canvas2d(w, h)
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h) }
  x.fillStyle = fg
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.font = `${font.includes('italic') ? '' : 'italic '}${font} ${Math.round(h * scale)}px "Segoe UI", system-ui, sans-serif`
  x.fillText(text, w / 2, h / 2 + h * 0.04)
  return texture(c, false)
}

/* ------------------------------------ sky ------------------------------------ */

export interface Sky { mesh: THREE.Mesh; sunDir: THREE.Vector3; horizon: THREE.Color; top: THREE.Color }

export function makeSky(radius: number, top: string, horizon: string, sunDir: THREE.Vector3): Sky {
  const topC = new THREE.Color(top)
  const horC = new THREE.Color(horizon)
  const mat = new THREE.ShaderMaterial({
    uniforms: { top: { value: topC }, horizon: { value: horC }, sunDir: { value: sunDir.clone().normalize() }, ground: { value: new THREE.Color('#6f7f8a') } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h > 0.0 ? mix(horizon, top, pow(min(1.0, h * 1.6), 0.55)) : mix(horizon, ground, min(1.0, -h * 6.0));
        float s = max(0.0, dot(d, sunDir));
        col += vec3(1.0, 0.92, 0.75) * (pow(s, 900.0) * 6.0 + pow(s, 40.0) * 0.25 + pow(s, 6.0) * 0.08);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), mat)
  mesh.renderOrder = -100
  mesh.frustumCulled = false
  return { mesh, sunDir: sunDir.clone().normalize(), horizon: horC, top: topC }
}

/** Night sky: a few hundred stars on the upper half of the sky dome, drawn at the far plane like the sky itself. */
export function makeStars(count: number, seed = 5): THREE.Points {
  const rand = rng(seed)
  const pos = new Float32Array(count * 3)
  const size = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2
    const y = 0.04 + rand() * 0.96
    const r = Math.sqrt(1 - y * y)
    pos[i * 3] = Math.cos(a) * r * 1000
    pos[i * 3 + 1] = y * 1000
    pos[i * 3 + 2] = Math.sin(a) * r * 1000
    size[i] = 1.2 + rand() * rand() * 2.2
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  const m = new THREE.ShaderMaterial({
    vertexShader: `attribute float aSize; void main(){ gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; gl_PointSize = aSize; }`,
    fragmentShader: `void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.1, length(c)); gl_FragColor = vec4(0.85, 0.9, 1.0, a * 0.85); }`,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    fog: false,
  })
  const pts = new THREE.Points(g, m)
  pts.renderOrder = -99
  pts.frustumCulled = false
  return pts
}

/** The soft pool of light a headlight throws on the road: a flat additive quad, no real light needed. */
export function makeBeamTexture(): THREE.CanvasTexture {
  const W = 128
  const H = 64
  const [c, x] = canvas2d(W, H)
  const img = x.createImageData(W, H)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const t = i / (W - 1) // 0 at the car, 1 far ahead
    const v = Math.abs(j / (H - 1) - 0.5) * 2 // 0 centre .. 1 edge
    const half = 0.28 + 0.72 * t
    const edge = Math.max(0, 1 - v / half)
    const fall = Math.pow(1 - t, 1.5) * Math.min(1, t * 9 + 0.15)
    const a = Math.pow(edge, 1.3) * fall
    const k = (j * W + i) * 4
    img.data[k] = 255; img.data[k + 1] = 244; img.data[k + 2] = 214
    img.data[k + 3] = Math.round(255 * Math.min(1, a))
  }
  x.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/* ------------------------------------ billboards (smoke, spray, clouds) ------------------------------------ */

const BB_VERT = `
  #include <common>
  attribute vec3 iPos;
  attribute vec2 iSize;
  attribute float iAlpha;
  attribute vec3 iCol;
  varying vec2 vUv;
  varying float vA;
  varying vec3 vC;
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
    float c = cos(iSize.y), s = sin(iSize.y);
    vec2 p = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iSize.x;
    mvPosition.xy += p;
    gl_Position = projectionMatrix * mvPosition;
    vUv = uv;
    vA = iAlpha;
    vC = iCol;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }`
const BB_FRAG = `
  uniform sampler2D map;
  uniform float dim;
  varying vec2 vUv;
  varying float vA;
  varying vec3 vC;
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  void main() {
    #include <logdepthbuf_fragment>
    vec4 t = texture2D(map, vUv);
    gl_FragColor = vec4(vC * dim, t.a * vA);
    if (gl_FragColor.a < 0.004) discard;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`

/** Camera-facing quads drawn in one call. Slots are written directly; `count` live ones are drawn. */
export class Billboards {
  readonly mesh: THREE.Mesh
  readonly max: number
  readonly pos: Float32Array
  readonly size: Float32Array
  readonly alpha: Float32Array
  readonly col: Float32Array
  private geo: THREE.InstancedBufferGeometry
  private aPos: THREE.InstancedBufferAttribute
  private aSize: THREE.InstancedBufferAttribute
  private aAlpha: THREE.InstancedBufferAttribute
  private aCol: THREE.InstancedBufferAttribute

  constructor(max: number, map: THREE.Texture, blending: THREE.Blending = THREE.NormalBlending, fog = true) {
    this.max = max
    const base = new THREE.PlaneGeometry(1, 1)
    const geo = new THREE.InstancedBufferGeometry()
    geo.index = base.index
    geo.setAttribute('position', base.getAttribute('position'))
    geo.setAttribute('uv', base.getAttribute('uv'))
    this.pos = new Float32Array(max * 3)
    this.size = new Float32Array(max * 2)
    this.alpha = new Float32Array(max)
    this.col = new Float32Array(max * 3).fill(1)
    this.aPos = new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)
    this.aSize = new THREE.InstancedBufferAttribute(this.size, 2).setUsage(THREE.DynamicDrawUsage)
    this.aAlpha = new THREE.InstancedBufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage)
    this.aCol = new THREE.InstancedBufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('iPos', this.aPos)
    geo.setAttribute('iSize', this.aSize)
    geo.setAttribute('iAlpha', this.aAlpha)
    geo.setAttribute('iCol', this.aCol)
    geo.instanceCount = 0
    this.geo = geo
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: map }, dim: { value: 1 } }]),
      vertexShader: BB_VERT,
      fragmentShader: BB_FRAG,
      transparent: true,
      depthWrite: false,
      fog,
      blending,
    })
    mat.uniforms.map.value = map
    this.mesh = new THREE.Mesh(geo, mat)
    this.mesh.frustumCulled = false
  }

  /** brightness multiplier (1 = as written; below 1 at night) */
  setDim(v: number) { (this.mesh.material as THREE.ShaderMaterial).uniforms.dim.value = v }

  set count(n: number) { this.geo.instanceCount = Math.max(0, Math.min(this.max, n)) }
  get count() { return this.geo.instanceCount }

  /** upload after writing the arrays */
  commit() {
    this.aPos.needsUpdate = true
    this.aSize.needsUpdate = true
    this.aAlpha.needsUpdate = true
    this.aCol.needsUpdate = true
  }
}

/** A pool of short-lived particles (smoke, spray, dust) on top of Billboards. */
export class Particles {
  readonly bb: Billboards
  private vel: Float32Array
  private life: Float32Array
  private age: Float32Array
  private grow: Float32Array
  private a0: Float32Array
  private n = 0
  limit: number
  constructor(max: number, map: THREE.Texture) {
    this.bb = new Billboards(max, map)
    this.vel = new Float32Array(max * 3)
    this.life = new Float32Array(max)
    this.age = new Float32Array(max)
    this.grow = new Float32Array(max)
    this.a0 = new Float32Array(max)
    this.limit = max
  }
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, life: number, alpha: number, shade: number) {
    if (this.n >= Math.min(this.limit, this.bb.max)) return
    const i = this.n++
    const b = this.bb
    b.pos[i * 3] = x; b.pos[i * 3 + 1] = y; b.pos[i * 3 + 2] = z
    b.size[i * 2] = size; b.size[i * 2 + 1] = Math.random() * 6.28
    b.col[i * 3] = shade; b.col[i * 3 + 1] = shade; b.col[i * 3 + 2] = shade
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz
    this.life[i] = life
    this.age[i] = 0
    this.grow[i] = grow
    this.a0[i] = alpha
    b.alpha[i] = 0
  }
  update(dt: number, wx = 0, wz = 0) {
    const b = this.bb
    let i = 0
    while (i < this.n) {
      this.age[i] += dt
      if (this.age[i] >= this.life[i]) {
        // swap-remove with the last live particle
        const j = --this.n
        if (i !== j) {
          for (let k = 0; k < 3; k++) {
            b.pos[i * 3 + k] = b.pos[j * 3 + k]
            b.col[i * 3 + k] = b.col[j * 3 + k]
            this.vel[i * 3 + k] = this.vel[j * 3 + k]
          }
          b.size[i * 2] = b.size[j * 2]; b.size[i * 2 + 1] = b.size[j * 2 + 1]
          this.life[i] = this.life[j]; this.age[i] = this.age[j]; this.grow[i] = this.grow[j]; this.a0[i] = this.a0[j]
        }
        continue
      }
      const drag = Math.exp(-1.6 * dt)
      this.vel[i * 3] = this.vel[i * 3] * drag + wx * (1 - drag)
      this.vel[i * 3 + 1] *= drag
      this.vel[i * 3 + 2] = this.vel[i * 3 + 2] * drag + wz * (1 - drag)
      b.pos[i * 3] += this.vel[i * 3] * dt
      b.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt
      b.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
      b.size[i * 2] += this.grow[i] * dt
      b.size[i * 2 + 1] += dt * 0.3
      const t = this.age[i] / this.life[i]
      b.alpha[i] = this.a0[i] * (t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88)
      i++
    }
    b.count = this.n
    b.commit()
  }
  clear() { this.n = 0; this.bb.count = 0 }
}

/* ------------------------------------ geometry helpers ------------------------------------ */

export interface Section {
  /** position along the body (m), centre height, half width, half height, superellipse exponent (2 round .. 6 boxy) */
  x: number
  y: number
  w: number
  h: number
  e?: number
  /** squash the lower half (flat floors): 1 = symmetric */
  flat?: number
}

/** A smooth body through cross-sections along +X, closed at both ends. */
export function loft(sections: Section[], seg = 18): THREE.BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  const rows = sections.length
  for (const s of sections) {
    const e = s.e ?? 2.5
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2
      const c = Math.cos(a)
      const sn = Math.sin(a)
      const z = Math.sign(c) * Math.pow(Math.abs(c), 2 / e) * s.w
      let y = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / e) * s.h
      if (y < 0) y *= s.flat ?? 1
      pos.push(s.x, s.y + y, z)
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let k = 0; k < seg; k++) {
      const a = r * seg + k
      const b = r * seg + ((k + 1) % seg)
      const c = (r + 1) * seg + k
      const d = (r + 1) * seg + ((k + 1) % seg)
      idx.push(a, c, b, b, c, d)
    }
  }
  // end caps (fans to the centre)
  const capA = pos.length / 3
  pos.push(sections[0].x, sections[0].y, 0)
  const capB = pos.length / 3
  pos.push(sections[rows - 1].x, sections[rows - 1].y, 0)
  for (let k = 0; k < seg; k++) {
    idx.push(capA, k, (k + 1) % seg)
    idx.push(capB, (rows - 1) * seg + ((k + 1) % seg), (rows - 1) * seg + k)
  }
  // the winding above faces outward when the sections run towards +x; flip it when they run the other way
  if (sections[rows - 1].x < sections[0].x) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** give a geometry a flat vertex colour (for merging differently coloured parts into one mesh) */
export function paint(g: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g
  const c = new THREE.Color(color)
  const n = geo.getAttribute('position').count
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv')
  if (!geo.getAttribute('normal')) geo.computeVertexNormals()
  return geo
}

/** box from min / max corners, optionally coloured */
export function boxAt(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0))
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  return g
}

/** merge non-indexed geometries that share the same attributes (position, normal, color) */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const list = parts.map((p) => (p.index ? p.toNonIndexed() : p))
  let total = 0
  for (const p of list) total += p.getAttribute('position').count
  const names = ['position', 'normal', 'color', 'uv'].filter((n) => list.every((p) => p.getAttribute(n)))
  const out = new THREE.BufferGeometry()
  for (const name of names) {
    const size = list[0].getAttribute(name).itemSize
    const arr = new Float32Array(total * size)
    let o = 0
    for (const p of list) {
      const a = p.getAttribute(name) as THREE.BufferAttribute
      arr.set(a.array as Float32Array, o)
      o += a.count * size
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size))
  }
  if (!out.getAttribute('normal')) out.computeVertexNormals()
  out.computeBoundingSphere()
  return out
}

/* ------------------------------------ rendering ------------------------------------ */

/**
 * Renders the world, then (when `near` is given) clears depth and renders layer-1 objects (the player's own
 * vehicle in cockpit views) with a tiny near plane.
 */
export function renderTwoPass(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, cockpit: boolean, nearFar: number, nearClose: number) {
  r.shadowMap.needsUpdate = true
  if (!cockpit) {
    cam.layers.enableAll()
    if (cam.near !== nearFar) { cam.near = nearFar; cam.updateProjectionMatrix() }
    r.render(scene, cam)
    return
  }
  r.autoClear = false
  r.clear()
  cam.layers.set(0)
  cam.near = Math.max(nearFar, 0.5)
  cam.updateProjectionMatrix()
  r.render(scene, cam)
  r.shadowMap.needsUpdate = false
  const bg = scene.background
  scene.background = null
  r.clearDepth()
  cam.layers.set(1)
  cam.near = nearClose
  cam.updateProjectionMatrix()
  r.render(scene, cam)
  scene.background = bg
  cam.layers.enableAll()
  r.autoClear = true
}

/** puts an object (and everything below it) on layer 1 only: drawn in the close pass of cockpit views */
export function closeLayer(o: THREE.Object3D, on: boolean) {
  o.traverse((c) => { if (on) c.layers.set(1); else c.layers.set(0) })
}

export function disposeScene(scene: THREE.Object3D) {
  scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.geometry) m.geometry.dispose()
    const mat = m.material as THREE.Material | THREE.Material[] | undefined
    if (!mat) return
    const list = Array.isArray(mat) ? mat : [mat]
    for (const x of list) {
      for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose()
      x.dispose()
    }
  })
}
