// JSON responses, structured errors, request ids.

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}, public headers: Record<string, string> = {}) {
    super(message)
  }
}

const BASE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...BASE_HEADERS, ...headers } })
}

export function errorBody(requestId: string, code: string, message: string, extra: Record<string, unknown> = {}) {
  return { requestId, error: { code, message, ...extra } }
}

export function errorResponse(requestId: string, e: HttpError): Response {
  return json(errorBody(requestId, e.code, e.message, e.extra), e.status, e.headers)
}

/** Reads a JSON body with a hard size limit (counted in bytes while streaming). */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  const ct = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (ct !== 'application/json') throw new HttpError(415, 'unsupported_media_type', 'Send the request body as application/json.')
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > maxBytes) throw new HttpError(413, 'payload_too_large', `The request body is larger than ${maxBytes} bytes.`)
  if (!request.body) throw new HttpError(400, 'bad_request', 'The request body is empty.')
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => {})
      throw new HttpError(413, 'payload_too_large', `The request body is larger than ${maxBytes} bytes.`)
    }
    chunks.push(value)
  }
  const buf = new Uint8Array(total)
  let o = 0
  for (const c of chunks) { buf.set(c, o); o += c.byteLength }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf))
  } catch {
    throw new HttpError(400, 'bad_json', 'The request body is not valid JSON.')
  }
}

export const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
