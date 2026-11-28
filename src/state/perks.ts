import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { load, save } from '../lib/storage'
import { useAuth } from './auth'
import { usePro } from './pro'
import { AVATAR_BY_ID, DEFAULT_TITLE, FRAME_BY_ID, TITLE_MAX } from '../data/pro'

// Profile identity (avatar, frame, custom title, Pro badge). Stored per account on this device.
// Pro choices are only *applied* while Pro is active; the saved choice is kept so it comes back on renewal.

export interface Identity { avatar: string; frame: string; title: string; badge: boolean }
const DEFAULT: Identity = { avatar: 'spark', frame: 'plain', title: '', badge: true }

const cache = new Map<string, Identity>()
const subs = new Set<() => void>()
const keyOf = (uid: string | null | undefined) => `mythiq:identity:${uid ?? 'guest'}`

function read(key: string): Identity {
  let v = cache.get(key)
  if (!v) { v = { ...DEFAULT, ...load<Partial<Identity>>(key, {}) }; cache.set(key, v) }
  return v
}
function write(key: string, patch: Partial<Identity>) {
  const next = { ...read(key), ...patch }
  cache.set(key, next)
  save(key, next)
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export const cleanTitle = (t: string) => t.replace(/\s+/g, ' ').replace(/[<>]/g, '').trim().slice(0, TITLE_MAX)

export function useIdentity() {
  const { user } = useAuth()
  const { isPro } = usePro()
  const key = keyOf(user?.id)
  const saved = useSyncExternalStore(subscribe, () => read(key), () => DEFAULT)
  const set = useCallback((patch: Partial<Identity>) => write(key, patch), [key])

  // What is actually shown: Pro-only choices fall back to the free defaults without Pro.
  const effective = useMemo(() => {
    const av = AVATAR_BY_ID[saved.avatar] ?? AVATAR_BY_ID.spark
    const fr = FRAME_BY_ID[saved.frame] ?? FRAME_BY_ID.plain
    return {
      avatar: isPro || !av.pro ? av : AVATAR_BY_ID.spark,
      frame: isPro || !fr.pro ? fr : FRAME_BY_ID.plain,
      title: isPro && saved.title ? saved.title : DEFAULT_TITLE,
      badge: isPro && saved.badge,
    }
  }, [saved, isPro])

  return { saved, effective, set, isPro }
}
