import { useState } from 'react'
import { motion } from 'framer-motion'
import { CreditCard, RotateCw } from 'lucide-react'
import type { Card } from '../state/pro'
import { money } from '../data/pro'

/** A flippable bank-card graphic. Click (or press Enter) to see the back. Demo data only. */
export function CardVisual({ card, balance, compact = false }: { card: Card | null; balance: number; compact?: boolean }) {
  const [back, setBack] = useState(false)
  const face = 'absolute inset-0 flex flex-col justify-between overflow-hidden p-5 text-white [backface-visibility:hidden]'
  const bg = card ? 'linear-gradient(135deg, var(--accent), #1b1340 85%)' : 'linear-gradient(135deg, rgb(255 255 255 / 0.1), rgb(255 255 255 / 0.03))'
  return (
    <div className="[perspective:1100px]">
      <button
        type="button"
        onClick={() => setBack((b) => !b)}
        aria-label={back ? 'Show card front' : 'Show card back'}
        className={`relative block w-full ${compact ? 'h-44' : 'h-52'} rounded-[1.4rem] text-left`}
      >
        <motion.div className="absolute inset-0" animate={{ rotateY: back ? 180 : 0 }} transition={{ type: 'spring', stiffness: 130, damping: 18 }} style={{ transformStyle: 'preserve-3d' }}>
          <div className={`${face} rounded-[1.4rem] border border-white/20 shadow-xl`} style={{ background: bg }}>
            <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
            <div aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[linear-gradient(115deg,transparent_30%,rgb(255_255_255/0.13)_45%,transparent_62%)] shadow-[inset_0_1px_0_rgb(255_255_255/0.3)]" />
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-bold uppercase tracking-widest opacity-90">MYTHIQ Pay</span>
              <span className="flex items-center gap-1 text-[11px] uppercase tracking-widest opacity-80">{card ? card.brand : 'No card'} <RotateCw size={11} /></span>
            </div>
            <div>
              <div className="mb-2 h-7 w-10 rounded-md bg-gradient-to-br from-amber-200 to-amber-500/80" aria-hidden />
              <p className="font-mono text-lg tracking-[0.18em]">{card ? `•••• •••• •••• ${card.last4}` : '•••• •••• •••• ••••'}</p>
            </div>
            <div className="flex items-end justify-between text-xs">
              <span className="max-w-[55%] truncate uppercase opacity-90">{card ? card.holder : 'Add a test card'}</span>
              <span className="text-right"><span className="block text-[10px] uppercase opacity-70">Balance</span><b className="font-display text-xl">{money(balance)}</b></span>
            </div>
          </div>
          <div className={`${face} rounded-[1.4rem] border border-white/20 !p-0 shadow-xl`} style={{ background: bg, transform: 'rotateY(180deg)' }}>
            <div className="mt-6 h-10 w-full bg-black/70" aria-hidden />
            <div className="flex flex-1 flex-col justify-between p-5">
              <div className="flex items-center gap-3"><span className="h-8 flex-1 rounded bg-white/85" aria-hidden /><span className="rounded bg-white px-2 py-1 font-mono text-sm text-black">•••</span></div>
              <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest opacity-80"><CreditCard size={12} /> Test card · demo only · not a real card</p>
            </div>
          </div>
        </motion.div>
      </button>
    </div>
  )
}
