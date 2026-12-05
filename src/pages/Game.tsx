import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Award, CalendarDays, CalendarRange, CircleDot, Flag, Flame, Gauge, Ghost, Keyboard, Medal, Mic, MicOff, MonitorCog, Moon, Pause, Plane, Play, PlaneLanding, RotateCcw, Share2, Smartphone, Sun, Timer, Trophy, Users, Volume2, VolumeX, X } from 'lucide-react'
import { Button, Chip, Eyebrow, Page } from '../components/ui'
import { useRoute } from '../lib/router'
import { usePrefs } from '../state/prefs'
import { useDispatch } from '../state/progress'
import { audio } from '../lib/audio'
import { celebrate, useCalm } from '../lib/fx'
import { load, save } from '../lib/storage'
import { emitQuest } from '../data/quests'
import { fmtLap, fmtTime } from '../game/fmt'
import { COMPOUND, COMPOUNDS, type Compound } from '../game/f1'
import type { QualityName, QualityPref } from '../game/gfx'
import { makeTouch, startRunner, type Runner, type TouchState } from '../game/runner'
import { makeF1Mode } from '../game/f1mode'
import { makePlaneMode } from '../game/planemode'
import { useVoice } from '../lib/useVoice'
import { useAuth } from '../state/auth'
import { seededFor, todayKey, dayDiff } from '../lib/random'
import { shareText } from '../lib/share'
import { ghostMs } from '../game/ghost'
import { playJingle } from '../game/hum'
import { gameRoast } from '../lib/aprilfools'
import { matchCommand, type VoiceCommand } from '../lib/voice'

/* ------------------------------------ settings & saved data ------------------------------------ */

type Vehicle = 'f1' | 'plane'
type Mode = 'race' | 'free' | 'landing'
type TimeOfDay = 'day' | 'night'
interface Setup { vehicle: Vehicle; mode: Mode; f1Laps: number; compound: Compound; opponents: number; quality: QualityPref; time: TimeOfDay }
interface Saved { best: Record<string, number>; xpDay: string; muted: boolean; setup: Setup }

const STORE = 'mythiq:game:v1'
const F1_LAPS = [3, 5, 10]
const OPPONENTS = [0, 3, 5, 7]
const QUALITIES: QualityPref[] = ['auto', 'low', 'medium', 'high']
const DEFAULT_SETUP: Setup = { vehicle: 'f1', mode: 'race', f1Laps: 5, compound: 'medium', opponents: 5, quality: 'auto', time: 'day' }
const DEFAULT_SAVED: Saved = { best: {}, xpDay: '', muted: false, setup: DEFAULT_SETUP }
const XP_REWARD = 10
const BEST_LAP = 'f1lap'
const PLANE_RACE = 'plane:rings3d'
const PLANE_LANDING = 'plane:landing'

const asCompound = (v: unknown): Compound => (v === 'soft' || v === 'medium' || v === 'hard' ? v : 'medium')
const asVehicle = (v: unknown, d: Vehicle): Vehicle => (v === 'f1' ? 'f1' : v === 'plane' || v === 'car' ? 'plane' : d)

function cleanSetup(s: Partial<Setup> & { kinds?: unknown; compounds?: unknown } | undefined): Setup {
  const legacyKind = Array.isArray(s?.kinds) ? s.kinds[0] : undefined
  const legacyComp = Array.isArray(s?.compounds) ? s.compounds[0] : undefined
  const vehicle = asVehicle(s?.vehicle ?? legacyKind, 'f1')
  const f1Laps = Number(s?.f1Laps)
  const opp = Number(s?.opponents)
  const mode: Mode = s?.mode === 'free' ? 'free' : s?.mode === 'landing' && vehicle === 'plane' ? 'landing' : 'race'
  return {
    vehicle,
    mode,
    f1Laps: F1_LAPS.includes(f1Laps) ? f1Laps : 5,
    compound: asCompound(s?.compound ?? legacyComp),
    opponents: OPPONENTS.includes(opp) ? opp : 5,
    quality: QUALITIES.includes(s?.quality as QualityPref) ? (s?.quality as QualityPref) : 'auto',
    time: s?.time === 'night' ? 'night' : 'day',
  }
}

function readSaved(): Saved {
  const s = load<Saved>(STORE, DEFAULT_SAVED)
  return {
    best: s.best && typeof s.best === 'object' ? s.best : {},
    xpDay: typeof s.xpDay === 'string' ? s.xpDay : '',
    muted: !!s.muted,
    setup: cleanSetup(s.setup),
  }
}

/** Lobby options from a link such as #/game?mode=race&v1=f1 (used by "Host a game" in the chat). */
function fromQuery(q: URLSearchParams, base: Setup): Setup {
  const mode = q.get('mode')
  const vehicle = asVehicle(q.get('v1') ?? q.get('vehicle'), base.vehicle)
  const laps = Number(q.get('laps'))
  const tod = q.get('time')
  return cleanSetup({
    ...base,
    vehicle,
    mode: mode === 'free' || mode === 'race' || mode === 'landing' ? mode : base.mode,
    f1Laps: F1_LAPS.includes(laps) ? laps : base.f1Laps,
    time: tod === 'night' || tod === 'day' ? tod : base.time,
  })
}

const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` }
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`

/* ------------------------------------ daily challenge, medals, friend challenges ------------------------------------ */

const DAILY_STORE = 'mythiq:game:daily:v1'
const DAILY_XP = 15
interface DailySaved { last: string; streak: number; best: number }
interface Daily { day: string; setup: Setup; seed: number; label: string }

/** the same challenge for everyone on a given date: vehicle, mode, tyres, rivals and wind come from the date */
function dailyOf(day = todayKey()): Daily {
  const r = seededFor(day, 'fly-drive')
  const plane = r() < 0.5
  const comp = (['soft', 'medium', 'hard'] as Compound[])[Math.floor(r() * 3)]
  const opp = [3, 5, 7][Math.floor(r() * 3)]
  const planeMode: Mode = r() < 0.5 ? 'race' : 'landing'
  const seed = 0.05 + r() * 0.9
  const setup: Setup = plane
    ? { vehicle: 'plane', mode: planeMode, f1Laps: 5, compound: 'medium', opponents: 5, quality: 'auto', time: 'day' }
    : { vehicle: 'f1', mode: 'race', f1Laps: 3, compound: comp, opponents: opp, quality: 'auto', time: 'day' }
  const label = plane ? (planeMode === 'race' ? 'Ring race' : 'Landing challenge') : `3-lap Grand Prix on ${COMPOUND[comp].label.toLowerCase()} tyres vs ${opp} rivals`
  return { day, setup, seed, label }
}

function readDaily(): DailySaved {
  const d = load<DailySaved>(DAILY_STORE, { last: '', streak: 0, best: 0 })
  return { last: typeof d.last === 'string' ? d.last : '', streak: Number(d.streak) || 0, best: Number(d.best) || 0 }
}
/** the streak as shown: it is broken if you did not play yesterday or today */
function liveStreak(d: DailySaved): number {
  if (!d.last) return 0
  const gap = dayDiff(d.last, todayKey())
  return gap <= 1 ? d.streak : 0
}

/* ------------------------------------ weekly tournament ------------------------------------ */

const WEEKLY_STORE = 'mythiq:game:weekly:v1'
const WEEKLY_SIZE = 5
interface WeeklyEntry { name: string; ms: number; date: string }
interface WeeklySaved { week: string; entries: WeeklyEntry[] }
interface Weekly { week: string; setup: Setup; seed: number; label: string; night: boolean }

/** ISO 8601 week of a date, as "2026-W49" (weeks start on Monday) */
function isoWeekKey(d = new Date()): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7))
  const y = t.getUTCFullYear()
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7)
  return `${y}-W${String(w).padStart(2, '0')}`
}

/** the same weekly race for everyone in a given ISO week: a 5-lap Grand Prix against 7 rivals, or a ring race, sometimes at night */
function weeklyOf(week = isoWeekKey()): Weekly {
  const r = seededFor(week, 'weekly-cup')
  const plane = r() < 0.4
  const comp = (['soft', 'medium', 'hard'] as Compound[])[Math.floor(r() * 3)]
  const night = r() < 0.35
  const seed = 0.05 + r() * 0.9
  const time: TimeOfDay = night ? 'night' : 'day'
  const setup: Setup = plane
    ? { vehicle: 'plane', mode: 'race', f1Laps: 5, compound: 'medium', opponents: 5, quality: 'auto', time }
    : { vehicle: 'f1', mode: 'race', f1Laps: 5, compound: comp, opponents: 7, quality: 'auto', time }
  const label = plane ? `Ring race${night ? ' at night' : ''}` : `5-lap Grand Prix${night ? ' at night' : ''} on ${COMPOUND[comp].label.toLowerCase()} tyres vs 7 rivals`
  return { week, setup, seed, label, night }
}

/** this week's board; a board from an earlier week counts as empty (and is replaced on the next result) */
function readWeekly(week = isoWeekKey()): WeeklySaved {
  const w = load<WeeklySaved>(WEEKLY_STORE, { week, entries: [] })
  if (!w || w.week !== week || !Array.isArray(w.entries)) return { week, entries: [] }
  const entries = w.entries
    .filter((e) => e && typeof e.name === 'string' && Number(e.ms) > 0)
    .map((e) => ({ name: e.name.slice(0, 24), ms: Math.round(Number(e.ms)), date: typeof e.date === 'string' ? e.date : '' }))
    .sort((a, b) => a.ms - b.ms)
    .slice(0, WEEKLY_SIZE)
  return { week, entries }
}

const BADGES: (MedalKind | null)[] = [null, 'gold', 'silver', 'bronze']
/** adds a time to this week's board; returns the place (1 = best, 0 = not in the top 5) and the weekly badge for the top 3 */
function addWeekly(name: string, ms: number): { rank: number; badge: MedalKind | null; line: string } {
  const w = readWeekly()
  const mine: WeeklyEntry = { name, ms, date: todayKey() }
  const all = [...w.entries, mine].sort((a, b) => a.ms - b.ms)
  const entries = all.slice(0, WEEKLY_SIZE)
  save(WEEKLY_STORE, { week: w.week, entries })
  const rank = entries.indexOf(mine) + 1
  const line = rank > 0 ? `Weekly tournament: ${ordinal(rank)} on this week's board.` : `Weekly tournament: not in the top ${WEEKLY_SIZE} yet. Beat ${fmtTime(entries[entries.length - 1].ms / 1000)} to get on the board.`
  return { rank, badge: rank >= 1 && rank <= 3 ? BADGES[rank] : null, line }
}

type MedalKind = 'gold' | 'silver' | 'bronze'
const MEDAL_COLOR: Record<MedalKind, string> = { gold: '#f5c542', silver: '#c3cad6', bronze: '#cd7f32' }
function timedMedal(isBest: boolean, ms: number, prev: number | undefined): MedalKind {
  if (isBest) return 'gold'
  return prev !== undefined && ms <= prev * 1.05 ? 'silver' : 'bronze'
}

interface Challenge { beat: number; by: string }
function readChallenge(q: URLSearchParams): Challenge | null {
  const beat = Number(q.get('beat'))
  if (!(beat > 0 && beat < 3_600_000)) return null
  return { beat, by: (q.get('by') ?? '').replace(/[^\w .-]/g, '').slice(0, 20) || 'A friend' }
}

/* ------------------------------------ page ------------------------------------ */

export default function Game() {
  const { query } = useRoute()
  const qs = query.toString()
  const [setup, setSetup] = useState<Setup>(() => fromQuery(query, readSaved().setup))
  const [playing, setPlaying] = useState(false)
  const [run, setRun] = useState(0)
  const [daily, setDaily] = useState<Daily | null>(null)
  const [weekly, setWeekly] = useState<Weekly | null>(null)
  const first = useRef(true)
  const challenge = useMemo(() => readChallenge(query), [qs]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (first.current) { first.current = false; return }
    setSetup((s) => fromQuery(query, s))
    setPlaying(false)
  }, [qs]) // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => {
    setDaily(null)
    setWeekly(null)
    save(STORE, { ...readSaved(), setup })
    setRun((r) => r + 1)
    setPlaying(true)
  }
  const startDaily = () => {
    const d = dailyOf()
    const s = cleanSetup({ ...d.setup, quality: setup.quality })
    setSetup(s)
    setDaily(d)
    setWeekly(null)
    save(STORE, { ...readSaved(), setup: s })
    setRun((r) => r + 1)
    setPlaying(true)
  }
  const startWeekly = () => {
    const w = weeklyOf()
    const s = cleanSetup({ ...w.setup, quality: setup.quality })
    setSetup(s)
    setWeekly(w)
    setDaily(null)
    save(STORE, { ...readSaved(), setup: s })
    setRun((r) => r + 1)
    setPlaying(true)
  }
  const changeSetup = (s: Setup) => { setSetup(s); setDaily(null); setWeekly(null) }
  const switchTo = (vehicle: Vehicle) => {
    const s = cleanSetup({ ...setup, vehicle, mode: vehicle === 'f1' && setup.mode === 'landing' ? 'race' : setup.mode })
    setSetup(s); setDaily(null); setWeekly(null)
    save(STORE, { ...readSaved(), setup: s })
    setRun((r) => r + 1)
  }
  const updateSetup = useCallback((s: Setup) => { setSetup(s); save(STORE, { ...readSaved(), setup: s }) }, [])

  let body: ReactNode
  if (!playing) body = <Lobby setup={setup} setSetup={changeSetup} onStart={start} onDaily={startDaily} onWeekly={startWeekly} challenge={challenge} />
  else body = <Session key={run} setup={setup} daily={daily} weekly={weekly} challenge={challenge} onSetup={updateSetup} onExit={() => setPlaying(false)} onAgain={() => setRun((r) => r + 1)} onSwitch={switchTo} />
  return <Page>{body}</Page>
}

/* ------------------------------------ lobby ------------------------------------ */

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="mb-5">
      <h3 className="mb-2 font-display text-sm font-semibold text-muted">{label}</h3>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

const Key = ({ children }: { children: ReactNode }) => <kbd className="gm-key">{children}</kbd>

function KeyHelp({ vehicle }: { vehicle: Vehicle }) {
  if (vehicle === 'f1') {
    return (
      <>
        <p><Key>W</Key>/<Key>↑</Key> throttle · <Key>S</Key>/<Key>↓</Key> brake (hold at a standstill to reverse) · <Key>A</Key><Key>D</Key>/<Key>←</Key><Key>→</Key> steer</p>
        <p><Key>Space</Key> DRS (in a DRS zone) · <Key>B</Key> box this lap (the car drives itself into the pits) · <Key>T</Key> tyres for the next stop</p>
        <p><Key>C</Key> camera: chase, far chase, cockpit, T-cam</p>
        <p>Gamepad: left stick steers, right / left trigger throttle / brake, A DRS, B box, X tyres, Y camera.</p>
      </>
    )
  }
  return (
    <>
      <p><Key>S</Key>/<Key>↓</Key> pull the nose up · <Key>W</Key>/<Key>↑</Key> push it down · <Key>A</Key><Key>D</Key>/<Key>←</Key><Key>→</Key> roll (ailerons)</p>
      <p><Key>Q</Key><Key>E</Key> rudder, on the ground also nose-wheel steering · <Key>Space</Key> wheel brakes</p>
      <p>Throttle: <Key>R</Key>/<Key>PgUp</Key>/<Key>+</Key> more · <Key>F</Key>/<Key>PgDn</Key>/<Key>−</Key> less · <Key>Z</Key> idle · <Key>Shift</Key>+<Key>R</Key> full</p>
      <p>Flaps: <Key>X</Key> extend one step · <Key>G</Key> retract · Trim: <Key>T</Key> nose up · <Key>Y</Key> nose down · <Key>C</Key> camera</p>
    </>
  )
}

const VOICE_LOBBY: VoiceCommand[] = [
  { id: 'start', phrases: ['start', 'play', 'go', 'start game', 'lets go', 'begin', 'start race', 'start flying', 'start the game'] },
  { id: 'daily', phrases: ['daily', 'daily challenge', 'todays challenge', 'play daily', 'challenge'] },
  { id: 'weekly', phrases: ['weekly', 'weekly tournament', 'tournament', 'play weekly', 'weekly challenge'] },
  { id: 'night', phrases: ['night', 'night mode', 'night time', 'night race'] },
  { id: 'day', phrases: ['day mode', 'daytime', 'day time', 'daylight'] },
  { id: 'f1', phrases: ['formula one', 'formula 1', 'f1', 'f one', 'race car', 'car'] },
  { id: 'plane', phrases: ['plane', 'airplane', 'aeroplane', 'aircraft', 'fly', 'light aircraft'] },
  { id: 'race', phrases: ['race', 'grand prix', 'ring race', 'rings'] },
  { id: 'free', phrases: ['practice', 'free flight', 'free', 'free practice'] },
  { id: 'landing', phrases: ['landing', 'landing challenge', 'land'] },
  { id: 'soft', phrases: ['soft', 'softs', 'soft tyres', 'soft tires'] },
  { id: 'medium', phrases: ['medium', 'mediums', 'medium tyres', 'medium tires'] },
  { id: 'hard', phrases: ['hard', 'hards', 'hard tyres', 'hard tires'] },
]

function Lobby({ setup, setSetup, onStart, onDaily, onWeekly, challenge }: { setup: Setup; setSetup: (s: Setup) => void; onStart: () => void; onDaily: () => void; onWeekly: () => void; challenge: Challenge | null }) {
  const best = useMemo(() => readSaved().best, [])
  const daily = useMemo(() => dailyOf(), [])
  const dsaved = useMemo(readDaily, [])
  const streak = liveStreak(dsaved)
  const doneToday = dsaved.last === daily.day
  const weekly = useMemo(() => weeklyOf(), [])
  const board = useMemo(() => readWeekly(weekly.week).entries, [weekly.week])
  const hasGhost = useMemo(() => ghostMs(setup.vehicle === 'f1' ? 'f1lap' : 'plane:ring') !== null, [setup.vehicle])
  const [heard, setHeard] = useState('')
  const onLobbyHeard = (text: string, alts: string[]) => {
    let m = null
    for (const t of [text, ...alts]) { m = matchCommand(t, VOICE_LOBBY); if (m) break }
    if (!m) { setHeard(`“${text}” is not a command`); return }
    setHeard(`Heard: ${m.id === 'f1' ? 'Formula 1' : m.id}`)
    const id = m.id
    if (id === 'start') onStart()
    else if (id === 'daily') onDaily()
    else if (id === 'weekly') onWeekly()
    else if (id === 'night' || id === 'day') set({ time: id })
    else if (id === 'f1') set({ vehicle: 'f1', mode: setup.mode === 'landing' ? 'race' : setup.mode })
    else if (id === 'plane') set({ vehicle: 'plane' })
    else if (id === 'race' || id === 'free') set({ mode: id })
    else if (id === 'landing') set({ vehicle: 'plane', mode: 'landing' })
    else if (id === 'soft' || id === 'medium' || id === 'hard') set({ vehicle: 'f1', compound: id })
  }
  const lobbyVoice = useVoice({ continuous: true, onFinal: onLobbyHeard })
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { lobbyVoice.toggle(); e.preventDefault() }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [lobbyVoice.toggle]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<Setup>) => setSetup(cleanSetup({ ...setup, ...p }))
  const f1 = setup.vehicle === 'f1'
  const race = setup.mode === 'race'
  const startLabel = f1 ? (race ? 'Start Grand Prix' : 'Start practice') : setup.mode === 'race' ? 'Start ring race' : setup.mode === 'landing' ? 'Start the approach' : 'Start free flight'

  return (
    <>
      <div className="mb-8">
        <Eyebrow className="mb-3">Play</Eyebrow>
        <h1 className="display-l">Fly <span className="text-gradient">&amp;</span> Drive <span className="text-muted">3D</span></h1>
        <p className="mt-3 max-w-2xl text-muted">A full simulation in 3D. Race a Formula 1 car against computer drivers with tyre temperatures and wear, fuel, brakes, DRS and pit stops, or fly a light aircraft over an island with real lift, stalls, wind and clouds. Planes take off from and land on the runway, and they can crash.</p>
      </div>

      {challenge && (
        <div className="surface mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-accent/40 p-4" role="note">
          <Flame size={20} className="shrink-0 text-orange" aria-hidden />
          <p className="text-sm"><b>{challenge.by}</b> challenges you to beat <b>{fmtTime(challenge.beat / 1000)}</b>. Pick the same race and go!</p>
        </div>
      )}
      <section className="surface mb-4 flex flex-wrap items-center gap-4 rounded-2xl p-4" aria-label="Daily challenge">
        <CalendarDays size={26} className="shrink-0 text-accent2" aria-hidden />
        <div className="min-w-[min(100%,15rem)] flex-1">
          <h2 className="font-display text-base font-bold">Daily challenge <span className="font-normal text-muted">· same for everyone today</span></h2>
          <p className="text-sm text-muted">{daily.label}. {doneToday ? 'Done today, come back tomorrow for a new one.' : `Finish it for +${DAILY_XP} XP.`} <span className="inline-flex items-center gap-1 text-fg"><Flame size={13} className="text-orange" aria-hidden /> {streak} day streak</span></p>
        </div>
        <Button variant={doneToday ? 'outline' : 'primary'} onClick={onDaily} icon={<Play size={16} />}>{doneToday ? 'Play again' : 'Play today’s challenge'}</Button>
      </section>

      <section className="surface mb-4 rounded-2xl p-4" aria-label="Weekly tournament">
        <div className="flex flex-wrap items-center gap-4">
          <CalendarRange size={26} className="shrink-0 text-accent2" aria-hidden />
          <div className="min-w-[min(100%,15rem)] flex-1">
            <h2 className="font-display text-base font-bold">Weekly tournament <span className="font-normal text-muted">· {weekly.week.replace('-W', ' week ')}, new race every Monday</span></h2>
            <p className="text-sm text-muted">{weekly.label}. The fastest three times of the week win a gold, silver or bronze badge.</p>
          </div>
          <Button variant="outline" onClick={onWeekly} icon={<Play size={16} />}>Play the weekly race</Button>
        </div>
        {board.length === 0
          ? <p className="mt-3 text-sm text-muted">No times yet this week. Be the first on the board!</p>
          : (
            <ol className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2" aria-label="This week's best times">
              {board.map((e, i) => (
                <li key={`${e.name}-${e.ms}-${i}`} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5">
                  {i < 3 ? <Award size={15} style={{ color: MEDAL_COLOR[BADGES[i + 1] ?? 'bronze'] }} aria-hidden /> : <span className="w-[15px] text-center text-xs text-muted" aria-hidden>{i + 1}</span>}
                  <span className="sr-only">{ordinal(i + 1)}:</span>
                  <b className="min-w-0 flex-1 truncate">{e.name}</b>
                  <span className="tabular-nums">{fmtTime(e.ms / 1000)}</span>
                  <span className="text-xs text-muted">{e.date.slice(5)}</span>
                </li>
              ))}
            </ol>
          )}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <section className="surface rounded-3xl p-6" aria-label="Game setup">
          <Group label="Vehicle">
            <Chip active={f1} onClick={() => set({ vehicle: 'f1', mode: setup.mode === 'landing' ? 'race' : setup.mode })}><Gauge size={15} /> Formula 1</Chip>
            <Chip active={!f1} onClick={() => set({ vehicle: 'plane' })}><Plane size={15} /> Light aircraft</Chip>
          </Group>
          <Group label="Mode">
            {f1 ? <>
              <Chip active={race} onClick={() => set({ mode: 'race' })}><Flag size={15} /> Grand Prix</Chip>
              <Chip active={!race} onClick={() => set({ mode: 'free' })}><Timer size={15} /> Practice</Chip>
            </> : <>
              <Chip active={setup.mode === 'free'} onClick={() => set({ mode: 'free' })}><Plane size={15} /> Free flight</Chip>
              <Chip active={setup.mode === 'race'} onClick={() => set({ mode: 'race' })}><Flag size={15} /> Ring race</Chip>
              <Chip active={setup.mode === 'landing'} onClick={() => set({ mode: 'landing' })}><PlaneLanding size={15} /> Landing challenge</Chip>
            </>}
          </Group>
          {f1 && race && <>
            <Group label="Race distance">
              {F1_LAPS.map((n) => <Chip key={n} active={setup.f1Laps === n} onClick={() => set({ f1Laps: n })}>{n} laps</Chip>)}
            </Group>
            <Group label="Computer drivers">
              {OPPONENTS.map((n) => <Chip key={n} active={setup.opponents === n} onClick={() => set({ opponents: n })}><Users size={15} /> {n === 0 ? 'None' : n}</Chip>)}
            </Group>
          </>}
          {f1 && (
            <Group label="Starting tyres">
              {COMPOUNDS.map((c) => (
                <Chip key={c} active={setup.compound === c} onClick={() => set({ compound: c })}>
                  <CircleDot size={15} style={{ color: COMPOUND[c].color }} /> {COMPOUND[c].label}
                </Chip>
              ))}
            </Group>
          )}
          <Group label="Time of day">
            <Chip active={setup.time === 'day'} onClick={() => set({ time: 'day' })}><Sun size={15} /> Day</Chip>
            <Chip active={setup.time === 'night'} onClick={() => set({ time: 'night' })}><Moon size={15} /> Night</Chip>
          </Group>
          <Group label="Graphics quality">
            {QUALITIES.map((qv) => (
              <Chip key={qv} active={setup.quality === qv} onClick={() => set({ quality: qv })}><MonitorCog size={15} /> {qv === 'auto' ? 'Auto' : qv[0].toUpperCase() + qv.slice(1)}</Chip>
            ))}
          </Group>
          <p className="rounded-xl border border-line bg-fg/[0.04] px-3.5 py-2.5 text-sm text-muted">
            <b className="text-fg">Auto</b> starts with a guess for this computer and lowers the quality if the game runs below about 45 frames per second. Low suits school laptops; High adds sharp shadows, anti-aliasing and a long view.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Button size="lg" onClick={onStart} icon={<Play size={18} />}>{startLabel}</Button>
            {lobbyVoice.supported && (
              <Button variant={lobbyVoice.listening ? 'primary' : 'outline'} onClick={lobbyVoice.toggle} icon={lobbyVoice.listening ? <Mic size={16} /> : <MicOff size={16} />} aria-pressed={lobbyVoice.listening} title="Say: start, daily challenge, formula one, plane, race, practice, landing, soft / medium / hard (V)">{lobbyVoice.listening ? 'Listening…' : 'Voice'}</Button>
            )}
            {!f1 && (
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted" aria-label="Best results">
                <Trophy size={15} className="shrink-0 text-accent2" aria-hidden />
                <span>Best ring race: <b className="text-fg">{best[PLANE_RACE] ? fmtTime(best[PLANE_RACE] / 1000) : 'none yet'}</b></span>
                <span>Best landing: <b className="text-fg">{best[PLANE_LANDING] !== undefined ? `${best[PLANE_LANDING]} / 100` : 'none yet'}</b></span>
              </p>
            )}
            {f1 && (
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted" aria-label="Best times">
                <Trophy size={15} className="shrink-0 text-accent2" aria-hidden />
                <span>Best lap: <b className="text-fg">{best[BEST_LAP] ? fmtLap(best[BEST_LAP] / 1000) : 'none yet'}</b></span>
                {race && <span>{setup.f1Laps}-lap race: <b className="text-fg">{best[`f1:${setup.f1Laps}`] ? fmtTime(best[`f1:${setup.f1Laps}`] / 1000) : 'none yet'}</b></span>}
              </p>
            )}
          </div>
          {(lobbyVoice.listening || heard) && <p className="mt-3 text-sm text-muted" role="status">{lobbyVoice.interim ? `Hearing: “${lobbyVoice.interim}”` : heard || 'Listening… say “start” or “formula one”.'}</p>}
          {lobbyVoice.error && <p className="mt-2 text-sm text-orange" role="alert">{lobbyVoice.error}</p>}
          {hasGhost && (race || !f1) && <p className="mt-3 flex items-center gap-2 text-sm text-muted"><Ghost size={15} className="text-accent2" aria-hidden /> Your best {f1 ? 'lap' : 'ring-race run'} races you as a see-through cyan {f1 ? 'car' : 'plane'}.</p>}
        </section>

        <section className="surface rounded-3xl p-6" aria-label="Controls">
          <h2 className="mb-3 font-display text-xl font-bold">Controls</h2>
          <div className="space-y-1.5 text-sm text-muted"><KeyHelp vehicle={setup.vehicle} /></div>
          <p className="mt-3 text-sm text-muted">Anytime: <Key>Esc</Key>/<Key>P</Key> pause · <Key>M</Key> mute · <Key>V</Key> voice commands (Chrome / Edge) · <Key>H</Key> or <Key>?</Key> controls · <Key>R</Key> restart (when paused or finished). Touch screens get on-screen buttons.</p>
          <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted">
            {f1 ? <>
              <li>Keep the tyres between 90 and 110 °C. Sliding, wheelspin and locked brakes heat and wear them; worn tyres slide, 0 % is a puncture.</li>
              <li>Feed the throttle in out of slow corners: too much power mid-corner spins the car. Cold tyres grip less.</li>
              <li>Hard driving heats the engine (it loses power) and the brakes (they fade). Fuel burns with the throttle; a full tank lasts about 9 laps.</li>
              <li>Press <Key>B</Key> to box: at the pit entry the car drives itself down the lane at 80 km/h, stops for new tyres and fuel, and gives you control back at the exit.</li>
              <li>Finish a Grand Prix for {XP_REWARD} XP (once a day).</li>
            </> : <>
              <li>Full throttle on the runway, then pull back gently at about 100 km/h. Below about 85 km/h (75 with flaps) the wing stalls: the horn sounds and the nose drops.</li>
              <li>Land on the runway: slower than 130 km/h, sinking less than about 3 m/s, wings level, nose not down. The PAPI lights show the glide path: two white, two red is perfect.</li>
              <li>Watch the windsock; clouds hide everything, so fly on the instruments inside them.</li>
              <li>Finish a ring race or the landing challenge for {XP_REWARD} XP (once a day).</li>
            </>}
          </ul>
        </section>
      </div>
    </>
  )
}

/* ------------------------------------ voice commands ------------------------------------ */

// matchCommand forgives small typos but not sound-alikes, so the likely mishearings are listed too
const VOICE_COMMON: VoiceCommand[] = [
  { id: 'pause', phrases: ['pause', 'pause game', 'paws', 'pours', 'hold on', 'wait'] },
  { id: 'resume', phrases: ['resume', 'continue', 'unpause', 'resume game', 'go on', 'play'] },
  { id: 'restart', phrases: ['restart', 'start again', 'try again', 'reset', 'restart race'] },
  { id: 'mute', phrases: ['mute', 'sound off', 'quiet'] },
  { id: 'unmute', phrases: ['unmute', 'sound on'] },
  { id: 'camera', phrases: ['camera', 'change camera', 'next camera', 'switch camera', 'change view', 'next view'] },
  { id: 'cockpit', phrases: ['cockpit', 'cockpit view', 'onboard', 'inside view'] },
  { id: 'chase', phrases: ['chase', 'chase camera', 'chase view', 'outside view'] },
  { id: 'lobby', phrases: ['lobby', 'main menu', 'menu', 'exit', 'quit', 'leave', 'go back'] },
  { id: 'help', phrases: ['help', 'controls', 'show controls', 'what are the controls'] },
  { id: 'switch-plane', phrases: ['switch to plane', 'switch to the plane', 'play plane', 'fly a plane', 'airplane mode'] },
  { id: 'switch-f1', phrases: ['switch to formula one', 'switch to f1', 'switch to formula 1', 'play formula one', 'play f1', 'car mode'] },
]
const VOICE_F1: VoiceCommand[] = [
  { id: 'pit', phrases: ['pit stop', 'box box', 'box', 'pit', 'pits', 'box this lap', 'pit this lap', 'boxbox', 'books books', 'pitstop'] },
  { id: 'pit-cancel', phrases: ['cancel pit', 'stay out', 'no pit', 'cancel box', 'cancel the pit stop'] },
  { id: 'drs', phrases: ['drs', 'd r s', 'drs open', 'open drs', 'deers', 'the rs', 'overtake'] },
  { id: 'soft', phrases: ['soft', 'softs', 'soft tyres', 'soft tires', 'soft tyre'] },
  { id: 'medium', phrases: ['medium', 'mediums', 'medium tyres', 'medium tires'] },
  { id: 'hard', phrases: ['hard', 'hards', 'hard tyres', 'hard tires'] },
]
const VOICE_PLANE: VoiceCommand[] = [
  { id: 'throttle-up', phrases: ['throttle up', 'more power', 'power up', 'more throttle', 'increase throttle', 'faster'] },
  { id: 'throttle-down', phrases: ['throttle down', 'less power', 'power down', 'less throttle', 'reduce throttle', 'reduce power', 'slower'] },
  { id: 'full', phrases: ['full throttle', 'full power', 'max power', 'maximum power', 'takeoff power'] },
  { id: 'idle', phrases: ['idle', 'throttle idle', 'cut power', 'cut throttle', 'power off', 'idol'] },
  { id: 'flaps', phrases: ['flaps', 'flaps down', 'extend flaps', 'more flaps', 'flap', 'flops'] },
  { id: 'flaps-up', phrases: ['flaps up', 'retract flaps', 'flaps in', 'no flaps', 'flops up'] },
  { id: 'brakes', phrases: ['brakes', 'brake', 'breaks', 'apply brakes', 'wheel brakes'] },
]
const VOICE_LABEL: Record<string, string> = {
  pause: 'Pause', resume: 'Resume', restart: 'Restart', mute: 'Mute', unmute: 'Sound on', camera: 'Next camera', cockpit: 'Cockpit view',
  chase: 'Chase view', lobby: 'Back to the lobby', help: 'Controls', 'switch-plane': 'Switching to the plane', 'switch-f1': 'Switching to Formula 1', pit: 'Box, box', 'pit-cancel': 'Pit stop cancelled', drs: 'DRS', soft: 'Soft tyres next', medium: 'Medium tyres next',
  hard: 'Hard tyres next', 'throttle-up': 'Throttle up', 'throttle-down': 'Throttle down', full: 'Full throttle', idle: 'Throttle idle',
  flaps: 'Flaps down one step', 'flaps-up': 'Flaps up one step', brakes: 'Brakes',
}

/* ------------------------------------ playing ------------------------------------ */

interface Result { title: string; big: string; lines: string[]; xp: number; fail: boolean; medal?: MedalKind | null; share?: { ms: number; hash: string }; badge?: MedalKind | null; roast?: string | null }

const roastFor = (kind: 'win' | 'lose' | 'crash' | 'dnf'): string | null => { try { return gameRoast(kind) } catch { return null } }

const HANDLED = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyZ', 'KeyX', 'KeyG', 'KeyT', 'KeyY', 'KeyB', 'KeyC',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'PageUp', 'PageDown',
  'NumpadAdd', 'NumpadSubtract', 'Equal', 'Minus',
])

function Hold({ field, touch, className = '', children }: { field: Exclude<keyof TouchState, 'tilt'>; touch: RefObject<TouchState>; className?: string; children: ReactNode }) {
  const on = (v: boolean) => { touch.current[field] = v }
  return (
    <div
      aria-hidden="true"
      className={`gm-tbtn ${className}`}
      onPointerDown={(e) => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ } on(true) }}
      onPointerUp={() => on(false)}
      onPointerCancel={() => on(false)}
      onLostPointerCapture={() => on(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>
  )
}

/** updates the daily streak when today's challenge is finished; returns the streak and the bonus XP (once a day) */
function completeDaily(day: string): { streak: number; first: boolean; ms?: number } {
  const d = readDaily()
  if (d.last === day) return { streak: d.streak, first: false }
  const gap = d.last ? dayDiff(d.last, day) : 99
  const streak = gap === 1 ? d.streak + 1 : 1
  save(DAILY_STORE, { ...d, last: day, streak })
  return { streak, first: true }
}

function challengeLine(ch: Challenge | null, ms: number): string | null {
  if (!ch) return null
  const diff = Math.abs(ms - ch.beat) / 1000
  return ms < ch.beat ? `You beat ${ch.by}'s time by ${diff.toFixed(1)} s!` : `${ch.by} was ${diff.toFixed(1)} s faster. Try again!`
}

function Session({ setup, daily, weekly, challenge, onSetup, onExit, onAgain, onSwitch }: { setup: Setup; daily: Daily | null; weekly: Weekly | null; challenge: Challenge | null; onSetup: (s: Setup) => void; onExit: () => void; onAgain: () => void; onSwitch: (v: Vehicle) => void }) {
  const { user } = useAuth()
  const { prefs } = usePrefs()
  const calm = useCalm()
  const dispatch = useDispatch()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hudRef = useRef<HTMLCanvasElement>(null)
  const runnerRef = useRef<Runner | null>(null)
  const [paused, setPausedState] = useState(false)
  const [muted, setMuted] = useState(() => readSaved().muted)
  const [result, setResult] = useState<Result | null>(null)
  const [announce, setAnnounce] = useState('')
  const [quality, setQualityName] = useState<QualityName | null>(null)
  const [failed, setFailed] = useState(false)
  const [ctxLost, setCtxLost] = useState(false)
  const [crashed, setCrashed] = useState(false)
  const [help, setHelp] = useState(false)
  const [loading, setLoading] = useState(true)
  const [caption, setCaption] = useState('')
  const [tilt, setTilt] = useState(false)
  const captionT = useRef(0)
  const userName = user?.username ?? 'A friend'
  const boardName = user?.username ?? 'You'
  const helpRef = useRef(false)
  const touch = useRef<TouchState>(makeTouch())
  const voiceLine = useRef<{ text: string; until: number }>({ text: '', until: 0 })
  const pausedRef = useRef(false)
  const doneRef = useRef(false)
  const live = useRef({ prefs, dispatch, muted })
  useEffect(() => { live.current = { prefs, dispatch, muted } })
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])
  const isTouch = useMemo(() => { try { return window.matchMedia('(pointer: coarse)').matches } catch { return false } }, [])
  const f1 = setup.vehicle === 'f1'

  /** let go of every on-screen button (they unmount while paused, so a release event may never arrive) */
  const releaseTouch = useCallback(() => {
    const t = touch.current as unknown as Record<string, boolean | number>
    for (const k of Object.keys(t)) if (k !== 'tilt') t[k] = false
  }, [])

  const setPaused = useCallback((p: boolean) => {
    if (p) releaseTouch()
    pausedRef.current = p
    setPausedState(p)
    runnerRef.current?.setPaused(p)
    if (!p) { const a = document.activeElement as HTMLElement | null; a?.blur?.() }
  }, [releaseTouch])

  const toggleHelp = useCallback(() => {
    const open = !helpRef.current
    helpRef.current = open
    setHelp(open)
    setPaused(open)
  }, [setPaused])

  // the splash fades after a moment so the first 3D frame is ready behind it
  useEffect(() => {
    const id = window.setTimeout(() => setLoading(false), 1100)
    return () => window.clearTimeout(id)
  }, [])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      save(STORE, { ...readSaved(), muted: !m })
      return !m
    })
  }, [])

  // ---- voice commands
  const commands = useMemo(() => [...VOICE_COMMON, ...(f1 ? VOICE_F1 : VOICE_PLANE)], [f1])
  const onHeard = (text: string, alts: string[]) => {
    let m = null
    for (const t of [text, ...alts]) { m = matchCommand(t, commands); if (m) break }
    const show = (line: string) => {
      voiceLine.current = { text: line, until: performance.now() + 3200 }
      setCaption(line)
      window.clearTimeout(captionT.current)
      captionT.current = window.setTimeout(() => setCaption(''), 3200)
    }
    if (!m) { show(`Voice: "${text}" is not a command`); return }
    show(`Voice: ${VOICE_LABEL[m.id] ?? m.id}`)
    setAnnounce(`Voice command: ${VOICE_LABEL[m.id] ?? m.id}.`)
    if (m.id === 'pause') { if (!doneRef.current) setPaused(true) }
    else if (m.id === 'resume') { helpRef.current = false; setHelp(false); setPaused(false) }
    else if (m.id === 'restart') onAgain()
    else if (m.id === 'lobby') onExit()
    else if (m.id === 'help') { if (!doneRef.current) toggleHelp() }
    else if (m.id === 'switch-plane') onSwitch('plane')
    else if (m.id === 'switch-f1') onSwitch('f1')
    else if (m.id === 'mute') { if (!muted) toggleMute() }
    else if (m.id === 'unmute') { if (muted) toggleMute() }
    else runnerRef.current?.command(m.id)
  }
  const voice = useVoice({ continuous: true, onFinal: onHeard })
  const voiceToggle = useRef(voice.toggle)
  voiceToggle.current = voice.toggle

  // ---- tilt steering (phones and tablets): lean the device left or right
  const canTilt = isTouch && typeof window !== 'undefined' && 'DeviceOrientationEvent' in window
  const toggleTilt = async () => {
    if (tilt) { setTilt(false); return }
    const DO = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
    try {
      if (typeof DO.requestPermission === 'function') { const r = await DO.requestPermission(); if (r !== 'granted') return }
    } catch { return }
    setTilt(true)
  }
  useEffect(() => {
    if (!tilt) return
    const on = (e: DeviceOrientationEvent) => {
      const ang = (screen.orientation?.angle ?? 0) % 360
      const raw = ang === 90 ? (e.beta ?? 0) : ang === 270 ? -(e.beta ?? 0) : (e.gamma ?? 0)
      touch.current.tilt = Math.max(-1, Math.min(1, raw / 32))
    }
    window.addEventListener('deviceorientation', on)
    return () => { window.removeEventListener('deviceorientation', on); touch.current.tilt = 0 }
  }, [tilt])

  const chooseQuality = (qv: QualityPref) => {
    onSetup({ ...setup, quality: qv })
    runnerRef.current?.setQuality(qv)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    const hud = hudRef.current
    const wrap = wrapRef.current
    if (!canvas || !hud || !wrap) return
    const keys: Record<string, boolean | undefined> = Object.create(null)
    const taps = new Set<string>()
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
    }
    const onDown = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!e.repeat && !doneRef.current) {
          if (helpRef.current) { helpRef.current = false; setHelp(false); setPaused(false) } else setPaused(!pausedRef.current)
        }
        e.preventDefault()
        return
      }
      if ((e.code === 'KeyH' || e.key === '?') && !e.repeat) { if (!doneRef.current) toggleHelp(); e.preventDefault(); return }
      if (e.code === 'KeyR' && !e.shiftKey && !e.repeat && (pausedRef.current || doneRef.current)) { onAgain(); e.preventDefault(); return }
      if (e.code === 'KeyM' && !e.repeat) { toggleMute(); e.preventDefault(); return }
      if (e.code === 'KeyV' && !e.repeat) { voiceToggle.current(); e.preventDefault(); return }
      if (pausedRef.current || doneRef.current) return
      if (HANDLED.has(e.code)) {
        keys[e.code] = true
        if (!e.repeat) taps.add(e.shiftKey && e.code === 'KeyR' ? 'ShiftR' : e.code)
        e.preventDefault()
      }
    }
    const onUp = (e: KeyboardEvent) => {
      if (!HANDLED.has(e.code)) return
      keys[e.code] = false
      if (!pausedRef.current && !doneRef.current && !typing(e.target)) e.preventDefault()
    }
    const clearKeys = () => { for (const k of HANDLED) keys[k] = false; releaseTouch() }
    const onVis = () => { if (document.hidden) { clearKeys(); if (!doneRef.current) setPaused(true) } }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', clearKeys)
    document.addEventListener('visibilitychange', onVis)

    const host = {
      canvas, hud, wrap, keys, taps, touch, calm,
      touchLift: isTouch ? 150 : 0,
      quality: setup.quality,
      announce: (t: string) => setAnnounce(t),
      soundLevel: () => {
        const L = live.current
        return L.prefs.sfx && !L.prefs.focus && !L.muted && !pausedRef.current ? L.prefs.volume * (L.prefs.sfxVolume ?? 1) : 0
      },
      onQuality: (n: QualityName) => setQualityName(n),
      onContext: (lost: boolean) => setCtxLost(lost),
      onFatal: () => setCrashed(true),
      voiceLine: () => (performance.now() < voiceLine.current.until ? voiceLine.current.text : ''),
    }

    const evSeed = daily?.seed ?? weekly?.seed
    // the victory jingle on the results screen (silent when the sound is off, muted or in Focus mode)
    const cheer = () => { playJingle(host.soundLevel()) }

    const reward = (): number => {
      const saved = readSaved()
      let xp = 0
      const today = dayKey()
      if (saved.xpDay !== today) {
        xp = XP_REWARD
        saved.xpDay = today
        live.current.dispatch({ t: 'xp', n: XP_REWARD })
        save(STORE, saved)
      }
      return xp
    }

    const dailyBonus = (lines: string[]): number => {
      if (!daily) return 0
      const d = completeDaily(daily.day)
      lines.push(d.first ? `Daily challenge complete! Streak: ${d.streak} day${d.streak === 1 ? '' : 's'}. +${DAILY_XP} XP.` : `Daily challenge done again. Streak: ${d.streak} day${d.streak === 1 ? '' : 's'}.`)
      if (!d.first) return 0
      live.current.dispatch({ t: 'xp', n: DAILY_XP })
      return DAILY_XP
    }

    const planeMode = makePlaneMode(host, setup.mode, {
      finish: (r) => {
        doneRef.current = true
        clearKeys()
        const saved = readSaved()
        const lines = [...r.lines]
        let medal: MedalKind | null = null
        let shareInfo: Result['share']
        let badge: MedalKind | null = null
        if (r.crashes > 0) lines.push(`Crashes on the way: ${r.crashes}.`)
        if (r.kind === 'race') {
          const ms = Math.round(r.time * 1000)
          const prev = saved.best[PLANE_RACE]
          const isBest = prev === undefined || ms < prev
          if (isBest) { saved.best = { ...saved.best, [PLANE_RACE]: ms }; lines.unshift(prev ? `New best time! Old best: ${fmtTime(prev / 1000)}.` : 'First ring-race time saved on this device.') }
          else lines.unshift(`Your best ring-race time is ${fmtTime(prev / 1000)}.`)
          medal = timedMedal(isBest, ms, prev)
          if (r.ghostSaved) lines.push('Your best run is saved as a ghost: you will race it next time.')
          const cl = challengeLine(challenge, ms)
          if (cl) lines.push(cl)
          if (weekly) { const w = addWeekly(boardName, ms); lines.push(w.line); badge = w.badge }
          shareInfo = { ms, hash: `/game?v1=plane&mode=race${setup.time === 'night' ? '&time=night' : ''}&beat=${ms}&by=${encodeURIComponent(userName)}` }
          emitQuest({ type: 'race-finish', ms, laps: 1, players: 1 })
        } else {
          const prev = saved.best[PLANE_LANDING]
          if (prev === undefined || r.score > prev) saved.best = { ...saved.best, [PLANE_LANDING]: r.score }
          if (prev !== undefined) lines.push(`Best landing score: ${Math.max(prev, r.score)}.`)
          medal = r.score >= 85 ? 'gold' : r.score >= 65 ? 'silver' : r.score >= 40 ? 'bronze' : null
        }
        save(STORE, saved)
        const xp = reward() + dailyBonus(lines)
        if (!live.current.prefs.focus && r.score >= 65) celebrate({ kind: 'finish' })
        cheer()
        const roast = roastFor(r.crashes > 0 ? 'crash' : r.kind === 'race' || r.score >= 65 ? 'win' : 'lose')
        setResult({ title: r.kind === 'race' ? 'Ring race complete!' : 'Landed!', big: r.kind === 'race' ? fmtTime(r.time) : `${r.score} / 100`, lines, xp, fail: false, medal, share: shareInfo, badge, roast })
      },
    }, evSeed, setup.time === 'night')
    const makeMode = makeF1Mode(host, { mode: setup.mode === 'free' ? 'free' : 'race', laps: setup.f1Laps, compound: setup.compound, opponents: setup.opponents, seed: evSeed !== undefined ? Math.floor(evSeed * 65535) + 1 : undefined, night: setup.time === 'night' }, {
      lap: (lapSec, ghostSaved) => {
        audio.sfx('coin')
        const ms = Math.round(lapSec * 1000)
        const saved = readSaved()
        const prev = saved.best[BEST_LAP]
        const isBest = prev === undefined || ms < prev
        if (isBest) { saved.best = { ...saved.best, [BEST_LAP]: ms }; save(STORE, saved) }
        setAnnounce(`Lap ${fmtLap(lapSec)}.${isBest ? ' New best lap!' : ''}${ghostSaved ? ' Saved as your ghost.' : ''}`)
      },
      finish: (r) => {
        doneRef.current = true
        clearKeys()
        if (r.position < 0) {
          audio.sfx('wrong')
          setResult({ title: 'Retired', big: 'DNF', lines: ['Out of fuel before the flag. Watch the fuel gauge and box (B) in time.'], xp: 0, fail: true, roast: roastFor('dnf') })
          return
        }
        const ms = Math.round(r.time * 1000)
        const saved = readSaved()
        const key = `f1:${setup.f1Laps}`
        const prev = saved.best[key]
        const isBest = prev === undefined || ms < prev
        if (isBest) { saved.best = { ...saved.best, [key]: ms }; save(STORE, saved) }
        const extra: string[] = []
        const cl = challengeLine(challenge, ms)
        if (cl) extra.push(cl)
        let badge: MedalKind | null = null
        if (weekly) { const w = addWeekly(boardName, ms); extra.push(w.line); badge = w.badge }
        const xp = reward() + dailyBonus(extra)
        const medal: MedalKind = r.cars > 1 ? (r.position === 1 ? 'gold' : r.position <= 3 ? 'silver' : 'bronze') : timedMedal(isBest, ms, prev)
        emitQuest({ type: 'race-finish', ms, laps: setup.f1Laps, players: 1 })
        if (!live.current.prefs.focus && r.position <= 3) celebrate({ kind: 'finish' })
        cheer()
        setResult({
          title: r.position === 1 ? 'You won the Grand Prix!' : r.cars > 1 ? `You finished ${ordinal(r.position)} of ${r.cars}` : 'Race complete!',
          big: fmtTime(r.time),
          lines: [
            isBest ? (prev ? `New best race time! Old best: ${fmtTime(prev / 1000)}.` : 'First race time saved on this device.') : `Your best ${setup.f1Laps}-lap time is ${fmtTime(prev / 1000)}.`,
            `Fastest lap: ${fmtLap(r.bestLap)}`,
            ...extra,
          ],
          xp,
          fail: false,
          medal,
          badge,
          roast: roastFor(r.position <= 3 ? 'win' : 'lose'),
          share: { ms, hash: `/game?v1=f1&mode=race&laps=${setup.f1Laps}${setup.time === 'night' ? '&time=night' : ''}&beat=${ms}&by=${encodeURIComponent(userName)}` },
        })
      },
    })
    const runner = f1 ? startRunner(host, makeMode) : startRunner(host, planeMode, true)
    if (!runner) setFailed(true)
    runnerRef.current = runner
    setAnnounce(f1 ? 'Loading the circuit…' : 'Loading the island…')

    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', clearKeys)
      document.removeEventListener('visibilitychange', onVis)
      runner?.dispose()
      runnerRef.current = null
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const modeLabel = (f1 ? (setup.mode === 'race' ? `Grand Prix · ${setup.f1Laps} laps · ${setup.opponents + 1} cars` : 'F1 practice') : setup.mode === 'race' ? 'Ring race' : setup.mode === 'landing' ? 'Landing challenge' : 'Free flight') + (setup.time === 'night' ? ' · night' : '')
  const soundOff = !prefs.sfx || prefs.focus

  return createPortal(
    <div className="gm-full">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-bold sm:text-xl">Fly &amp; Drive 3D</h1>
          <p className="gm-sub text-sm text-muted">{modeLabel}{quality ? ` · ${quality} quality${setup.quality === 'auto' ? ' (auto)' : ''}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setPaused(!paused)} disabled={!!result} icon={paused ? <Play size={15} /> : <Pause size={15} />} aria-label={paused ? 'Resume the game' : 'Pause the game'}>{paused ? 'Resume' : 'Pause'}</Button>
          {voice.supported && (
            <Button variant={voice.listening ? 'primary' : 'outline'} size="sm" onClick={voice.toggle} icon={voice.listening ? <Mic size={15} /> : <MicOff size={15} />} aria-pressed={voice.listening} aria-label={voice.listening ? 'Stop voice commands' : 'Start voice commands'} title={f1 ? 'Say: box box, DRS, soft / medium / hard, camera, pause, resume, restart' : 'Say: full throttle, throttle up / down, idle, flaps, flaps up, brakes, camera, pause, resume, restart'}>{voice.listening ? 'Listening' : 'Voice'}</Button>
          )}
          {canTilt && (
            <Button variant={tilt ? 'primary' : 'outline'} size="sm" onClick={toggleTilt} icon={<Smartphone size={15} />} aria-pressed={tilt} aria-label={tilt ? 'Turn tilt steering off' : 'Steer by tilting the device'}>{tilt ? 'Tilt on' : 'Tilt'}</Button>
          )}
          <Button variant="outline" size="sm" onClick={toggleHelp} disabled={!!result} icon={<Keyboard size={15} />} aria-pressed={help} aria-label="Show the controls" title="Controls (H or ?)">Controls</Button>
          <Button variant="outline" size="sm" onClick={toggleMute} icon={muted ? <VolumeX size={15} /> : <Volume2 size={15} />} aria-pressed={muted} aria-label={muted ? 'Unmute game sound' : 'Mute game sound'} title={soundOff ? 'Game sound is off in Settings or Focus mode' : undefined}>{muted ? 'Unmute' : 'Mute'}</Button>
          <Button variant="outline" size="sm" onClick={onExit} icon={<X size={15} />} aria-label="Leave the game and go back to the lobby">Lobby</Button>
        </div>
      </div>

      <div ref={wrapRef} className="gm-stage">
        <canvas ref={canvasRef} className="gm-canvas" role="img" aria-label={`3D game view. ${modeLabel}. The keys are listed under the game.`} />
        <canvas ref={hudRef} className="gm-hud" aria-hidden="true" />

        {voice.listening && (caption || voice.interim) && (
          <div className="gm-caption" aria-hidden="true">{voice.interim ? `“${voice.interim}”` : caption}</div>
        )}
        {daily && !result && <div className="gm-badge" aria-hidden="true"><CalendarDays size={13} /> Daily challenge</div>}
        {weekly && !result && <div className="gm-badge" aria-hidden="true"><CalendarRange size={13} /> Weekly tournament</div>}

        {(ctxLost || crashed) && !failed && (
          <div className="gm-overlay" role="alert">
            <div className="gm-card">
              <h2 className="font-display text-2xl font-bold">{crashed ? 'The game stopped' : 'The 3D view was reset'}</h2>
              <p className="mt-2 text-sm text-muted">{crashed ? 'Something went wrong while drawing the game. Restarting usually fixes it; if it keeps happening, pick Low graphics quality in the lobby.' : 'The graphics driver reset the 3D view. It should come back in a moment; if it does not, restart the game.'}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button onClick={onAgain} icon={<RotateCcw size={16} />} autoFocus>Restart</Button>
                <Button variant="outline" onClick={onExit} icon={<X size={16} />}>Back to the lobby</Button>
              </div>
            </div>
          </div>
        )}

        {failed && (
          <div className="gm-overlay" role="alert">
            <div className="gm-card">
              <h2 className="font-display text-2xl font-bold">3D is not available</h2>
              <p className="mt-2 text-sm text-muted">This browser or computer could not start WebGL. Try Chrome or Edge, turn on hardware acceleration, or update the graphics driver.</p>
              <div className="mt-5 flex justify-center"><Button onClick={onExit} icon={<X size={16} />}>Back to the lobby</Button></div>
            </div>
          </div>
        )}

        {isTouch && !paused && !result && (
          <div className="gm-pad" aria-hidden="true">
            <div className="gm-pad-group">
              <Hold field="left" touch={touch}>◀</Hold>
              <Hold field="right" touch={touch}>▶</Hold>
            </div>
            {f1 ? (
              <div className="gm-pad-group">
                <div className="flex flex-col gap-2">
                  <Hold field="boost" touch={touch} className="gm-tbtn-sm gm-tbtn-drs">DRS</Hold>
                  <Hold field="box" touch={touch} className="gm-tbtn-sm">BOX</Hold>
                </div>
                <div className="flex flex-col gap-2">
                  <Hold field="cam" touch={touch} className="gm-tbtn-sm">CAM</Hold>
                  <Hold field="cycle" touch={touch} className="gm-tbtn-sm">TYRE</Hold>
                </div>
                <div className="flex flex-col gap-2">
                  <Hold field="up" touch={touch}>GAS</Hold>
                  <Hold field="down" touch={touch}>BRAKE</Hold>
                </div>
              </div>
            ) : (
              <div className="gm-pad-group">
                <div className="flex flex-col gap-2">
                  <Hold field="cam" touch={touch} className="gm-tbtn-sm">CAM</Hold>
                  <Hold field="flaps" touch={touch} className="gm-tbtn-sm">FLAPS</Hold>
                  <Hold field="boost" touch={touch} className="gm-tbtn-sm">BRAKE</Hold>
                </div>
                <div className="flex flex-col gap-2">
                  <Hold field="thrUp" touch={touch} className="gm-tbtn-sm gm-tbtn-thr">THR+</Hold>
                  <Hold field="thrDown" touch={touch} className="gm-tbtn-sm gm-tbtn-thr">THR−</Hold>
                </div>
                <div className="flex flex-col gap-2">
                  <Hold field="down" touch={touch}>NOSE▲</Hold>
                  <Hold field="up" touch={touch}>NOSE▼</Hold>
                </div>
              </div>
            )}
          </div>
        )}

        {loading && !failed && (
          <div className="gm-loading" role="status" aria-live="polite">
            <div className="gm-loading-ring" aria-hidden />
            <p className="font-display text-lg font-bold">{f1 ? 'Warming up the engine…' : 'Preparing for takeoff…'}</p>
            <p className="text-sm opacity-70">MYTHIQ · Fly &amp; Drive 3D</p>
          </div>
        )}

        {help && !result && (
          <div className="gm-overlay" role="dialog" aria-modal="true" aria-label="Controls">
            <div className="gm-card text-left">
              <h2 className="mb-3 text-center font-display text-2xl font-bold">Controls</h2>
              <div className="space-y-1.5 text-sm text-muted"><KeyHelp vehicle={setup.vehicle} /></div>
              <p className="mt-3 text-sm text-muted"><Key>Esc</Key>/<Key>P</Key> pause · <Key>M</Key> mute · <Key>V</Key> voice · <Key>R</Key> restart (when paused) · <Key>H</Key> this help</p>
              <div className="mt-5 flex justify-center"><Button onClick={toggleHelp} icon={<Play size={16} />} autoFocus>Back to the game</Button></div>
            </div>
          </div>
        )}

        {paused && !help && !result && (
          <div className="gm-overlay" role="dialog" aria-modal="true" aria-label="Game paused">
            <div className="gm-card">
              <h2 className="mb-1 font-display text-2xl font-bold">Paused</h2>
              <p className="mb-4 text-sm text-muted">Press Esc or P to continue · R restarts · H shows the controls.</p>
              <div className="mb-4 flex flex-wrap justify-center gap-2" role="group" aria-label="Graphics quality">
                {QUALITIES.map((qv) => (
                  <Chip key={qv} active={setup.quality === qv} onClick={() => chooseQuality(qv)}>{qv === 'auto' ? 'Auto' : qv[0].toUpperCase() + qv.slice(1)}</Chip>
                ))}
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setPaused(false)} icon={<Play size={16} />} autoFocus>Resume</Button>
                <Button variant="outline" onClick={onAgain} icon={<RotateCcw size={16} />}>Restart</Button>
                <Button variant="outline" onClick={onExit} icon={<X size={16} />}>Lobby</Button>
              </div>
            </div>
          </div>
        )}

        {result && (
          <div className="gm-overlay" role="dialog" aria-modal="true" aria-label={result.title}>
            <div className="gm-card">
              {!result.fail && (result.medal
                ? <div className="gm-medal" aria-label={`${result.medal} medal`}><Medal size={40} style={{ color: MEDAL_COLOR[result.medal] }} aria-hidden /><span style={{ color: MEDAL_COLOR[result.medal] }}>{result.medal[0].toUpperCase() + result.medal.slice(1)} medal</span></div>
                : <Trophy size={34} className="mx-auto mb-2 text-orange" aria-hidden />)}
              <h2 className="font-display text-2xl font-bold">{result.title}</h2>
              <p className="mt-1 font-display text-4xl font-bold">{result.big}</p>
              {result.badge && (
                <div className="gm-medal mt-2" role="img" aria-label={`Weekly tournament ${result.badge} badge`}>
                  <Award size={30} style={{ color: MEDAL_COLOR[result.badge] }} aria-hidden />
                  <span className="text-sm" style={{ color: MEDAL_COLOR[result.badge] }}>Weekly {result.badge} badge</span>
                </div>
              )}
              {result.lines.map((l) => <p key={l} className="mt-1 text-sm text-muted">{l}</p>)}
              {result.roast && <p className="mt-2 text-sm font-semibold text-orange" role="note">{result.roast}</p>}
              {!result.fail && <p className="mt-3 flex items-center justify-center gap-1.5 text-sm"><Timer size={14} aria-hidden className="text-accent2" /> {result.xp ? `+${result.xp} XP (once per day)` : `XP for racing is once per day; you already got today's ${XP_REWARD}.`}</p>}
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button onClick={onAgain} icon={<RotateCcw size={16} />} autoFocus>Go again</Button>
                {result.share && (
                  <Button variant="outline" icon={<Share2 size={16} />} onClick={async () => {
                    const r = await shareText('MYTHIQ race challenge', `I did ${fmtTime(result.share!.ms / 1000)}. Can you beat it?`, result.share!.hash)
                    setAnnounce(r === 'copied' ? 'Challenge link copied.' : r === 'shared' ? 'Challenge shared.' : 'Could not share the link.')
                  }}>Challenge a friend</Button>
                )}
                <Button variant="outline" onClick={onExit} icon={<X size={16} />}>Change settings</Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <p className="gm-rotate mt-2 text-sm text-muted">Turn your phone sideways for a bigger view and more room for the buttons.</p>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      {voice.error && <p className="mt-2 text-sm text-orange" role="alert">{voice.error}</p>}
      {voice.listening && voice.interim && <p className="mt-2 text-sm text-muted" aria-hidden="true">Hearing: “{voice.interim}”</p>}
      {isTouch && <p className="gm-foot mt-2 text-sm text-muted">Hold the round buttons to {f1 ? 'drive' : 'fly'}{canTilt ? ' (or turn on Tilt to steer by leaning the device)' : ''}. Use Pause to stop; Controls lists every button.</p>}
      <p className={`gm-foot mt-3 text-sm text-muted ${isTouch ? 'hidden' : ''}`}>
        {f1
          ? <><Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key> drive · <Key>Space</Key> DRS · <Key>B</Key> box · <Key>T</Key> tyres · <Key>C</Key> camera</>
          : <><Key>S</Key>/<Key>W</Key> pitch · <Key>A</Key><Key>D</Key> roll · <Key>Q</Key><Key>E</Key> rudder · <Key>R</Key>/<Key>F</Key> throttle · <Key>X</Key>/<Key>G</Key> flaps · <Key>T</Key>/<Key>Y</Key> trim · <Key>Space</Key> brakes · <Key>C</Key> camera</>}
        {' '}· <Key>M</Key> mute · <Key>V</Key> voice · <Key>H</Key> help · <Key>Esc</Key> pause
        {soundOff ? ' · Game sound is off (Settings or Focus mode).' : ''}
      </p>
    </div>,
    document.body,
  )
}

