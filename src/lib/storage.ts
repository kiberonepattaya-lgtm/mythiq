export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && typeof fallback === 'object') {
      return { ...fallback, ...parsed }
    }
    return parsed as T
  } catch {
    return fallback
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage full or unavailable — the app keeps working in memory */
  }
}

/** Progress is stored per user so accounts on the same device never mix. */
export const progressKey = (userId?: string | null) => (userId ? `mythiq:progress:${userId}` : 'mythiq:progress')

/** Quest board (daily / weekly quests, quest streak, race bests), also per account. */
export const questsKey = (userId?: string | null) => `mythiq:quests:${userId ?? 'guest'}`
