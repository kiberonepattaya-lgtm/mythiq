import { memo, useId } from 'react'

export const LogoMark = memo(function LogoMark({ size = 36 }: { size?: number }) {
  const id = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent2)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="18" fill="var(--bg2)" stroke="var(--line)" />
      <path d="M13 47V19l19 19 19-19v28" fill="none" stroke={`url(#${id})`} strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="14" r="4.2" fill="var(--cyan)" />
      <circle cx="32" cy="14" r="8" fill="none" stroke="var(--cyan)" strokeOpacity=".35" />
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
