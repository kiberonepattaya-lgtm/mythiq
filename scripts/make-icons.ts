import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

// Draws the MYTHIQ logo (same geometry as public/favicon.svg) into PNGs with a tiny
// pure-JS rasteriser + PNG encoder. No dependencies. Run: `bun scripts/make-icons.ts`
// (scripts/finalize.ts also calls renderIcons() on every build).

type RGB = [number, number, number]
const BG: RGB = [0x0b, 0x0a, 0x12]
const PURPLE: RGB = [0x94, 0x61, 0xff]
const CYAN: RGB = [0x55, 0xdd, 0xf5]

// Logo geometry in the favicon's 64x64 space.
const PATH: [number, number][] = [[12, 48], [12, 20], [32, 40], [52, 20], [52, 48]]
const STROKE = 6
const DOT = { x: 32, y: 16, r: 4 }
const CORNER = 16

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** logoScale shrinks the glyph around the centre (maskable safe zone); fullBleed drops the rounded corners. */
function render(size: number, opts: { logoScale: number; fullBleed: boolean }): Uint8Array {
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
          let col: RGB | null = null
          const cx = Math.max(Math.abs(ux - 32) - (32 - CORNER), 0)
          const cy = Math.max(Math.abs(uy - 32) - (32 - CORNER), 0)
          if (opts.fullBleed || cx * cx + cy * cy <= CORNER * CORNER) col = BG
          // sample point in logo space
          const lx = (ux - 32) / opts.logoScale + 32
          const ly = (uy - 32) / opts.logoScale + 32
          let d = Infinity
          for (let i = 0; i < PATH.length - 1; i++) {
            d = Math.min(d, segDist(lx, ly, PATH[i][0], PATH[i][1], PATH[i + 1][0], PATH[i + 1][1]))
          }
          if (d <= STROKE / 2) col = PURPLE
          if (Math.hypot(lx - DOT.x, ly - DOT.y) <= DOT.r) col = CYAN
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
    // Maskable: full-bleed background, glyph inside the 80% safe zone.
    'icon-maskable-512.png': render(512, { logoScale: 0.8, fullBleed: true }),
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
