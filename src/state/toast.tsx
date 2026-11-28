import { audio } from '../lib/audio'
import { fxOn } from '../lib/fx'
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Trophy, Info } from 'lucide-react'

type Kind = 'info' | 'success' | 'achievement'
interface Toast { id: number; kind: Kind; title: string; text?: string }

const Ctx = createContext<(t: Omit<Toast, 'id'>) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const idRef = useRef(0)

  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++idRef.current
    if (t.kind === 'achievement') audio.sfx('achieve')
    setToasts((l) => [...l.slice(-2), { ...t, id }])
    window.setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), 4200)
  }, [])

  const value = useMemo(() => push, [push])

  return (
    <Ctx.Provider value={value}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={fxOn() ? { opacity: 0, y: 24, scale: 0.95 } : { opacity: 0 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              className="surface glow-sm pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl !bg-bg2 px-4 py-3 text-sm shadow-xl"
            >
              <motion.span
                className="mt-0.5 text-accent2"
                initial={fxOn() ? { scale: 0, rotate: t.kind === 'achievement' ? -40 : 0 } : false}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 520, damping: 14, delay: 0.08 }}
              >
                {t.kind === 'achievement' ? <Trophy size={18} /> : t.kind === 'success' ? <CheckCircle2 size={18} /> : <Info size={18} />}
              </motion.span>
              <span>
                <span className="block font-display font-semibold">{t.title}</span>
                {t.text && <span className="block text-muted">{t.text}</span>}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  )
}

export function useToast() {
  return useContext(Ctx)
}
