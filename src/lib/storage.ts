const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Reads JSON from localStorage. Anything missing, unreadable or of the wrong kind falls back to `fallback`. */
export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || parsed === undefined) return fallback
    if (Array.isArray(fallback)) return (Array.isArray(parsed) ? parsed : fallback) as T
    if (isObj(fallback)) return (isObj(parsed) ? { ...fallback, ...parsed } : fallback) as T
    if (fallback !== null && typeof fallback !== 'object' && typeof parsed !== typeof fallback) return fallback
    return parsed as T
  } catch {
    return fallback
  }
}

/** Writes JSON to localStorage. Returns false when the browser refused (storage full or blocked). */
export function save(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    /* storage full or unavailable — the app keeps working in memory */
    return false
  }
}

/** Progress is stored per user so accounts on the same device never mix. */
export const progressKey = (userId?: string | null) => (userId ? `mythiq:progress:${userId}` : 'mythiq:progress')

/** Quest board (daily / weekly quests, quest streak, race bests), also per account. */
export const questsKey = (userId?: string | null) => `mythiq:quests:${userId ?? 'guest'}`
