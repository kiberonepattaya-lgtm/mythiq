import { memo, useId, useMemo } from 'react'
import { CAT_BY_ID } from '../data/categories'
import type { CategoryId } from '../data/types'
import { hashString, mulberry32 } from '../lib/random'

interface Props {
  cat: CategoryId
  seed?: string
  className?: string
}

function dots(seed: string, n: number, w = 400, h = 300) {
  const r = mulberry32(hashString(seed))
  return Array.from({ length: n }, () => ({ x: r() * w, y: r() * h, r: 0.5 + r() * 1.6, o: 0.3 + r() * 0.7 }))
}

/** Procedural cinematic cover art — no image downloads, scales crisply, tiny payload. */
export const Artwork = memo(function Artwork({ cat, seed = cat, className = '' }: Props) {
  const uid = useId().replace(/:/g, '')
  const [c1, c2] = CAT_BY_ID[cat].hue
  const stars = useMemo(() => dots(seed, 38), [seed])
  const shift = hashString(seed) % 60

  const motif = (() => {
    switch (cat) {
      case 'space':
        return (
          <>
            <circle cx={250 + shift / 2} cy="120" r="62" fill={`url(#${uid}p)`} />
            <ellipse cx={250 + shift / 2} cy="120" rx="110" ry="20" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="3" transform="rotate(-18 280 120)" />
            <circle cx="90" cy="210" r="16" fill={c1} fillOpacity=".5" />
          </>
        )
      case 'science':
        return [0, 60, 120].map((a) => (
          <ellipse key={a} cx="220" cy="150" rx="130" ry="46" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="2.5" transform={`rotate(${a + shift} 220 150)`} />
        )).concat([<circle key="n" cx="220" cy="150" r="14" fill="#fff" fillOpacity=".9" />])
      case 'animals':
        return (
          <>
            <path d="M40 150c70-80 250-80 320 0-70 80-250 80-320 0Z" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="3" />
            <circle cx="200" cy="150" r="48" fill="#fff" fillOpacity=".12" stroke="#fff" strokeOpacity=".7" strokeWidth="3" />
            <ellipse cx="200" cy="150" rx="10" ry="40" fill="#0B0A12" fillOpacity=".85" />
          </>
        )
      case 'psychology':
        return [0, 1, 2, 3, 4].map((i) => (
          <circle key={i} cx={200 + (i % 2 ? 22 : -22)} cy="150" r={30 + i * 22} fill="none" stroke="#fff" strokeOpacity={0.55 - i * 0.08} strokeWidth="2.5" />
        ))
      case 'history':
        return (
          <>
            <path d="M130 50h140M130 250h140" stroke="#fff" strokeOpacity=".7" strokeWidth="6" strokeLinecap="round" />
            <path d="M140 54c0 70 60 60 60 96s-60 26-60 96M260 54c0 70-60 60-60 96s60 26 60 96" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="4" />
            <path d="M165 230c20-14 50-14 70 0" stroke="#fff" strokeOpacity=".5" strokeWidth="6" fill="none" />
          </>
        )
      case 'ancient':
        return (
          <>
            <circle cx="300" cy="80" r="34" fill="#fff" fillOpacity=".8" />
            <path d="M20 250 190 80l170 170Z" fill="#000" fillOpacity=".28" />
            <path d="M190 80 360 250H190Z" fill="#000" fillOpacity=".18" />
            <path d="M110 250 220 150l110 100Z" fill="#000" fillOpacity=".3" />
          </>
        )
      case 'geography':
        return (
          <>
            <path d="M0 250 90 120l60 80 50-60 90 110Z" fill="#000" fillOpacity=".26" />
            <path d="M120 250 230 100l100 150Z" fill="#000" fillOpacity=".32" />
            <path d="M230 100l-26 40 26-12 20 12Z" fill="#fff" fillOpacity=".7" />
            <circle cx="320" cy="60" r="22" fill="#fff" fillOpacity=".8" />
          </>
        )
      case 'technology':
        return (
          <>
            {[60, 110, 160, 210].map((y, i) => (
              <path key={y} d={`M0 ${y}H${120 + i * 40}l30 -30h${90 - i * 12}l24 24`} fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="2.5" />
            ))}
            {[[150, 60], [290, 80], [260, 130], [320, 190]].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="6" fill="#fff" />
            ))}
          </>
        )
      case 'ocean':
        return (
          <>
            <path d="M110 0 70 300h110L170 0Z" fill="#fff" fillOpacity=".06" />
            <path d="M0 190c40-26 60 26 100 0s60 26 100 0 60 26 100 0 60 26 100 0v110H0Z" fill="#000" fillOpacity=".3" />
            {[[280, 90, 6], [300, 140, 3], [260, 170, 4], [330, 70, 3]].map(([x, y, r]) => (
              <circle key={x} cx={x} cy={y} r={r} fill="none" stroke="#fff" strokeOpacity=".7" />
            ))}
            <circle cx="240" cy="210" r="5" fill={c1} />
          </>
        )
      case 'mysteries':
        return (
          <>
            <circle cx="200" cy="140" r="86" fill="#000" fillOpacity=".25" />
            <path d="M160 108a40 40 0 1 1 62 33c-14 9-22 18-22 34" fill="none" stroke="#fff" strokeOpacity=".9" strokeWidth="14" strokeLinecap="round" />
            <circle cx="200" cy="212" r="9" fill="#fff" />
          </>
        )
      case 'weird':
        return [0, 1, 2, 3].map((i) => (
          <path key={i} d="M200 40 340 250H60Z" fill="none" stroke="#fff" strokeOpacity={0.7 - i * 0.14} strokeWidth="3" transform={`rotate(${i * 18 + shift} 200 170) scale(${1 - i * 0.16}) translate(${i * 40} ${i * 28})`} />
        ))
      case 'spooky':
        return (
          <>
            <circle cx="290" cy="90" r="46" fill="#ffd9a8" fillOpacity=".92" />
            <circle cx="274" cy="78" r="8" fill="#e8b57a" fillOpacity=".7" />
            <path d="M0 300V230c30-6 40-40 70-44l6-40m-6 40c22 4 30 20 56 30m-90-10-4-30m4 30c-14-6-26 6-40 4" stroke="#07040C" strokeWidth="5" fill="none" strokeLinecap="round" transform="translate(0 -10)" />
            <path d="M0 300V250c60-20 120 20 200 0s140 14 200-4v54Z" fill="#07040C" fillOpacity=".8" />
          </>
        )
    }
  })()

  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${uid}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c1} />
          <stop offset="1" stopColor={c2} />
        </linearGradient>
        <radialGradient id={`${uid}p`} cx=".35" cy=".3" r=".9">
          <stop offset="0" stopColor="#fff" stopOpacity=".95" />
          <stop offset=".5" stopColor={c1} />
          <stop offset="1" stopColor={c2} />
        </radialGradient>
        <radialGradient id={`${uid}l`} cx=".18" cy="0" r=".85">
          <stop offset="0" stopColor="#fff" stopOpacity=".22" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}v`} cx=".5" cy=".4" r=".8">
          <stop offset=".4" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".55" />
        </radialGradient>
      </defs>
      <rect width="400" height="300" fill={`url(#${uid}g)`} />
      {stars.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fff" fillOpacity={s.o * 0.7} />
      ))}
      {motif}
      <rect width="400" height="300" fill={`url(#${uid}l)`} />
      <rect width="400" height="300" fill={`url(#${uid}v)`} />
    </svg>
  )
})
