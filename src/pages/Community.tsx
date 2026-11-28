import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, ChevronDown, Copy, Flag, Gamepad2, Gift as GiftIcon, MessageCircle, Send, ShieldOff, Snowflake, Star, UserPlus, Users } from 'lucide-react'
import { Button, Chip, EmptyState, Eyebrow, LinkButton, Page } from '../components/ui'
import { RatingBlock, Stars } from '../components/RatingBlock'
import { Linkified } from '../components/Linkified'
import { openUpsell } from '../components/Ads'
import { Link } from '../lib/router'
import { useAuth } from '../state/auth'
import { usePrefs } from '../state/prefs'
import { usePro } from '../state/pro'
import { useToast } from '../state/toast'
import { audio } from '../lib/audio'
import { useCalm } from '../lib/fx'
import { inviteLink } from '../lib/referral'
import { CHAT_ONLINE, MAX_GIFT, MAX_MSG, REFERRAL_CENTS, ROOMS, createGift, getBlocked, giftPlayers, markClaimed, ratingOf, refreshChat, reportMessage, sendGameInvite, sendMessage, toggleBlock, useSocial, type Player } from '../lib/social'
import { money } from '../data/pro'
import { SCENES } from '../data/themes'

type Tab = 'chat' | 'reviews' | 'gifts'
const TABS: { id: Tab; label: string; icon: typeof Star }[] = [
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'reviews', label: 'Reviews', icon: Star },
  { id: 'gifts', label: 'Gifts', icon: GiftIcon },
]

const REVIEW_GROUPS: { title: string; items: { target: string; name: string }[] }[] = [
  { title: 'The site', items: [{ target: 'site', name: 'MYTHIQ' }] },
  { title: 'Game modes', items: [
    { target: 'mode:trivia', name: 'Trivia Arena' }, { target: 'mode:realfake', name: 'Real or Fake' }, { target: 'mode:mystery', name: 'Mystery Lab' },
    { target: 'mode:daily', name: 'Daily challenge' }, { target: 'mode:flashcards', name: 'Flashcards' },
  ] },
  { title: 'Themes', items: [{ target: 'theme:halloween', name: 'Halloween' }, { target: 'theme:christmas', name: 'Christmas' }, ...SCENES.filter((s) => s.id !== 'default').map((s) => ({ target: `theme:${s.id}`, name: s.name }))] },
]

const hhmm = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/* ------------------------------- invite your friends ------------------------------- */

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true }
  } catch { /* fall through to the old way */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.appendChild(ta)
    ta.select()
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch { return false }
}

function useInvite() {
  const toast = useToast()
  const { user } = useAuth()
  const [copied, setCopied] = useState(false)
  const timer = useRef<number>(0)
  const local = typeof window !== 'undefined' && window.location.protocol === 'file:'
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = async () => {
    const url = inviteLink(user)
    if (await copyText(url)) {
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 2500)
      toast({ kind: 'success', title: 'Invite link copied', text: user ? `Send it to a friend: you each get ${REFERRAL_CENTS / 100} bucks.` : 'Send it to a friend.' })
    } else toast({ kind: 'info', title: 'Could not copy', text: `Copy it by hand: ${url}` })
  }
  return { copy, copied, local, loggedIn: !!user }
}

/** The "invite your friends" sign. `compact` is the slim banner; otherwise the big panel. */
function InvitePanel({ compact = false, note }: { compact?: boolean; note?: string }) {
  const { copy, copied, local, loggedIn } = useInvite()
  const size = compact ? 'sm' : 'md'
  const buttons = (
    <div className="flex flex-wrap justify-center gap-2">
      <Button type="button" onClick={copy} icon={copied ? <Check size={16} /> : <Copy size={16} />} size={size} aria-live="polite">{copied ? 'Copied!' : 'Copy invite link'}</Button>
    </div>
  )
  const reward = (
    <div className="space-y-1 text-xs text-muted">
      <p><b className="text-fg">You and your friend each get {REFERRAL_CENTS / 100} bucks when they join with your link.</b> Bucks are play-money, not real money.</p>
      {!loggedIn && <p className="text-orange">Log in first so your link carries your reward. Copying without logging in gives the plain site address.</p>}
      <p>{CHAT_ONLINE ? 'Online mode: your reward arrives wherever you log in.' : 'Local mode: you only get your reward if your friend joins on this same browser and device. Rewards across devices need an online server.'}</p>
    </div>
  )
  const warn = local && <p className="text-xs text-orange">This page is opened from a file, so its link only works on this computer. Share the website address instead.</p>
  if (compact) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-accent/10 px-4 py-2.5 text-sm">
        <span className="flex items-center gap-2"><UserPlus size={16} className="shrink-0 text-accent2" /> <b>Only you are here.</b> <span className="text-muted">Invite your friends: you each get {REFERRAL_CENTS / 100} bucks!</span></span>
        {buttons}
        <div className="w-full">{reward}</div>
        {warn}
      </div>
    )
  }
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent/15 text-accent2"><UserPlus size={30} /></div>
      <h3 className="font-display text-2xl font-bold sm:text-3xl">Invite your friends</h3>
      <p className="max-w-sm text-muted">{note ?? 'No one else is here yet. Chat is for real players only, so send your friends the link and say hi when they join.'}</p>
      {buttons}
      <div className="max-w-sm">{reward}</div>
      {warn}
    </div>
  )
}

function ModeNote({ error }: { error: string | null }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 border-b border-line px-4 py-2 text-xs text-muted">
      <Users size={13} className="shrink-0" />
      {CHAT_ONLINE
        ? <span><b className="text-fg">Online:</b> chat with players on any device. New messages arrive every few seconds.</span>
        : <span><b className="text-fg">Local mode:</b> you can chat with players who use this device and browser. Chatting across devices needs an online server.</span>}
      {error && <span role="alert" className="text-bad">Connection problem: {error}</span>}
    </p>
  )
}

/* ----------------------------------------- chat ----------------------------------------- */

function Chat({ me }: { me: Player | null }) {
  const { messages, reports, players, netError } = useSocial()
  const toast = useToast()
  const [room, setRoom] = useState<string>('general')
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLUListElement>(null)
  const stick = useRef(true)
  const inputRef = useRef<HTMLInputElement>(null)
  const blocked = me ? getBlocked(me.id) : []
  const list = useMemo(() => messages.filter((m) => m.room === room && !reports.includes(m.id) && !blocked.includes(m.uid)), [messages, room, reports, blocked.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const others = players.filter((p) => p.id !== me?.id && !blocked.includes(p.id))
  const alone = others.length === 0

  // Online mode: poll for new messages while this tab is open and visible.
  useEffect(() => {
    if (!CHAT_ONLINE || !me) return
    void refreshChat()
    const tick = () => { if (!document.hidden) void refreshChat() }
    const id = window.setInterval(tick, 4000)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [me?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the newest message in view (only if you were already at the bottom, or it is yours).
  const lastMine = list.length > 0 && list[list.length - 1].uid === me?.id
  useEffect(() => { stick.current = true }, [room])
  useEffect(() => {
    const el = box.current
    if (el && (stick.current || lastMine)) el.scrollTop = el.scrollHeight
  }, [list.length, room, lastMine])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!me || busy) return
    setBusy(true)
    const res = await sendMessage(room, me, text)
    setBusy(false)
    if (!res.ok) { setErr(res.reason); return }
    setErr('')
    setText('')
    stick.current = true
    audio.sfx('pop')
    inputRef.current?.focus()
  }

  const hostGame = async () => {
    if (!me || busy) return
    setBusy(true)
    const res = await sendGameInvite(room, me, 'race', 2)
    setBusy(false)
    if (!res.ok) { setErr(res.reason); return }
    setErr('')
    stick.current = true
    audio.sfx('pop')
    toast({ kind: 'success', title: 'Game posted', text: 'Your invite to Fly & Drive is in the chat. Open it yourself to set up the lobby.' })
  }

  return (
    <div className="surface flex h-[34rem] flex-col rounded-3xl">
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        {ROOMS.map((r) => <Chip key={r.id} active={room === r.id} onClick={() => setRoom(r.id)}># {r.name}</Chip>)}
        {me && (
          <Button type="button" size="sm" variant="outline" onClick={hostGame} loading={busy} icon={<Gamepad2 size={15} />} aria-label="Host a Fly and Drive game: post an invite in this room" className="ml-auto">
            Host a game
          </Button>
        )}
      </div>
      <ModeNote error={netError} />
      <p className="border-b border-line bg-orange/10 px-4 py-2 text-xs text-orange">Be kind. Never share personal info, links or phone numbers. Report anything that feels wrong.</p>
      {alone && list.length > 0 && <InvitePanel compact />}
      <ul ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }} className="flex-1 space-y-2.5 overflow-y-auto p-4" aria-live="polite" aria-label="Messages">
        {list.length === 0 && (
          <li className="list-none">
            {alone ? <InvitePanel /> : <p className="py-8 text-center text-sm text-muted">No messages here yet. Say hi!</p>}
          </li>
        )}
        {list.map((m) => {
          const mine = me?.id === m.uid
          return (
            <li key={m.id} className={`group flex ${mine ? 'justify-end' : ''}`}>
              <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${mine ? 'bg-accent text-onaccent' : 'bg-fg/[0.07]'}`}>
                <p className="mb-0.5 flex items-center gap-1.5 text-xs opacity-80"><b>{mine ? 'You' : m.user}</b><span>{hhmm(m.ts)}</span></p>
                <p className="break-words"><Linkified text={m.text} /></p>
                {!mine && me && (
                  <span className="mt-1 hidden gap-3 text-[11px] opacity-70 group-hover:flex group-focus-within:flex">
                    <button onClick={() => { reportMessage(m.id); toast({ kind: 'info', title: 'Reported', text: 'The message is hidden for you.' }) }} className="inline-flex items-center gap-1 hover:underline"><Flag size={11} /> Report</button>
                    <button onClick={() => { toggleBlock(me.id, m.uid); toast({ kind: 'info', title: `Blocked ${m.user}` }) }} className="inline-flex items-center gap-1 hover:underline"><ShieldOff size={11} /> Block</button>
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {me ? (
        <form onSubmit={send} className="border-t border-line p-3">
          {err && <p role="alert" className="mb-2 text-xs text-bad">{err}</p>}
          <div className="flex gap-2">
            <input ref={inputRef} value={text} onChange={(e) => { setText(e.target.value); if (err) setErr('') }} maxLength={MAX_MSG} autoComplete="off" placeholder={`Message #${ROOMS.find((r) => r.id === room)?.name}`} aria-label="Message" className="min-w-0 flex-1 rounded-full border border-line bg-fg/5 px-4 py-2.5 text-sm outline-none focus:border-accent" />
            <Button type="submit" disabled={!text.trim()} loading={busy} icon={<Send size={15} />} aria-label="Send">Send</Button>
          </div>
          {text.length > MAX_MSG - 50 && <p className="mt-1 text-right text-[11px] text-muted">{text.length}/{MAX_MSG}</p>}
        </form>
      ) : (
        <p className="border-t border-line p-4 text-center text-sm text-muted"><Link to="/login" className="font-medium text-accent2 hover:underline">Log in</Link> to join the chat.</p>
      )}
    </div>
  )
}

function Reviews() {
  const { reviews } = useSocial()
  const [open, setOpen] = useState<string | null>('site')
  return (
    <div className="space-y-8">
      {REVIEW_GROUPS.map((g) => (
        <section key={g.title}>
          <h2 className="mb-3 font-display text-xl font-bold">{g.title}</h2>
          <ul className="space-y-3">
            {g.items.map((it) => {
              const r = ratingOf(reviews, it.target)
              const isOpen = open === it.target
              return (
                <li key={it.target}>
                  <button onClick={() => setOpen(isOpen ? null : it.target)} aria-expanded={isOpen} className="surface flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left">
                    <span className="min-w-0 flex-1 font-display font-semibold">{it.name}</span>
                    <Stars value={r.avg} size={15} />
                    <span className="w-24 text-right text-xs text-muted">{r.count ? `${r.avg.toFixed(1)} (${r.count})` : 'no reviews'}</span>
                    <ChevronDown size={17} className={`shrink-0 text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && <div className="mt-2"><RatingBlock target={it.target} title={`Reviews of ${it.name}`} /></div>}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

function Gifts({ me }: { me: Player | null }) {
  const { gifts, players } = useSocial()
  const { prefs, setChristmas } = usePrefs()
  const pro = usePro()
  const toast = useToast()
  const friends = useMemo(() => giftPlayers(me?.id ?? null), [me?.id, players]) // eslint-disable-line react-hooks/exhaustive-deps
  const [toId, setToId] = useState('')
  const [amount, setAmount] = useState(500)
  const [custom, setCustom] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')

  const xmas = prefs.christmas
  if (!me) return <EmptyState icon={<GiftIcon size={26} />} title="Log in to send gifts" text="Gifts go between accounts. Make an account to send and receive presents." action={<LinkButton to="/login">Log in</LinkButton>} />
  if (!xmas) {
    return (
      <EmptyState icon={<Snowflake size={26} />} title="Gifts open in Christmas mode" text="Turn on Christmas mode (a Pro theme) to send and receive play-money presents." action={<Button onClick={() => (pro.isPro ? setChristmas(true) : openUpsell('Christmas mode and gifts'))}>{pro.isPro ? 'Turn on Christmas' : 'Unlock with Pro'}</Button>} />
    )
  }

  const cents = custom.trim() ? Math.round(parseFloat(custom) * 100) : amount
  const target = friends.find((p) => p.id === toId)
  const incoming = gifts.filter((g) => g.toId === me.id && !g.claimed)
  const history = gifts.filter((g) => g.fromId === me.id || (g.toId === me.id && g.claimed)).sort((a, b) => b.ts - a.ts).slice(0, 12)
  const noFriends = friends.length === 0

  const send = (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    if (!target) return setErr('Pick who to send it to.')
    if (!Number.isFinite(cents) || cents < 100) return setErr('The minimum gift is $1.00.')
    if (cents > MAX_GIFT) return setErr('The maximum gift is $100.00.')
    if (cents > pro.wallet) return setErr('Not enough balance — add money in your wallet first.')
    const res = createGift(me, target, cents, note)
    if (!res.ok) return setErr(res.reason)
    pro.sendGift(cents, target.name)
    audio.sfx('buy')
    toast({ kind: 'success', title: `Sent ${money(cents)} to ${target.name} 🎁`, text: 'Play-money only.' })
    setNote('')
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="surface rounded-3xl p-6">
        <h2 className="mb-1 flex items-center gap-2 font-display text-xl font-bold"><GiftIcon size={19} className="text-accent2" /> Send a present</h2>
        <p className="mb-4 text-sm text-muted">Your balance: <b className="text-fg">{money(pro.wallet)}</b> · up to {money(MAX_GIFT)} per gift. Play-money only.</p>
        {noFriends && (
          <div className="mb-4 rounded-2xl border border-line bg-fg/[0.03]">
            <InvitePanel note="Gifts are delivered to players who have an account on this device and browser. Nobody else is here yet, so invite a friend and make them an account." />
          </div>
        )}
        <form onSubmit={send} className="space-y-3">
          <fieldset disabled={noFriends} className={`space-y-3 ${noFriends ? 'opacity-50' : ''}`}>
            <label className="block text-xs font-medium text-muted">To
              <select value={toId} onChange={(e) => setToId(e.target.value)} className="mt-1 w-full rounded-xl border border-line bg-bg2 px-3 py-2.5 text-sm text-fg outline-none focus:border-accent">
                <option value="">Choose a player…</option>
                {friends.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              {[100, 500, 1000, 2500, 5000].map((a) => <button key={a} type="button" aria-pressed={!custom && amount === a} onClick={() => { setAmount(a); setCustom('') }} className={`rounded-full border px-3.5 py-1.5 text-sm ${!custom && amount === a ? 'border-accent bg-accent/20' : 'border-line text-muted hover:text-fg'}`}>{money(a)}</button>)}
              <label className="flex items-center gap-1 rounded-full border border-line px-3 py-1 text-sm"><span className="text-muted">$</span><input value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, '').slice(0, 6))} inputMode="decimal" placeholder="Other" aria-label="Custom amount" className="w-16 bg-transparent outline-none" /></label>
            </div>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="Add a note (optional)" aria-label="Gift note" className="w-full rounded-xl border border-line bg-fg/5 px-3 py-2.5 text-sm outline-none focus:border-accent" />
            {err && <p role="alert" className="text-sm text-bad">{err}</p>}
            <Button type="submit" disabled={noFriends} icon={<GiftIcon size={16} />}>Send {Number.isFinite(cents) && cents >= 100 ? money(cents) : 'gift'}</Button>
          </fieldset>
        </form>
      </section>

      <div className="space-y-6">
        <section className="surface rounded-3xl p-6">
          <h2 className="mb-3 font-display text-xl font-bold">Presents for you {incoming.length > 0 && <span className="ml-1 rounded-full bg-bad px-2 py-0.5 text-xs text-white">{incoming.length}</span>}</h2>
          {incoming.length === 0 ? <p className="text-sm text-muted">Nothing waiting. Presents from other players show up here.</p> : (
            <ul className="space-y-3">
              {incoming.map((g) => (
                <li key={g.id} className="flex items-center gap-3 rounded-2xl border border-orange/40 bg-orange/10 p-3">
                  <span className="text-2xl" aria-hidden>🎁</span>
                  <span className="min-w-0 flex-1 text-sm"><b>{g.from}</b> sent you <b>{money(g.amount)}</b>{g.note && <span className="block truncate text-muted">“{g.note}”</span>}</span>
                  <Button size="sm" onClick={() => { if (!markClaimed(g.id)) return; pro.receiveGift(g.amount, g.from); audio.sfx('achieve'); toast({ kind: 'success', title: `Opened! +${money(g.amount)}`, text: `From ${g.from}` }) }}>Open</Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="surface rounded-3xl p-6">
          <h2 className="mb-3 font-display text-xl font-bold">Gift history</h2>
          {history.length === 0 ? <p className="text-sm text-muted">No gifts yet.</p> : (
            <ul className="divide-y divide-line text-sm">
              {history.map((g) => <li key={g.id} className="flex justify-between gap-3 py-2"><span>{g.fromId === me.id ? `To ${g.to}` : `From ${g.from}`}</span><b className={g.fromId === me.id ? '' : 'text-good'}>{g.fromId === me.id ? '−' : '+'}{money(g.amount)}</b></li>)}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

export default function Community() {
  const { user } = useAuth()
  const { gifts } = useSocial()
  const calm = useCalm()
  const [tab, setTab] = useState<Tab>('chat')
  const me: Player | null = user ? { id: user.id, name: user.username } : null
  const pending = me ? gifts.filter((g) => g.toId === me.id && !g.claimed).length : 0

  return (
    <Page>
      <div className="mb-8">
        <Eyebrow className="mb-3">Community</Eyebrow>
        <h1 className="display-l">Talk, <span className="text-gradient">rate</span> &amp; share</h1>
        <p className="mt-3 max-w-xl text-muted">Chat with other players, rate facts, games and themes, and send presents in Christmas mode. Everyone here is a real player: there are no bots.</p>
      </div>
      <div className="mb-6 flex gap-2" role="tablist" aria-label="Community sections">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`relative isolate inline-flex items-center gap-2 rounded-full border px-4 py-2 font-display text-sm font-semibold transition-colors ${tab === t.id ? 'border-accent text-onaccent' : 'border-line text-muted hover:text-fg'} ${calm && tab === t.id ? 'bg-accent' : ''}`}>
            {!calm && tab === t.id && <motion.span layoutId="community-tab" transition={{ type: 'spring', stiffness: 500, damping: 36 }} className="absolute -inset-px -z-10 rounded-full bg-accent" />}
            <t.icon size={15} /> {t.label}{t.id === 'gifts' && pending > 0 && <span className="rounded-full bg-bad px-1.5 text-xs text-white">{pending}</span>}
          </button>
        ))}
      </div>
      {tab === 'chat' && <Chat me={me} />}
      {tab === 'reviews' && <Reviews />}
      {tab === 'gifts' && <Gifts me={me} />}
    </Page>
  )
}
