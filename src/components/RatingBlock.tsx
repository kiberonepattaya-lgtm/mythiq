import { useState } from 'react'
import { Star, Trash2 } from 'lucide-react'
import { Button } from './ui'
import { Link } from '../lib/router'
import { useAuth } from '../state/auth'
import { useToast } from '../state/toast'
import { deleteReview, ratingOf, submitReview, useSocial } from '../lib/social'

export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} className={value >= i - 0.25 ? 'text-orange' : value >= i - 0.75 ? 'text-orange/60' : 'text-fg/20'} fill={value >= i - 0.75 ? 'currentColor' : 'none'} />
      ))}
    </span>
  )
}

function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [hover, setHover] = useState(0)
  return (
    <div className="inline-flex gap-1" role="radiogroup" aria-label="Your rating" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} star${i > 1 ? 's' : ''}`} onClick={() => onChange(i)} onMouseEnter={() => setHover(i)} className="rounded p-0.5 transition-transform hover:scale-125">
          <Star size={26} className={(hover || value) >= i ? 'text-orange' : 'text-fg/25'} fill={(hover || value) >= i ? 'currentColor' : 'none'} />
        </button>
      ))}
    </div>
  )
}

const ago = (ts: number) => {
  const m = Math.round((Date.now() - ts) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`
}

/** Average rating, recent reviews and a form to leave your own (one review per person per item). */
export function RatingBlock({ target, title, compact = false }: { target: string; title?: string; compact?: boolean }) {
  const { reviews } = useSocial()
  const { user } = useAuth()
  const toast = useToast()
  const { list, count, avg, dist } = ratingOf(reviews, target)
  const mine = user ? list.find((r) => r.uid === user.id) : undefined
  const [stars, setStars] = useState(mine?.stars ?? 0)
  const [text, setText] = useState(mine?.text ?? '')
  const [err, setErr] = useState('')
  const [all, setAll] = useState(false)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    const res = submitReview(target, { id: user.id, name: user.username }, stars, text)
    if (!res.ok) return setErr(res.reason)
    setErr('')
    toast({ kind: 'success', title: mine ? 'Review updated' : 'Thanks for the review!' })
  }

  const shown = all ? list : list.slice(0, 3)
  return (
    <section className={`surface rounded-3xl ${compact ? 'mb-8 p-5' : 'p-6'}`} aria-label={title ?? 'Ratings and reviews'}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div>
          <h3 className="font-display text-lg font-bold">{title ?? 'Ratings & reviews'}</h3>
          <div className="mt-1 flex items-center gap-2"><Stars value={avg} /> <span className="text-sm text-muted">{count ? `${avg.toFixed(1)} · ${count} review${count > 1 ? 's' : ''}` : 'No reviews yet'}</span></div>
        </div>
        {count > 0 && !compact && (
          <ul className="ml-auto w-44 space-y-1 text-xs text-muted" aria-label="Rating breakdown">
            {dist.map((n, i) => (
              <li key={i} className="flex items-center gap-2"><span className="w-3">{5 - i}</span><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-fg/10"><span className="block h-full rounded-full bg-orange" style={{ width: `${(n / count) * 100}%` }} /></span><span className="w-4 text-right">{n}</span></li>
            ))}
          </ul>
        )}
      </div>

      {user ? (
        <form onSubmit={submit} className="mt-4 space-y-2.5 border-t border-line pt-4">
          <p className="text-sm font-medium">{mine ? 'Your review' : 'Rate this'}</p>
          <StarInput value={stars} onChange={setStars} />
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={280} rows={2} placeholder="Add a short review (optional)" aria-label="Review text" className="w-full resize-y rounded-xl border border-line bg-fg/5 px-3 py-2 text-sm outline-none focus:border-accent" />
          {err && <p role="alert" className="text-sm text-bad">{err}</p>}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={!stars}>{mine ? 'Update' : 'Post review'}</Button>
            {mine && <Button type="button" size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => { deleteReview(mine.id); setStars(0); setText('') }}>Delete</Button>}
          </div>
        </form>
      ) : (
        <p className="mt-4 border-t border-line pt-4 text-sm text-muted"><Link to="/login" className="font-medium text-accent2 hover:underline">Log in</Link> to leave a rating.</p>
      )}

      {shown.length > 0 && (
        <ul className="mt-4 space-y-3 border-t border-line pt-4">
          {shown.map((r) => (
            <li key={r.id} className="text-sm">
              <div className="flex flex-wrap items-center gap-2"><b>{r.user}</b><Stars value={r.stars} size={13} /><span className="text-xs text-muted">{ago(r.ts)}</span></div>
              {r.text && <p className="mt-0.5 text-fg/90">{r.text}</p>}
            </li>
          ))}
          {list.length > 3 && <button type="button" onClick={() => setAll((v) => !v)} className="text-sm font-medium text-accent2 hover:underline">{all ? 'Show less' : `Show all ${list.length}`}</button>}
        </ul>
      )}
    </section>
  )
}
