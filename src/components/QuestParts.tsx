import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BookOpen, Brain, CalendarCheck, Check, Copy, FlaskConical, Gift, Heart, Plane, ScanSearch, Shuffle, Sparkles, Target, UserPlus, type LucideIcon } from 'lucide-react'
import { Button, LinkButton } from './ui'
import { Reveal } from './Reveal'
import { inviteLink } from '../lib/referral'
import { REFERRAL_CENTS } from '../lib/social'
import { useAuth } from '../state/auth'
import { usePrefs } from '../state/prefs'
import { useToast } from '../state/toast'
import { useQuests, type QuestView } from '../state/quests'
import { money } from '../data/pro'
import type { QuestEventType } from '../data/quests'

const ICONS: Record<QuestEventType, LucideIcon> = {
  'trivia-correct': Brain,
  'fact-read': BookOpen,
  'fact-save': Heart,
  'daily-done': CalendarCheck,
  'critter-pop': Sparkles,
  'race-finish': Plane,
  'rf-correct': ScanSearch,
  'rf-streak': ScanSearch,
  mystery: FlaskConical,
  'quest-day': Target,
}

export const rewardText = (q: { xp: number; cents: number }) => `+${q.xp} XP · +${money(q.cents)}`

/** Thin progress bar. Moves smoothly, but not in Focus mode or with reduced motion (see quests.css). */
export function QuestBar({ value, goal, label }: { value: number; goal: number; label: string }) {
  const pct = Math.max(0, Math.min(1, goal ? value / goal : 0))
  return (
    <div className="q-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={goal} aria-valuenow={value} aria-valuetext={`${value} of ${goal}`}>
      <span className="q-bar__fill" style={{ width: `${pct * 100}%` }} />
    </div>
  )
}

/** Shown when a creature quest can't be played right now. */
function useCreaturesHidden() {
  const { prefs } = usePrefs()
  return prefs.focus || !prefs.fx.critters
}

export function QuestRow({ q, index = 0, canReroll = false, onClaim, onReroll }: {
  q: QuestView
  index?: number
  canReroll?: boolean
  onClaim: (e: React.MouseEvent) => void
  onReroll?: () => void
}) {
  const Icon = ICONS[q.def.ev]
  const hidden = useCreaturesHidden()
  const stuck = q.def.ev === 'critter-pop' && hidden && !q.done
  return (
    <Reveal as="li" index={index} className={`q-row ${q.done ? 'is-done' : ''} ${q.claimed ? 'is-claimed' : ''}`}>
      <span className="q-row__icon" aria-hidden><Icon size={18} /></span>
      <div className="min-w-0 flex-1">
        <p className="q-row__title">{q.def.title}</p>
        <p className="q-row__hint">{stuck ? 'Creatures are hidden right now (Focus mode or the Effects settings). Turn them on to play this one.' : q.def.hint}</p>
        <div className="q-row__meter">
          <QuestBar value={q.progress} goal={q.def.goal} label={`${q.def.title}: progress`} />
          <span className="q-row__count">{q.progress}/{q.def.goal}</span>
        </div>
      </div>
      <div className="q-row__side">
        <span className="q-row__reward">{rewardText(q)}</span>
        {q.claimed ? (
          <span className="q-row__state"><Check size={15} aria-hidden /> Collected</span>
        ) : q.done ? (
          <Button size="sm" onClick={onClaim} aria-label={`Collect reward for: ${q.def.title}`} icon={<Gift size={15} />}>Collect</Button>
        ) : canReroll && q.progress === 0 && onReroll ? (
          <Button size="sm" variant="ghost" onClick={onReroll} aria-label={`Swap this quest for another: ${q.def.title}`} icon={<Shuffle size={15} />}>Swap</Button>
        ) : null}
      </div>
    </Reveal>
  )
}

/** The bonus chest: opens once all three daily quests are done. */
export function Chest({ chest, done, onOpen }: { chest: { ready: boolean; opened: boolean; xp: number; cents: number }; done: number; onOpen: () => void }) {
  return (
    <div className={`q-chest ${chest.ready ? 'is-ready' : ''} ${chest.opened ? 'is-opened' : ''}`}>
      <span className="q-row__icon" aria-hidden><Gift size={18} /></span>
      <div className="min-w-0 flex-1">
        <p className="q-row__title">Bonus chest</p>
        <p className="q-row__hint">{chest.opened ? 'Opened today. A new chest comes with tomorrow’s quests.' : chest.ready ? 'All three dailies are done. Open it!' : `Finish all three daily quests to open it (${done}/3 done).`}</p>
      </div>
      <div className="q-row__side">
        <span className="q-row__reward">{rewardText(chest)}</span>
        {chest.opened ? <span className="q-row__state"><Check size={15} aria-hidden /> Collected</span>
          : <Button size="sm" onClick={onOpen} disabled={!chest.ready} aria-label="Open the bonus chest" icon={<Gift size={15} />}>Open</Button>}
      </div>
    </div>
  )
}

/** Small flat card with today's three quests. Used on the Cabinet overview and the Home page. */
export function TodayQuests({ className = '' }: { className?: string }) {
  const Q = useQuests()
  const hint = Q.waiting > 0
  return (
    <section className={`q-card ${className}`} aria-label="Today's quests">
      <header className="q-card__head">
        <h2 className="font-display text-lg font-semibold">Today&rsquo;s quests</h2>
        <span className="q-card__meta" aria-live="polite">{Q.doneToday}/3 done{Q.streak > 1 ? ` · ${Q.streak}-day quest streak` : ''}</span>
      </header>
      <ul className="q-mini">
        {Q.daily.map((q) => {
          const Icon = ICONS[q.def.ev]
          return (
            <li key={q.def.id} className={`q-mini__item ${q.done ? 'is-done' : ''}`}>
              <span className="q-mini__icon" aria-hidden>{q.claimed || q.done ? <Check size={14} /> : <Icon size={14} />}</span>
              <span className="min-w-0 flex-1">
                <span className="q-mini__title">{q.def.title}</span>
                <QuestBar value={q.progress} goal={q.def.goal} label={`${q.def.title}: progress`} />
              </span>
              <span className="q-row__count">{q.progress}/{q.def.goal}</span>
            </li>
          )
        })}
      </ul>
      <div className="q-card__foot">
        <p className="text-xs text-muted">{Q.chest.ready ? 'All done! Your bonus chest is ready.' : hint ? `${Q.waiting} reward${Q.waiting === 1 ? '' : 's'} waiting to be collected.` : 'Finish all three to open the bonus chest.'}</p>
        <LinkButton to="/quests" size="sm" variant={hint ? 'primary' : 'outline'}>{hint ? 'Collect' : 'Open quests'}</LinkButton>
      </div>
    </section>
  )
}

/* ------------------------------- invite a friend ------------------------------- */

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

/** Same invite wording and link as the Community page. */
export function InviteCta({ title = 'Invite a friend', text, children }: { title?: string; text?: string; children?: ReactNode }) {
  const { user } = useAuth()
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const timer = useRef<number>(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const local = typeof window !== 'undefined' && window.location.protocol === 'file:'
  const copy = async () => {
    const url = inviteLink(user)
    if (await copyText(url)) {
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 2500)
      toast({ kind: 'success', title: 'Invite link copied', text: user ? `Send it to a friend: you each get ${REFERRAL_CENTS / 100} bucks.` : 'Send it to a friend.' })
    } else toast({ kind: 'info', title: 'Could not copy', text: `Copy it by hand: ${url}` })
  }
  return (
    <div className="q-invite">
      <span className="q-invite__icon" aria-hidden><UserPlus size={20} /></span>
      <div className="min-w-0 flex-1">
        <h3 className="font-display font-semibold">{title}</h3>
        <p className="text-sm text-muted">{text ?? 'The board is for real players only. Send your friends the link and see who climbs highest.'}</p>
        <p className="mt-1 text-xs text-muted"><b className="text-fg">You and your friend each get {REFERRAL_CENTS / 100} bucks when they join with your link.</b> Bucks are play-money, not real money.{!user && ' Log in first so your link carries your reward.'}</p>
        {local && <p className="mt-1 text-xs text-orange">This page is opened from a file, so its link only works on this computer. Share the website address instead.</p>}
        {children}
      </div>
      <Button type="button" onClick={copy} icon={copied ? <Check size={16} /> : <Copy size={16} />} size="sm" aria-live="polite">{copied ? 'Copied!' : 'Copy invite link'}</Button>
    </div>
  )
}
