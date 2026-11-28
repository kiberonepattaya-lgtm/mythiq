import { useEffect, useMemo, useState } from 'react'
import { Flame, Gift, RefreshCw, Target, Trophy, Users } from 'lucide-react'
import { Button, EmptyState, Eyebrow, LinkButton, Page } from '../components/ui'
import { CountUp, Reveal } from '../components/Reveal'
import { Chest, InviteCta, QuestRow } from '../components/QuestParts'
import { useRoute } from '../lib/router'
import { BOARDS, BOARD_ONLINE, LOCAL_NOTE, fetchTop, formatValue, localEntries, placeNumbers, rankEntries, valueOf, type BoardId, type Entry, type Live } from '../lib/leaderboard'
import { useAuth } from '../state/auth'
import { usePro } from '../state/pro'
import { useProgress } from '../state/progress'
import { useQuests } from '../state/quests'

type TabId = 'quests' | 'board'
const TABS: { id: TabId; label: string; icon: typeof Target }[] = [
  { id: 'quests', label: 'Quests', icon: Target },
  { id: 'board', label: 'Leaderboards', icon: Trophy },
]

export default function Quests({ tab: initial }: { tab?: TabId }) {
  const { query } = useRoute()
  const Q = useQuests()
  const { isPro } = usePro()
  const q = query.get('tab')
  const [tab, setTab] = useState<TabId>(initial ?? (q === 'board' ? 'board' : 'quests'))
  useEffect(() => { if (initial) setTab(initial); else if (q === 'board' || q === 'quests') setTab(q) }, [initial, q])

  const onTabKey = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const n = TABS[(TABS.findIndex((t) => t.id === tab) + d + TABS.length) % TABS.length].id
    setTab(n)
    document.getElementById(`q-tab-${n}`)?.focus()
  }

  return (
    <Page>
      <div className="mb-6">
        <Eyebrow className="mb-1">Daily &amp; weekly</Eyebrow>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Quests</h1>
        <p className="mt-2 max-w-xl text-muted">Three new quests every day, two every week, the same for everyone. Finish them while you play as usual, then collect XP and play-money bucks.</p>
      </div>

      <div className="q-stats">
        <Reveal index={0} className="q-stat"><Flame size={18} className="text-orange" aria-hidden /><p className="q-stat__n"><CountUp value={Q.streak} /></p><p className="text-xs text-muted">Day streak, all dailies done</p></Reveal>
        <Reveal index={1} className="q-stat"><Target size={18} className="text-accent2" aria-hidden /><p className="q-stat__n"><CountUp value={Q.doneToday} /><span className="text-base text-muted">/3</span></p><p className="text-xs text-muted">Done today</p></Reveal>
        <Reveal index={2} className="q-stat"><Gift size={18} className="text-good" aria-hidden /><p className="q-stat__n"><CountUp value={Q.waiting} /></p><p className="text-xs text-muted">Waiting to collect</p></Reveal>
      </div>

      <div className="cab-tabs" role="tablist" aria-label="Quests and leaderboards" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button key={t.id} id={`q-tab-${t.id}`} role="tab" type="button" aria-selected={tab === t.id} aria-controls="q-panel" tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)} className="cab-tab">
            <t.icon size={16} aria-hidden /> <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div id="q-panel" role="tabpanel" aria-labelledby={`q-tab-${tab}`}>
        {tab === 'quests' ? (
          <div className="space-y-8">
            <section aria-labelledby="q-daily-h">
              <div className="q-section-head">
                <h2 id="q-daily-h" className="font-display text-xl font-semibold">Today</h2>
                <span className="text-xs text-muted">New quests at midnight</span>
              </div>
              <ul className="q-list">
                {Q.daily.map((d, i) => (
                  <QuestRow key={d.def.id} q={d} index={i} canReroll={Q.canReroll} onClaim={(e) => Q.claim(d.def.id, { x: e.clientX, y: e.clientY })} onReroll={() => Q.reroll(d.def.id)} />
                ))}
              </ul>
              <p className="q-note">
                {isPro
                  ? Q.rerollUsed ? 'Pro: rewards are +50%. Your free swap for today is used.' : 'Pro: rewards are +50% and you have one free swap today. Use Swap on a quest you have not started.'
                  : <>Pro adds +50% on every reward and one free swap a day. <a href="#/pro" className="font-medium text-accent2 hover:underline">See Pro</a></>}
              </p>
              <Chest chest={Q.chest} done={Q.doneToday} onOpen={Q.claimChest} />
            </section>

            <section aria-labelledby="q-weekly-h">
              <div className="q-section-head">
                <h2 id="q-weekly-h" className="font-display text-xl font-semibold">This week</h2>
                <span className="text-xs text-muted">New quests every Monday</span>
              </div>
              <ul className="q-list">
                {Q.weekly.map((d, i) => (
                  <QuestRow key={d.def.id} q={d} index={i} onClaim={(e) => Q.claim(d.def.id, { x: e.clientX, y: e.clientY })} />
                ))}
              </ul>
            </section>

            <p className="q-note">Bucks here are simulated play-money for the wallet, not real money. Each reward can be collected once.</p>
          </div>
        ) : (
          <Board />
        )}
      </div>
    </Page>
  )
}

/* -------------------------------- leaderboards -------------------------------- */

type Remote = { status: 'idle' | 'loading' } | { status: 'ok'; rows: Entry[] } | { status: 'error'; message: string }

function Board() {
  const { user } = useAuth()
  const p = useProgress()
  const Q = useQuests()
  const [board, setBoard] = useState<BoardId>('weekly')
  const [remote, setRemote] = useState<Remote>({ status: 'idle' })
  const [tick, setTick] = useState(0)

  // Another tab (or account) may have changed the saved numbers.
  useEffect(() => {
    const on = () => setTick((n) => n + 1)
    window.addEventListener('storage', on)
    return () => window.removeEventListener('storage', on)
  }, [])

  const live = useMemo<Live | null>(() => (user ? { id: user.id, name: user.username, totalXp: p.xp, weeklyXp: Q.weeklyXp, bestStreak: Q.bestStreak, bestRaceMs: Q.bestRaceMs } : null), [user, p.xp, Q.weeklyXp, Q.bestStreak, Q.bestRaceMs])

  useEffect(() => {
    if (!BOARD_ONLINE || !user) return
    let off = false
    setRemote({ status: 'loading' })
    fetchTop(board)
      .then((rows) => { if (!off) setRemote({ status: 'ok', rows }) })
      .catch((e) => { if (!off) setRemote({ status: 'error', message: e instanceof Error ? e.message : 'Could not reach the server.' }) })
    return () => { off = true }
  }, [board, user, tick])

  const local = useMemo(() => (BOARD_ONLINE ? [] : localEntries(live)), [live, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  const ranked = useMemo(() => {
    if (!BOARD_ONLINE) return rankEntries(local, board)
    return remote.status === 'ok' ? rankEntries(remote.rows, board) : []
  }, [local, remote, board])
  const places = useMemo(() => placeNumbers(ranked, board), [ranked, board])

  const meValue = live ? valueOf({ id: live.id, name: live.name, totalXp: live.totalXp, weeklyXp: live.weeklyXp, bestStreak: live.bestStreak, bestRaceMs: live.bestRaceMs }, board) : null
  const meListed = !!user && ranked.some((e) => e.id === user.id)
  const meb = BOARDS.find((b) => b.id === board)!
  const loading = BOARD_ONLINE && !!user && (remote.status === 'loading' || remote.status === 'idle')

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Leaderboard">
        {BOARDS.map((b) => (
          <button key={b.id} type="button" aria-pressed={board === b.id} onClick={() => setBoard(b.id)} className="q-chip">{b.label}</button>
        ))}
      </div>

      <p className="q-note mb-4 flex items-start gap-2" data-testid="board-note">
        <Users size={14} className="mt-0.5 shrink-0" aria-hidden />
        {BOARD_ONLINE ? <span><b className="text-fg">Online:</b> the top 20 real players. Everyone uploads only their own score, from their own device.</span> : <span>{LOCAL_NOTE}</span>}
      </p>
      {board === 'race' && <p className="q-note mb-4">Best 1-lap ring race, one player, Fly &amp; Drive.</p>}
      {board === 'weekly' && <p className="q-note mb-4">XP earned since Monday. It starts again every week.</p>}

      {BOARD_ONLINE && !user ? (
        <EmptyState icon={<Trophy size={24} />} title="Log in to see the online board" text="The online leaderboard shows real players, so you need an account to join in." action={<LinkButton to="/login">Log in</LinkButton>} />
      ) : loading ? (
        <p className="py-10 text-center text-sm text-muted" role="status"><span className="spinner mr-2 inline-block align-middle" aria-hidden /> Loading the leaderboard…</p>
      ) : BOARD_ONLINE && remote.status === 'error' ? (
        <div className="q-note" role="alert">
          <p className="text-bad">Could not load the leaderboard: {remote.message}</p>
          <Button size="sm" variant="outline" className="mt-2" icon={<RefreshCw size={14} />} onClick={() => setTick((n) => n + 1)}>Try again</Button>
        </div>
      ) : ranked.length === 0 ? (
        <>
          <EmptyState icon={<Trophy size={24} />} title="No scores on this board yet" text={board === 'race' ? 'Finish a 1-player ring race in Fly & Drive to set the first time.' : 'Play a little and the first score will show up here.'} action={<LinkButton to={board === 'race' ? '/game' : '/daily'}>{board === 'race' ? 'Play Fly & Drive' : 'Play the Daily'}</LinkButton>} />
          <div className="mt-4"><InviteCta title="Invite a friend to compete" /></div>
        </>
      ) : (
        <>
          <ol className="q-board" aria-label={`${meb.label} leaderboard`}>
            {ranked.map((e, i) => {
              const me = !!user && e.id === user.id
              return (
                <li key={e.id} className={`q-board__row ${me ? 'is-me' : ''}`} aria-current={me ? 'true' : undefined}>
                  <span className={`q-board__place ${places[i] <= 3 ? 'is-top' : ''}`}><span className="sr-only">Place </span>{places[i]}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{e.name}{me && <span className="q-you">You</span>}</span>
                  <span className="q-board__val">{formatValue(valueOf(e, board) as number, board)} <span className="text-xs font-normal text-muted">{meb.short}</span></span>
                </li>
              )
            })}
          </ol>
          {BOARD_ONLINE && ranked.length >= 20 && <p className="q-note mt-3">Showing the top 20.</p>}
          {ranked.length === 1 && <div className="mt-4"><InviteCta title="Only you are here" /></div>}
        </>
      )}

      {user && !loading && !meListed && (
        <p className="q-note mt-4">{meValue ? `Your score: ${formatValue(meValue, board)} ${meb.short}${BOARD_ONLINE ? ' (outside the top 20)' : ''}.` : board === 'race' ? 'You have no race time yet.' : 'You have no score on this board yet.'}</p>
      )}
      {!user && !BOARD_ONLINE && (
        <div className="q-note mt-4 flex flex-wrap items-center justify-between gap-2">
          <span>You are playing as a guest, so you are not on the board. Log in or sign up to join.</span>
          <LinkButton to="/login" size="sm" variant="outline">Log in</LinkButton>
        </div>
      )}
    </div>
  )
}
