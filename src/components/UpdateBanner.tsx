import { useState } from 'react'
import { applyUpdate, usePwa } from '../lib/pwa'

/** Small non-blocking toast shown when a new service-worker version is waiting. */
export function UpdateBanner() {
  const { updateReady } = usePwa()
  const [dismissed, setDismissed] = useState(false)
  if (!updateReady || dismissed) return null
  return (
    <div
      role="status"
      className="surface fixed bottom-4 left-4 z-[70] flex max-w-[calc(100vw-2rem)] items-center gap-3 !bg-bg2 px-4 py-2.5 text-sm shadow-2xl"
    >
      <span>New version available</span>
      <button type="button" onClick={applyUpdate} className="font-display font-semibold text-accent2 underline underline-offset-2">
        Reload
      </button>
      <button type="button" onClick={() => setDismissed(true)} aria-label="Dismiss" className="text-muted hover:text-fg">
        &times;
      </button>
    </div>
  )
}
