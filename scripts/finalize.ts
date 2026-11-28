import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { renderIcons } from './make-icons'

// Inline the favicon so the single index.html has no external file dependencies.
const svg = readFileSync('public/favicon.svg', 'utf8')
const uri = 'data:image/svg+xml,' + encodeURIComponent(svg)
const html = readFileSync('dist/app.html', 'utf8').replace(
  /(<link rel="icon"[^>]*href=")[^"]*(")/,
  `$1${uri}$2`,
)
writeFileSync('index.html', html)

// PWA files next to index.html (only used when the site is served over http(s)/localhost).
const manifest = JSON.stringify(
  {
    name: 'MYTHIQ',
    short_name: 'MYTHIQ',
    description: 'Reality is stranger than you think. Mind-blowing facts, Real or Fake, mysteries and quizzes.',
    id: './',
    start_url: './index.html',
    scope: './',
    display: 'standalone',
    orientation: 'any',
    theme_color: '#0B0A12',
    background_color: '#0B0A12',
    icons: [
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  null,
  2,
)
writeFileSync('manifest.webmanifest', manifest + '\n')

const icons = renderIcons()
for (const [name, data] of Object.entries(icons)) writeFileSync(name, data)

// Cache version = hash of everything in the shell, so it changes only when the content does.
const hash = createHash('sha1').update(html).update(manifest)
for (const name of Object.keys(icons).sort()) hash.update(icons[name])
const version = hash.digest('hex').slice(0, 10)
const sw = readFileSync('scripts/sw.template.js', 'utf8').replace('__VERSION__', version)
writeFileSync('sw.js', sw)

// GitHub Pages extras. The app uses #/ routes, so any unknown path just goes back to the app.
writeFileSync('.nojekyll', '') // serve files as-is (no Jekyll build step)
writeFileSync(
  '404.html',
  `<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>MYTHIQ</title><meta name="robots" content="noindex">
<script>
  // On https://<user>.github.io/<repo>/anything -> back to /<repo>/ ; on a custom domain -> back to /
  var seg = location.pathname.split('/')[1];
  var base = location.hostname.endsWith('github.io') && seg ? '/' + seg + '/' : '/';
  location.replace(base);
</script></head><body style="background:#0B0A12;color:#fff;font-family:system-ui;text-align:center;padding:4rem">
<p>Lost in the unknown… <a style="color:#55ddf5" href="./">back to MYTHIQ</a></p></body></html>
`,
)
writeFileSync('robots.txt', 'User-agent: *\nAllow: /\n')

console.log(`index.html updated — open it directly in a browser. PWA files written (cache ${version}).`)
