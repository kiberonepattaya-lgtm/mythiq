import { useEffect } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, BookOpen, Crown, Dices, Lock, Quote } from 'lucide-react'
import { FACTS, relatedFacts } from '../data/facts'
import { ALL_FACTS, ANY_FACT_BY_ID, isProFact } from '../data/allFacts'
import { CAT_BY_ID } from '../data/categories'
import { Link, useNavigate, useRoute } from '../lib/router'
import { Artwork } from '../components/Artwork'
import { CatIcon } from '../components/CatIcon'
import { CollectionMenu, FavButton, ShareButton } from '../components/FactActions'
import { DeepDiveBlock, GatedBody, ImageShareButton } from '../components/DeepDive'
import { RatingBlock } from '../components/RatingBlock'
import { FactCard } from '../components/FactCards'
import { Button, EmptyState, Eyebrow, LinkButton, Page, SectionHead, StatusBadge } from '../components/ui'
import { useDispatch } from '../state/progress'
import { usePro } from '../state/pro'
import { markSeen, randomUnseen } from '../lib/session'
import { HelpCircle } from 'lucide-react'

const STATUS_NOTE = {
  established: 'Well supported by evidence and widely accepted by experts.',
  theory: 'The leading explanation, but not fully proven.',
  uncertain: 'Experts still disagree, or the historical record is incomplete.',
  myth: 'A popular belief that evidence contradicts — the real story is below.',
} as const

export default function FactPage() {
  const { parts } = useRoute()
  const id = parts[1]
  const fact = ANY_FACT_BY_ID(id)
  const { isPro } = usePro()
  const dispatch = useDispatch()
  const nav = useNavigate()

  useEffect(() => {
    if (fact) {
      // Pro facts live outside the free library, so they do not count towards its discovery tally.
      if (!isProFact(fact.id)) dispatch({ t: 'view', id: fact.id })
      markSeen(fact.id)
    }
  }, [fact, dispatch])

  if (!fact) {
    return (
      <Page>
        <EmptyState icon={<HelpCircle size={26} />} title="That discovery doesn't exist (yet)" text="The link may be outdated. Try a random one instead." action={<Button onClick={() => nav(`/fact/${randomUnseen().id}`)}>Surprise me</Button>} />
      </Page>
    )
  }

  const cat = CAT_BY_ID[fact.cat]
  const proFact = isProFact(fact.id)
  const locked = proFact && !isPro
  const related = relatedFacts(fact, 4)
  // Pro members move through every fact; free accounts stay in the free library.
  const pool = isPro ? ALL_FACTS : FACTS
  const idx = pool.findIndex((f) => f.id === fact.id)

  return (
    <div key={fact.id}>
      <section className="relative isolate overflow-hidden pb-10 pt-24">
        <div className="absolute inset-0 -z-10 opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent)]">
          <Artwork cat={fact.cat} seed={fact.id} className="h-full w-full scale-125 blur-[2px]" />
        </div>
        <div className="mx-auto max-w-4xl px-4 pt-6 sm:px-6">
          <Link to={proFact ? '/cabinet' : `/library?cat=${fact.cat}`} className="mb-8 inline-flex items-center gap-2 rounded-full bg-black/35 px-3.5 py-1.5 text-sm text-white backdrop-blur hover:bg-black/55">
            <ArrowLeft size={15} /> {proFact ? 'Cabinet' : cat.name}
          </Link>
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <div className="mb-5 flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.24em] text-white/90"><CatIcon cat={fact.cat} size={16} /> {cat.name}</span>
              <StatusBadge status={fact.status} />
              {proFact && <span className="pro-pill"><Crown size={10} aria-hidden /> Pro fact</span>}
            </div>
            <h1 className="display-l mb-5 !text-4xl text-white drop-shadow-lg sm:!text-6xl">{fact.title}</h1>
          </motion.div>
        </div>
      </section>

      <Page className="!pt-0">
        <article className="mx-auto max-w-3xl">
          <motion.blockquote initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="relative mb-8 border-l-4 border-accent pl-6">
            <Quote size={22} className="absolute -left-[13px] -top-5 rounded-full bg-bg p-0.5 text-accent2" />
            <p className="font-serif text-2xl italic leading-snug sm:text-4xl">{fact.hook}</p>
          </motion.blockquote>

          {locked ? (
            <div className="surface mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
              <div className="flex items-center gap-3">
                <Lock size={20} className="shrink-0 text-muted" aria-hidden />
                <div>
                  <p className="font-display font-semibold">This is a Pro fact</p>
                  <p className="text-sm text-muted">The full story, source and deep dive open with Pro.</p>
                </div>
              </div>
              <LinkButton to="/pro" icon={<Crown size={16} />}>Get Pro</LinkButton>
            </div>
          ) : (
            <GatedBody text={fact.body} className="mb-8 text-lg leading-relaxed text-fg/90 sm:text-xl" />
          )}

          {!locked && <div className="mb-8 grid gap-4 sm:grid-cols-2">
            <div className="surface rounded-2xl p-5">
              <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted"><BookOpen size={14} /> Source</p>
              <p className="text-sm leading-relaxed">{fact.source}</p>
            </div>
            <div className="surface rounded-2xl p-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted">How certain is this?</p>
              <div className="mb-2"><StatusBadge status={fact.status} /></div>
              <p className="text-sm text-muted">{STATUS_NOTE[fact.status]}</p>
            </div>
          </div>}

          {!locked && <DeepDiveBlock id={fact.id} />}
          <RatingBlock target={`fact:${fact.id}`} title="Rate this fact" compact />

          <div className="flex flex-wrap items-center gap-2.5 border-y border-line py-5">
            <FavButton id={fact.id} label />
            <ShareButton fact={fact} label />
            {!locked && <ImageShareButton fact={fact} />}
            <CollectionMenu factId={fact.id} />
            <div className="ml-auto flex gap-2">
              <Button variant="outline" size="sm" icon={<Dices size={16} />} onClick={() => nav(`/fact/${randomUnseen(pool, fact.id).id}`)}>Random</Button>
              <LinkButton to={`/fact/${pool[(idx + 1) % pool.length].id}`} size="sm">Next</LinkButton>
            </div>
          </div>
        </article>

        <section className="mt-20">
          <SectionHead eyebrow="Keep falling" title="Related discoveries" />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((f, i) => <FactCard key={f.id} fact={f} index={i} />)}
          </div>
          <div className="mt-10 text-center">
            <Eyebrow className="mb-3">Think you know it?</Eyebrow>
            <LinkButton to={`/trivia?cat=${fact.cat}`} variant="outline">Try {cat.name} trivia</LinkButton>
          </div>
        </section>
      </Page>
    </div>
  )
}
