import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Dices, Heart, Search, SearchX, X } from 'lucide-react'
import { FACTS } from '../data/facts'
import { CATEGORIES } from '../data/categories'
import type { CategoryId, Status } from '../data/types'
import { useNavigate, useRoute } from '../lib/router'
import { FactCard } from '../components/FactCards'
import { CatIcon } from '../components/CatIcon'
import { Button, Chip, EmptyState, Eyebrow, Page } from '../components/ui'
import { useProgress } from '../state/progress'
import { randomUnseen } from '../lib/session'
import { normalize } from '../lib/text'

const STATUSES: { id: Status; label: string }[] = [
  { id: 'established', label: 'Established' },
  { id: 'theory', label: 'Leading theory' },
  { id: 'uncertain', label: 'Still debated' },
  { id: 'myth', label: 'Myth busted' },
]

const INDEX = FACTS.map((f) => ({ f, text: normalize(`${f.title} ${f.hook} ${f.body} ${f.source}`) }))

export default function Library() {
  const { query } = useRoute()
  const nav = useNavigate()
  const { favorites } = useProgress()
  const [q, setQ] = useState(query.get('q') ?? '')
  const [cat, setCat] = useState<CategoryId | 'all'>((query.get('cat') as CategoryId) || 'all')
  const [status, setStatus] = useState<Status | 'all'>('all')
  const [onlyFav, setOnlyFav] = useState(false)
  const deferred = useDeferredValue(q)

  useEffect(() => {
    const c = query.get('cat') as CategoryId | null
    if (c) setCat(c)
  }, [query])

  const results = useMemo(() => {
    const terms = normalize(deferred).split(' ').filter(Boolean)
    return INDEX.filter(({ f, text }) => {
      if (cat !== 'all' && f.cat !== cat) return false
      if (status !== 'all' && f.status !== status) return false
      if (onlyFav && !favorites.includes(f.id)) return false
      return terms.every((t) => text.includes(t))
    }).map((x) => x.f)
  }, [deferred, cat, status, onlyFav, favorites])

  const active = cat !== 'all' || status !== 'all' || onlyFav || q !== ''
  const clear = () => { setQ(''); setCat('all'); setStatus('all'); setOnlyFav(false) }

  return (
    <Page>
      <Eyebrow className="mb-3">The Library</Eyebrow>
      <h1 className="display-l mb-8">Search every <span className="text-gradient">discovery</span></h1>

      <div className="relative mb-5">
        <Search size={20} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-muted" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          type="search"
          placeholder="Try “octopus”, “Cleopatra”, “ghost”, “NASA”…"
          aria-label="Search facts"
          className="surface w-full rounded-full py-4 pl-14 pr-12 text-lg outline-none placeholder:text-muted focus:border-accent"
        />
        {q && <button onClick={() => setQ('')} aria-label="Clear search" className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-muted hover:bg-fg/10"><X size={18} /></button>}
      </div>

      <div className="hide-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter by category">
        <Chip active={cat === 'all'} onClick={() => setCat('all')}>All</Chip>
        {CATEGORIES.map((c) => (
          <Chip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)}><CatIcon cat={c.id} size={14} /> {c.name}</Chip>
        ))}
      </div>
      <div className="mb-8 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by certainty">
        <Chip active={status === 'all'} onClick={() => setStatus('all')}>Any certainty</Chip>
        {STATUSES.map((s) => <Chip key={s.id} active={status === s.id} onClick={() => setStatus(s.id)}>{s.label}</Chip>)}
        <Chip active={onlyFav} onClick={() => setOnlyFav((v) => !v)}><Heart size={14} /> Favorites</Chip>
        <div className="ml-auto flex items-center gap-3 text-sm text-muted">
          <span aria-live="polite">{results.length} {results.length === 1 ? 'result' : 'results'}</span>
          <Button variant="outline" size="sm" icon={<Dices size={15} />} onClick={() => nav(`/fact/${randomUnseen(results.length ? results : FACTS).id}`)}>Random</Button>
        </div>
      </div>

      {results.length === 0 ? (
        <EmptyState
          icon={<SearchX size={26} />}
          title={onlyFav && favorites.length === 0 ? 'No favorites yet' : 'Nothing matches that'}
          text={onlyFav && favorites.length === 0 ? 'Tap the heart on any discovery to keep it here.' : 'Try a shorter search, or clear your filters to see everything.'}
          action={active ? <Button variant="outline" onClick={clear}>Clear filters</Button> : undefined}
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((f, i) => <FactCard key={f.id} fact={f} index={i} />)}
        </div>
      )}
    </Page>
  )
}
