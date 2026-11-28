import { useEffect } from 'react'
import { Check, Egg, Lock } from 'lucide-react'
import { LinkButton, Page } from '../components/ui'
import { SECRET_IDS } from '../components/EasterEggs'
import { useDispatch, useProgress } from '../state/progress'

/** The page no menu links to: #/secret. The console message points here. */
const SECRETS: Record<(typeof SECRET_IDS)[number], { name: string; hint: string; done: string }> = {
  konami: { name: 'Cheat Code', hint: 'Old gamers know a code. It starts with up, up, down, down… (needs a keyboard)', done: 'You entered the legendary code.' },
  logo: { name: 'Logo Whisperer', hint: 'The logo is shy. Poke it. Then poke it again. And again…', done: 'The logo told you a secret.' },
  search: { name: 'Magic Words', hint: 'Some words in Search are not facts. Try asking it to throw a party.', done: 'You found a word that is not a fact.' },
  page: { name: 'Off the Map', hint: '', done: 'You are standing in it right now.' },
}

export default function Secret() {
  const dispatch = useDispatch()
  const { stats } = useProgress()
  useEffect(() => { dispatch({ t: 'secret', id: 'page' }) }, [dispatch])

  const count = SECRET_IDS.filter((id) => stats.secrets.includes(id)).length

  return (
    <Page className="max-w-2xl">
      <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.25em] text-accent2"><Egg size={15} /> Secret room</p>
      <h1 className="display-l !text-4xl sm:!text-6xl">You were not supposed to find this.</h1>
      <p className="mt-4 text-muted">No menu links here. But since you made it, here is the list of every secret hidden on MYTHIQ. Find them all for a special achievement.</p>

      <p className="mt-8 font-display text-lg font-semibold">{count} / {SECRET_IDS.length} found</p>
      <ul className="mt-3 grid gap-3">
        {SECRET_IDS.map((id) => {
          const on = stats.secrets.includes(id)
          const s = SECRETS[id]
          return (
            <li key={id} className={`surface flex items-start gap-4 rounded-2xl p-4 ${on ? 'border-accent/50' : ''}`}>
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${on ? 'bg-accent text-onaccent' : 'bg-fg/10 text-muted'}`}>{on ? <Check size={18} /> : <Lock size={16} />}</span>
              <div>
                <p className="font-display font-semibold">{on ? s.name : '???'}</p>
                <p className="text-sm text-muted">{on ? s.done : s.hint}</p>
              </div>
            </li>
          )
        })}
      </ul>

      <p className="mt-8 text-sm text-muted">{count === SECRET_IDS.length ? 'All secrets found. You are officially an Egg Hunter. 🥚' : 'Tip: your secret achievements show up on your Profile once you find them.'}</p>
      <LinkButton to="/" variant="outline" className="mt-6">Back to the normal world</LinkButton>
    </Page>
  )
}
