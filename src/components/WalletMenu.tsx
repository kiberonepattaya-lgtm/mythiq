import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Plus, Wallet } from 'lucide-react'
import { CardVisual } from './CardVisual'
import { Link, useRoute } from '../lib/router'
import { usePro } from '../state/pro'
import { useToast } from '../state/toast'
import { audio } from '../lib/audio'
import { purchaseToast, useShownBalance } from '../lib/aprilfools'
import { money } from '../data/pro'

const QUICK = [500, 1000, 2500]

/** Header balance chip → popover with your card and one-tap top-ups. */
export function WalletMenu() {
  const { wallet, card, topUp } = usePro()
  const shownWallet = useShownBalance(wallet)
  const toast = useToast()
  const { path } = useRoute()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<number | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => setOpen(false), [path])
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open])

  const add = async (cents: number) => {
    setErr(null)
    setBusy(cents)
    try {
      await topUp(cents)
      audio.sfx('buy')
      purchaseToast(toast, { title: `Added ${money(cents)}`, text: 'Simulated top-up.' }, wallet)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not add money.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Wallet and card, balance ${money(shownWallet)}`}
        className="flex items-center gap-2 rounded-full border border-line bg-fg/5 py-1.5 pl-2.5 pr-3 text-sm font-medium hover:border-fg/30"
      >
        <Wallet size={16} /> <span className="hidden sm:inline">{money(shownWallet)}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Your card"
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            className="surface absolute right-0 top-full z-[75] mt-2 w-[min(22rem,calc(100vw-2rem))] !bg-bg2 p-4 shadow-2xl"
            style={{ borderRadius: '1.5rem' }}
          >
            <CardVisual card={card} balance={shownWallet} compact />
            {card ? (
              <>
                <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-widest text-muted">Add money</p>
                <div className="grid grid-cols-3 gap-2">
                  {QUICK.map((c) => (
                    <button key={c} onClick={() => add(c)} disabled={busy !== null} className="flex items-center justify-center gap-1 rounded-full border border-line py-2 text-sm font-medium hover:border-accent hover:bg-accent/15 disabled:opacity-50">
                      {busy === c ? <span className="spinner" aria-hidden /> : <Plus size={13} />} {money(c).replace('.00', '')}
                    </button>
                  ))}
                </div>
                {err && <p role="alert" className="mt-2 text-xs text-bad">{err}</p>}
              </>
            ) : (
              <p className="mt-4 text-sm text-muted">Add a test card to put play-money in your wallet.</p>
            )}
            <Link to="/wallet" className="mt-4 flex items-center justify-center gap-1.5 rounded-full bg-accent py-2.5 font-display text-sm font-semibold text-onaccent hover:brightness-110">
              {card ? 'Open wallet' : 'Add a card'} <ArrowRight size={15} />
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
