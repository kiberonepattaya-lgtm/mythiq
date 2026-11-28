import type { Fact } from '../data/types'

export function download(filename: string, text: string, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export const factsToMarkdown = (title: string, facts: { title: string; hook?: string; body: string; source?: string }[]) =>
  `# ${title}\n\n` + facts.map((f) => `## ${f.title}\n${f.hook ? `*${f.hook}*\n\n` : '\n'}${f.body}\n${f.source ? `\n_Source: ${f.source}_\n` : ''}`).join('\n')

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number, maxLines: number): number {
  const words = text.split(/\s+/)
  let line = ''
  let lines = 0
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > maxW && line) {
      lines++
      if (lines >= maxLines) { ctx.fillText(line.replace(/[.,;:]?$/, '…'), x, y); return y + lineH }
      ctx.fillText(line, x, y)
      y += lineH
      line = w
    } else line = test
  }
  if (line) { ctx.fillText(line, x, y); y += lineH }
  return y
}

/** Renders a shareable PNG card for a fact and downloads it. */
export function downloadFactImage(fact: Pick<Fact, 'title' | 'hook' | 'source' | 'id'>) {
  const size = 1080
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  if (!ctx) return
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#9461ff'
  const g = ctx.createLinearGradient(0, 0, size, size)
  g.addColorStop(0, '#0b0a12')
  g.addColorStop(1, '#1b1340')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const glow = ctx.createRadialGradient(size * 0.85, size * 0.1, 10, size * 0.85, size * 0.1, size * 0.7)
  glow.addColorStop(0, accent + 'aa')
  glow.addColorStop(1, 'transparent')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = accent
  ctx.fillRect(80, 120, 8, 360)
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 72px "Space Grotesk", "Segoe UI", sans-serif'
  let y = wrap(ctx, fact.title, 120, 190, 860, 86, 4)
  ctx.fillStyle = 'rgba(255,255,255,0.78)'
  ctx.font = 'italic 44px Georgia, serif'
  y = wrap(ctx, fact.hook, 120, Math.max(y + 40, 560), 860, 60, 5)
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.font = '30px "Segoe UI", sans-serif'
  wrap(ctx, `Source: ${fact.source}`, 120, 930, 860, 40, 2)
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 36px "Space Grotesk", "Segoe UI", sans-serif'
  ctx.fillText('MYTHIQ', 120, 1010)
  c.toBlob((b) => {
    if (!b) return
    const url = URL.createObjectURL(b)
    const a = document.createElement('a')
    a.href = url
    a.download = `mythiq-${fact.id}.png`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 2000)
  }, 'image/png')
}
