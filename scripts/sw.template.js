/* MYTHIQ service worker. Generated into ./sw.js by scripts/finalize.ts (VERSION is injected there).
 * - app shell (index.html, manifest, icons): cache-first, precached on install
 * - everything else (same-origin files, Google Fonts): network-first, cache as fallback
 * - old caches are removed on activate; a new version waits until the page asks to activate it
 */
const VERSION = '__VERSION__'
const SHELL_CACHE = 'mythiq-shell-' + VERSION
const RUNTIME_CACHE = 'mythiq-runtime'
const SHELL = [
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
]
const scoped = (p) => new URL(p, self.registration.scope).href
const SHELL_URLS = SHELL.map(scoped)
const INDEX_URL = scoped('./index.html')
const CACHEABLE_CROSS_ORIGIN = ['fonts.googleapis.com', 'fonts.gstatic.com']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.all(
        SHELL_URLS.map((url) =>
          fetch(new Request(url, { cache: 'reload' })).then((res) => {
            if (!res.ok) throw new Error('precache failed: ' + url)
            return cache.put(url, res)
          }),
        ),
      ),
    ),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('mythiq-') && k !== SHELL_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

async function networkFirst(request) {
  const cache = await caches.open(RUNTIME_CACHE)
  try {
    const res = await fetch(request)
    if (res && (res.status === 200 || res.type === 'opaque')) cache.put(request, res.clone()).catch(() => {})
    return res
  } catch (err) {
    const hit = await cache.match(request)
    if (hit) return hit
    throw err
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return
  const sameOrigin = url.origin === self.location.origin

  if (sameOrigin && url.pathname.endsWith('/sw.js')) return

  // Page loads: serve the cached shell instantly (cache-first), fall back to the network.
  if (request.mode === 'navigate' && sameOrigin) {
    event.respondWith(
      caches.open(SHELL_CACHE).then((cache) => cache.match(INDEX_URL)).then((hit) => hit || fetch(request)),
    )
    return
  }

  // Shell assets: cache-first.
  if (sameOrigin && SHELL_URLS.includes(url.origin + url.pathname)) {
    event.respondWith(
      caches
        .open(SHELL_CACHE)
        .then((cache) => cache.match(request, { ignoreSearch: true }))
        .then((hit) => hit || fetch(request)),
    )
    return
  }

  // Everything else: network-first with cache fallback (same-origin files and fonts only).
  if (sameOrigin || CACHEABLE_CROSS_ORIGIN.includes(url.hostname)) {
    event.respondWith(networkFirst(request))
  }
})
