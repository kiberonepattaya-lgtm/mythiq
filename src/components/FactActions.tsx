import { useState } from 'react'
import { Check, FolderPlus, Heart, Plus, Share2 } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import type { Fact } from '../data/types'
import { useDispatch, useProgress } from '../state/progress'
import { useToast } from '../state/toast'
import { shareText } from '../lib/share'
import { usePro } from '../state/pro'
import { openUpsell } from './Ads'
import { FREE_FAVORITES } from '../data/pro'

export function FavButton({ id, className = '', label = false }: { id: string; className?: string; label?: boolean }) {
  const { favorites } = useProgress()
  const { isPro } = usePro()
  const dispatch = useDispatch()
  const toast = useToast()
  const on = favorites.includes(id)
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? 'Remove from favorites' : 'Save to favorites'}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (!on && !isPro && favorites.length >= FREE_FAVORITES) {
          openUpsell(`unlimited favorites (free plan: ${FREE_FAVORITES})`)
          return
        }
        dispatch({ t: 'fav', id })
        toast({ kind: 'success', title: on ? 'Removed from saved' : 'Saved', text: on ? undefined : 'Find it in your Profile or Library → Favorites.' })
      }}
      className={`inline-flex items-center gap-2 rounded-full border border-line px-3 py-2 text-sm transition-colors hover:border-fg/30 ${on ? 'bg-bad/15 text-bad' : 'text-fg'} ${className}`}
    >
      <motion.span key={String(on)} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 12 }} className="flex">
        <Heart size={17} fill={on ? 'currentColor' : 'none'} />
      </motion.span>
      {label && <span>{on ? 'Saved' : 'Save'}</span>}
    </button>
  )
}

export function ShareButton({ fact, className = '', label = false }: { fact: Fact; className?: string; label?: boolean }) {
  const toast = useToast()
  return (
    <button
      type="button"
      aria-label="Share this fact"
      onClick={async (e) => {
        e.preventDefault()
        e.stopPropagation()
        const r = await shareText(`MYTHIQ — ${fact.title}`, fact.hook, `/fact/${fact.id}`)
        if (r === 'copied') toast({ kind: 'success', title: 'Copied to clipboard', text: 'Paste it anywhere to share this discovery.' })
        else if (r === 'failed') toast({ kind: 'info', title: 'Could not share', text: 'Your browser blocked sharing — copy the page link instead.' })
      }}
      className={`inline-flex items-center gap-2 rounded-full border border-line px-3 py-2 text-sm text-fg transition-colors hover:border-fg/30 ${className}`}
    >
      <Share2 size={17} />
      {label && <span>Share</span>}
    </button>
  )
}

export function CollectionMenu({ factId }: { factId: string }) {
  const { collections } = useProgress()
  const dispatch = useDispatch()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')

  const create = () => {
    const n = name.trim()
    if (!n) return
    const id = 'c' + Date.now().toString(36)
    dispatch({ t: 'colCreate', id, name: n })
    dispatch({ t: 'colToggle', id, factId })
    setName('')
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-2 text-sm text-fg transition-colors hover:border-fg/30"
      >
        <FolderPlus size={17} /> <span>Collect</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            className="surface absolute left-0 top-full z-30 mt-2 w-72 rounded-2xl !bg-bg2 p-3 shadow-2xl"
            onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          >
            <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-widest text-muted">Add to collection</p>
            <ul className="mb-2 max-h-44 space-y-1 overflow-auto">
              {collections.length === 0 && <li className="px-1 py-2 text-sm text-muted">No collections yet — create your first one below.</li>}
              {collections.map((c) => {
                const has = c.factIds.includes(factId)
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => dispatch({ t: 'colToggle', id: c.id, factId })}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-fg/10"
                    >
                      <span className="truncate">{c.name}</span>
                      {has && <Check size={16} className="text-good" />}
                    </button>
                  </li>
                )
              })}
            </ul>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                create()
              }}
              className="flex gap-2"
            >
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={32}
                placeholder="New collection…"
                aria-label="New collection name"
                className="min-w-0 flex-1 rounded-xl border border-line bg-fg/5 px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
              />
              <button type="submit" aria-label="Create collection" className="rounded-xl bg-accent px-3 text-onaccent">
                <Plus size={16} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
