import { useMemo, useState } from 'react'
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion'
import { ArrowRight, CalendarCheck, Check, Flame, Ghost, Lock, Search, Sparkles, X } from 'lucide-react'
import { Link, useNavigate } from '../lib/router'
import { FACTS, FACT_BY_ID } from '../data/facts'
import { CATEGORIES } from '../data/categories'
import { Artwork } from '../components/Artwork'
import { CatIcon } from '../components/CatIcon'
import { CountUp, Reveal } from '../components/Reveal'
import { Button, EmptyState, Eyebrow, LinkButton, SectionHead, StatusBadge } from '../components/ui'
import { FactRow } from '../components/FactCards'
import { TodayQuests } from '../components/QuestParts'
import { ChristmasSection } from '../components/ChristmasSection'
import { FavButton } from '../components/FactActions'
import { dailyFact, dailyMystery, dailyRealFake, dailyStreak, trendingFacts } from '../lib/daily'
import { randomUnseen } from '../lib/session'
import { todayKey } from '../lib/random'
import { useDispatch, useProgress } from '../state/progress'
import { usePrefs } from '../state/prefs'
import { LOADING_LINES, roast, useAprilFools } from '../lib/aprilfools'
import { useToast } from '../state/toast'
import { RunawayPromo } from '../components/AprilGags'
import { REAL_FAKE } from '../data/realfake'
import { TRIVIA } from '../data/trivia'

/** April Fools: a fake status line under the hero that "fails" to load. Static text, no animation. */
function AprilLoading() {
  const on = useAprilFools()
  const line = useMemo(() => LOADING_LINES[Math.floor(Math.random() * LOADING_LINES.length)], [])
  if (!on) return null
  return <p className="mt-2 text-xs italic text-muted/80" role="note">{line}</p>
}

function FeaturedCard() {
  const fact = useMemo(() => dailyFact(), [])
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [7, -7]), { stiffness: 150, damping: 18 })
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-9, 9]), { stiffness: 150, damping: 18 })

  return (
    <motion.div
      initial={{ opacity: 0, y: 40, rotate: 2 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ delay: 0.25, duration: 0.8, ease: [0.2, 0.7, 0.2, 1] }}
      style={{ perspective: 1000 }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        mx.set((e.clientX - r.left) / r.width - 0.5)
        my.set((e.clientY - r.top) / r.height - 0.5)
      }}
      onPointerLeave={() => { mx.set(0); my.set(0) }}
      className="relative"
    >
      <div aria-hidden className="hero-card-glow" />
      <motion.div style={{ rotateX: rx, rotateY: ry, transformStyle: 'preserve-3d' }} className="surface fact-card overflow-hidden rounded-3xl">
        <div className="sheen relative h-56 sm:h-64">
          <Artwork cat={fact.cat} seed={fact.id} className="h-full w-full" />
          <div className="absolute inset-0 bg-gradient-to-t from-bg2 via-bg2/10 to-transparent" />
          <span className="absolute left-5 top-5 flex items-center gap-2 rounded-full bg-black/50 px-3 py-1.5 text-xs font-semibold uppercase tracking-widest text-white ring-1 ring-white/15 backdrop-blur">
            <Sparkles size={13} className="text-orange" /> Fact of the day
          </span>
        </div>
        <div className="relative -mt-8 space-y-3 p-6 pt-0 sm:p-7 sm:pt-0">
          <StatusBadge status={fact.status} />
          <h2 className="font-display text-2xl font-bold leading-tight sm:text-3xl">{fact.title}</h2>
          <p className="text-base text-fg/85">{fact.hook}</p>
          <div className="flex items-center gap-2 pt-1">
            <LinkButton to={`/fact/${fact.id}`} icon={<ArrowRight size={16} />}>Read the story</LinkButton>
            <FavButton id={fact.id} />
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

function RealFakePreview() {
  const item = useMemo(() => dailyRealFake(), [])
  const toast = useToast()
  const [pick, setPick] = useState<boolean | null>(null)
  const done = pick !== null
  const correct = done && pick === item.real

  return (
    <section className="relative mt-16 sm:mt-24 lg:mt-28 overflow-hidden rounded-[2.5rem] border border-line bg-gradient-to-br from-accent/25 via-bg2 to-bg2 p-6 sm:p-12">
      <span aria-hidden className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-accent2/60 to-transparent" />
      <span aria-hidden className="pointer-events-none absolute -right-6 -top-10 select-none font-display text-[12rem] font-bold leading-none text-fg/[0.04] sm:text-[20rem]">?!</span>
      <div className="relative grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
        <div>
          <Eyebrow className="mb-3">The signature game</Eyebrow>
          <h2 className="display-l mb-4">Real <span className="text-fg/30">or</span> <span className="text-gradient">Fake?</span></h2>
          <p className="mb-6 max-w-sm text-muted">Some of the most unbelievable statements are true. Some of the most believable ones are not. Trust your instinct — then see the evidence.</p>
          <LinkButton to="/real-or-fake" variant="outline" icon={<ArrowRight size={16} />}>Play the full game</LinkButton>
        </div>
        <div className="surface rounded-3xl p-6 sm:p-8">
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted">Today's preview</p>
          <p className="font-display text-xl font-semibold leading-snug sm:text-2xl">“{item.statement}”</p>
          <div className="mt-6 grid grid-cols-2 gap-3">
            {[true, false].map((v) => (
              <button
                key={String(v)}
                disabled={done}
                onClick={() => { setPick(v); roast(toast, v === item.real) }}
                className={`rounded-2xl border px-4 py-4 font-display text-lg font-bold tracking-wide transition-all active:scale-95 ${
                  !done ? (v ? 'border-good/50 hover:bg-good/15' : 'border-bad/50 hover:bg-bad/15')
                  : v === item.real ? 'border-good bg-good/20' : pick === v ? 'animate-shake border-bad bg-bad/20' : 'border-line opacity-40'
                }`}
              >
                {v ? 'REAL' : 'FAKE'}
              </button>
            ))}
          </div>
          {done && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-5" aria-live="polite">
              <p className={`mb-1 flex items-center gap-2 font-display text-lg font-bold ${correct ? 'text-good' : 'text-bad'}`}>
                {correct ? <Check size={18} /> : <X size={18} />} It's {item.real ? 'REAL' : 'FAKE'} — {correct ? 'you got it!' : 'tricky one.'}
              </p>
              <p className="text-sm text-fg/85">{item.explanation}</p>
              <p className="mt-1 text-xs text-muted">Source: {item.source}</p>
            </motion.div>
          )}
        </div>
      </div>
    </section>
  )
}

function DailyRow() {
  const mystery = useMemo(() => dailyMystery(), [])
  const { daily } = useProgress()
  const today = daily[todayKey()]
  const streak = dailyStreak(daily)

  return (
    <section className="mt-6 grid gap-6 lg:grid-cols-5">
      <Reveal className="lg:col-span-3">
      <Link to={`/mystery?id=${mystery.id}`} className="group surface relative block h-full overflow-hidden rounded-3xl p-5 sm:p-7">
        <Eyebrow className="mb-2">Daily mystery · {mystery.kind}</Eyebrow>
        <h3 className="mb-5 font-display text-2xl font-bold sm:text-3xl">Who or what am I?</h3>
        <div className="rounded-2xl border border-line bg-bg/40 p-4">
          <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-cyan">Clue 1 of {mystery.clues.length}</p>
          <p className="font-serif text-xl italic">“{mystery.clues[0]}”</p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {mystery.clues.slice(1).map((_, i) => (
            <span key={i} className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-line px-3 py-1 text-xs text-muted"><Lock size={11} /> Clue {i + 2}</span>
          ))}
        </div>
        <span className="mt-6 inline-flex items-center gap-2 font-display font-semibold text-accent2">Start investigating <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></span>
      </Link>
      </Reveal>

      <Reveal index={1} className="lg:col-span-2">
      <Link to="/daily" className="group surface relative flex h-full flex-col justify-between overflow-hidden rounded-3xl p-5 sm:p-7">
        <div>
          <Eyebrow className="mb-2">Daily challenge</Eyebrow>
          <h3 className="mb-3 font-display text-2xl font-bold sm:text-3xl">Five questions. One day.</h3>
          <p className="text-muted">{today?.done ? `You scored ${today.score}/5 today. Come back tomorrow for a new set.` : 'A fresh mix of trivia and Real or Fake — the same for everyone, new every day.'}</p>
        </div>
        <div className="mt-6 flex items-center justify-between">
          <span className="inline-flex items-center gap-2 text-sm text-muted"><Flame size={16} className="text-orange" /> <CountUp value={streak} /> day streak</span>
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-onaccent transition-transform group-hover:scale-110"><CalendarCheck size={20} /></span>
        </div>
      </Link>
      </Reveal>
    </section>
  )
}

function TrendingRail() {
  const items = useMemo(() => trendingFacts(7), [])
  return (
    <section className="mt-16 sm:mt-24 lg:mt-28">
      <SectionHead eyebrow="Trending today" title="Discoveries people can't stop sharing" action={<LinkButton to="/discover" variant="ghost" size="sm" icon={<ArrowRight size={15} />}>Open feed</LinkButton>} />
      <div className="hide-scrollbar -mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">
        {items.map((f, i) => (
          <Link key={f.id} to={`/fact/${f.id}`} className="hover-lift tile-glow sheen group relative h-80 w-64 shrink-0 snap-start overflow-hidden rounded-3xl border border-line sm:w-72">
            <Artwork cat={f.cat} seed={f.id} className="absolute inset-0 h-full w-full transition-transform duration-700 group-hover:scale-110" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
            <span className="absolute left-4 top-1 font-display text-8xl font-bold text-transparent" style={{ WebkitTextStroke: '2px rgb(255 255 255 / 0.75)' }}>{i + 1}</span>
            <div className="absolute inset-x-0 bottom-0 p-5 text-white">
              <p className="mb-1 flex items-center gap-1.5 text-xs text-white/70"><CatIcon cat={f.cat} size={13} /> {CATEGORIES.find((c) => c.id === f.cat)?.name}</p>
              <h3 className="font-display text-xl font-bold leading-tight">{f.title}</h3>
            </div>
          </Link>
        ))}
      </div>
    </section>
  )
}

function Categories() {
  const counts = useMemo(() => {
    const m: Record<string, number> = {}
    FACTS.forEach((f) => (m[f.cat] = (m[f.cat] ?? 0) + 1))
    return m
  }, [])
  const spans = ['col-span-2 row-span-2', '', '', 'col-span-2', '', '', '', 'col-span-2', '', '', 'col-span-2', '']
  return (
    <section className="mt-16 sm:mt-24 lg:mt-28">
      <SectionHead eyebrow="Pick a rabbit hole" title="Twelve ways to lose an afternoon" />
      <div className="grid auto-rows-[9.5rem] grid-cols-2 gap-4 md:grid-cols-4">
        {CATEGORIES.map((c, i) => (
          <Reveal key={c.id} index={i % 4} y={14} className={spans[i]}>
            <Link to={`/library?cat=${c.id}`} className="hover-lift tile-glow sheen group relative block h-full overflow-hidden rounded-3xl border border-line">
              <Artwork cat={c.id} className="absolute inset-0 h-full w-full transition-transform duration-700 group-hover:scale-110" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
              <div className="absolute inset-0 flex flex-col justify-between p-4 text-white">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-black/35 ring-1 ring-white/15 backdrop-blur"><CatIcon cat={c.id} size={20} /></span>
                <div>
                  <h3 className="font-display text-lg font-bold leading-tight sm:text-xl">{c.name}</h3>
                  <p className="text-xs text-white/75">{counts[c.id]} discoveries</p>
                </div>
              </div>
            </Link>
          </Reveal>
        ))}
      </div>
    </section>
  )
}

function HalloweenSection() {
  const { prefs, setHalloween, dismissHalloweenPrompt } = usePrefs()
  const dispatch = useDispatch()
  const haunted = useMemo(() => FACTS.filter((f) => f.tags?.includes('haunted-history')).slice(0, 5), [])
  const creepy = useMemo(() => FACTS.filter((f) => f.tags?.includes('creepy-science')).slice(0, 5), [])
  const nav = useNavigate()
  const halloweenTrivia = TRIVIA.filter((t) => t.cat === 'spooky' || t.cat === 'mysteries').length

  if (!prefs.halloween) {
    const month = new Date().getMonth()
    const season = month === 9 || (month === 10 && new Date().getDate() <= 2)
    if (prefs.halloweenPromptDismissed && !season) return null
    return (
      <section className="mt-16 sm:mt-24 lg:mt-28 overflow-hidden rounded-3xl border border-orange/30 bg-gradient-to-r from-orange/15 via-accent/10 to-transparent p-7 sm:p-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <Ghost size={32} className="mt-1 shrink-0 text-orange" />
            <div>
              <h3 className="font-display text-2xl font-bold">{season ? 'It’s Halloween season.' : 'Something stirs after dark.'}</h3>
              <p className="max-w-lg text-muted">Optional: switch on Halloween mode for gothic purple, glowing orange, drifting fog and a collection of haunted history and creepy science.</p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="orange" onClick={() => { setHalloween(true); dispatch({ t: 'halloween' }) }} icon={<Ghost size={16} />}>Enter if you dare</Button>
            {!prefs.halloweenPromptDismissed && <Button variant="ghost" onClick={dismissHalloweenPrompt}>Not now</Button>}
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="mt-16 sm:mt-24 lg:mt-28">
      <SectionHead eyebrow="Halloween mode" title={<>Haunted history &amp; <span className="text-orange">creepy science</span></>} action={<Button variant="outline" size="sm" onClick={() => nav('/trivia?halloween=1')}>Halloween trivia · {halloweenTrivia}</Button>} />
      <div className="grid gap-6 lg:grid-cols-2">
        {[{ title: 'Haunted history', list: haunted }, { title: 'Creepy science', list: creepy }].map((g) => (
          <div key={g.title} className="surface rounded-3xl p-5">
            <h3 className="mb-4 px-2 font-display text-xl font-bold text-orange">{g.title}</h3>
            <div className="space-y-2.5">{g.list.map((f) => <FactRow key={f.id} fact={f} />)}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function Home() {
  const nav = useNavigate()
  const { recent, discovered } = useProgress()
  const recentFacts = recent.map((id) => FACT_BY_ID[id]).filter(Boolean).slice(0, 6)
  const marquee = [...CATEGORIES, ...CATEGORIES]

  return (
    <div>
      <section className="hero-grid relative isolate mx-auto grid min-h-[100svh] max-w-6xl items-center gap-12 px-4 pb-16 pt-28 sm:px-6 lg:grid-cols-[1.15fr_0.85fr]">
        <div>
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mb-6 inline-flex items-center gap-2 rounded-full border border-line bg-fg/5 px-4 py-1.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] text-xs font-semibold uppercase tracking-[0.22em] text-muted">
            <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full rounded-full bg-cyan" style={{ animation: 'pulse-ring 1.8s ease-out infinite' }} /><span className="relative h-2 w-2 rounded-full bg-cyan" /></span>
            <span><CountUp value={FACTS.length} duration={1.1} /> verified discoveries inside</span>
          </motion.div>
          <h1 className="display-xl">
            {['Reality', 'is'].map((w, i) => (
              <motion.span key={w} className="mr-[0.22em] inline-block" initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.08, duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }}>{w}</motion.span>
            ))}
            <motion.span className="hero-word mr-[0.14em] inline-block italic" style={{ fontFamily: 'var(--font-serif)', fontWeight: 500 }} initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }}>stranger</motion.span>
            <br />
            {['than', 'you', 'think.'].map((w, i) => (
              <motion.span key={w} className="mr-[0.22em] inline-block" initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 + i * 0.08, duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }}>{w}</motion.span>
            ))}
          </h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }} className="mt-7 max-w-xl text-lg text-muted sm:text-xl">
            Hidden corners of science, history, the deep sea and the human mind — each one sourced, each one stranger than the last. Take a guess. Be wrong. Be amazed.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.95 }} className="mt-9 flex flex-wrap items-center gap-3 sm:gap-4">
            <motion.button
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => nav(`/fact/${randomUnseen().id}`)}
              className="relative inline-flex items-center gap-3 rounded-2xl bg-accent bg-gradient-to-b from-white/15 to-transparent px-7 py-4 sm:px-10 sm:py-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_14px_32px_-14px_var(--accent)] font-display text-lg font-bold tracking-[0.2em] text-onaccent focus-visible:outline-offset-4 sm:text-xl"
            >
              <span className="absolute inset-0 -z-10 rounded-full bg-accent" style={{ animation: 'pulse-ring 2.4s ease-out infinite' }} />
              DISCOVER <ArrowRight size={22} />
            </motion.button>
            <LinkButton to="/real-or-fake" variant="outline" size="lg">Real or Fake?</LinkButton>
            <Button variant="ghost" size="lg" icon={<Search size={18} />} onClick={() => window.dispatchEvent(new Event('mythiq:open-search'))}>Search</Button>
          </motion.div>
          <p className="mt-5 text-sm text-muted">{discovered.length > 0 ? `You’ve uncovered ${discovered.length.toLocaleString()} of ${FACTS.length.toLocaleString()} so far.` : 'No account. No ads. Just curiosity.'}</p>
          <AprilLoading />
          <RunawayPromo />
        </div>
        <FeaturedCard />
        <div aria-hidden className="hero-backdrop"><i className="hb-grid" /><i className="hb-a" /><i className="hb-b" /></div>
      </section>

      <div className="border-y border-line py-4" aria-hidden="true">
        <div className="overflow-hidden">
          <div className="marquee gap-10 font-display text-sm font-semibold uppercase tracking-[0.3em] text-muted">
            {marquee.map((c, i) => (
              <span key={i} className="flex items-center gap-10 whitespace-nowrap pr-10">
                <CatIcon cat={c.id} size={16} className="text-accent2" /> {c.name} <span className="text-accent/50">✦</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <Reveal y={26}><RealFakePreview /></Reveal>
        <DailyRow />
        <Reveal className="mt-10"><TodayQuests /></Reveal>
        <Reveal><TrendingRail /></Reveal>
        <Reveal><Categories /></Reveal>

        <Reveal as="section" className="mt-16 sm:mt-24 lg:mt-28">
          <SectionHead eyebrow="Pick up where you left off" title="Recently explored" action={recentFacts.length > 0 ? <LinkButton to="/profile" variant="ghost" size="sm">Your progress</LinkButton> : undefined} />
          {recentFacts.length === 0 ? (
            <EmptyState icon={<Sparkles size={24} />} title="Your trail starts here" text="Open any discovery and it will appear here so you can find your way back." action={<Button onClick={() => nav(`/fact/${randomUnseen().id}`)}>Discover something</Button>} />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">{recentFacts.map((f, i) => <Reveal key={f.id} index={i}><FactRow fact={f} /></Reveal>)}</div>
          )}
        </Reveal>

        <Reveal><HalloweenSection /></Reveal>
        <Reveal><ChristmasSection /></Reveal>

        <Reveal as="section" y={26} className="relative mt-16 sm:mt-24 lg:mt-28 overflow-hidden rounded-[2.5rem] border border-line p-8 text-center sm:p-16">
          <div className="absolute inset-0 -z-10 bg-gradient-to-br from-accent/25 via-transparent to-cyan/10" />
          <span aria-hidden className="pointer-events-none absolute inset-x-16 top-0 h-px bg-gradient-to-r from-transparent via-accent2/60 to-transparent" />
          <p className="font-serif text-2xl italic text-accent2">One more click…</p>
          <h2 className="display-l mx-auto mt-3 max-w-3xl">Every click teaches you something incredible.</h2>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <LinkButton to="/discover" size="lg" icon={<Sparkles size={18} />}>Open the feed</LinkButton>
            <LinkButton to="/trivia" variant="outline" size="lg">Trivia Arena · {TRIVIA.length} questions</LinkButton>
            <LinkButton to="/real-or-fake" variant="outline" size="lg">{REAL_FAKE.length} Real or Fake</LinkButton>
          </div>
        </Reveal>
      </div>
    </div>
  )
}
