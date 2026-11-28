import { useReducedMotion } from 'framer-motion'
import { usePrefs } from '../state/prefs'

/** True when decorative motion is allowed: Focus mode off and no prefers-reduced-motion. Safe outside React. */
export function fxOn(): boolean {
  if (typeof document === 'undefined') return false
  if (document.documentElement.dataset.focus === 'on') return false
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  } catch { /* old browser: assume motion is fine */ }
  return true
}

/** React flavour: true when animation should be skipped (Focus mode or reduced motion). Re-renders when Focus toggles. */
export function useCalm(): boolean {
  const { prefs } = usePrefs()
  const reduced = useReducedMotion()
  return prefs.focus || !!reduced
}

export type CelebrateKind = 'streak' | 'finish' | 'perfect' | 'daily' | 'level' | 'achievement'
export interface CelebrateDetail {
  kind: CelebrateKind
  /** Banner headline (level / achievement / daily). */
  title?: string
  text?: string
  /** Optional origin in viewport pixels (streak bursts). */
  x?: number
  y?: number
}

/** Fire a silent confetti burst (and a banner for level / achievement / daily). No-op in Focus mode / reduced motion. */
export function celebrate(d: CelebrateDetail) {
  if (!fxOn()) return
  window.dispatchEvent(new CustomEvent('mythiq:celebrate', { detail: d }))
}
