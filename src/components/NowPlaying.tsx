import { useEffect, useState } from 'react'
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { audio } from '../lib/audio'

interface Playlist {
  nowPlaying?: () => { index: number; count: number; title: string; next?: string }
  subscribe?: (cb: () => void) => () => void
  next?: () => void
  prev?: () => void
}
const A = audio as unknown as Playlist
const FALLBACK: { index: number; count: number; title: string; next?: string } = { index: 0, count: 1, title: 'Background music' }

/** Track title plus previous / play-pause / next for the current theme's playlist. */
export function NowPlaying() {
  const { prefs, setMusic } = usePrefs()
  const [np, setNp] = useState(() => A.nowPlaying?.() ?? FALLBACK)
  useEffect(() => A.subscribe?.(() => setNp(A.nowPlaying?.() ?? FALLBACK)), [])

  const btn = 'flex h-9 w-9 items-center justify-center rounded-full border border-line hover:border-fg/30 hover:bg-fg/10'
  return (
    <div className="rounded-2xl border border-line p-3" role="group" aria-label="Music player">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">Now playing · track {np.index + 1} of {np.count}</p>
      <p className="mt-0.5 truncate font-display font-semibold">{np.title}</p>
      {np.next && np.count > 1 && <p className="truncate text-xs text-muted">Next: {np.next}</p>}
      <div className="mt-2 flex items-center gap-2">
        <button onClick={() => A.prev?.()} aria-label="Previous track" className={btn}><SkipBack size={15} /></button>
        <button onClick={() => setMusic(!prefs.music)} aria-label={prefs.music ? 'Pause music' : 'Play music'} className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-onaccent">
          {prefs.music ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button onClick={() => A.next?.()} aria-label="Next track" className={btn}><SkipForward size={15} /></button>
        {!prefs.music && <span className="ml-1 text-xs text-muted">music is off</span>}
      </div>
    </div>
  )
}
