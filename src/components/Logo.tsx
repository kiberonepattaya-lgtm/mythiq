import { memo, useId } from 'react'

export const LogoMark = memo(function LogoMark({ size = 36 }: { size?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const stroke = `lm-s${uid}`
  const tint = `lm-t${uid}`
  const shine = `lm-h${uid}`
  const dot = `lm-d${uid}`
  const halo = `lm-a${uid}`
  const blur = `lm-b${uid}`
  const M = 'M13 47V19l19 19 19-19v28'
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        {/* stroke: light accent top-left -> deep accent bottom-right */}
        <linearGradient id={stroke} x1="10" y1="14" x2="54" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--accent2)" />
          <stop offset=".55" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
        {/* soft accent glow rising from the bottom of the tile */}
        <radialGradient id={tint} cx=".5" cy="1" r=".85">
          <stop offset="0" stopColor="var(--accent)" stopOpacity=".28" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
        {/* inner top highlight for a bit of depth */}
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".16" />
          <stop offset=".45" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={dot} cx=".38" cy=".35" r=".7">
          <stop offset="0" stopColor="#fff" stopOpacity=".9" />
          <stop offset=".45" stopColor="var(--cyan)" />
          <stop offset="1" stopColor="var(--cyan)" />
        </radialGradient>
        <radialGradient id={halo}>
          <stop offset="0" stopColor="var(--cyan)" stopOpacity=".45" />
          <stop offset="1" stopColor="var(--cyan)" stopOpacity="0" />
        </radialGradient>
        <filter id={blur} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="18" fill="var(--bg2)" />
      <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${tint})`} />
      <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.25" fill="none" stroke={`url(#${shine})`} strokeWidth="1.5" />
      <rect x="2" y="2" width="60" height="60" rx="18" fill="none" stroke="var(--line)" />
      {/* glow under the M */}
      <path d={M} fill="none" stroke="var(--accent)" strokeOpacity=".55" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" filter={`url(#${blur})`} />
      <path d={M} fill="none" stroke={`url(#${stroke})`} strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      {/* orbit + dot */}
      <circle cx="32" cy="14" r="8" fill="none" stroke="var(--cyan)" strokeOpacity=".35" />
      <circle cx="32" cy="14" r="7.5" fill={`url(#${halo})`} />
      <circle cx="32" cy="14" r="4.2" fill={`url(#${dot})`} />
    </svg>
  )
})

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`font-display font-bold tracking-[0.18em] ${className}`}>
      MYTH<span className="text-accent2">I</span>Q
    </span>
  )
}
