import { Crown, Snowflake } from 'lucide-react'
import { Button, SectionHead, StatusBadge } from './ui'
import { openUpsell } from './Ads'
import { CHRISTMAS_FACTS, CHRISTMAS_TRIVIA } from '../data/christmas'
import { useNavigate } from '../lib/router'
import { usePrefs } from '../state/prefs'
import { usePro } from '../state/pro'

/** Home-page block for the Christmas theme (Pro): invitation when off, facts + trivia when on. */
export function ChristmasSection() {
  const { prefs, setChristmas, dismissChristmasPrompt } = usePrefs()
  const { isPro } = usePro()
  const nav = useNavigate()

  if (!prefs.christmas) {
    const december = new Date().getMonth() === 11
    if (prefs.christmasPromptDismissed && !december) return null
    return (
      <section className="mt-16 overflow-hidden rounded-[2rem] border border-good/30 bg-gradient-to-r from-bad/15 via-good/10 to-transparent p-7 sm:p-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <Snowflake size={32} className="mt-1 shrink-0 text-cyan" />
            <div>
              <h3 className="font-display text-2xl font-bold">{december ? 'It’s Christmas season.' : 'Winter is coming.'}</h3>
              <p className="max-w-lg text-muted">Turn on Christmas mode for red-and-green colors, falling snow, twinkling lights, jingly music and a set of holiday facts and trivia. <span className="whitespace-nowrap font-medium text-orange">Pro feature</span></p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button onClick={() => (isPro ? setChristmas(true) : openUpsell('Christmas mode'))} icon={isPro ? <Snowflake size={16} /> : <Crown size={16} />}>{isPro ? 'Turn on Christmas' : 'Unlock with Pro'}</Button>
            {!prefs.christmasPromptDismissed && <Button variant="ghost" onClick={dismissChristmasPrompt}>Not now</Button>}
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="mt-16">
      <SectionHead eyebrow="Christmas mode" title={<>Holiday facts &amp; <span className="text-good">trivia</span></>} action={<Button variant="outline" size="sm" onClick={() => nav('/trivia?christmas=1')}>Christmas trivia · {CHRISTMAS_TRIVIA.length}</Button>} />
      <div className="grid gap-4 sm:grid-cols-2">
        {CHRISTMAS_FACTS.map((f) => (
          <article key={f.id} className="surface rounded-3xl p-5">
            <div className="mb-2"><StatusBadge status={f.status} /></div>
            <h3 className="font-display text-lg font-bold">{f.title}</h3>
            <p className="mt-1 text-sm font-medium text-accent2">{f.hook}</p>
            <p className="mt-2 text-sm text-muted">{f.body}</p>
            <p className="mt-3 text-xs text-muted/80">Source: {f.source}</p>
          </article>
        ))}
      </div>
      <p className="mt-6 text-center"><button onClick={() => setChristmas(false)} className="text-sm text-muted hover:text-fg">Turn off Christmas mode</button></p>
    </section>
  )
}
