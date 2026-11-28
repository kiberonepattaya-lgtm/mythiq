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
      <Link to={`/fact/${fact.id}`} className="surface fact-card flex h-full flex-col overflow-hidden rounded-3xl">
        <div className="sheen relative h-36 overflow-hidden">
          <Artwork cat={fact.cat} seed={fact.id} className="h-full w-full transition-transform duration-700 group-hover:scale-110" />
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/30 to-transparent" />
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-xs font-medium text-white ring-1 ring-white/15 backdrop-blur">
            <CatIcon cat={fact.cat} size={14} /> {cat.name}
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-2 p-5">
          <h3 className="text-lg font-semibold leading-snug tracking-tight text-balance">{fact.title}</h3>
          <p className="line-clamp-3 text-sm text-muted">{fact.hook}</p>
          <div className="mt-auto flex items-center justify-between border-t border-line pt-3">
            <StatusBadge status={fact.status} />
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line text-muted transition-colors group-hover:border-accent2/50 group-hover:bg-accent/10 group-hover:text-accent2">
              <ArrowUpRight size={16} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </span>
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
      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl ring-1 ring-line">
        <Artwork cat={fact.cat} seed={fact.id} className="h-full w-full transition-transform duration-500 group-hover:scale-110" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display font-semibold">{fact.title}</p>
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <CatIcon cat={fact.cat} size={13} /> {cat.name}
        </p>
      </div>
      <ArrowUpRight size={18} className="shrink-0 text-muted transition-[color,translate] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent2" />
    </Link>
  )
})
