import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

// Draws the MYTHIQ logo (same look as LogoMark / public/favicon.svg) into PNGs with a tiny
// pure-JS rasteriser + PNG encoder. No dependencies. Run: `bun scripts/make-icons.ts`
// (scripts/finalize.ts also calls renderIcons() on every build).

type RGB = [number, number, number]
const BG_TOP: RGB = [0x1a, 0x15, 0x2b]
const BG_BOT: RGB = [0x0b, 0x0a, 0x12]
const ACCENT: RGB = [0x94, 0x61, 0xff]
const ACCENT2: RGB = [0xb5, 0x8a, 0xff]
const CYAN: RGB = [0x55, 0xdd, 0xf5]
const WHITE: RGB = [0xff, 0xff, 0xff]

// Logo geometry in a 64x64 space (matches LogoMark in src/components/Logo.tsx).
const PATH: [number, number][] = [[13, 47], [13, 19], [32, 38], [51, 19], [51, 47]]
const STROKE = 6.5
const DOT = { x: 32, y: 14, r: 4.2 }
const ORBIT = 8
const CORNER = 16

type Opts = { logoScale: number; fullBleed: boolean }

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** Signed distance to the 64x64 rounded square (negative inside). */
function roundRectSd(ux: number, uy: number) {
  const qx = Math.abs(ux - 32) - (32 - CORNER)
  const qy = Math.abs(uy - 32) - (32 - CORNER)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - CORNER
}

/** Colour of one sample point (64x64 space); null = transparent. */
function shade(ux: number, uy: number, opts: Opts): RGB | null {
  const sd = roundRectSd(ux, uy)
  if (!opts.fullBleed && sd > 0) return null
  // background: vertical gradient + accent glow rising from the bottom
  let c = mix(BG_TOP, BG_BOT, clamp01(uy / 64))
  const tg = clamp01(1 - Math.hypot(ux - 32, uy - 64) / 54)
  c = mix(c, ACCENT, 0.3 * tg * tg)
  // inner top highlight along the rim
  if (!opts.fullBleed && sd > -1.5) c = mix(c, WHITE, 0.16 * clamp01(1 - uy / 29))

  // sample point in logo space
  const lx = (ux - 32) / opts.logoScale + 32
  const ly = (uy - 32) / opts.logoScale + 32
  let d = Infinity
  for (let i = 0; i < PATH.length - 1; i++) {
    d = Math.min(d, segDist(lx, ly, PATH[i][0], PATH[i][1], PATH[i + 1][0], PATH[i + 1][1]))
  }
  // soft glow under the M
  const gd = Math.max(0, d - STROKE / 2)
  c = mix(c, ACCENT, 0.5 * Math.exp(-(gd * gd) / (2 * 2.6 * 2.6)))
  if (d <= STROKE / 2) {
    // diagonal gradient: light accent top-left -> deep accent from 55% on
    const t = clamp01(((lx - 10) * 44 + (ly - 14) * 36) / (44 * 44 + 36 * 36) / 0.55)
    c = mix(ACCENT2, ACCENT, t)
  }
  // orbit ring + halo + glossy dot
  const dd = Math.hypot(lx - DOT.x, ly - DOT.y)
  if (Math.abs(dd - ORBIT) <= 0.5) c = mix(c, CYAN, 0.35)
  c = mix(c, CYAN, 0.45 * clamp01(1 - dd / 7.5))
  if (dd <= DOT.r) {
    const g = clamp01(Math.hypot(lx - (DOT.x - 1.1), ly - (DOT.y - 1.3)) / (DOT.r * 0.63))
    c = mix(WHITE, CYAN, 0.1 + 0.9 * g)
  }
  return c
}

/** logoScale shrinks the glyph around the centre (maskable safe zone); fullBleed drops the rounded corners. */
function render(size: number, opts: Opts): Uint8Array {
  const SS = 4 // 4x4 supersampling for anti-aliasing
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1)
    raw[row] = 0 // filter: none
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const ux = ((x + (sx + 0.5) / SS) / size) * 64
          const uy = ((y + (sy + 0.5) / SS) / size) * 64
          const col = shade(ux, uy, opts)
          if (col) { r += col[0]; g += col[1]; b += col[2]; a += 1 }
        }
      }
      const o = row + 1 + x * 4
      if (a > 0) { raw[o] = Math.round(r / a); raw[o + 1] = Math.round(g / a); raw[o + 2] = Math.round(b / a) }
      raw[o + 3] = Math.round((a / (SS * SS)) * 255)
    }
  }
  return encodePng(size, size, raw)
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type: string, data: Uint8Array) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'ascii')
  Buffer.from(data).copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}
function encodePng(w: number, h: number, filteredRows: Buffer): Uint8Array {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(filteredRows, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ])
}

export function renderIcons(): Record<string, Uint8Array> {
  return {
    'icon-192.png': render(192, { logoScale: 1, fullBleed: false }),
    'icon-512.png': render(512, { logoScale: 1, fullBleed: false }),
    // Maskable: full-bleed background, glyph (incl. orbit) well inside the 80% safe-zone circle.
    'icon-maskable-512.png': render(512, { logoScale: 0.78, fullBleed: true }),
    // iOS rounds the corners itself, so it wants an opaque square.
    'apple-touch-icon.png': render(180, { logoScale: 0.9, fullBleed: true }),
  }
}

if (import.meta.main) {
  for (const [name, data] of Object.entries(renderIcons())) {
    writeFileSync(name, data)
    console.log('wrote', name)
  }
}
