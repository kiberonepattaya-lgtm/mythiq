import { Fragment, type ReactNode } from 'react'

// Turns links inside a chat message into real anchors, safely:
//  - only two kinds are ever clickable: a same-site route written as "#/page?x=y", and http(s) addresses;
//  - everything else (javascript:, data:, file:, plain text, markup) stays plain text, and React escapes all of it;
//  - external links open in a new tab with rel="noopener noreferrer nofollow".

const TOKEN = /(https?:\/\/[^\s<>"']+|(?:^|(?<=\s))#\/[A-Za-z0-9_\-/]*(?:\?[A-Za-z0-9_\-=&%.]*)?)/g
const TRAIL_PUNCT = /[.,;:!?)\]]+$/

interface Piece { text: string; href?: string; external?: boolean }

export function splitLinks(text: string): Piece[] {
  const out: Piece[] = []
  let last = 0
  for (const m of text.matchAll(TOKEN)) {
    let raw = m[0]
    const start = m.index ?? 0
    const cut = raw.match(TRAIL_PUNCT)
    if (cut && raw.startsWith('http')) raw = raw.slice(0, raw.length - cut[0].length)
    if (start > last) out.push({ text: text.slice(last, start) })
    if (raw.startsWith('#/')) {
      out.push({ text: raw, href: raw })
    } else {
      let ok = false
      try {
        const u = new URL(raw)
        ok = u.protocol === 'http:' || u.protocol === 'https:'
        // a link back to this very site (same address, with a #/route) is just an in-app link
        if (ok && typeof window !== 'undefined' && u.origin === window.location.origin && u.pathname === window.location.pathname && u.hash.startsWith('#/')) {
          out.push({ text: raw, href: u.hash })
          last = start + raw.length
          continue
        }
        if (ok) out.push({ text: raw, href: u.href, external: true })
      } catch { /* not a URL: leave as text */ }
      if (!ok) out.push({ text: raw })
    }
    last = start + raw.length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}

export function Linkified({ text }: { text: string }): ReactNode {
  return (
    <>
      {splitLinks(text).map((p, i) =>
        p.href ? (
          <a key={i} href={p.href} {...(p.external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})} className="font-semibold underline underline-offset-2 hover:opacity-80">{p.text}</a>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </>
  )
}
