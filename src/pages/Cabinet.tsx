import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowUpRight, BarChart3, Check, ChevronRight, CreditCard, Crown, Download, Flame, GraduationCap, Heart, LayoutDashboard, LibraryBig,
  LogIn, LogOut, Lock, Moon, PenLine, Search, Settings, ShieldCheck, Snowflake, Sparkles, Sun, Target, Trash2, Trophy, Volume2, Wallet as WalletIcon,
} from 'lucide-react'
import { CATEGORIES } from '../data/categories'
import { ACHIEVEMENTS } from '../data/achievements'
import { FACTS } from '../data/facts'
import { ALL_FACTS, ANY_FACT_BY_ID, isProFact } from '../data/allFacts'
import { PERK_GROUPS, PLAN_BY_ID, PRO_PERKS, money, type PerkId } from '../data/pro'
import type { Fact } from '../data/types'
import { Button, Chip, EmptyState, Eyebrow, LinkButton, Page, ProgressBar, StatusBadge } from '../components/ui'
import { CatIcon } from '../components/CatIcon'
import { InstallRow } from '../components/InstallApp'
import { CountUp, Reveal } from '../components/Reveal'
import { Avatar, IdentityEditor, ProPill } from '../components/Perks'
import { PERK_ICONS } from '../components/perkIcons'
import { openUpsell } from '../components/Ads'
import { TodayQuests } from '../components/QuestParts'
import { Link, useRoute } from '../lib/router'
import { dailyStreak } from '../lib/daily'
import { useShownBalance } from '../lib/aprilfools'
import { download } from '../lib/exportData'
import { normalize } from '../lib/text'
import { useAuth } from '../state/auth'
import { useIdentity } from '../state/perks'
import { usePrefs } from '../state/prefs'
import { usePro } from '../state/pro'
import { useDispatch, useLevel, useProgress } from '../state/progress'
import { useToast } from '../state/toast'

type TabId = 'overview' | 'progress' | 'mine' | 'library' | 'wallet' | 'settings'
const TABS: { id: TabId; label: string; icon: typeof Settings }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'progress', label: 'My progress', icon: Trophy },
  { id: 'mine', label: 'My facts', icon: Heart },
  { id: 'library', label: 'All facts', icon: LibraryBig },
  { id: 'wallet', label: 'Wallet', icon: WalletIcon },
  { id: 'settings', label: 'Settings & account', icon: Settings },
]
const isTab = (v: string | null): v is TabId => !!v && TABS.some((t) => t.id === v)

const PERK_LINK: Partial<Record<PerkId, { to: string; label: string }>> = {
  deep: { to: '/cabinet?tab=library', label: 'Open facts' },
  vault: { to: '/vault', label: 'Open the Vault' },
  trivia: { to: '/trivia', label: 'Play trivia' },
  facts: { to: '/my-facts', label: 'My facts' },
  daily: { to: '/daily', label: 'Daily' },
  study: { to: '/flashcards', label: 'Study' },
  stats: { to: '/stats', label: 'Open stats' },
  avatars: { to: '/cabinet?tab=settings', label: 'Choose' },
  title: { to: '/cabinet?tab=settings', label: 'Choose' },
}

const openSettings = () => window.dispatchEvent(new Event('mythiq:open-theme'))
const fmtDate = (ts: number) => new Date(ts).toLocaleDateString(undefined, { dateStyle: 'medium' })

function Panel({ title, action, children, className = '' }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`cab-panel ${className}`}>
      <header className="cab-panel__head">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  )
}

function Switch({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="cab-setting">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="cab-switch" data-on={on} />
    </div>
  )
}

function Stat({ icon: Icon, label, children, i = 0 }: { icon: typeof Flame; label: string; children: ReactNode; i?: number }) {
  return (
    <Reveal index={i} className="cab-stat">
      <Icon size={18} className="text-accent2" aria-hidden />
      <p className="font-display text-2xl font-bold leading-none">{children}</p>
      <p className="text-xs text-muted">{label}</p>
    </Reveal>
  )
}

/** One fact in a list. Locked Pro facts show the hook only, never the body. */
function FactLine({ fact, locked }: { fact: Fact; locked: boolean }) {
  const pro = isProFact(fact.id)
  return (
    <Link to={`/fact/${fact.id}`} className="cab-row group">
      <span className="cab-row__icon"><CatIcon cat={fact.cat} size={18} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display font-semibold">{fact.title}</span>
        <span className="line-clamp-2 text-sm text-muted">{fact.hook}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5">
        {pro && (locked ? <span className="inline-flex items-center gap-1 text-xs text-muted"><Lock size={12} aria-hidden /> Pro</span> : <ProPill />)}
        <span className="hidden sm:block"><StatusBadge status={fact.status} /></span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-muted group-hover:text-accent2" aria-hidden />
    </Link>
  )
}

const INDEX = ALL_FACTS.map((f) => ({
  f,
  pro: isProFact(f.id),
  teaser: normalize(`${f.title} ${f.hook}`),
  full: normalize(`${f.title} ${f.hook} ${f.body}`),
}))
const PAGE = 24

type Scope = 'all' | 'free' | 'pro'

function AllFacts({ isPro }: { isPro: boolean }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<string>('all')
  const [scope, setScope] = useState<Scope>('all')
  const [shown, setShown] = useState(PAGE)

  useEffect(() => setShown(PAGE), [q, cat, scope])

  const list = useMemo(() => {
    const terms = normalize(q).split(' ').filter(Boolean)
    return INDEX.filter((x) => {
      if (cat !== 'all' && x.f.cat !== cat) return false
      if (scope === 'free' && x.pro) return false
      if (scope === 'pro' && !x.pro) return false
      // Locked facts are searched by title and hook only, so a search can never leak the body.
      const hay = x.pro && !isPro ? x.teaser : x.full
      return terms.every((t) => hay.includes(t))
    })
  }, [q, cat, scope, isPro])

  const proCount = ALL_FACTS.length - FACTS.length

  return (
    <div>
      {!isPro && (
        <div className="cab-callout mb-5">
          <div className="min-w-0">
            <p className="font-display font-semibold">{proCount} Pro facts are waiting</p>
            <p className="text-sm text-muted">You can see each hook below. The full story, source and deep dive open with Pro.</p>
          </div>
          <LinkButton to="/pro" icon={<Crown size={16} />}>Get Pro</LinkButton>
        </div>
      )}
      {isPro && (
        <p className="mb-5 flex items-center gap-2 text-sm text-muted"><ShieldCheck size={16} className="text-good" aria-hidden /> Everything is open: {FACTS.length} library facts and {proCount} Pro facts with deep dives.</p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="cab-search">
          <Search size={15} className="text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all facts" aria-label="Search all facts" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted" />
        </label>
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category" className="cab-select">
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="flex gap-1.5" role="group" aria-label="Which facts">
          <Chip active={scope === 'all'} onClick={() => setScope('all')}>All</Chip>
          <Chip active={scope === 'free'} onClick={() => setScope('free')}>Library</Chip>
          <Chip active={scope === 'pro'} onClick={() => setScope('pro')}>Pro</Chip>
        </div>
      </div>

      <p className="mb-3 text-xs text-muted" aria-live="polite">{list.length} {list.length === 1 ? 'fact' : 'facts'}</p>
      {list.length === 0 ? (
        <EmptyState icon={<Search size={24} />} title="Nothing matches" text="Try fewer words or another category." action={<Button variant="outline" onClick={() => { setQ(''); setCat('all'); setScope('all') }}>Clear filters</Button>} />
      ) : (
        <ul className="grid gap-2 lg:grid-cols-2">
          {list.slice(0, shown).map(({ f, pro }) => <li key={f.id}><FactLine fact={f} locked={pro && !isPro} /></li>)}
        </ul>
      )}
      {list.length > shown && <div className="mt-5 text-center"><Button variant="outline" onClick={() => setShown((n) => n + PAGE)}>Show more ({list.length - shown} left)</Button></div>}
    </div>
  )
}

export default function Cabinet() {
  const { query } = useRoute()
  const p = useProgress()
  const dispatch = useDispatch()
  const toast = useToast()
  const auth = useAuth()
  const pro = usePro()
  const shownWallet = useShownBalance(pro.wallet)
  const { isPro } = pro
  const { level, xp, next, pct } = useLevel()
  const { effective } = useIdentity()
  const { prefs, setFocus, setSfx, setMusic, setMode } = usePrefs()
  const [tab, setTab] = useState<TabId>(() => (isTab(query.get('tab')) ? (query.get('tab') as TabId) : 'overview'))
  const [confirmReset, setConfirmReset] = useState(false)

  const qTab = query.get('tab')
  useEffect(() => { if (isTab(qTab)) setTab(qTab) }, [qTab])

  const streak = dailyStreak(p.daily)
  const answered = p.stats.rfTotal + p.stats.triviaTotal
  const correct = p.stats.rfCorrect + p.stats.triviaCorrect
  const accuracy = answered ? Math.round((correct / answered) * 100) : null
  const favFacts = p.favorites.map((id) => ANY_FACT_BY_ID(id)).filter((f): f is Fact => !!f)
  const plan = pro.plan ? PLAN_BY_ID[pro.plan] : null
  const left = pro.planEnds ? Math.max(0, Math.ceil((pro.planEnds - Date.now()) / 864e5)) : null

  const proLine = !isPro
    ? 'Free plan'
    : pro.source === 'lifetime' ? 'Lifetime Pro, no renewal'
    : pro.source === 'trial' && pro.trialEnds ? `Free trial, ends ${fmtDate(pro.trialEnds)}`
    : plan && pro.planEnds ? `${plan.name} plan, ${pro.autoRenew ? 'renews' : 'ends'} ${fmtDate(pro.planEnds)}${left !== null ? ` (${left} day${left === 1 ? '' : 's'})` : ''}`
    : 'Pro is active'

  const onTabKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab)
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const n = TABS[(i + d + TABS.length) % TABS.length].id
    setTab(n)
    document.getElementById(`cab-tab-${n}`)?.focus()
  }

  const exportProgress = () => {
    if (!isPro) return openUpsell('progress export')
    download('mythiq-progress.json', JSON.stringify({ exportedAt: new Date().toISOString(), level, xp, dailyStreak: streak, progress: p, myFacts: pro.customFacts }, null, 2), 'application/json')
    toast({ kind: 'success', title: 'Progress exported', text: 'Saved as mythiq-progress.json.' })
  }

  return (
    <Page>
      <div className="cab-hero">
        <Avatar size={84} />
        <div className="min-w-0 flex-1">
          <Eyebrow className="mb-1">Personal cabinet</Eyebrow>
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-3xl font-bold sm:text-4xl">
            <span className="truncate">{auth.user ? auth.user.username : 'Guest explorer'}</span>
            {effective.badge && <ProPill />}
          </h1>
          <p className="text-sm text-muted">{effective.title} · Level {level} · {proLine}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon={<Settings size={15} />} onClick={openSettings}>Settings</Button>
          <LinkButton to="/profile" size="sm" variant="ghost">Profile page</LinkButton>
        </div>
      </div>

      <div className="cab-tabs" role="tablist" aria-label="Cabinet sections" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button key={t.id} id={`cab-tab-${t.id}`} role="tab" type="button" aria-selected={tab === t.id} aria-controls="cab-panel" tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)} className="cab-tab">
            <t.icon size={16} aria-hidden /> <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div id="cab-panel" role="tabpanel" aria-labelledby={`cab-tab-${tab}`} className="cab-body">
        {tab === 'overview' && (
          <div className="space-y-5">
            <div className="cab-stats">
              <Stat icon={Sparkles} label={`Level · ${next - xp} XP to ${level + 1}`} i={0}><CountUp value={level} /></Stat>
              <Stat icon={Target} label="Total XP" i={1}><CountUp value={xp} /></Stat>
              <Stat icon={Flame} label="Daily streak" i={2}><CountUp value={streak} /></Stat>
              <Stat icon={WalletIcon} label="Wallet (play money)" i={3}><CountUp value={shownWallet} format={money} /></Stat>
            </div>
            <ProgressBar value={pct} className="max-w-xl" />

            <TodayQuests />

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Pro status" action={isPro ? <ProPill /> : undefined}>
                <p className="mb-1 font-medium">{proLine}</p>
                {isPro ? (
                  <p className="mb-4 text-sm text-muted">All facts, deep dives and perks are open to you. Nothing is locked.</p>
                ) : (
                  <p className="mb-4 text-sm text-muted">Pro unlocks every fact with deep dives, the Vault, themes, streak freeze and more.{pro.trialAvailable ? ' You can start a free trial.' : ''}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  <LinkButton to="/pro" variant={isPro ? 'outline' : 'orange'} size="sm" icon={<Crown size={15} />}>{isPro ? 'Manage plan' : pro.trialAvailable ? 'Start free trial' : 'Get Pro'}</LinkButton>
                  <LinkButton to="/wallet" variant="outline" size="sm" icon={<WalletIcon size={15} />}>Wallet</LinkButton>
                </div>
              </Panel>
              <Panel title="Quick links">
                <ul className="cab-links">
                  {([
                    ['/discover', 'Discover something new', Sparkles],
                    ['/daily', 'Today’s daily challenge', Flame],
                    ['/leaderboard', 'Leaderboards', Trophy],
                    ['/cabinet?tab=library', 'Browse all facts', LibraryBig],
                    ['/vault', 'The Vault', Crown],
                    ['/stats', 'Stats', BarChart3],
                  ] as const).map(([to, label, Icon]) => (
                    <li key={to}><Link to={to}><Icon size={16} className="text-accent2" aria-hidden /> {label} <ArrowUpRight size={14} className="ml-auto text-muted" aria-hidden /></Link></li>
                  ))}
                </ul>
              </Panel>
            </div>

            <Panel title={isPro ? 'Your Pro perks' : 'What Pro includes'} action={!isPro ? <LinkButton to="/pro" size="sm" variant="orange" icon={<Crown size={14} />}>Get Pro</LinkButton> : undefined}>
              <div className="space-y-5">
                {PERK_GROUPS.map((g) => (
                  <div key={g.id}>
                    <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted">{g.title}</h3>
                    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {PRO_PERKS.filter((x) => x.group === g.id).map((perk) => {
                        const Icon = PERK_ICONS[perk.id]
                        const link = PERK_LINK[perk.id]
                        return (
                          <li key={perk.id} className={`cab-perk ${isPro ? '' : 'is-off'}`}>
                            <span className="cab-perk__icon"><Icon size={16} aria-hidden /></span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5 font-medium">{perk.title}{isPro && <Check size={13} className="text-good" aria-label="Active" />}</span>
                              <span className="block text-xs text-muted">{perk.text}</span>
                              {isPro && link && <Link to={link.to} className="mt-1 inline-block text-xs font-medium text-accent2 hover:underline">{link.label}</Link>}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        )}

        {tab === 'progress' && (
          <div className="space-y-5">
            <div className="cab-stats">
              <Stat icon={Sparkles} label="Facts discovered" i={0}>{p.discovered.filter((id) => !isProFact(id)).length}<span className="text-base text-muted">/{FACTS.length}</span></Stat>
              <Stat icon={Check} label="Correct answers" i={1}><CountUp value={correct} /></Stat>
              <Stat icon={Target} label="Accuracy" i={2}>{accuracy === null ? '—' : `${accuracy}%`}</Stat>
              <Stat icon={Trophy} label="Mysteries solved" i={3}><CountUp value={p.stats.mysterySolved.length} /></Stat>
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Daily streak">
                <p className="mb-3 flex items-baseline gap-2"><Flame className="self-center text-orange" size={22} aria-hidden /><span className="font-display text-4xl font-bold"><CountUp value={streak} /></span><span className="text-muted">day{streak === 1 ? '' : 's'} in a row</span></p>
                <div className="cab-note">
                  <Snowflake size={16} className="shrink-0 text-cyan" aria-hidden />
                  {isPro ? (
                    <p className="text-sm">Streak freeze is on: one missed day a week will not break your streak.</p>
                  ) : (
                    <p className="text-sm text-muted">Streak freeze (Pro) forgives one missed day a week. <button type="button" onClick={() => openUpsell('streak freeze')} className="font-medium text-accent2 hover:underline">See Pro</button></p>
                  )}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <LinkButton to="/daily" size="sm">Play today’s challenge</LinkButton>
                  <LinkButton to="/stats" size="sm" variant="outline" icon={<BarChart3 size={15} />}>Full stats</LinkButton>
                </div>
              </Panel>
              <Panel title={`Achievements · ${p.achievements.length}/${ACHIEVEMENTS.length}`} action={<Link to="/profile" className="text-sm text-accent2 hover:underline">All</Link>}>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {ACHIEVEMENTS.map((a) => {
                    const on = p.achievements.includes(a.id)
                    return (
                      <li key={a.id} className={`cab-ach ${on ? 'is-on' : ''}`} title={a.hidden && !on ? 'Secret achievement' : a.desc}>
                        <span aria-hidden>{on ? <Check size={14} /> : <Lock size={13} />}</span>
                        <span className="min-w-0 truncate">{a.hidden && !on ? '???' : a.name}</span>
                      </li>
                    )
                  })}
                </ul>
              </Panel>
            </div>
            <Panel title="Recent games">
              {p.history.length === 0 ? <p className="text-sm text-muted">No games yet. Finish a round of Trivia, Real or Fake or the Daily and it appears here.</p> : (
                <ul className="divide-y divide-[var(--line)]">
                  {p.history.slice(0, 6).map((h, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0 truncate">{h.label} <span className="text-muted">· {new Date(h.ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></span>
                      <b className="font-display">{h.score}<span className="text-muted">/{h.total}</span></b>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        )}

        {tab === 'mine' && (
          <div className="space-y-5">
            <Panel title={<>Saved facts <span className="text-sm font-normal text-muted">({favFacts.length})</span></>} action={favFacts.length > 0 ? <LinkButton to="/flashcards?src=fav" size="sm" variant="outline" icon={<GraduationCap size={15} />}>Study</LinkButton> : undefined}>
              {favFacts.length === 0 ? (
                <p className="text-sm text-muted">Tap the heart on any fact to keep it here. {isPro ? 'You can save as many as you like.' : 'Free accounts can save a few; Pro is unlimited.'}</p>
              ) : (
                <ul className="grid gap-2 lg:grid-cols-2">{favFacts.map((f) => <li key={f.id}><FactLine fact={f} locked={isProFact(f.id) && !isPro} /></li>)}</ul>
              )}
            </Panel>
            <Panel title={<>Collections <span className="text-sm font-normal text-muted">({p.collections.length})</span></>} action={<Link to="/profile" className="text-sm text-accent2 hover:underline">Manage</Link>}>
              {p.collections.length === 0 ? <p className="text-sm text-muted">Group facts into collections from any fact page with “Collect”.</p> : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {p.collections.map((c) => (
                    <li key={c.id} className="cab-row !cursor-default">
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span><span className="text-xs text-muted">{c.factIds.length} fact{c.factIds.length === 1 ? '' : 's'}</span></span>
                      {c.factIds.length > 0 && <LinkButton to={`/flashcards?col=${c.id}`} size="sm" variant="outline">Study</LinkButton>}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title={<>My own facts <span className="text-sm font-normal text-muted">({pro.customFacts.length})</span></>} action={<LinkButton to="/my-facts" size="sm" variant="outline" icon={<PenLine size={15} />}>{isPro ? 'Open My facts' : 'My facts (Pro)'}</LinkButton>}>
              {pro.customFacts.length === 0 ? (
                <p className="text-sm text-muted">{isPro ? 'Write your own facts and keep them on this device.' : 'Writing and keeping your own facts is a Pro perk.'}</p>
              ) : (
                <ul className="divide-y divide-[var(--line)]">{pro.customFacts.slice(0, 5).map((f) => <li key={f.id} className="py-2 text-sm"><span className="font-medium">{f.title}</span></li>)}</ul>
              )}
            </Panel>
          </div>
        )}

        {tab === 'library' && <AllFacts isPro={isPro} />}

        {tab === 'wallet' && (
          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Wallet" action={<span className="text-xs text-muted">Simulated play money</span>}>
              <p className="font-display text-4xl font-bold"><CountUp value={shownWallet} format={money} /></p>
              <p className="mb-4 mt-1 flex items-center gap-2 text-sm text-muted"><CreditCard size={15} aria-hidden />{pro.card ? `${pro.card.brand} •••• ${pro.card.last4}` : 'No card added yet'}</p>
              <div className="flex flex-wrap gap-2">
                <LinkButton to="/wallet" size="sm" icon={<WalletIcon size={15} />}>{pro.card ? 'Add or withdraw funds' : 'Add a card'}</LinkButton>
                <LinkButton to="/pro" size="sm" variant="outline" icon={<Crown size={15} />}>{isPro ? 'Manage plan' : 'Get Pro'}</LinkButton>
              </div>
            </Panel>
            <Panel title="Subscription">
              <p className="mb-1 font-medium">{proLine}</p>
              {plan && plan.id !== 'lifetime' && isPro && pro.source === 'plan' && (
                <div className="mt-3"><Switch label="Auto-renew" hint={`Renews at ${money(plan.price)} from your wallet.`} on={pro.autoRenew} onChange={pro.setAutoRenew} /></div>
              )}
              {!isPro && <p className="text-sm text-muted">No active plan. Pro costs from {money(PLAN_BY_ID.weekly.price)} a week, paid from the play-money wallet.</p>}
            </Panel>
            <Panel title="Recent activity" className="lg:col-span-2">
              {pro.history.length === 0 ? <p className="text-sm text-muted">No transactions yet.</p> : (
                <ul className="divide-y divide-[var(--line)]">
                  {pro.history.slice(0, 5).map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0 truncate">{t.label} <span className="text-muted">· {fmtDate(t.ts)}</span></span>
                      <b className={`font-display ${t.amount > 0 ? 'text-good' : ''}`}>{t.amount > 0 ? '+' : ''}{money(t.amount)}</b>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        )}

        {tab === 'settings' && (
          <div className="space-y-5">
            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Settings" action={<Button size="sm" variant="outline" icon={<Settings size={15} />} onClick={openSettings}>Open Settings panel</Button>}>
                <Switch label="Focus mode" hint="Plain background, no effects, no animation, no sound." on={prefs.focus} onChange={setFocus} />
                <Switch label="Sound effects" hint="Clicks and rewards." on={prefs.sfx} onChange={setSfx} />
                {!prefs.focus && <Switch label="Background music" on={prefs.music} onChange={setMusic} />}
                <div className="cab-setting">
                  <div><p className="font-medium">Theme</p><p className="text-xs text-muted">Colors, scenes and effects are in the Settings panel.</p></div>
                  <div className="flex gap-1.5" role="group" aria-label="Light or dark">
                    <Chip active={prefs.mode === 'dark'} onClick={() => setMode('dark')}><Moon size={14} aria-hidden /> Dark</Chip>
                    <Chip active={prefs.mode === 'light'} onClick={() => setMode('light')}><Sun size={14} aria-hidden /> Light</Chip>
                  </div>
                </div>
                <p className="mt-2 flex items-center gap-2 text-xs text-muted"><Volume2 size={13} aria-hidden /> Volume and the rest live in the Settings panel.</p>
                <InstallRow />
              </Panel>
              <Panel title="Account">
                {auth.enabled ? (
                  auth.user ? (
                    <>
                      <p className="mb-3 text-sm text-muted">Signed in as <strong className="text-fg">{auth.user.username}</strong>. {auth.cloud ? 'Progress is saved to your account.' : 'Progress is saved under your account on this device.'}</p>
                      <Button variant="outline" size="sm" icon={<LogOut size={15} />} onClick={auth.signOut}>Log out</Button>
                    </>
                  ) : (
                    <>
                      <p className="mb-3 text-sm text-muted">You are playing as a guest. Log in to keep your own progress and favorites.</p>
                      <LinkButton to="/login" size="sm" icon={<LogIn size={15} />}>Log in</LinkButton>
                    </>
                  )
                ) : <p className="text-sm text-muted">Accounts are off. Everything is stored on this device.</p>}

                <h3 className="mb-2 mt-6 text-[11px] font-semibold uppercase tracking-widest text-muted">Your data</h3>
                {confirmReset ? (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="orange" size="sm" onClick={() => { dispatch({ t: 'reset' }); setConfirmReset(false); toast({ kind: 'info', title: 'Progress reset' }) }}>Yes, erase my progress</Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>Cancel</Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" icon={<Download size={15} />} onClick={exportProgress}>{isPro ? 'Export progress (JSON)' : 'Export progress (Pro)'}</Button>
                    <Button variant="outline" size="sm" icon={<Trash2 size={15} />} onClick={() => setConfirmReset(true)}>Reset progress</Button>
                  </div>
                )}
              </Panel>
            </div>
            <section aria-label="Avatar and title">
              <h2 className="mb-3 font-display text-lg font-semibold">Avatar &amp; title</h2>
              <IdentityEditor />
            </section>
          </div>
        )}
      </div>
    </Page>
  )
}
