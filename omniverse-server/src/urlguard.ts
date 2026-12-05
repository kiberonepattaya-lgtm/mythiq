// Strict validation of every address the server is asked to fetch (and of every redirect hop).
//
// IMPORTANT LIMIT: a Worker cannot resolve DNS before connecting, so a public-looking name that points at a
// private address cannot be detected here. We (1) refuse every IP literal in any notation, (2) refuse reserved
// names and well known wildcard-DNS services, and (3) rely on Cloudflare's network, which does not let Workers
// reach private ranges. See README "Security model".

export type UrlCheck = { ok: true; url: URL } | { ok: false; code: string; message: string }

const fail = (code: string, message: string): UrlCheck => ({ ok: false, code, message })

const ALLOWED_PORTS = new Set(['', '80', '443'])

/** Last label (TLD) values that are reserved, local or internal. */
const BLOCKED_TLDS = new Set([
  'localhost', 'local', 'internal', 'lan', 'home', 'corp', 'intranet', 'private', 'localdomain', 'invalid', 'test', 'example',
  'onion', 'arpa', 'svc', 'cluster', 'lcl', 'priv',
])

/** Hostnames (and everything below them) of services whose DNS answers with whatever IP is written in the name. */
const BLOCKED_DOMAINS = [
  'nip.io', 'sslip.io', 'xip.io', 'localtest.me', 'lvh.me', 'vcap.me', 'lacolhost.com', 'local.gd', 'traefik.me',
  'metadata.google.internal', 'instance-data', 'metadata',
]

const EMBEDDED_IPV4 = /(^|[.-])\d{1,3}[.-]\d{1,3}[.-]\d{1,3}[.-]\d{1,3}($|[.-])/

export function validateTargetUrl(input: unknown): UrlCheck {
  if (typeof input !== 'string') return fail('invalid_url', 'The address must be a string.')
  const raw = input.trim()
  if (!raw) return fail('invalid_url', 'The address is empty.')
  if (raw.length > 2048) return fail('invalid_url', 'The address is longer than 2048 characters.')
  if (/[\u0000-\u0020\u007f-\u00a0\u1680\u2000-\u200f\u2028-\u202f\u205f-\u2064\u3000\ufeff]/.test(raw)) return fail('invalid_url', 'The address contains spaces or control characters.')
  if (raw.includes('\\')) return fail('invalid_url', 'Backslashes are not allowed in the address.')
  const m = /^(https?):\/\/([^/?#]*)/i.exec(raw)
  if (!m) return fail('invalid_url', 'Only absolute http:// and https:// addresses are allowed.')
  if (m[2].includes('@')) return fail('credentials_in_url', 'Addresses with a user name or password are not allowed.')
  if (m[2].startsWith('[')) return fail('ip_literal', 'IPv6 address literals are not allowed. Use a public host name.')

  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return fail('invalid_url', 'That is not a valid web address.')
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return fail('invalid_url', 'Only http and https are allowed.')
  if (u.username || u.password) return fail('credentials_in_url', 'Addresses with a user name or password are not allowed.')
  if (!ALLOWED_PORTS.has(u.port)) return fail('port_not_allowed', `Port ${u.port} is not allowed. Only the standard web ports 80 and 443 can be used.`)

  let host = u.hostname.toLowerCase()
  if (host.endsWith('.')) host = host.slice(0, -1)
  if (!host) return fail('invalid_url', 'The address has no host name.')
  if (host.startsWith('[') || host.includes(':')) return fail('ip_literal', 'IPv6 address literals are not allowed. Use a public host name.')
  if (host.length > 253) return fail('invalid_url', 'The host name is too long.')

  const labels = host.split('.')
  if (labels.some((l) => l === '')) return fail('invalid_url', 'The host name is malformed.')
  const last = labels[labels.length - 1]
  // The URL parser turns decimal, hex and octal tricks (2130706433, 0x7f.1, 0177.0.0.1) into dotted decimal; refuse all numeric hosts.
  if (/^(\d+|0x[0-9a-f]*)$/i.test(last)) return fail('ip_literal', 'IP addresses are not allowed. Use a public host name.')
  if (labels.length < 2) return fail('private_host', 'Single-word host names point to private networks and are not allowed.')
  for (const l of labels) {
    if (l.length > 63) return fail('invalid_url', 'A part of the host name is too long.')
    if (!/^[a-z0-9-]+$/.test(l) || (l.startsWith('-') && !l.startsWith('xn--')) || l.endsWith('-')) return fail('invalid_url', 'The host name contains characters that are not allowed.')
  }
  if (!/^([a-z]{2,63}|xn--[a-z0-9-]+)$/.test(last)) return fail('invalid_url', 'The host name needs a normal ending such as .com or .org.')
  if (BLOCKED_TLDS.has(last)) return fail('private_host', `Host names ending in .${last} are private or reserved and are not allowed.`)
  for (const d of BLOCKED_DOMAINS) {
    if (host === d || host.endsWith(`.${d}`)) return fail('private_host', 'That host name belongs to a private, metadata or wildcard-DNS service and is not allowed.')
  }
  if (EMBEDDED_IPV4.test(host)) return fail('ip_literal', 'Host names that contain an IP address are not allowed.')

  u.hash = ''
  return { ok: true, url: u }
}
