// TEMPORARY: the old 2D plane / car game, used until the 3D plane replaces it.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Car, CircleDot, Flag, Gamepad2, Gauge, Pause, Play, Plane, RotateCcw, Timer, Trophy, Users, Volume2, VolumeX, X } from 'lucide-react'
import { Button, Chip, Eyebrow, Page } from '../components/ui'
import { useRoute } from '../lib/router'
import { usePrefs } from '../state/prefs'
import { useDispatch } from '../state/progress'
import { audio } from '../lib/audio'
import { celebrate, useCalm } from '../lib/fx'
import { load, save } from '../lib/storage'
import { emitQuest } from '../data/quests'
import { createGame, fmtLap, fmtTime, isF1, stepGame, type Controls, type Kind, type Mode } from '../game/engine'
import { COMPOUND, COMPOUNDS, RPM_MAX, type Compound } from '../game/f1'
import { createScene, drawGame } from '../game/render'
import { createHum, type Hum } from '../game/hum'

/* ------------------------------------ settings & saved data ------------------------------------ */

interface Setup { players: 1 | 2; kinds: [Kind, Kind]; mode: Mode; laps: number; f1Laps: number; compounds: [Compound, Compound] }
interface Saved { best: Record<string, number>; xpDay: string; muted: boolean; setup: Setup }

const STORE = 'mythiq:game:v1'
const F1_LAPS = [3, 5, 10]
const DEFAULT_SETUP: Setup = { players: 1, kinds: ['plane', 'car'], mode: 'race', laps: 1, f1Laps: 5, compounds: ['medium', 'medium'] }
const DEFAULT_SAVED: Saved = { best: {}, xpDay: '', muted: false, setup: DEFAULT_SETUP }
const STEP = 1 / 60
const XP_REWARD = 10
const BEST_LAP = 'f1lap'

const asKind = (v: unknown, d: Kind): Kind => (v === 'plane' || v === 'car' || v === 'f1' ? v : d)
const asCompound = (v: unknown): Compound => (v === 'soft' || v === 'medium' || v === 'hard' ? v : 'medium')

/** F1 runs on its own circuit, so either both players drive F1 or nobody does */
function normKinds(k: [Kind, Kind]): [Kind, Kind] {
  if (k[0] === 'f1' || k[1] === 'f1') return ['f1', 'f1']
  return k
}

function cleanSetup(s: Partial<Setup> | undefined): Setup {
  const k = Array.isArray(s?.kinds) ? s.kinds : []
  const c = Array.isArray(s?.compounds) ? s.compounds : []
  const laps = Number(s?.laps)
  const f1Laps = Number(s?.f1Laps)
  return {
    players: s?.players === 2 ? 2 : 1,
    kinds: normKinds([asKind(k[0], 'plane'), asKind(k[1], 'car')]),
    mode: s?.mode === 'free' ? 'free' : 'race',
    laps: laps >= 1 && laps <= 3 ? Math.round(laps) : 1,
    f1Laps: F1_LAPS.includes(f1Laps) ? f1Laps : 5,
    compounds: [asCompound(c[0]), asCompound(c[1])],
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

/** Lobby options from a link such as #/game?mode=race&players=2 (used by "Host a game" in the chat). */
function fromQuery(q: URLSearchParams, base: Setup): Setup {
  const mode = q.get('mode')
  const pl = q.get('players')
  const laps = parseInt(q.get('laps') ?? '', 10)
  return {
    ...base,
    mode: mode === 'free' || mode === 'race' ? mode : base.mode,
    players: pl === '1' ? 1 : pl === '2' ? 2 : base.players,
    laps: laps >= 1 && laps <= 3 ? laps : base.laps,
    kinds: normKinds([asKind(q.get('v1'), base.kinds[0]), asKind(q.get('v2'), base.kinds[1])]),
  }
}

const bestKey = (k: Kind, laps: number) => `${k}:${laps}`
const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` }
const KIND_LABEL: Record<Kind, string> = { plane: 'Plane', car: 'Car', f1: 'F1' }
const sessionF1 = (s: Setup) => isF1(s)
const sessionLaps = (s: Setup) => (sessionF1(s) ? s.f1Laps : s.laps)

/* ------------------------------------ page ------------------------------------ */

export function LegacyGame() {
  const { query } = useRoute()
  const qs = query.toString()
  const [setup, setSetup] = useState<Setup>(() => fromQuery(query, readSaved().setup))
  const [playing, setPlaying] = useState(false)
  const [run, setRun] = useState(0)
  const first = useRef(true)

  // Opening another #/game?... link while this page is open: take the new options and show the lobby.
  useEffect(() => {
    if (first.current) { first.current = false; return }
    setSetup((s) => fromQuery(query, s))
    setPlaying(false)
  }, [qs]) // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => {
    save(STORE, { ...readSaved(), setup })
    setRun((r) => r + 1)
    setPlaying(true)
  }

  return (
    <Page>
      {playing
        ? <Session key={run} setup={setup} onExit={() => setPlaying(false)} onAgain={() => setRun((r) => r + 1)} />
        : <Lobby setup={setup} setSetup={setSetup} onStart={start} />}
    </Page>
  )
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

/** the per-vehicle key list for the controls card */
function KeyHelp({ kind, p2 }: { kind: Kind; p2: boolean }) {
  const up = p2 ? <Key>↑</Key> : <Key>W</Key>
  const down = p2 ? <Key>↓</Key> : <Key>S</Key>
  const lr = p2 ? <><Key>←</Key> <Key>→</Key></> : <><Key>A</Key> <Key>D</Key></>
  const action = p2 ? <><Key>Enter</Key> or <Key>Right Shift</Key></> : <><Key>Space</Key> or <Key>Left Shift</Key></>
  if (kind === 'plane') {
    return (
      <>
        <p>{lr} roll (bank) left / right, on the ground: steer</p>
        <p>{down} pull the nose up · {up} push the nose down (like a real yoke)</p>
        <p>Throttle: {p2 ? <><Key>.</Key> more · <Key>,</Key> less</> : <><Key>R</Key> more · <Key>F</Key> less</>} · wheel brakes: {action}</p>
      </>
    )
  }
  if (kind === 'f1') {
    return (
      <>
        <p>{up} throttle · {down} brake (hold at a standstill to reverse) · {lr} steer</p>
        <p>DRS: {action} (only in a DRS zone) · next pit tyres: {p2 ? <Key>/</Key> : <Key>C</Key>}</p>
      </>
    )
  }
  return (
    <>
      <p>{up} gas · {down} brake · {lr} steer</p>
      <p>Boost: {action}</p>
    </>
  )
}

function Lobby({ setup, setSetup, onStart }: { setup: Setup; setSetup: (s: Setup) => void; onStart: () => void }) {
  const best = useMemo(() => readSaved().best, [])
  const set = (p: Partial<Setup>) => setSetup({ ...setup, ...p })
  const f1 = sessionF1(setup)
  const setKind = (i: 0 | 1, k: Kind) => {
    if (k === 'f1') { set({ kinds: ['f1', 'f1'] }); return }
    if (f1) { set({ kinds: i === 0 ? [k, 'car'] : ['plane', k] }); return }
    set({ kinds: i === 0 ? [k, setup.kinds[1]] : [setup.kinds[0], k] })
  }
  const setCompound = (i: 0 | 1, c: Compound) => set({ compounds: i === 0 ? [c, setup.compounds[1]] : [setup.compounds[0], c] })
  const race = setup.mode === 'race'
  const bests = (['plane', 'car'] as Kind[]).map((k) => ({ k, ms: best[bestKey(k, setup.laps)] }))
  const shown = useMemo(() => {
    const ks: Kind[] = []
    for (let i = 0; i < setup.players; i++) if (!ks.includes(setup.kinds[i])) ks.push(setup.kinds[i])
    return ks
  }, [setup.players, setup.kinds])

  return (
    <>
      <div className="mb-8">
        <Eyebrow className="mb-3">Play</Eyebrow>
        <h1 className="display-l">Fly <span className="text-gradient">&amp;</span> Drive</h1>
        <p className="mt-3 max-w-xl text-muted">Fly a simulated light aircraft, drive a car around the islands, or race a Formula 1 car on a real circuit with tyre wear, fuel and pit stops. Planes have to take off and land on the runway, and they can crash.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <section className="surface rounded-3xl p-6" aria-label="Game setup">
          <Group label="Players">
            <Chip active={setup.players === 1} onClick={() => set({ players: 1 })}><Gamepad2 size={15} /> 1 player</Chip>
            <Chip active={setup.players === 2} onClick={() => set({ players: 2 })}><Users size={15} /> 2 players</Chip>
          </Group>
          <Group label="Mode">
            <Chip active={race} onClick={() => set({ mode: 'race' })}><Flag size={15} /> {f1 ? 'Grand Prix' : 'Ring race'}</Chip>
            <Chip active={!race} onClick={() => set({ mode: 'free' })}>{f1 ? <><Timer size={15} /> Practice</> : <><Plane size={15} /> Free roam</>}</Chip>
          </Group>
          {race && !f1 && (
            <Group label="Laps (10 rings each)">
              {[1, 2, 3].map((n) => <Chip key={n} active={setup.laps === n} onClick={() => set({ laps: n })}>{n} {n === 1 ? 'lap' : 'laps'}</Chip>)}
            </Group>
          )}
          {race && f1 && (
            <Group label="Race distance">
              {F1_LAPS.map((n) => <Chip key={n} active={setup.f1Laps === n} onClick={() => set({ f1Laps: n })}>{n} laps</Chip>)}
            </Group>
          )}
          {([0, 1] as const).slice(0, setup.players).map((i) => (
            <div key={i}>
              <Group label={`Player ${i + 1} vehicle`}>
                <Chip active={setup.kinds[i] === 'plane'} onClick={() => setKind(i, 'plane')}><Plane size={15} /> Plane</Chip>
                <Chip active={setup.kinds[i] === 'car'} onClick={() => setKind(i, 'car')}><Car size={15} /> Car</Chip>
                <Chip active={setup.kinds[i] === 'f1'} onClick={() => setKind(i, 'f1')}><Gauge size={15} /> F1</Chip>
              </Group>
              {f1 && (
                <Group label={`Player ${i + 1} starting tyres`}>
                  {COMPOUNDS.map((c) => (
                    <Chip key={c} active={setup.compounds[i] === c} onClick={() => setCompound(i, c)}>
                      <CircleDot size={15} style={{ color: COMPOUND[c].color }} /> {COMPOUND[c].label}
                    </Chip>
                  ))}
                </Group>
              )}
            </div>
          ))}
          {f1 && (
            <p className="mb-4 text-sm text-muted">Soft tyres grip best but heat up and wear out fastest; hard tyres last longest but need heat to grip. F1 uses its own circuit, so both players drive F1 cars.</p>
          )}
          <p className="rounded-xl border border-line bg-fg/[0.04] px-3.5 py-2.5 text-sm text-muted">
            <b className="text-fg">Two players share one keyboard; online play is not available in this build.</b>{' '}
            “Host a game” in the chat posts a link that opens this lobby with the options ready. It does not connect two computers.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Button size="lg" onClick={onStart} icon={<Play size={18} />}>{race ? (f1 ? 'Start Grand Prix' : 'Start race') : f1 ? 'Start practice' : 'Start free roam'}</Button>
            {f1 ? (
              <p className="flex items-center gap-2 text-sm text-muted" aria-label="Best times">
                <Trophy size={15} className="shrink-0 text-accent2" aria-hidden />
                <span>Best lap: <b className="text-fg">{best[BEST_LAP] ? fmtLap(best[BEST_LAP] / 1000) : 'none yet'}</b></span>
                {race && <span>{setup.f1Laps}-lap race: <b className="text-fg">{best[bestKey('f1', setup.f1Laps)] ? fmtTime(best[bestKey('f1', setup.f1Laps)] / 1000) : 'none yet'}</b></span>}
              </p>
            ) : race && (
              <p className="flex items-center gap-2 text-sm text-muted" aria-label="Best times">
                <Trophy size={15} className="shrink-0 text-accent2" aria-hidden />
                {bests.map((b) => <span key={b.k}>{KIND_LABEL[b.k]} best: <b className="text-fg">{b.ms ? fmtTime(b.ms / 1000) : 'none yet'}</b></span>)}
              </p>
            )}
          </div>
        </section>

        <section className="surface rounded-3xl p-6" aria-label="Controls">
          <h2 className="mb-3 font-display text-xl font-bold">Controls</h2>
          <dl className="space-y-3 text-sm">
            {([0, 1] as const).slice(0, setup.players).map((i) => (
              <div key={i}>
                <dt className="mb-1 font-display font-semibold"><span className="gm-dot" style={{ background: i === 0 ? '#ff7a45' : '#3fb8ff' }} aria-hidden />Player {i + 1} · {KIND_LABEL[setup.kinds[i]]}</dt>
                <dd className="space-y-1 text-muted"><KeyHelp kind={setup.kinds[i]} p2={i === 1} /></dd>
              </div>
            ))}
            <div>
              <dt className="mb-1 font-display font-semibold">Anytime</dt>
              <dd className="space-y-1 text-muted">
                <p>Pause: <Key>Esc</Key> or <Key>P</Key></p>
                <p>With 1 player, either set of keys works. Touch screens get on-screen buttons for Player 1.</p>
              </dd>
            </div>
          </dl>
          <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted">
            {shown.includes('plane') && <>
              <li>Plane: open the throttle on the runway, pull up at about 95 km/h. Below about 80 km/h the wing stalls.</li>
              <li>Land on the runway only: slower than 122 km/h, sinking less than 3 m/s, wings level. Stop on the runway with the throttle closed to refuel.</li>
              <li>Watch the wind (windsock and HUD); clouds hide the ground, so fly on the instruments.</li>
            </>}
            {shown.includes('car') && <li>Cars are slower on grass and crawl through water. Brake into a turn to drift. The boost has a cooldown.</li>}
            {shown.includes('f1') && <>
              <li>F1: keep the tyres between 90 and 110 °C. Sliding, wheelspin and locking brakes heat and wear them; worn tyres slide, 0 % is a puncture.</li>
              <li>Hard driving heats the engine (it loses power) and the brakes (they fade). Fuel burns with the throttle.</li>
              <li>Pit stop: take the pit lane (80 km/h limit), stop in your box for new tyres and fuel.</li>
            </>}
            {!f1 && <li>Finish a race for {XP_REWARD} XP (once a day).</li>}
            {f1 && <li>Finish a Grand Prix for {XP_REWARD} XP (once a day).</li>}
          </ul>
        </section>
      </div>
    </>
  )
}

/* ------------------------------------ playing ------------------------------------ */

interface Result { winner: number; times: number[]; ms: number; isBest: boolean; prev: number | null; xp: number; kind: Kind; bestLap: number }
type TouchState = { left: boolean; right: boolean; up: boolean; down: boolean; boost: boolean; thrUp: boolean; thrDown: boolean; cycle: boolean }

const HANDLED = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'Enter', 'NumpadEnter',
  'KeyR', 'KeyF', 'KeyC', 'Period', 'Comma', 'Slash', 'PageUp', 'PageDown', 'NumpadAdd', 'NumpadSubtract',
])

function Hold({ field, touch, className = '', children }: { field: keyof TouchState; touch: RefObject<TouchState>; className?: string; children: ReactNode }) {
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

function Session({ setup, onExit, onAgain }: { setup: Setup; onExit: () => void; onAgain: () => void }) {
  const { prefs } = usePrefs()
  const calm = useCalm()
  const dispatch = useDispatch()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [paused, setPausedState] = useState(false)
  const [muted, setMuted] = useState(() => readSaved().muted)
  const [result, setResult] = useState<Result | null>(null)
  const [announce, setAnnounce] = useState('')
  const touch = useRef<TouchState>({ left: false, right: false, up: false, down: false, boost: false, thrUp: false, thrDown: false, cycle: false })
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
  const f1 = sessionF1(setup)
  const laps = sessionLaps(setup)
  const kind0: Kind = f1 ? 'f1' : setup.kinds[0]

  const setPaused = useCallback((p: boolean) => {
    pausedRef.current = p
    setPausedState(p)
    if (!p) { const a = document.activeElement as HTMLElement | null; a?.blur?.() }
  }, [])

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    save(STORE, { ...readSaved(), muted: next })
  }

  useEffect(() => {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    const ctx = canvas?.getContext('2d', { alpha: false })
    if (!canvas || !wrap || !ctx) return

    const g = createGame({ players: setup.players, kinds: setup.kinds, mode: setup.mode, laps, calm, compounds: setup.compounds, touch: isTouch })
    const scene = createScene(g.world, g.circuit)
    const single = setup.players === 1
    let dpr = 1
    let W = 2
    let H = 2
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1)
      const r = wrap.getBoundingClientRect()
      W = Math.max(2, Math.round(r.width * dpr))
      H = Math.max(2, Math.round(r.height * dpr))
      if (canvas.width !== W) canvas.width = W
      if (canvas.height !== H) canvas.height = H
    }
    resize()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    ro?.observe(wrap)
    window.addEventListener('resize', resize)

    // ----- input
    const keys: Record<string, boolean | undefined> = Object.create(null)
    const ctl: Controls[] = [
      { steer: 0, throttle: 0, boost: false, lever: 0, cycle: false },
      { steer: 0, throttle: 0, boost: false, lever: 0, cycle: false },
    ]
    let hum: Hum | null = null
    let humFailed = false
    let humQuiet = false

    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
    }
    const onDown = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!e.repeat && !doneRef.current) setPaused(!pausedRef.current)
        e.preventDefault()
        return
      }
      if (pausedRef.current || doneRef.current) return
      if (HANDLED.has(e.code)) { keys[e.code] = true; e.preventDefault(); hum?.resume() }
    }
    const onUp = (e: KeyboardEvent) => {
      if (!HANDLED.has(e.code)) return
      keys[e.code] = false
      if (!pausedRef.current && !doneRef.current && !typing(e.target)) e.preventDefault()
    }
    const clearKeys = () => { for (const k of HANDLED) keys[k] = false }
    const onVis = () => { if (document.hidden) { clearKeys(); if (!doneRef.current) setPaused(true) } }
    const onPointer = () => hum?.resume()
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', clearKeys)
    window.addEventListener('pointerdown', onPointer)
    document.addEventListener('visibilitychange', onVis)

    const read = () => {
      const t = touch.current
      const l1 = keys.KeyA || t.left || (single && keys.ArrowLeft)
      const r1 = keys.KeyD || t.right || (single && keys.ArrowRight)
      const u1 = keys.KeyW || t.up || (single && keys.ArrowUp)
      const d1 = keys.KeyS || t.down || (single && keys.ArrowDown)
      const p2Up = keys.Period || keys.PageUp || keys.NumpadAdd
      const p2Down = keys.Comma || keys.PageDown || keys.NumpadSubtract
      const a = ctl[0]
      a.steer = (r1 ? 1 : 0) - (l1 ? 1 : 0)
      a.throttle = (u1 ? 1 : 0) - (d1 ? 1 : 0)
      a.boost = !!(keys.Space || keys.ShiftLeft || t.boost || (single && (keys.Enter || keys.NumpadEnter || keys.ShiftRight)))
      a.lever = (keys.KeyR || t.thrUp || (single && p2Up) ? 1 : 0) - (keys.KeyF || t.thrDown || (single && p2Down) ? 1 : 0)
      a.cycle = !!(keys.KeyC || t.cycle || (single && keys.Slash))
      const b = ctl[1]
      b.steer = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0)
      b.throttle = (keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0)
      b.boost = !!(keys.Enter || keys.NumpadEnter || keys.ShiftRight)
      b.lever = (p2Up ? 1 : 0) - (p2Down ? 1 : 0)
      b.cycle = !!keys.Slash
    }

    // ----- finishing a race: best time, daily XP, confetti
    const finish = () => {
      const L = live.current
      if (g.winner < 0) {
        // every F1 car retired: no result to save
        audio.sfx('wrong')
        setResult({ winner: -1, times: g.vehicles.map(() => -1), ms: 0, isBest: false, prev: null, xp: 0, kind: 'f1', bestLap: 0 })
        return
      }
      const w = g.vehicles[g.winner]
      const ms = Math.round(w.finishTime * 1000)
      const saved = readSaved()
      const key = bestKey(w.kind, laps)
      const prev = saved.best[key]
      const isBest = prev === undefined || ms < prev
      if (isBest) saved.best = { ...saved.best, [key]: ms }
      let xp = 0
      const today = dayKey()
      if (saved.xpDay !== today) {
        xp = XP_REWARD
        saved.xpDay = today
        L.dispatch({ t: 'xp', n: XP_REWARD })
      }
      save(STORE, saved)
      emitQuest({ type: 'race-finish', ms, laps, players: setup.players })
      if (!L.prefs.focus) celebrate({ kind: 'finish' })
      audio.sfx('win')
      setResult({
        winner: g.winner, times: g.vehicles.map((v) => (v.finished && !v.f1?.dnf ? v.finishTime : -1)), ms, isBest, prev: prev ?? null, xp, kind: w.kind,
        bestLap: w.f1 ? w.f1.bestLap : 0,
      })
    }

    // ----- F1 lap completed: sound, and a new best lap is saved on this device
    const lapDone = (i: number) => {
      const v = g.vehicles[i]
      const f = v.f1
      if (!f || !(f.lastLap > 0)) return
      audio.sfx('coin')
      const ms = Math.round(f.lastLap * 1000)
      const saved = readSaved()
      const prev = saved.best[BEST_LAP]
      if (prev === undefined || ms < prev) {
        saved.best = { ...saved.best, [BEST_LAP]: ms }
        save(STORE, saved)
      }
      setAnnounce(`${v.name}: lap ${f.laps} in ${fmtLap(f.lastLap)}.${prev === undefined || ms < prev ? ' New best lap!' : ''}`)
    }

    // ----- loop: fixed 60 Hz physics, rendering capped at about 60 fps
    let raf = 0
    let last = 0
    let acc = 0
    let frameN = 0
    let lastPhase = g.phase
    let lastNote = 0
    setAnnounce(setup.mode === 'race' ? 'Get ready. The race starts in three seconds.' : f1 ? 'Practice session. Your lap times are recorded.' : 'Free roam. Have fun.')

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (pausedRef.current) {
        last = 0
        if (hum && !humQuiet) { hum.level(0); humQuiet = true }
        return
      }
      if (last && now - last < 15) return
      const dt = last ? Math.min(0.1, (now - last) / 1000) : STEP
      last = now
      acc += dt
      let n = 0
      while (acc >= STEP - 1e-4 && n < 5) {
        read()
        stepGame(g, STEP, ctl)
        acc -= STEP
        n++
      }
      if (n === 5) acc = 0

      if (g.ringEv) { g.ringEv = 0; audio.sfx('coin') }
      if (g.bumpEv) { g.bumpEv = false; audio.sfx('pop') }
      if (g.lapEv) {
        const ev = g.lapEv
        g.lapEv = 0
        for (let i = 0; i < g.vehicles.length; i++) if (ev & (1 << i)) lapDone(i)
      }
      if (g.noteEv !== lastNote) { lastNote = g.noteEv; setAnnounce(g.note) }
      if (g.phase !== lastPhase) {
        if (lastPhase === 'countdown' && g.phase === 'racing') setAnnounce('Go!')
        lastPhase = g.phase
      }
      if (g.phase === 'done' && !doneRef.current) {
        doneRef.current = true
        clearKeys()
        finish()
      }

      frameN++
      if (frameN % 5 === 0) {
        const L = live.current
        const allowed = L.prefs.sfx && !L.prefs.focus && !L.muted && !doneRef.current
        if (allowed && !hum && !humFailed) { hum = createHum(g.vehicles.length); humFailed = !hum }
        if (hum) {
          hum.level(allowed ? L.prefs.volume : 0)
          humQuiet = !allowed
          for (let i = 0; i < g.vehicles.length; i++) {
            const v = g.vehicles[i]
            if (v.air) hum.update(i, v.kind, v.air.fuel > 0 && v.air.crashT <= 0 ? 0.25 + 0.75 * v.air.power : 0, false)
            else if (v.f1) hum.update(i, v.kind, v.f1.fuel > 0 ? v.f1.rpm / RPM_MAX : 0, v.f1.drs)
            else hum.update(i, v.kind, Math.abs(v.speed) / 330, v.boostT > 0)
          }
        }
      }

      drawGame(ctx, scene, g, W, H, dpr)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro?.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', clearKeys)
      window.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('visibilitychange', onVis)
      hum?.stop()
    }
  }, [setup, calm, setPaused, isTouch, laps])

  const modeLabel = f1
    ? (setup.mode === 'race' ? `Grand Prix · ${laps} laps` : 'F1 practice')
    : setup.mode === 'race' ? `Ring race · ${setup.laps} ${setup.laps === 1 ? 'lap' : 'laps'}` : 'Free roam'
  const soundOff = !prefs.sfx || prefs.focus
  const winnerName = result && result.winner >= 0 ? `Player ${result.winner + 1}` : ''
  const p2 = setup.players === 2
  const hint = (k: Kind, second: boolean) => {
    if (k === 'plane') return second
      ? <><Key>←</Key><Key>→</Key> roll · <Key>↓</Key>/<Key>↑</Key> nose up/down · <Key>.</Key>/<Key>,</Key> throttle · <Key>Enter</Key> brakes</>
      : <><Key>A</Key><Key>D</Key> roll · <Key>S</Key>/<Key>W</Key> nose up/down · <Key>R</Key>/<Key>F</Key> throttle · <Key>Space</Key> brakes</>
    if (k === 'f1') return second
      ? <><Key>↑</Key><Key>↓</Key><Key>←</Key><Key>→</Key> drive · <Key>Enter</Key> DRS · <Key>/</Key> pit tyres</>
      : <><Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key> drive · <Key>Space</Key> DRS · <Key>C</Key> pit tyres</>
    return second
      ? <><Key>↑</Key><Key>←</Key><Key>↓</Key><Key>→</Key> + <Key>Enter</Key> boost</>
      : <><Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key> + <Key>Space</Key> boost</>
  }

  return createPortal(
    <div className="gm-full">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-bold sm:text-xl">Fly &amp; Drive</h1>
          <p className="text-sm text-muted">{modeLabel} · {setup.players} {setup.players === 1 ? 'player' : 'players'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setPaused(!paused)} disabled={!!result} icon={paused ? <Play size={15} /> : <Pause size={15} />} aria-label={paused ? 'Resume the game' : 'Pause the game'}>{paused ? 'Resume' : 'Pause'}</Button>
          <Button variant="outline" size="sm" onClick={toggleMute} icon={muted ? <VolumeX size={15} /> : <Volume2 size={15} />} aria-pressed={muted} aria-label={muted ? 'Unmute engine sound' : 'Mute engine sound'} title={soundOff ? 'Engine sound is off in Settings or Focus mode' : undefined}>{muted ? 'Unmute' : 'Mute'}</Button>
          <Button variant="outline" size="sm" onClick={onExit} icon={<X size={15} />} aria-label="Leave the game and go back to the lobby">Lobby</Button>
        </div>
      </div>

      <div ref={wrapRef} className="gm-stage">
        <canvas ref={canvasRef} className="gm-canvas" role="img" aria-label={`Game view. ${modeLabel}. Use the keys listed under the game.`} />

        {isTouch && !paused && !result && (
          <div className="gm-pad" aria-hidden="true">
            <div className="gm-pad-group">
              <Hold field="left" touch={touch}>◀</Hold>
              <Hold field="right" touch={touch}>▶</Hold>
            </div>
            <div className="gm-pad-group">
              {kind0 === 'plane' && <>
                <Hold field="boost" touch={touch} className="gm-tbtn-sm">BRAKE</Hold>
                <div className="flex flex-col gap-2">
                  <Hold field="thrUp" touch={touch} className="gm-tbtn-sm gm-tbtn-thr">THR+</Hold>
                  <Hold field="thrDown" touch={touch} className="gm-tbtn-sm gm-tbtn-thr">THR−</Hold>
                </div>
                <div className="flex flex-col gap-2">
                  <Hold field="down" touch={touch}>NOSE▲</Hold>
                  <Hold field="up" touch={touch}>NOSE▼</Hold>
                </div>
              </>}
              {kind0 === 'f1' && <>
                <div className="flex flex-col gap-2">
                  <Hold field="boost" touch={touch} className="gm-tbtn-sm gm-tbtn-drs">DRS</Hold>
                  <Hold field="cycle" touch={touch} className="gm-tbtn-sm">TYRE</Hold>
                </div>
                <div className="flex flex-col gap-2">
                  <Hold field="up" touch={touch}>GAS</Hold>
                  <Hold field="down" touch={touch}>BRAKE</Hold>
                </div>
              </>}
              {kind0 === 'car' && <>
                <Hold field="boost" touch={touch} className="gm-tbtn-boost">BOOST</Hold>
                <div className="flex flex-col gap-2">
                  <Hold field="up" touch={touch}>GAS</Hold>
                  <Hold field="down" touch={touch}>BRAKE</Hold>
                </div>
              </>}
            </div>
          </div>
        )}

        {paused && !result && (
          <div className="gm-overlay" role="dialog" aria-modal="true" aria-label="Game paused">
            <div className="gm-card">
              <h2 className="mb-1 font-display text-2xl font-bold">Paused</h2>
              <p className="mb-4 text-sm text-muted">Press Esc or P to continue.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setPaused(false)} icon={<Play size={16} />} autoFocus>Resume</Button>
                <Button variant="outline" onClick={onAgain} icon={<RotateCcw size={16} />}>Restart</Button>
                <Button variant="outline" onClick={onExit} icon={<X size={16} />}>Lobby</Button>
              </div>
            </div>
          </div>
        )}

        {result && result.winner < 0 && (
          <div className="gm-overlay" role="dialog" aria-modal="true" aria-label="Race over">
            <div className="gm-card">
              <h2 className="font-display text-2xl font-bold">Out of fuel</h2>
              <p className="mt-2 text-sm text-muted">Every car ran dry before the flag. Watch the fuel gauge and pit for fuel in time.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button onClick={onAgain} icon={<RotateCcw size={16} />} autoFocus>Race again</Button>
                <Button variant="outline" onClick={onExit} icon={<X size={16} />}>Change settings</Button>
              </div>
            </div>
          </div>
        )}

        {result && result.winner >= 0 && (
          <div className="gm-overlay" role="dialog" aria-modal="true" aria-label="Race finished">
            <div className="gm-card">
              <Trophy size={34} className="mx-auto mb-2 text-orange" aria-hidden />
              <h2 className="font-display text-2xl font-bold">{p2 ? `${winnerName} wins!` : 'Race complete!'}</h2>
              <p className="mt-1 font-display text-4xl font-bold">{fmtTime(result.ms / 1000)}</p>
              <p className="mt-1 text-sm text-muted">
                {result.isBest ? (result.prev ? `New best time! Old best: ${fmtTime(result.prev / 1000)}.` : 'First best time saved on this device.') : `Your best ${KIND_LABEL[result.kind]} time is ${fmtTime((result.prev ?? result.ms) / 1000)}.`}
              </p>
              {result.bestLap > 0 && <p className="mt-1 text-sm text-muted">Fastest lap: <b className="text-fg">{fmtLap(result.bestLap)}</b></p>}
              {p2 && (
                <ul className="mt-3 space-y-0.5 text-sm text-muted">
                  {result.times.map((t, i) => <li key={i}><span className="gm-dot" style={{ background: i === 0 ? '#ff7a45' : '#3fb8ff' }} aria-hidden />Player {i + 1}: {t >= 0 ? fmtTime(t) : 'did not finish'}</li>)}
                </ul>
              )}
              <p className="mt-3 flex items-center justify-center gap-1.5 text-sm"><Timer size={14} aria-hidden className="text-accent2" /> {result.xp ? `+${result.xp} XP (once per day)` : `XP for racing is once per day; you already got today's ${XP_REWARD}.`}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button onClick={onAgain} icon={<RotateCcw size={16} />} autoFocus>Race again</Button>
                <Button variant="outline" onClick={onExit} icon={<X size={16} />}>Change settings</Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <p className="sr-only" role="status" aria-live="polite">{announce}{result && result.winner >= 0 ? ` ${p2 ? winnerName + ' wins. ' : ''}Finished in ${fmtTime(result.ms / 1000)}.` : ''}</p>
      <p className="mt-3 text-sm text-muted">
        {p2 ? <>Player 1: {hint(kind0, false)} · Player 2: {hint(f1 ? 'f1' : setup.kinds[1], true)}</> : <>{hint(kind0, false)} (arrow keys, <Key>Enter</Key>{kind0 === 'plane' ? <>, <Key>.</Key>/<Key>,</Key></> : kind0 === 'f1' ? <>, <Key>/</Key></> : null} also work)</>} · <Key>Esc</Key> pause
        {soundOff ? ' · Engine sound is off (Settings or Focus mode).' : ''}
      </p>
    </div>,
    document.body,
  )
}

export { Session as LegacySession }
export type { Setup as LegacySetup }
