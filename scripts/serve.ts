// Tiny static server for the project root: http://localhost:4173
// Lets you test install + offline (service workers need http(s) or localhost, never file://).
import { existsSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'

const root = resolve('.')
const port = Number(process.env.PORT) || 4173
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

const server = Bun.serve({
  port,
  fetch(req) {
    const url = new URL(req.url)
    let rel = decodeURIComponent(url.pathname)
    if (rel.endsWith('/')) rel += 'index.html'
    const file = normalize(join(root, rel))
    // stay inside the project root; only expose built output + public assets, not sources/secrets
    const top = file.slice(root.length + 1).split(/[\\/]/)[0]
    const blocked = ['node_modules', 'src', 'scripts', 'supabase', 'backups', 'dist', '.git']
    if (!file.startsWith(root) || blocked.includes(top) || top.startsWith('.env') || !existsSync(file) || !statSync(file).isFile()) {
      return new Response('Not found', { status: 404 })
    }
    const headers: Record<string, string> = {
      'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    }
    // the service worker and shell must always revalidate so updates are noticed
    if (/(sw\.js|index\.html|manifest\.webmanifest)$/.test(file)) headers['Cache-Control'] = 'no-cache'
    return new Response(Bun.file(file), { headers })
  },
})

console.log(`MYTHIQ is served at http://localhost:${server.port}/  (Ctrl+C to stop)`)
