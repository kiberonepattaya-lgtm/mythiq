import { useMemo } from 'react'
import { Award, BarChart3, Crown, Download, Flame, Lock, Target, TrendingUp } from 'lucide-react'
import { Button, Eyebrow, LinkButton, Page, ProgressBar } from '../components/ui'
import { CatIcon } from '../components/CatIcon'
import { CATEGORIES } from '../data/categories'
import { FACTS, FACT_BY_ID } from '../data/facts'
import { dailyStreak } from '../lib/daily'
import { download, factsToMarkdown } from '../lib/exportData'
import { useLevel, useProgress } from '../state/progress'
import { usePro } from '../state/pro'
import { openUpsell } from '../components/Ads'
import { CountUp, Reveal } from '../components/Reveal'

const DAY = 864e5
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)

export default function Stats() {
  const p = useProgress()
  const { level, pct: lvlPct, next } = useLevel()
  const { isPro, srs } = usePro()

  const data = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const days = Array.from({ length: 14 }, (_, i) => {
      const start = today.getTime() - (13 - i) * DAY
      const n = p.history.filter((h) => h.ts >= start && h.ts < start + DAY).length
      return { label: new Date(start).toLocaleDateString(undefined, { weekday: 'narrow' }), n }
    })
    const recent = p.history.slice(-12).map((h) => pct(h.score, h.total))
    const byCat = CATEGORIES.map((c) => {
      const total = FACTS.filter((f) => f.cat === c.id).length
      const seen = p.discovered.filter((id) => FACT_BY_ID[id]?.cat === c.id).length
      return { c, total, seen }
    }).filter((x) => x.total > 0)
    const streak = dailyStreak(p.daily)
    const now = Date.now()
    const due = FACTS.filter((f) => !srs[f.id] || srs[f.id].due <= now).length
    const mastered = Object.values(srs).filter((s) => s.box >= 4).length
    return { days, recent, byCat, streak, due, mastered }
  }, [p.history, p.discovered, p.daily, srs])

  const s = p.stats
  const triAcc = pct(s.triviaCorrect, s.triviaTotal)
  const rfAcc = pct(s.rfCorrect, s.rfTotal)
  const maxDay = Math.max(1, ...data.days.map((d) => d.n))

  const badges = [
    { id: 'c100', name: 'Century', hint: '100 correct trivia answers', ok: s.triviaCorrect >= 100 },
    { id: 'arch', name: 'Archivist', hint: 'Discover 50 facts', ok: p.discovered.length >= 50 },
    { id: 'sharp', name: 'Sharpshooter', hint: '90%+ trivia accuracy over 50 answers', ok: s.triviaTotal >= 50 && triAcc >= 90 },
    { id: 'streak', name: 'On fire', hint: '7-day daily streak', ok: data.streak >= 7 },
    { id: 'myth', name: 'Myth hunter', hint: 'Get 25 Real or Fake right', ok: s.rfCorrect >= 25 },
    { id: 'scholar', name: 'Scholar', hint: 'Master 20 flashcards', ok: data.mastered >= 20 },
  ]

  const line = data.recent.length > 1
    ? data.recent.map((v, i) => `${(i / (data.recent.length - 1)) * 280 + 10},${70 - (v / 100) * 60}`).join(' ')
    : ''

  const exportProgress = () => download('mythiq-progress.json', JSON.stringify({ exportedAt: new Date().toISOString(), level, xp: p.xp, stats: p.stats, discovered: p.discovered, favorites: p.favorites, history: p.history, srs }, null, 2), 'application/json')
  const exportFavs = () => download('mythiq-favorites.md', factsToMarkdown('My MYTHIQ favorites', p.favorites.map((id) => FACT_BY_ID[id]).filter(Boolean)), 'text/markdown')

  return (
    <Page>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow className="mb-3">Pro · Insights</Eyebrow>
          <h1 className="display-l">Your <span className="text-gradient">stats</span></h1>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" icon={<Download size={15} />} onClick={isPro ? exportProgress : () => openUpsell('data export')}>Progress (JSON)</Button>
          <Button variant="outline" size="sm" icon={<Download size={15} />} onClick={isPro ? exportFavs : () => openUpsell('data export')}>Favorites (MD)</Button>
        </div>
      </div>

      <div className="relative">
        <div className={isPro ? '' : 'pointer-events-none select-none blur-[7px]'} aria-hidden={!isPro}>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { l: 'Level', v: <CountUp value={level} />, sub: <ProgressBar value={lvlPct} className="mt-2" />, i: <TrendingUp size={16} /> },
              { l: 'Facts discovered', v: <><CountUp value={p.discovered.length} />/{FACTS.length}</>, sub: <span className="text-xs text-muted">{pct(p.discovered.length, FACTS.length)}% of the library</span>, i: <BarChart3 size={16} /> },
              { l: 'Daily streak', v: <CountUp value={data.streak} />, sub: <span className="text-xs text-muted">days in a row</span>, i: <Flame size={16} /> },
              { l: 'XP', v: <CountUp value={p.xp} duration={1} />, sub: <span className="text-xs text-muted">{Math.max(0, next - p.xp)} to next level</span>, i: <Target size={16} /> },
            ].map((c, idx) => (
              <Reveal key={c.l} index={idx}>
                <div className="surface h-full rounded-3xl p-5">
                  <p className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted">{c.i} {c.l}</p>
                  <p className="font-display text-4xl font-bold">{c.v}</p>
                  {c.sub}
                </div>
              </Reveal>
            ))}
          </div>

          <div className="mb-6 grid gap-6 lg:grid-cols-2">
            <Reveal as="section" label="Activity" className="surface rounded-3xl p-5">
              <h2 className="mb-4 font-display text-lg font-bold">Rounds played · last 14 days</h2>
              <svg viewBox="0 0 300 90" className="w-full" role="img" aria-label="Rounds per day">
                {data.days.map((d, i) => {
                  const h = (d.n / maxDay) * 62
                  return (
                    <g key={i}>
                      <rect className="bar-grow" style={{ animationDelay: `${i * 0.03}s` }} x={i * 21 + 4} y={70 - h} width={14} height={Math.max(h, 2)} rx={4} fill="var(--accent)" opacity={d.n ? 1 : 0.25} />
                      <text x={i * 21 + 11} y={85} textAnchor="middle" fontSize={8} fill="var(--muted)">{d.label}</text>
                    </g>
                  )
                })}
              </svg>
            </Reveal>
            <Reveal as="section" index={1} label="Recent scores" className="surface rounded-3xl p-5">
              <h2 className="mb-4 font-display text-lg font-bold">Recent scores (%)</h2>
              {line ? (
                <svg viewBox="0 0 300 80" className="w-full" role="img" aria-label="Recent quiz scores">
                  <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
                  {data.recent.map((v, i) => <circle key={i} cx={(i / (data.recent.length - 1)) * 280 + 10} cy={70 - (v / 100) * 60} r={3} fill="var(--accent2)" />)}
                </svg>
              ) : <p className="py-6 text-sm text-muted">Play a couple of rounds to see your trend.</p>}
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted">Trivia accuracy</span><ProgressBar value={triAcc / 100} className="mt-1" /><b>{s.triviaTotal ? `${triAcc}%` : '—'}</b></div>
                <div><span className="text-muted">Real or Fake accuracy</span><ProgressBar value={rfAcc / 100} className="mt-1" /><b>{s.rfTotal ? `${rfAcc}%` : '—'}</b></div>
              </div>
            </Reveal>
          </div>

          <div className="mb-6 grid gap-6 lg:grid-cols-2">
            <Reveal as="section" label="Discovery by category" className="surface rounded-3xl p-5">
              <h2 className="mb-4 font-display text-lg font-bold">Discovery by topic</h2>
              <ul className="space-y-2.5">
                {data.byCat.map(({ c, total, seen }) => (
                  <li key={c.id} className="flex items-center gap-3 text-sm">
                    <span className="flex w-40 shrink-0 items-center gap-2 truncate"><CatIcon cat={c.id} size={14} /> {c.name}</span>
                    <ProgressBar value={seen / total} className="flex-1" />
                    <span className="w-12 text-right text-xs text-muted">{seen}/{total}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal as="section" index={1} label="Milestones" className="surface rounded-3xl p-5">
              <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-bold"><Award size={18} className="text-accent2" /> Pro milestones</h2>
              <ul className="grid grid-cols-2 gap-3">
                {badges.map((b, bi) => (
                  <Reveal as="li" key={b.id} index={bi} y={10} className={`rounded-2xl border p-3 text-sm ${b.ok ? 'border-orange/60 bg-orange/10' : 'border-line opacity-70'}`}>
                    <p className="flex items-center gap-1.5 font-display font-semibold">{b.ok ? <Crown size={14} className="text-orange" /> : <Lock size={13} />} {b.name}</p>
                    <p className="mt-0.5 text-xs text-muted">{b.hint}</p>
                  </Reveal>
                ))}
              </ul>
              <div className="mt-4 rounded-2xl bg-accent/10 p-3 text-sm">
                <b>Smart study:</b> {data.due} cards due · {data.mastered} mastered. <LinkButton to="/flashcards?src=smart" variant="ghost" size="sm">Review now</LinkButton>
              </div>
            </Reveal>
          </div>
        </div>
        {!isPro && (
          <div className="absolute inset-0 flex items-start justify-center pt-24">
            <div className="surface glow max-w-sm rounded-3xl !bg-bg2 p-6 text-center shadow-2xl">
              <Lock size={26} className="mx-auto mb-3 text-accent2" />
              <h2 className="font-display text-xl font-bold">Stats &amp; milestones are Pro</h2>
              <p className="mb-4 mt-1 text-sm text-muted">Charts, accuracy, topic coverage, milestones and data export.</p>
              <LinkButton to="/pro" icon={<Crown size={16} />}>See Pro</LinkButton>
            </div>
          </div>
        )}
      </div>
    </Page>
  )
}
