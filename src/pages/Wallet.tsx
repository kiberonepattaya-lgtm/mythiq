import { useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, CreditCard, Crown, History, RotateCcw, Trash2, Wallet as WalletIcon } from 'lucide-react'
import { Button, EmptyState, Eyebrow, LinkButton, Page } from '../components/ui'
import { CardForm } from '../components/Checkout'
import { CardVisual } from '../components/CardVisual'
import { MAX_TOPUP, MAX_WALLET, usePro } from '../state/pro'
import { useToast } from '../state/toast'
import { purchaseToast, useShownBalance } from '../lib/aprilfools'
import { PLAN_BY_ID, money } from '../data/pro'

const AMOUNTS = [500, 1000, 2500, 10000, 50000, 100000]
const fmtDate = (ts: number) => new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export default function Wallet() {
  const pro = usePro()
  const shownWallet = useShownBalance(pro.wallet)
  const toast = useToast()
  const [amount, setAmount] = useState(1000)
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState<'in' | 'out' | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const cents = custom.trim() ? Math.round(parseFloat(custom) * 100) : amount
  const valid = Number.isFinite(cents) && cents >= 100

  const run = async (dir: 'in' | 'out') => {
    setErr(null)
    setBusy(dir)
    try {
      if (dir === 'in') await pro.topUp(cents)
      else await pro.withdraw(cents)
      if (dir === 'in') purchaseToast(toast, { title: `Added ${money(cents)}`, text: 'Simulated transfer.' }, pro.wallet)
      else toast({ kind: 'success', title: `Sent ${money(cents)} to your card`, text: 'Simulated transfer.' })
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }

  const left = pro.planEnds ? Math.max(0, Math.ceil((pro.planEnds - Date.now()) / 864e5)) : null

  return (
    <Page>
      <div className="mb-10">
        <Eyebrow className="mb-3">Wallet</Eyebrow>
        <h1 className="display-l">Your <span className="text-gradient">balance</span></h1>
        <p className="mt-3 max-w-xl text-muted">A virtual wallet for MYTHIQ Pro. Add a test card, move play-money in and out, and pay for plans — all simulated.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <section className="surface glow rounded-3xl p-6" aria-label="Balance">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted"><WalletIcon size={14} /> Available</p>
            <p className="mt-1 font-display text-6xl font-bold text-gradient">{money(pro.wallet)}</p>

            {pro.card ? (
              <>
                <h2 className="mb-2 mt-7 text-xs font-semibold uppercase tracking-widest text-muted">Amount</h2>
                <div className="flex flex-wrap gap-2">
                  {AMOUNTS.map((a) => (
                    <button key={a} type="button" aria-pressed={!custom && amount === a} onClick={() => { setAmount(a); setCustom('') }} className={`rounded-full border px-4 py-2 text-sm transition-colors ${!custom && amount === a ? 'border-accent bg-accent/20' : 'border-line text-muted hover:border-fg/30 hover:text-fg'}`}>{money(a)}</button>
                  ))}
                  <label className="flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-sm">
                    <span className="text-muted">$</span>
                    <input value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, '').slice(0, 7))} inputMode="decimal" placeholder="Other" aria-label="Custom amount in dollars" className="w-20 bg-transparent outline-none" />
                  </label>
                </div>
                {err && <p role="alert" className="mt-3 text-sm text-bad">{err}</p>}
                <div className="mt-5 flex flex-wrap gap-3">
                  <Button onClick={() => run('in')} loading={busy === 'in'} disabled={!valid || busy === 'out' || cents > MAX_TOPUP} icon={<ArrowDownToLine size={16} />}>Add {valid ? money(cents) : 'money'}</Button>
                  <Button variant="outline" onClick={() => run('out')} loading={busy === 'out'} disabled={!valid || busy === 'in' || cents > pro.wallet} icon={<ArrowUpFromLine size={16} />}>Withdraw {valid ? money(cents) : ''}</Button>
                </div>
                <p className="mt-3 text-xs text-muted">Top up to {money(MAX_TOPUP)} at a time. Your wallet holds up to {money(MAX_WALLET)}.</p>
              </>
            ) : (
              <p className="mt-6 text-sm text-muted">Add a test card on the right to put money in your wallet.</p>
            )}
          </section>

          <section className="surface rounded-3xl p-6" aria-label="Subscription">
            <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-bold"><Crown size={18} className="text-accent2" /> Subscription</h2>
            {pro.isPro ? (
              <div className="space-y-3">
                <p>
                  {pro.source === 'trial' && <>Free trial — <b>{pro.trialEnds ? Math.max(0, Math.ceil((pro.trialEnds - Date.now()) / 864e5)) : 0} day(s)</b> left.</>}
                  {pro.source === 'lifetime' && <>Lifetime Pro — never expires.</>}
                  {pro.source === 'plan' && pro.plan && <>{PLAN_BY_ID[pro.plan].name} plan — <b>{left} day(s)</b> left.</>}
                </p>
                {pro.source === 'plan' && (
                  <label className="flex cursor-pointer items-center gap-3 text-sm">
                    <input type="checkbox" checked={pro.autoRenew} onChange={(e) => pro.setAutoRenew(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
                    Auto-renew from wallet when it ends {pro.autoRenew ? '' : '(off — Pro ends on the date above)'}
                  </label>
                )}
                <LinkButton to="/pro" variant="outline" size="sm">Change plan</LinkButton>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted">You’re on the free plan{pro.trialAvailable ? ` — a free ${7}-day trial is waiting.` : '.'}</p>
                <LinkButton to="/pro" icon={<Crown size={16} />}>See plans</LinkButton>
              </div>
            )}
          </section>

          <section className="surface rounded-3xl p-6" aria-label="History">
            <h2 className="mb-4 flex items-center gap-2 font-display text-xl font-bold"><History size={18} className="text-accent2" /> History</h2>
            {pro.history.length === 0 ? (
              <EmptyState icon={<History size={24} />} title="No activity yet" text="Top-ups, withdrawals and purchases show up here." />
            ) : (
              <ul className="divide-y divide-line">
                {pro.history.slice(0, 30).map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                    <span><span className="block font-medium">{t.label}</span><span className="text-xs text-muted">{fmtDate(t.ts)}</span></span>
                    <span className={`shrink-0 font-display font-semibold ${t.amount > 0 ? 'text-good' : t.amount < 0 ? 'text-fg' : 'text-muted'}`}>{t.amount === 0 ? 'Free' : (t.amount > 0 ? '+' : '−') + money(Math.abs(t.amount))}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-4" aria-label="Payment card">
          <section className="surface rounded-3xl p-6">
            <h2 className="mb-4 flex items-center gap-2 font-display text-xl font-bold"><CreditCard size={18} className="text-accent2" /> Test card</h2>
            {pro.card ? (
              <>
                <CardVisual card={pro.card} balance={shownWallet} />
                {pro.card.declines && <p className="mt-3 text-xs text-orange">This is the “declining” test card — top-ups will fail.</p>}
                <Button variant="ghost" size="sm" className="mt-3" onClick={pro.removeCard} icon={<Trash2 size={15} />}>Remove card</Button>
              </>
            ) : (
              <CardForm />
            )}
          </section>
          <button onClick={() => { pro.resetDemo(); toast({ kind: 'info', title: 'Demo reset', text: 'Wallet, card, plan and trial were cleared.' }) }} className="flex items-center gap-2 text-sm text-muted hover:text-fg">
            <RotateCcw size={14} /> Reset demo wallet &amp; plan
          </button>
        </aside>
      </div>
    </Page>
  )
}
