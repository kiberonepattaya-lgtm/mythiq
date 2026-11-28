// Tiny Supabase client (REST only, no SDK) — keeps the bundle light.
// Configure with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example).
// The anon key is public by design; data is protected by Row Level Security (supabase/schema.sql).
const URL_BASE = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').replace(/\/+$/, '')
const ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? ''

export const authEnabled = Boolean(URL_BASE && ANON_KEY)

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

interface Opts {
  method?: 'GET' | 'POST' | 'PATCH'
  body?: unknown
  token?: string | null
  headers?: Record<string, string>
}

export async function request<T = unknown>(path: string, { method = 'GET', body, token, headers }: Opts = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(URL_BASE + path, {
      method,
      keepalive: method === 'POST',
      headers: {
        apikey: ANON_KEY,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('Network error — check your connection.', 0)
  }
  const text = await res.text()
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch { /* non-JSON body */ }
  if (!res.ok) throw new ApiError(data?.msg || data?.error_description || data?.message || res.statusText, res.status)
  return data as T
}

/** Reads the signed-in user's saved progress (null if none yet). */
export async function pullProgress(token: string, userId: string): Promise<Record<string, unknown> | null> {
  const rows = await request<{ progress: Record<string, unknown> }[]>(`/rest/v1/user_data?select=progress&user_id=eq.${encodeURIComponent(userId)}&limit=1`, { token })
  return rows?.[0]?.progress ?? null
}

/** Creates or updates the signed-in user's saved progress. */
export async function pushProgress(token: string, userId: string, progress: unknown): Promise<void> {
  await request('/rest/v1/user_data?on_conflict=user_id', {
    method: 'POST',
    token,
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: { user_id: userId, progress, updated_at: new Date().toISOString() },
  })
}
