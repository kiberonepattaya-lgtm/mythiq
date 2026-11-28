import { memo } from 'react'
import type { CategoryId } from '../data/types'

/** Hand-drawn 24px line icons, one per category. */
const PATHS: Record<CategoryId, React.ReactNode> = {
  space: (
    <>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M3.5 15.5c-1.2-2.2 3.4-6.9 9.8-8.9 4.1-1.3 7.2-1.1 7.2.2 0 2.1-4.6 6.2-9.6 8-3.6 1.3-6.4 1.6-7.4.7Z" />
      <path d="M18.5 4.5v2M17.5 5.5h2" />
    </>
  ),
  science: (
    <>
      <ellipse cx="12" cy="12" rx="9.5" ry="3.8" />
      <ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(60 12 12)" />
      <ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(120 12 12)" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
    </>
  ),
  animals: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3.3" />
      <path d="M12 9.8v4.4" />
    </>
  ),
  psychology: (
    <>
      <path d="M9 4.5C6 4.5 4 7 4.4 9.6 3 10.8 3 13.2 4.6 14.2c-.3 2.6 1.6 4.8 4.4 4.3V4.5Z" />
      <path d="M15 4.5c3 0 5 2.5 4.6 5.1 1.4 1.2 1.4 3.6-.2 4.6.3 2.6-1.6 4.8-4.4 4.3V4.5Z" />
      <path d="M9 9h-1.5M9 14H7.5M15 9h1.5M15 14h1.5" />
    </>
  ),
  history: (
    <>
      <path d="M7 3.5h10M7 20.5h10" />
      <path d="M8 3.5c0 4.5 4 5 4 8.5s-4 4-4 8.5M16 3.5c0 4.5-4 5-4 8.5s4 4 4 8.5" />
      <path d="M10 18h4" />
    </>
  ),
  ancient: (
    <>
      <path d="M2.5 19.5 12 4.5l9.5 15Z" />
      <path d="M7.2 12h9.6M4.8 15.7h14.4" />
      <circle cx="18.5" cy="6" r="1.8" />
    </>
  ),
  geography: (
    <>
      <path d="M2.5 19.5 9 8.5l4 6 2.5-3.5 6 8.5Z" />
      <path d="M7.4 11.5 9 13l1.6-1.5" />
      <circle cx="17" cy="5.5" r="1.7" />
    </>
  ),
  technology: (
    <>
      <rect x="7" y="7" width="10" height="10" rx="2" />
      <path d="M10 10h4v4h-4zM9.5 3.5v3.5M14.5 3.5v3.5M9.5 17v3.5M14.5 17v3.5M3.5 9.5H7M3.5 14.5H7M17 9.5h3.5M17 14.5h3.5" />
    </>
  ),
  ocean: (
    <>
      <path d="M2.5 9.5c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.3-2 4.5-2 2.3 2 4.5 2" />
      <path d="M2.5 14c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.3-2 4.5-2 2.3 2 4.5 2" />
      <path d="M2.5 18.5c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.3-2 4.5-2 2.3 2 4.5 2" />
      <circle cx="16" cy="4" r="1" />
    </>
  ),
  mysteries: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M9.2 9.4a2.9 2.9 0 1 1 4.4 2.5c-1 .6-1.6 1.2-1.6 2.3" />
      <circle cx="12" cy="17.2" r=".6" fill="currentColor" />
    </>
  ),
  weird: (
    <>
      <path d="M12 3.5 21 19H3L12 3.5Z" />
      <path d="M12 9.5 16.6 17.5H7.4L12 9.5Z" />
      <circle cx="12" cy="14.3" r=".9" fill="currentColor" />
    </>
  ),
  spooky: (
    <>
      <path d="M6 20.5v-9a6 6 0 0 1 12 0v9l-2.2-1.6-1.9 1.6-1.9-1.6-1.9 1.6-1.9-1.6Z" />
      <circle cx="9.7" cy="11" r="1.1" fill="currentColor" />
      <circle cx="14.3" cy="11" r="1.1" fill="currentColor" />
    </>
  ),
}

export const CatIcon = memo(function CatIcon({ cat, size = 22, className }: { cat: CategoryId; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {PATHS[cat]}
    </svg>
  )
})
