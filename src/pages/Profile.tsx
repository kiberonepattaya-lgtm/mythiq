import { useState } from 'react'
import { motion } from 'framer-motion'
import { Award, BookMarked, Download, Brain, CalendarCheck, Check, Compass, Flame, FlaskConical, FolderOpen, Ghost, GraduationCap, Heart, LayoutDashboard, Layers, Lock, LogIn, LogOut, Palette, Plus, ScanSearch, Search, Sparkles, Sun, Target, Trash2, Trophy, X, Zap } from 'lucide-react'
import { FACTS, FACT_BY_ID } from '../data/facts'
import { ACHIEVEMENTS } from '../data/achievements'
import { dailyStreak } from '../lib/daily'
import { Link } from '../lib/router'
import { FactRow } from '../components/FactCards'
import { Button, EmptyState, Eyebrow, LinkButton, Page, ProgressBar, SectionHead } from '../components/ui'
import { useDispatch, useLevel, useProgress } from '../state/progress'
import { useToast } from '../state/toast'
import { CountUp, Reveal } from '../components/Reveal'
import { useAuth } from '../state/auth'
import { usePro } from '../state/pro'
import { useIdentity } from '../state/perks'
import { Avatar, IdentityEditor, ProPill } from '../components/Perks'
import { openUpsell } from '../components/Ads'
import { download } from '../lib/exportData'

const ICONS = { sparkles: Sparkles, compass: Compass, heart: Heart, folder: FolderOpen, check: Check, flame: Flame, target: Target, search: Search, sun: Sun, ghost: Ghost, layers: Layers, zap: Zap }

export default function Profile() {
  const p = useProgress()
  const dispatch = useDispatch()
  const toast = useToast()
  const auth = useAuth()
  const { level, xp, next, pct } = useLevel()
  const [name, setName] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)
  const { isPro, customFacts } = usePro()
  const { effective } = useIdentity()

  const exportProgress = () => {
    if (!isPro) return openUpsell('progress export')
    download('mythiq-progress.json', JSON.stringify({ exportedAt: new Date().toISOString(), level, xp, dailyStreak: streak, progress: p, myFacts: customFacts }, null, 2), 'application/json')
    toast({ kind: 'success', title: 'Progress exported', text: 'Saved as mythiq-progress.json.' })
  }

  const answered = p.stats.rfTotal + p.stats.triviaTotal
  const correct = p.stats.rfCorrect + p.stats.triviaCorrect
  const accuracy = answered ? Math.round((correct / answered) * 100) : null
  const streak = dailyStreak(p.daily)
  const favFacts = p.favorites.map((id) => FACT_BY_ID[id]).filter(Boolean)
  const bestEntries = Object.entries(p.bests).slice(0, 6)

  const stats = [
    { icon: Compass, label: 'Facts discovered', v: `${p.discovered.length}/${FACTS.length}`, c: 'text-accent2' },
    { icon: Check, label: 'Correct answers', v: correct, c: 'text-good' },
    { icon: Target, label: 'Accuracy', v: accuracy === null ? '—' : `${accuracy}%`, c: 'text-cyan' },
    { icon: Heart, label: 'Favorites', v: p.favorites.length, c: 'text-bad' },
    { icon: FlaskConical, label: 'Mysteries solved', v: p.stats.mysterySolved.length, c: 'text-orange' },
    { icon: Flame, label: 'Daily streak', v: streak, c: 'text-orange' },
  ]

  const createCollection = (e: React.FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    dispatch({ t: 'colCreate', id: 'c' + Date.now().toString(36), name: n })
    setName('')
  }

  return (
    <Page>
      {auth.enabled && (
        <div className="surface mb-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
          {auth.user ? (
            <>
              <p className="text-sm text-muted">Signed in as <strong className="text-fg">{auth.user.username}</strong> — {auth.cloud ? 'progress and favorites are saved to your account.' : 'progress and favorites are saved under your account on this device.'}</p>
              <Button variant="outline" size="sm" icon={<LogOut size={15} />} onClick={auth.signOut}>Log out</Button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">Playing as a guest — log in to keep your own progress and favorites.</p>
              <LinkButton to="/login" size="sm" icon={<LogIn size={15} />}>Log in</LinkButton>
            </>
          )}
        </div>
      )}
      <div className="mb-12 grid items-center gap-8 lg:grid-cols-[auto_1fr_auto]">
        <div className="relative mx-auto flex h-36 w-36 items-center justify-center">
          <span className="absolute -right-1 bottom-1 z-10"><Avatar size={44} /></span>
          <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="60" cy="60" r="54" fill="none" stroke="var(--line)" strokeWidth="8" />
            <motion.circle cx="60" cy="60" r="54" fill="none" stroke="var(--accent)" strokeWidth="8" strokeLinecap="round" strokeDasharray={339.3} initial={{ strokeDashoffset: 339.3 }} animate={{ strokeDashoffset: 339.3 * (1 - pct) }} transition={{ duration: 1, ease: 'easeOut' }} />
          </svg>
          <div className="text-center"><p className="text-xs uppercase tracking-widest text-muted">Level</p><p className="font-display text-5xl font-bold"><CountUp value={level} duration={0.9} /></p></div>
        </div>
        <div>
          <Eyebrow className="mb-2">Your progress</Eyebrow>
          <h1 className="display-l mb-3 flex flex-wrap items-center gap-x-3">{effective.title} <span className="text-gradient">#{level}</span>{effective.badge && <ProPill />}</h1>
          <ProgressBar value={pct} className="mb-2 max-w-md" />
          <p className="text-sm text-muted"><CountUp value={xp} duration={1} /> XP · {next - xp} XP to level {level + 1} <span className="opacity-70">(XP is just a friendly tally — no pressure.)</span></p>
        </div>
        <div className="flex flex-wrap gap-2 lg:flex-col">
          <Button variant="outline" icon={<Palette size={16} />} onClick={() => window.dispatchEvent(new Event('mythiq:open-theme'))}>Customize</Button>
          <LinkButton to="/cabinet" variant="outline" icon={<LayoutDashboard size={16} />}>Open Cabinet</LinkButton>
          <LinkButton to="/discover" icon={<Sparkles size={16} />}>Discover</LinkButton>
        </div>
      </div>

      <div className="mb-14 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {stats.map((s, i) => (
          <Reveal key={s.label} index={i}>
            <div className="surface h-full rounded-2xl p-4">
              <s.icon size={20} className={`mb-3 ${s.c}`} />
              <p className="font-display text-3xl font-bold">{typeof s.v === 'number' ? <CountUp value={s.v} /> : s.v}</p>
              <p className="text-xs text-muted">{s.label}</p>
            </div>
          </Reveal>
        ))}
      </div>

      <section className="mb-16">
        <SectionHead eyebrow="Make it yours" title="Avatar & title" />
        <IdentityEditor />
        {isPro && <p className="mt-3 text-xs text-muted">Streak freeze is on: one missed day a week will not break your Daily Challenge streak.</p>}
      </section>

      <section className="mb-16">
        <SectionHead eyebrow={`${p.achievements.length} / ${ACHIEVEMENTS.length} unlocked`} title="Achievements" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ACHIEVEMENTS.map((a, ai) => {
            const on = p.achievements.includes(a.id)
            const Icon = ICONS[a.icon]
            return (
              <Reveal key={a.id} index={ai % 3} y={12} className={`surface flex items-center gap-4 rounded-2xl p-4 ${on ? 'border-accent/50' : 'opacity-60'}`}>
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${on ? 'bg-accent text-onaccent glow-sm' : 'bg-fg/10 text-muted'}`}>{on ? <Icon size={22} /> : <Lock size={18} />}</span>
                <div className="min-w-0">
                  <p className="font-display font-semibold">{a.hidden && !on ? 'Secret achievement' : a.name}</p>
                  <p className="text-xs text-muted">{a.hidden && !on ? '??? Keep exploring. Some things are hidden.' : a.desc}</p>
                </div>
              </Reveal>
            )
          })}
        </div>
      </section>

      <section className="mb-16">
        <SectionHead eyebrow="Learning" title="Collections" />
        <form onSubmit={createCollection} className="mb-5 flex max-w-md gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} placeholder="New collection, e.g. “Space oddities”" aria-label="New collection name" className="surface min-w-0 flex-1 rounded-full px-5 py-3 outline-none placeholder:text-muted focus:border-accent" />
          <Button type="submit" icon={<Plus size={16} />} disabled={!name.trim()}>Create</Button>
        </form>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="surface rounded-3xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-display text-lg font-semibold"><Heart size={18} className="text-bad" /> Favorites <span className="text-sm font-normal text-muted">({favFacts.length})</span></h3>
              {favFacts.length > 0 && <LinkButton to="/flashcards?src=fav" size="sm" variant="outline" icon={<GraduationCap size={15} />}>Study</LinkButton>}
            </div>
            {favFacts.length === 0 ? <p className="text-sm text-muted">Tap the heart on any discovery to save it here.</p> : <div className="space-y-2">{favFacts.slice(0, 5).map((f) => <FactRow key={f.id} fact={f} />)}{favFacts.length > 5 && <Link to="/library" className="block pt-1 text-sm text-accent2">+ {favFacts.length - 5} more in the Library (Favorites filter)</Link>}</div>}
          </div>
          {p.collections.map((c) => (
            <div key={c.id} className="surface rounded-3xl p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="flex min-w-0 items-center gap-2 font-display text-lg font-semibold"><BookMarked size={18} className="shrink-0 text-accent2" /> <span className="truncate">{c.name}</span> <span className="text-sm font-normal text-muted">({c.factIds.length})</span></h3>
                <div className="flex shrink-0 gap-1.5">
                  {c.factIds.length > 0 && <LinkButton to={`/flashcards?col=${c.id}`} size="sm" variant="outline" icon={<GraduationCap size={15} />}>Study</LinkButton>}
                  <button aria-label={`Delete collection ${c.name}`} onClick={() => { dispatch({ t: 'colDelete', id: c.id }); toast({ kind: 'info', title: 'Collection deleted', text: c.name }) }} className="rounded-full p-2 text-muted hover:bg-bad/15 hover:text-bad"><Trash2 size={16} /></button>
                </div>
              </div>
              {c.factIds.length === 0 ? <p className="text-sm text-muted">Empty. Use “Collect” on any fact page to add facts.</p> : (
                <ul className="space-y-1.5">
                  {c.factIds.map((id) => FACT_BY_ID[id]).filter(Boolean).map((f) => (
                    <li key={f.id} className="flex items-center gap-2 rounded-xl px-3 py-2 hover:bg-fg/5">
                      <Link to={`/fact/${f.id}`} className="min-w-0 flex-1 truncate text-sm hover:text-accent2">{f.title}</Link>
                      <button aria-label={`Remove ${f.title} from ${c.name}`} onClick={() => dispatch({ t: 'colToggle', id: c.id, factId: f.id })} className="rounded-full p-1 text-muted hover:text-bad"><X size={14} /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
        {p.collections.length === 0 && favFacts.length === 0 && <div className="mt-5"><EmptyState icon={<FolderOpen size={24} />} title="Build your own library" text="Group facts into collections like “Weird animals” or “Exam ideas” — then turn them into flashcards." /></div>}
      </section>

      <section className="grid gap-10 lg:grid-cols-2">
        <div>
          <SectionHead eyebrow="Recent" title="Quiz history" />
          {p.history.length === 0 ? (
            <EmptyState icon={<Brain size={24} />} title="No games yet" text="Finish a round of Trivia, Real or Fake or the Daily Challenge and it will show up here." action={<LinkButton to="/trivia">Open Trivia Arena</LinkButton>} />
          ) : (
            <ul className="space-y-2">
              {p.history.slice(0, 10).map((h, i) => (
                <li key={i} className="surface flex items-center gap-3 rounded-2xl px-4 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/20 text-accent2">{h.kind === 'realfake' ? <ScanSearch size={17} /> : h.kind === 'daily' ? <CalendarCheck size={17} /> : <Brain size={17} />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{h.label}</p>
                    <p className="text-xs text-muted">{new Date(h.ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                  </div>
                  <span className="font-display font-bold">{h.score}<span className="text-muted">/{h.total}</span></span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <SectionHead eyebrow="Records" title="Personal bests" />
          <div className="surface rounded-3xl p-5">
            <div className="mb-4 flex items-center gap-3"><Trophy className="text-orange" size={20} /><span className="text-sm">Longest Real or Fake streak: <b className="font-display text-lg">{p.stats.rfBestStreak}</b></span></div>
            {bestEntries.length === 0 ? <p className="text-sm text-muted">Finish a quiz to set your first record.</p> : (
              <ul className="space-y-2 text-sm">
                {bestEntries.map(([k, v]) => {
                  const [kind, mode, cat, diff] = k.split(':')
                  return <li key={k} className="flex justify-between gap-3 border-t border-line pt-2"><span className="truncate capitalize text-muted">{kind === 'rf' ? 'Real or Fake' : `Trivia ${mode}`} · {(kind === 'rf' ? mode : cat) === 'all' ? 'all topics' : (kind === 'rf' ? mode : cat)} · {kind === 'rf' ? cat : diff}</span><b className="font-display">{v.score}/{v.total}</b></li>
                })}
              </ul>
            )}
          </div>
          <div className="mt-8">
            <h3 className="mb-2 flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-widest text-muted"><Award size={14} /> Your data</h3>
            <p className="mb-3 text-sm text-muted">Everything is stored on this device only. You can wipe it at any time.</p>
            {confirmReset ? (
              <div className="flex gap-2"><Button variant="orange" size="sm" onClick={() => { dispatch({ t: 'reset' }); setConfirmReset(false); toast({ kind: 'info', title: 'Progress reset' }) }}>Yes, erase my progress</Button><Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>Cancel</Button></div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" icon={<Download size={15} />} onClick={exportProgress}>{isPro ? 'Export progress (JSON)' : 'Export progress (Pro)'}</Button>
                <Button variant="outline" size="sm" icon={<Trash2 size={15} />} onClick={() => setConfirmReset(true)}>Reset progress</Button>
              </div>
            )}
          </div>
        </div>
      </section>
    </Page>
  )
}
