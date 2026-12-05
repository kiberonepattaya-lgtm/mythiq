import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, CreditCard, Crown, FlaskConical, ShieldAlert, Wallet, X } from 'lucide-react'
import { Button } from './ui'
import { usePro } from '../state/pro'
import { useToast } from '../state/toast'
import { Link } from '../lib/router'
import { audio } from '../lib/audio'
import { purchaseToast, useShownBalance } from '../lib/aprilfools'
import { PLAN_BY_ID, TEST_CARDS, formatCardInput, money, type PlanId } from '../data/pro'

const field = 'w-full rounded-xl border border-line bg-fg/5 px-4 py-2.5 text-sm outline-none focus:border-accent'

/** Simulated payment-card form. The full number and CVC are validated, then thrown away. */
export function CardForm({ onDone, submitLabel = 'Save card' }: { onDone?: () => void; submitLabel?: string }) {
  const { addCard } = usePro()
  const toast = useToast()
  const [number, setNumber] = useState('')
  const [holder, setHolder] = useState('')
  const [expiry, setExpiry] = useState('')
  const [cvc, setCvc] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const fill = (n: string) => {
    setNumber(formatCardInput(n))
    setHolder((h) => h || 'Test Student')
    setExpiry('12/34')
    setCvc('123')
    setErr(null)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    setBusy(true)
    try {
      await addCard({ number, holder, expiry, cvc })
      setNumber(''); setCvc('')
      toast({ kind: 'success', title: 'Test card added', text: 'Simulated — no real card is stored.' })
      onDone?.()
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Could not add the card.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <p className="flex items-start gap-2 rounded-xl border border-orange/40 bg-orange/10 p-3 text-xs text-orange">
        <ShieldAlert size={15} className="mt-0.5 shrink-0" />
        <span>Demo only. This is a simulated payment — <b>never enter a real card</b>. Only the brand and last 4 digits are kept on this device.</span>
      </p>
      <label className="block text-xs font-medium text-muted">Card number
        <input value={number} onChange={(e) => setNumber(formatCardInput(e.target.value))} inputMode="numeric" autoComplete="off" placeholder="4242 4242 4242 4242" className={`${field} mt-1 font-mono`} />
      </label>
      <label className="block text-xs font-medium text-muted">Name on card
        <input value={holder} onChange={(e) => setHolder(e.target.value)} autoComplete="off" placeholder="Alex Student" maxLength={40} className={`${field} mt-1`} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs font-medium text-muted">Expiry
          <input value={expiry} onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 4); setExpiry(d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d) }} inputMode="numeric" autoComplete="off" placeholder="MM/YY" maxLength={5} className={`${field} mt-1 font-mono`} />
        </label>
        <label className="block text-xs font-medium text-muted">CVC
          <input value={cvc} onChange={(e) => setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" autoComplete="off" placeholder="123" className={`${field} mt-1 font-mono`} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted">Quick fill:</span>
        <button type="button" onClick={() => fill(TEST_CARDS.visa)} className="rounded-full border border-line px-3 py-1 hover:border-fg/30"><FlaskConical size={11} className="mr-1 inline" />Visa</button>
        <button type="button" onClick={() => fill(TEST_CARDS.mastercard)} className="rounded-full border border-line px-3 py-1 hover:border-fg/30">Mastercard</button>
        <button type="button" onClick={() => fill(TEST_CARDS.decline)} className="rounded-full border border-line px-3 py-1 hover:border-fg/30">Declining card</button>
      </div>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      <Button type="submit" loading={busy} className="w-full" icon={<CreditCard size={16} />}>{submitLabel}</Button>
    </form>
  )
}

/** Pay for a plan from the wallet — adding a card and topping up inline when needed. */
export function CheckoutModal({ planId, onClose }: { planId: PlanId | null; onClose: () => void }) {
  const { wallet, card, topUp, subscribe } = usePro()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const plan = planId ? PLAN_BY_ID[planId] : null

  useEffect(() => { setErr(null); setDone(false); setBusy(false) }, [planId])
  useEffect(() => {
    if (!planId) return
    const on = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [planId, busy, onClose])

  const shownWallet = useShownBalance(wallet)
  const need = plan ? Math.max(0, plan.price - wallet) : 0
  const topAmt = Math.max(100, Math.ceil(need / 100) * 100)

  const pay = async () => {
    if (!plan) return
    setErr(null)
    setBusy(true)
    try {
      if (need > 0) await topUp(topAmt)
      await subscribe(plan.id)
      setDone(true)
      audio.sfx('buy')
      purchaseToast(toast, { title: `Welcome to Pro (${plan.name})`, text: 'Ads are off and every Pro feature is unlocked.' }, wallet)
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Payment failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {plan && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-sm" onClick={() => !busy && onClose()} />
          <motion.div
            role="dialog" aria-modal="true" aria-label={`Checkout: ${plan.name}`}
            initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.97 }}
            className="surface fixed left-1/2 top-1/2 z-[85] max-h-[92vh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto !bg-bg2 p-6 shadow-2xl"
            style={{ borderRadius: '2rem' }}
          >
            <button onClick={onClose} disabled={busy} aria-label="Close checkout" className="absolute right-4 top-4 rounded-full p-2 text-muted hover:bg-fg/10 hover:text-fg"><X size={18} /></button>

            {done ? (
              <div className="py-6 text-center">
                <CheckCircle2 size={46} className="mx-auto mb-3 text-good" />
                <h2 className="display-l !text-3xl">You’re <span className="text-gradient">Pro</span></h2>
                <p className="mx-auto mt-2 max-w-xs text-sm text-muted">{plan.name} plan active. Ads are gone and everything is unlocked.</p>
                <div className="mt-6 flex flex-col gap-2">
                  <Link to="/my-facts" onClick={onClose} className="btn-shine rounded-full bg-accent px-6 py-3 font-display font-semibold text-onaccent glow-sm">Create your first fact</Link>
                  <button onClick={onClose} className="py-1.5 text-sm text-muted hover:text-fg">Close</button>
                </div>
              </div>
            ) : (
              <>
                <h2 className="mb-1 flex items-center gap-2 text-xl font-semibold"><Crown size={19} className="text-accent2" /> Checkout</h2>
                <p className="mb-5 text-sm text-muted">Simulated payment — no real money moves.</p>
                <div className="mb-5 rounded-2xl border border-line p-4">
                  <div className="flex items-baseline justify-between"><span className="font-display font-semibold">MYTHIQ Pro · {plan.name}</span><span className="font-display text-xl font-bold">{money(plan.price)}</span></div>
                  <p className="mt-1 text-xs text-muted">{plan.days === null ? 'One-time payment, yours forever.' : `Renews every ${plan.period} — cancel anytime from your wallet.`}</p>
                  <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm"><span className="flex items-center gap-1.5 text-muted"><Wallet size={14} /> Wallet balance</span><span className="font-medium">{money(shownWallet)}</span></div>
                </div>

                {!card && need > 0 ? (
                  <>
                    <p className="mb-3 text-sm">Add a test card to fund your wallet ({money(topAmt)} needed).</p>
                    <CardForm submitLabel="Save card" />
                  </>
                ) : (
                  <>
                    {need > 0 && <p className="mb-3 rounded-xl bg-accent/10 p-3 text-sm">Your balance is short by <b>{money(need)}</b>. We’ll add <b>{money(topAmt)}</b> from {card?.brand} •••• {card?.last4}, then pay.</p>}
                    {err && <p role="alert" className="mb-3 text-sm text-bad">{err}</p>}
                    <Button size="lg" className="w-full" loading={busy} onClick={pay} icon={<Crown size={17} />}>
                      {need > 0 ? `Add ${money(topAmt)} & pay ${money(plan.price)}` : `Pay ${money(plan.price)} from wallet`}
                    </Button>
                  </>
                )}
              </>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
