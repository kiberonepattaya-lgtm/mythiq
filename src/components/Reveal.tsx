import { useEffect, useRef, type ElementType, type ReactNode } from 'react'
import { animate, motion, useInView, useMotionValue, useTransform } from 'framer-motion'
import { useCalm } from '../lib/fx'

const EASE = [0.2, 0.7, 0.2, 1] as const

interface RevealProps {
  children: ReactNode
  className?: string
  /** Position in a list: each step adds 55ms (capped) so siblings cascade in. */
  index?: number
  delay?: number
  /** Start offset in px. */
  y?: number
  /** Tag to render; the wrapper is a div by default. */
  as?: 'div' | 'section' | 'li' | 'article' | 'ul' | 'ol'
  /** aria-label for landmark sections. */
  label?: string
}

/** Fades and lifts its children into place the first time they scroll into view. Plain element in Focus mode / reduced motion. */
export function Reveal({ children, className, index = 0, delay = 0, y = 18, as = 'div', label }: RevealProps) {
  const calm = useCalm()
  const Tag = as as ElementType
  if (calm) return <Tag className={className} aria-label={label}>{children}</Tag>
  const M = motion[as]
  return (
    <M
      className={className}
      aria-label={label}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -6% 0px' }}
      transition={{ duration: 0.42, ease: EASE, delay: delay + Math.min(index, 8) * 0.055 }}
    >
      {children}
    </M>
  )
}

interface CountUpProps {
  value: number
  /** Seconds. */
  duration?: number
  /** false: show the value straight away and only animate when it changes later (e.g. header level). */
  animateOnMount?: boolean
  format?: (n: number) => string
  className?: string
}

/** Number that rolls to its value (from 0 when it scrolls into view, then between values whenever it changes). */
export function CountUp({ value, duration = 0.8, animateOnMount = true, format, className }: CountUpProps) {
  const calm = useCalm()
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true })
  const mv = useMotionValue(calm || !animateOnMount ? value : 0)
  const fmt = format ?? ((n: number) => n.toLocaleString())
  const text = useTransform(mv, (v) => fmt(Math.round(v)))

  useEffect(() => {
    if (calm) { mv.set(value); return }
    if (animateOnMount && !inView) return
    const c = animate(mv, value, { duration, ease: [0.2, 0.7, 0.2, 1] })
    return () => c.stop()
    // fmt is stable enough; value drives the tween
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, calm, inView, animateOnMount, duration, mv])

  return <motion.span ref={ref} className={`tabular-nums ${className ?? ''}`}>{text}</motion.span>
}
