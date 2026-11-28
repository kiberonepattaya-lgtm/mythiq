import { useState, type ReactNode } from 'react'
import { Check, Crown, Lock } from 'lucide-react'
import { openUpsell } from './Ads'
import { AVATARS, AVATAR_BY_ID, FRAMES, TITLE_MAX, type AvatarOpt } from '../data/pro'
import { cleanTitle, useIdentity } from '../state/perks'

/** Small flat "Pro" pill. */
export function ProPill({ className = '' }: { className?: string }) {
  return <span className={`pro-pill ${className}`}><Crown size={10} aria-hidden /> Pro</span>
}

/** The user's avatar inside their chosen frame. Pass `avatar`/`frame` to preview a specific one. */
export function Avatar({ size = 64, avatar, frame }: { size?: number; avatar?: AvatarOpt; frame?: string }) {
  const { effective } = useIdentity()
  const a = avatar ?? effective.avatar
  return (
    <span className="avatar" data-frame={frame ?? effective.frame.id} style={{ width: size, height: size, fontSize: size * 0.5 }} role="img" aria-label={`Avatar: ${a.name}`}>
      {a.glyph}
    </span>
  )
}

/**
 * Locked-preview teaser: shows the real content, softened and unclickable, with one calm
 * line and a button on top. When `locked` is false the children render normally.
 */
export function LockedPreview({ locked, feature, title, text, children, className = '' }: { locked: boolean; feature: string; title: string; text?: string; children: ReactNode; className?: string }) {
  if (!locked) return <>{children}</>
  return (
    <div className={`locked-preview ${className}`}>
      <div className="locked-preview__body" aria-hidden inert>{children}</div>
      <div className="locked-preview__cta">
        <Lock size={16} aria-hidden />
        <p className="font-display font-semibold">{title}</p>
        {text && <p className="text-xs text-muted">{text}</p>}
        <button type="button" onClick={() => openUpsell(feature)} className="mt-1 inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg2 px-3.5 py-1.5 text-sm font-semibold hover:border-accent">
          <Crown size={14} aria-hidden /> Unlock with Pro
        </button>
      </div>
    </div>
  )
}

/** Avatar / frame / title / badge picker for the Profile page. */
export function IdentityEditor() {
  const { saved, effective, set, isPro } = useIdentity()
  const [title, setTitle] = useState(saved.title)

  return (
    <div className="surface rounded-3xl p-5">
      <div className="mb-5 flex items-center gap-4">
        <Avatar size={72} />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-display text-lg font-bold">{effective.title} {effective.badge && <ProPill />}</p>
          <p className="text-xs text-muted">{isPro ? 'This is how you look on your profile.' : 'Free avatars are open. The rest, frames and a custom title are part of Pro.'}</p>
        </div>
      </div>

      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted">Avatar</h3>
      <div className="mb-5 grid grid-cols-6 gap-2 sm:grid-cols-9" role="radiogroup" aria-label="Avatar">
        {AVATARS.map((a) => {
          const locked = a.pro && !isPro
          const on = effective.avatar.id === a.id
          return (
            <button key={a.id} type="button" role="radio" aria-checked={on} aria-label={locked ? `${a.name} (Pro)` : a.name} title={locked ? `${a.name} — Pro` : a.name}
              onClick={() => (locked ? openUpsell(`the ${a.name} avatar`) : set({ avatar: a.id }))}
              className={`avatar-pick ${on ? 'is-on' : ''} ${locked ? 'is-locked' : ''}`}>
              <span aria-hidden>{a.glyph}</span>
              {locked && <Lock size={11} className="avatar-pick__lock" aria-hidden />}
              {on && <Check size={11} className="avatar-pick__lock" aria-hidden />}
            </button>
          )
        })}
      </div>

      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted">Frame</h3>
      <div className="mb-5 flex flex-wrap gap-3" role="radiogroup" aria-label="Avatar frame">
        {FRAMES.map((f) => {
          const locked = f.pro && !isPro
          const on = effective.frame.id === f.id
          return (
            <button key={f.id} type="button" role="radio" aria-checked={on} aria-label={locked ? `${f.name} frame (Pro)` : `${f.name} frame`}
              onClick={() => (locked ? openUpsell(`the ${f.name} frame`) : set({ frame: f.id }))}
              className={`frame-pick ${on ? 'is-on' : ''} ${locked ? 'is-locked' : ''}`}>
              <Avatar size={44} avatar={AVATAR_BY_ID[effective.avatar.id]} frame={f.id} />
              <span className="text-[11px] text-muted">{f.name}{locked ? ' 🔒' : ''}</span>
            </button>
          )
        })}
      </div>

      <h3 className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-muted">Profile title <ProPill /></h3>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => { e.preventDefault(); if (!isPro) return openUpsell('a custom profile title'); const t = cleanTitle(title); setTitle(t); set({ title: t }) }}
      >
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value.slice(0, TITLE_MAX))}
          onFocus={() => { if (!isPro) openUpsell('a custom profile title') }}
          readOnly={!isPro}
          maxLength={TITLE_MAX}
          placeholder={isPro ? 'e.g. Fact Hunter' : 'Explorer'}
          aria-label="Custom profile title"
          className="min-w-0 flex-1 rounded-xl border border-line bg-fg/5 px-4 py-2.5 text-sm outline-none focus:border-accent"
        />
        <button type="submit" className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold hover:border-accent">{isPro ? 'Save' : 'Unlock'}</button>
      </form>
      <label className={`mt-4 flex items-center gap-2 text-sm ${isPro ? '' : 'opacity-60'}`}>
        <input type="checkbox" checked={isPro && saved.badge} disabled={!isPro} onChange={(e) => set({ badge: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
        Show a Pro badge next to my title
      </label>
    </div>
  )
}
