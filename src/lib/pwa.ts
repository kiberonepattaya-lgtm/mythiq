import { useSyncExternalStore } from 'react'

// PWA state: install prompt, offline-ready status and "new version" flag.
// Service workers only exist on http(s)/localhost; from file:// everything here stays inert.

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type PwaState = {
  /** true when opened over http(s) (service workers possible) */
  hosted: boolean
  /** service worker active and shell cached */
  offlineReady: boolean
  /** a newer version is installed and waiting */
  updateReady: boolean
  /** browser offered a native install prompt */
  canInstall: boolean
  /** running as an installed app already */
  installed: boolean
}

const hosted = typeof location !== 'undefined' && /^https?:$/.test(location.protocol)
const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)

let state: PwaState = { hosted, offlineReady: false, updateReady: false, canInstall: false, installed: isStandalone() }
let deferred: BeforeInstallPromptEvent | null = null
let waiting: ServiceWorker | null = null
const listeners = new Set<() => void>()

function set(patch: Partial<PwaState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    set({ canInstall: true })
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    set({ canInstall: false, installed: true })
  })
}

export function usePwa(): PwaState {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb) } },
    () => state,
  )
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const ev = deferred
  deferred = null
  set({ canInstall: false })
  try {
    await ev.prompt()
    return (await ev.userChoice).outcome === 'accepted'
  } catch {
    return false
  }
}

/** Activate the waiting worker; the page reloads once it takes control. */
export function applyUpdate() {
  if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' })
  else location.reload()
}

/** Called once from main.tsx. Never throws; does nothing on file:// or in dev. */
export function registerServiceWorker() {
  try {
    if (!hosted || !import.meta.env.PROD || !('serviceWorker' in navigator)) return
    const sw = navigator.serviceWorker
    const hadController = !!sw.controller
    let reloading = false
    sw.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return // first install: nothing to reload
      reloading = true
      location.reload()
    })
    const flagWaiting = (w: ServiceWorker | null) => {
      if (w && sw.controller) { waiting = w; set({ updateReady: true }) }
    }
    window.addEventListener('load', () => {
      sw.register('./sw.js').then((reg) => {
        flagWaiting(reg.waiting)
        reg.addEventListener('updatefound', () => {
          const w = reg.installing
          w?.addEventListener('statechange', () => { if (w.state === 'installed') flagWaiting(w) })
        })
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {})
        })
        sw.ready.then(() => set({ offlineReady: true })).catch(() => {})
      }).catch(() => {})
    })
  } catch {
    /* fail silently */
  }
}
