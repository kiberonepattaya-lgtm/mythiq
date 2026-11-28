import { memo } from 'react'
import { Reveal } from './Reveal'
import { ArrowUpRight } from 'lucide-react'
import type { Fact } from '../data/types'
import { CAT_BY_ID } from '../data/categories'
import { Link } from '../lib/router'
import { Artwork } from './Artwork'
import { CatIcon } from './CatIcon'
import { FavButton } from './FactActions'
import { StatusBadge } from './ui'

/** Standard card: art on top, copy below. */
export const FactCard = memo(function FactCard({ fact, index = 0 }: { fact: Fact; index?: number }) {
  const cat = CAT_BY_ID[fact.cat]
  return (
    <Reveal index={index % 3} className="group relative">
      <Link to={`/fact/${fact.id}`} className="surface flex h-full flex-col overflow-hidden rounded-3xl transition-shadow hover:glow">
        <div className="relative h-36 overflow-hidden">
          <Artwork cat={fact.cat} seed={fact.id} className="h-full w-full transition-transform duration-700 group-hover:scale-110" />
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
            <CatIcon cat={fact.cat} size={14} /> {cat.name}
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-2 p-5">
          <h3 className="text-lg font-semibold leading-snug">{fact.title}</h3>
          <p className="line-clamp-3 text-sm text-muted">{fact.hook}</p>
          <div className="mt-auto flex items-center justify-between pt-3">
            <StatusBadge status={fact.status} />
            <ArrowUpRight size={18} className="text-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent2" />
          </div>
        </div>
      </Link>
      <FavButton id={fact.id} className="absolute right-3 top-3 border-white/20 bg-black/45 p-2 text-white backdrop-blur" />
    </Reveal>
  )
})

/** Compact list row used for "recently explored" and related lists. */
export const FactRow = memo(function FactRow({ fact }: { fact: Fact }) {
  const cat = CAT_BY_ID[fact.cat]
  return (
    <Link to={`/fact/${fact.id}`} className="group surface flex items-center gap-4 rounded-2xl p-3 pr-4 transition-colors hover:border-accent/50">
      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl">
        <Artwork cat={fact.cat} seed={fact.id} className="h-full w-full" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display font-semibold">{fact.title}</p>
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <CatIcon cat={fact.cat} size={13} /> {cat.name}
        </p>
      </div>
      <ArrowUpRight size={18} className="shrink-0 text-muted transition-colors group-hover:text-accent2" />
    </Link>
  )
})
