import { memo } from 'react'
import { motion } from 'framer-motion'

/** Radial particle burst — pure transform/opacity animation. */
export const Burst = memo(function Burst({ color = 'var(--good)', count = 14, radius = 90 }: { color?: string; count?: number; radius?: number }) {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0">
      {Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2
        const r = radius * (0.7 + ((i * 37) % 10) / 24)
        return (
          <motion.span
            key={i}
            className="absolute rounded-full"
            style={{ width: 6 + (i % 3) * 2, height: 6 + (i % 3) * 2, background: i % 3 === 0 ? 'var(--cyan)' : i % 3 === 1 ? color : 'var(--orange)', left: -4, top: -4 }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(a) * r, y: Math.sin(a) * r, opacity: 0, scale: 0.3 }}
            transition={{ duration: 0.75, ease: 'easeOut' }}
          />
        )
      })}
    </span>
  )
})
