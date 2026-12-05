// Font choices for Settings. Every choice sets the three font roles the CSS uses (body, headings, serif accents).
// Choices with a `google` family are fetched the first time they are picked; all have safe fallbacks, so the site
// still works offline (then the fallback font shows).

export interface FontChoice {
  id: string
  label: string
  sans: string
  display: string
  serif: string
  /** Google Fonts family query (e.g. 'Nunito:wght@400;600;700'), loaded on first use */
  google?: string
}

const SYS = `system-ui, "Segoe UI", sans-serif`

export const FONTS: FontChoice[] = [
  { id: 'default', label: 'MYTHIQ (default)', sans: '"Inter", "Segoe UI", system-ui, sans-serif', display: '"Space Grotesk", "Segoe UI", system-ui, sans-serif', serif: '"Fraunces", Georgia, serif' },
  { id: 'rounded', label: 'Rounded', sans: `"Nunito", ${SYS}`, display: `"Nunito", ${SYS}`, serif: `"Nunito", ${SYS}`, google: 'Nunito:wght@400;600;700;800' },
  { id: 'serif', label: 'Classic serif', sans: `"Merriweather", Georgia, serif`, display: `"Playfair Display", Georgia, serif`, serif: `"Playfair Display", Georgia, serif`, google: 'Merriweather:wght@400;700&family=Playfair+Display:wght@500;700' },
  { id: 'readable', label: 'Easy to read', sans: `"Atkinson Hyperlegible", Verdana, ${SYS}`, display: `"Atkinson Hyperlegible", Verdana, ${SYS}`, serif: `"Atkinson Hyperlegible", Verdana, ${SYS}`, google: 'Atkinson+Hyperlegible:wght@400;700' },
  { id: 'hand', label: 'Handwriting', sans: `"Patrick Hand", "Comic Sans MS", cursive`, display: `"Caveat", "Comic Sans MS", cursive`, serif: `"Caveat", "Comic Sans MS", cursive`, google: 'Patrick+Hand&family=Caveat:wght@500;700' },
  { id: 'fun', label: 'Comic', sans: `"Comic Neue", "Comic Sans MS", "Chalkboard SE", cursive`, display: `"Bangers", "Comic Sans MS", cursive`, serif: `"Comic Neue", "Comic Sans MS", cursive`, google: 'Comic+Neue:wght@400;700&family=Bangers' },
  { id: 'mono', label: 'Typewriter', sans: `"JetBrains Mono", "Courier New", monospace`, display: `"JetBrains Mono", "Courier New", monospace`, serif: `"JetBrains Mono", "Courier New", monospace`, google: 'JetBrains+Mono:wght@400;600;800' },
  { id: 'pixel', label: 'Pixel', sans: `"Silkscreen", "Courier New", monospace`, display: `"Silkscreen", "Courier New", monospace`, serif: `"Silkscreen", "Courier New", monospace`, google: 'Silkscreen:wght@400;700' },
  { id: 'elegant', label: 'Elegant', sans: `"Cormorant Garamond", Georgia, serif`, display: `"Cormorant Garamond", Georgia, serif`, serif: `"Cormorant Garamond", Georgia, serif`, google: 'Cormorant+Garamond:ital,wght@0,500;0,700;1,500' },
  { id: 'system', label: 'Your device font', sans: SYS, display: SYS, serif: 'Georgia, serif' },
]
export const FONT_BY_ID: Record<string, FontChoice> = Object.fromEntries(FONTS.map((f) => [f.id, f]))

export const FONT_SCALE_MIN = 0.85
export const FONT_SCALE_MAX = 1.4

const loaded = new Set<string>()
/** fetch the web font for a choice once (no-op offline or for system fonts) */
export function loadFont(c: FontChoice) {
  if (!c.google || loaded.has(c.id) || typeof document === 'undefined') return
  loaded.add(c.id)
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = `https://fonts.googleapis.com/css2?family=${c.google}&display=swap`
  document.head.appendChild(link)
}
