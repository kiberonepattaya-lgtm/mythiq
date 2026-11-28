import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Crown, Info, Minus, Sparkles, Wallet } from 'lucide-react'
import { Button, Eyebrow, LinkButton, Page } from '../components/ui'
import { CheckoutModal } from '../components/Checkout'
import { Avatar, LockedPreview } from '../components/Perks'
import { PERK_ICONS } from '../components/perkIcons'
import { CatIcon } from '../components/CatIcon'
import { usePro } from '../state/pro'
import { useToast } from '../state/toast'
import { PRO_FACTS } from '../data/proFacts'
import { PRESETS } from '../data/themes'
import {
  AVATARS, CRITTER_CAP, DAY_MS, FRAMES, FREE_DECK, FREE_FAVORITES, PERK_GROUPS, PLANS, PLAN_BY_ID, PREMIUM_PRESETS, PRO_DECK, PRO_PERKS, SURGE,
  TRIAL_DAYS, money, type PerkGroup, type PlanId,
} from '../data/pro'

type Val = string | boolean
const FREE_AVATARS = AVATARS.filter((a) => !a.pro).length

const ROWS: { group: PerkGroup; rows: { label: string; free: Val; pro: Val }[] }[] = [
  { group: 'look', rows: [
    { label: 'Scenes (Cosmos, Deep Sea, Arcade, Forest) & music', free: false, pro: true },
    { label: 'Christmas mode', free: false, pro: true },
    { label: 'Accent palettes', free: `${PRESETS.length}`, pro: `${PRESETS.length + PREMIUM_PRESETS.length}` },
    { label: 'Profile avatars', free: `${FREE_AVATARS}`, pro: `${AVATARS.length}` },
    { label: 'Avatar frames', free: 'Plain', pro: `${FRAMES.length}` },
    { label: 'Custom profile title & Pro badge', free: false, pro: true },
  ] },
  { group: 'play', rows: [
    { label: 'All facts, Real or Fake, Mystery Lab', free: true, pro: true },
    { label: 'Classic, Timed & Blitz trivia', free: true, pro: true },
    { label: 'Full story + Deep dive on every fact', free: 'First 2 sentences', pro: true },
    { label: 'The Vault (rare Pro-only facts)', free: 'Titles only', pro: true },
    { label: 'Marathon, Expert & Boss trivia', free: false, pro: true },
    { label: 'Create your own facts', free: false, pro: true },
    { label: 'Luck Surge', free: `${SURGE.free.ms / 1000}s, ×${SURGE.free.mult}`, pro: `${SURGE.pro.ms / 1000}s, ×${SURGE.pro.mult}` },
    { label: 'Creature XP per day', free: `${CRITTER_CAP.free}`, pro: `${CRITTER_CAP.pro}` },
  ] },
  { group: 'progress', rows: [
    { label: 'Facts of the day', free: '1', pro: '3 + archive' },
    { label: 'Streak freeze (1 missed day a week)', free: false, pro: true },
    { label: 'Smart (spaced-repetition) study', free: false, pro: true },
    { label: 'Stats, milestones & data export', free: false, pro: true },
    { label: 'Saved favorites', free: `Up to ${FREE_FAVORITES}`, pro: 'Unlimited' },
    { label: 'Flashcards per round', free: String(FREE_DECK), pro: String(PRO_DECK) },
  ] },
  { group: 'noads', rows: [
    { label: 'Ad banners', free: 'Yes', pro: 'None' },
    { label: '“Go Pro” popups', free: 'Occasional', pro: 'None' },
  ] },
]

const cell = (v: Val) =>
  v === true ? <Check size={18} className="mx-auto text-good" aria-label="Included" /> : v === false ? <Minus size={18} className="mx-auto text-muted/60" aria-label="Not included" /> : <span className="text-sm">{v}</span>

function daysLeft(ts: number) {
  return Math.max(0, Math.ceil((ts - Date.now()) / DAY_MS))
}

export default function Pro() {
  const pro = usePro()
  const toast = useToast()
  const [buy, setBuy] = useState<PlanId | null>(null)
  const peek = PRO_FACTS.slice(0, 3)

  return (
    <Page>
      <div className="mb-10 text-center">
        <Eyebrow className="mb-3">MYTHIQ Pro</Eyebrow>
        <h1 className="display-l">Reality, <span className="text-gradient">unlocked</span></h1>
        <p className="mx-auto mt-4 max-w-xl text-muted">No ads. A stronger Luck Surge. Your own look. Your own facts. Tougher trivia and a streak that forgives one bad day.</p>
      </div>

      {pro.isPro && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="surface mx-auto mb-10 flex max-w-3xl flex-wrap items-center justify-between gap-4 rounded-3xl border-accent/50 p-6">
          <div className="flex items-center gap-4">
            <Avatar size={52} />
            <div>
              <p className="font-display text-lg font-bold">You’re Pro{pro.source === 'trial' ? ' (free trial)' : pro.plan ? ` · ${PLAN_BY_ID[pro.plan].name}` : ''}</p>
              <p className="text-sm text-muted">
                {pro.source === 'lifetime' ? 'Lifetime access — thank you!' : pro.source === 'trial' && pro.trialEnds ? `Trial ends in ${daysLeft(pro.trialEnds)} day(s). Pick a plan to keep Pro.` : pro.planEnds ? `${pro.autoRenew ? 'Renews' : 'Ends'} in ${daysLeft(pro.planEnds)} day(s).` : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <LinkButton to="/profile" variant="outline" icon={<Crown size={16} />}>Avatar &amp; title</LinkButton>
            <LinkButton to="/wallet" variant="outline" icon={<Wallet size={16} />}>Manage wallet</LinkButton>
          </div>
        </motion.div>
      )}

      {pro.trialAvailable && (
        <div className="surface mx-auto mb-10 flex max-w-3xl flex-wrap items-center justify-between gap-4 rounded-3xl border-accent/50 p-6">
          <div>
            <p className="flex items-center gap-2 font-display text-xl font-bold"><Sparkles size={18} className="text-orange" /> {TRIAL_DAYS} days free</p>
            <p className="text-sm text-muted">Try every Pro feature. No card needed. One trial per account.</p>
          </div>
          <Button size="lg" onClick={() => { pro.startTrial(); toast({ kind: 'success', title: 'Pro trial started', text: `Enjoy ${TRIAL_DAYS} days of MYTHIQ Pro — free.` }) }} icon={<Crown size={17} />}>Start free trial</Button>
        </div>
      )}
      {!pro.trialAvailable && pro.trialUsed && !pro.isPro && <p className="mb-8 text-center text-sm text-muted">Your free trial has ended — pick a plan to bring Pro back.</p>}

      <h2 className="sr-only">Plans</h2>
      <div className="mb-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PLANS.map((p) => {
          const current = pro.plan === p.id && pro.isPro
          const best = p.id === 'yearly'
          return (
            <div key={p.id} className={`surface relative flex flex-col rounded-3xl p-6 ${best ? 'border-accent' : ''}`}>
              {p.badge && <span className="absolute -top-3 left-6 rounded-full bg-orange px-3 py-0.5 font-display text-xs font-bold text-[#1a0d02]">{p.badge}</span>}
              <h3 className="font-display text-xl font-bold">{p.name}</h3>
              <p className="mt-3 font-display text-4xl font-bold">{money(p.price)}<span className="ml-1 text-sm font-medium text-muted">{p.id === 'lifetime' ? 'once' : `/ ${p.period}`}</span></p>
              {p.id === 'yearly' && <p className="mt-1 text-xs text-muted">≈ {money(Math.round(p.price / 12))} / month</p>}
              <p className="mb-6 mt-3 flex-1 text-sm text-muted">{p.blurb}</p>
              <Button variant={best ? 'primary' : 'outline'} disabled={pro.plan === 'lifetime'} onClick={() => setBuy(p.id)}>
                {current ? (p.id === 'lifetime' ? 'Owned' : 'Extend') : `Get ${p.name}`}
              </Button>
            </div>
          )
        })}
      </div>
      <p className="-mt-10 mb-14 flex items-center justify-center gap-2 text-center text-xs text-muted"><Info size={13} aria-hidden /> Prices are in play money. You pay from a virtual wallet funded with a test card; nothing real is charged.</p>

      <h2 className="mb-2 text-center font-display text-3xl font-bold">What you get</h2>
      <p className="mb-8 text-center text-sm text-muted">{PRO_PERKS.length} perks, in four groups.</p>
      <div className="mb-14 space-y-9">
        {PERK_GROUPS.map((g) => (
          <section key={g.id} aria-labelledby={`perk-${g.id}`}>
            <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
              <h3 id={`perk-${g.id}`} className="font-display text-xl font-bold">{g.title}</h3>
              <p className="text-sm text-muted">{g.blurb}</p>
            </div>
            <div className="perk-grid">
              {PRO_PERKS.filter((p) => p.group === g.id).map((p) => {
                const Icon = PERK_ICONS[p.id]
                return (
                  <div key={p.id} className="surface perk-card">
                    <span className="perk-card__icon"><Icon size={18} aria-hidden /></span>
                    <div className="min-w-0">
                      <h4 className="font-display font-semibold">{p.title}</h4>
                      <p className="mt-0.5 text-sm text-muted">{p.text}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        ))}
      </div>

      <h2 className="mb-2 text-center font-display text-3xl font-bold">A peek inside</h2>
      <p className="mb-8 text-center text-sm text-muted">{pro.isPro ? 'Everything below is already yours.' : 'A look at what is behind the lock.'}</p>
      <div className="mb-14 grid gap-4 md:grid-cols-2">
        <LockedPreview locked={!pro.isPro} feature="the Vault" title="The Vault" text="Rare facts with full stories and deep dives.">
          <div className="surface rounded-3xl p-5">
            <h3 className="mb-3 font-display font-semibold">From the Vault</h3>
            <ul className="space-y-3">
              {peek.map((f) => (
                <li key={f.id} className="flex items-start gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent2"><CatIcon cat={f.cat} size={15} /></span>
                  <span className="min-w-0"><span className="block text-sm font-semibold">{f.title}</span><span className="block text-xs text-muted">{f.hook}</span></span>
                </li>
              ))}
            </ul>
            {pro.isPro && <LinkButton to="/vault" size="sm" variant="outline" className="mt-4">Open the Vault</LinkButton>}
          </div>
        </LockedPreview>

        <LockedPreview locked={!pro.isPro} feature="avatars and frames" title="Avatars, frames & a custom title" text="Pick yours on the Profile page.">
          <div className="surface rounded-3xl p-5">
            <h3 className="mb-3 font-display font-semibold">Your profile</h3>
            <div className="mb-4 flex flex-wrap gap-3">
              {FRAMES.slice(1, 5).map((f, i) => <Avatar key={f.id} size={52} avatar={AVATARS[6 + i * 3]} frame={f.id} />)}
            </div>
            <p className="font-display text-lg font-bold">Fact Hunter <span className="pro-pill">Pro</span></p>
            <p className="text-xs text-muted">Level 7 · your own title, avatar and frame</p>
            {pro.isPro && <LinkButton to="/profile" size="sm" variant="outline" className="mt-4">Edit on Profile</LinkButton>}
          </div>
        </LockedPreview>
      </div>

      <h2 className="mb-5 text-center font-display text-3xl font-bold">Free vs Pro</h2>
      <div className="surface mx-auto max-w-3xl overflow-x-auto rounded-3xl">
        <table className="w-full min-w-[30rem] text-left">
          <caption className="sr-only">Free versus Pro</caption>
          <thead>
            <tr className="border-b border-line text-xs uppercase tracking-widest text-muted">
              <th className="p-4 font-semibold">Feature</th>
              <th className="w-28 p-4 text-center font-semibold">Free</th>
              <th className="w-28 p-4 text-center font-semibold text-accent2">Pro</th>
            </tr>
          </thead>
          {ROWS.map((g) => (
            <tbody key={g.group}>
              <tr className="cmp-group"><td colSpan={3}>{PERK_GROUPS.find((x) => x.id === g.group)?.title}</td></tr>
              {g.rows.map((r) => (
                <tr key={r.label} className="border-b border-line last:border-0">
                  <td className="p-4 text-sm">{r.label}</td>
                  <td className="p-4 text-center">{cell(r.free)}</td>
                  <td className="bg-accent/5 p-4 text-center">{cell(r.pro)}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <p className="mx-auto mt-6 max-w-xl text-center text-xs text-muted">Payments here are a simulation: you add a test card, top up a virtual wallet, and pay from it. No real money is charged, and nothing on this site can take a real payment.</p>

      <CheckoutModal planId={buy} onClose={() => setBuy(null)} />
    </Page>
  )
}
