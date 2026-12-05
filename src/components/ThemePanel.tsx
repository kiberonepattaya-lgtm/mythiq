import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Crown, Ghost, Lock, Moon, Palette, RotateCcw, Snowflake, Sparkles, Sun, Volume2, VolumeX, X } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { useDispatch } from '../state/progress'
import { usePro } from '../state/pro'
import { openUpsell } from './Ads'
import { audio } from '../lib/audio'
import { NowPlaying } from './NowPlaying'
import { PRESETS, SCENES } from '../data/themes'
import { FONTS, FONT_SCALE_MAX, FONT_SCALE_MIN } from '../data/fonts'
import { PREMIUM_PRESETS } from '../data/pro'
import { normalizeHex } from '../lib/color'
import { aprilActive } from '../lib/aprilfools'

type Tab = 'look' | 'seasonal' | 'sound' | 'effects'

const TABS: { id: Tab; label: string; icon: typeof Palette }[] = [
  { id: 'look', label: 'Look', icon: Palette },
  { id: 'seasonal', label: 'Seasonal', icon: Snowflake },
  { id: 'sound', label: 'Sound', icon: Volume2 },
  { id: 'effects', label: 'Effects', icon: Sparkles },
]

const PRO_BADGE = (
  <span className="inline-flex items-center gap-1 rounded-full bg-orange px-2 py-0.5 align-middle text-[10px] font-bold normal-case tracking-normal text-[#1a0d02]"><Crown size={10} /> Pro</span>
)

/** A titled group inside a tab. */
function Group({ title, hint, badge, children }: { title: string; hint?: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-fg/[0.03] p-4">
      <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted">{title} {badge}</h3>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

/** One on/off row. */
function Toggle({ label, hint, on, onChange, tone = 'accent', icon, badge }: { label: string; hint: string; on: boolean; onChange: () => void; tone?: 'accent' | 'orange' | 'good'; icon?: ReactNode; badge?: ReactNode }) {
  const border = on ? (tone === 'orange' ? 'border-orange bg-orange/15' : tone === 'good' ? 'border-good bg-good/15' : 'border-accent bg-accent/15') : 'border-line hover:border-fg/30'
  const track = on ? (tone === 'orange' ? 'bg-orange' : tone === 'good' ? 'bg-good' : 'bg-accent') : 'bg-fg/20'
  return (
    <button role="switch" aria-checked={on} onClick={onChange} className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors ${border}`}>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label} {badge}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${track}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  )
}

/** A labelled volume slider with a live percentage (Sound tab). */
function VolumeRow({ label, value, onChange, onPreview }: { label: string; value: number; onChange: (v: number) => void; onPreview?: () => void }) {
  const pct = Math.round(value * 100)
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between text-sm">
        <span className="font-semibold">{label}</span>
        <span className="font-mono text-xs text-muted">{pct}%</span>
      </span>
      <span className="flex items-center gap-3 text-muted">
        <VolumeX size={16} aria-hidden="true" />
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={pct}
          onChange={(e) => onChange(Number(e.target.value) / 100)}
          onPointerUp={onPreview}
          onKeyUp={(e) => { if (/^(Arrow|Page|Home|End)/.test(e.key)) onPreview?.() }}
          aria-label={label}
          aria-valuetext={`${pct} percent`}
          className="h-1.5 flex-1 cursor-pointer accent-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        />
        <Volume2 size={16} aria-hidden="true" />
      </span>
    </label>
  )
}

export function ThemePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { prefs, setFont, setFontScale, setFontItalic, setMode, setHalloween, setAccent, setPreset, resetTheme, setChristmas, setScene, setSfx, setMusic, setVolume, setMusicVolume, setSfxVolume, setHover, setPauseHidden, setMusicStyle, setMuted, setFocus, setFx, setScares, setAprilFools } = usePrefs()
  const dispatch = useDispatch()
  const aprilOn = aprilActive(prefs.aprilFools, false)
  const { isPro } = usePro()
  const [hex, setHex] = useState(prefs.accent)
  const [tab, setTab] = useState<Tab>('look')
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => setHex(prefs.accent), [prefs.accent])
  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [open, onClose])

  const invalid = normalizeHex(hex) === null
  const commit = (v: string) => {
    if (setAccent(v)) return
  }

  const onTabKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab)
    if (e.key === 'ArrowRight') setTab(TABS[(i + 1) % TABS.length].id)
    else if (e.key === 'ArrowLeft') setTab(TABS[(i + TABS.length - 1) % TABS.length].id)
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm" onClick={onClose} />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 260, damping: 32 }}
            className="surface fixed bottom-0 right-0 top-0 z-[70] flex w-full max-w-md flex-col !bg-bg2 shadow-2xl sm:rounded-l-3xl"
          >
            <div className="flex items-center justify-between px-5 pb-3 pt-5">
              <h2 className="flex items-center gap-2 text-xl font-semibold"><Palette size={20} className="text-accent2" /> Settings</h2>
              <button ref={closeRef} onClick={onClose} aria-label="Close settings" className="rounded-full p-2 hover:bg-fg/10"><X size={20} /></button>
            </div>

            <div role="tablist" aria-label="Settings sections" onKeyDown={onTabKey} className="mx-5 mb-3 grid grid-cols-4 gap-1 rounded-2xl border border-line bg-fg/5 p-1">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls={`panel-${t.id}`}
                  tabIndex={tab === t.id ? 0 : -1}
                  onClick={() => setTab(t.id)}
                  className={`flex min-w-0 flex-col items-center gap-1 overflow-hidden rounded-xl px-1 py-2 text-[11px] font-medium transition-colors ${tab === t.id ? 'bg-accent text-onaccent shadow' : 'text-muted hover:bg-fg/10 hover:text-fg'}`}
                >
                  <t.icon size={17} /> <span className="max-w-full truncate">{t.label}</span>
                </button>
              ))}
            </div>

            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex-1 space-y-4 overflow-y-auto px-5 pb-6">
              {tab === 'look' && (
                <>
                  <Group title="Mode">
                    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Color mode">
                      {([['dark', 'Dark', Moon], ['light', 'Light', Sun]] as const).map(([m, label, Icon]) => {
                        const active = prefs.mode === m && !prefs.halloween
                        return (
                          <button
                            key={m}
                            role="radio"
                            aria-checked={active}
                            onClick={() => {
                              setHalloween(false)
                              setMode(m)
                            }}
                            className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-medium transition-colors ${active ? 'border-accent bg-accent/20' : 'border-line hover:border-fg/30'}`}
                          >
                            <Icon size={17} /> {label}
                          </button>
                        )
                      })}
                    </div>
                  </Group>

                  <Group title="Scenes" badge={PRO_BADGE} hint="Each scene changes the colors, shapes, layout, backdrop and music.">
                    <div className="grid grid-cols-1 gap-2">
                      {SCENES.map((sc) => {
                        const on = !prefs.halloween && !prefs.christmas && prefs.scene === sc.id
                        const locked = sc.id !== 'default' && !isPro
                        return (
                          <button
                            key={sc.id}
                            aria-pressed={on}
                            onClick={() => (locked ? openUpsell(`${sc.name} scene`) : setScene(sc.id))}
                            className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition-colors ${on ? 'border-accent bg-accent/15' : 'border-line hover:border-fg/30'}`}
                          >
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: `linear-gradient(135deg, ${sc.accent}, #0b0a12)` }}>
                              {locked ? <Lock size={16} className="text-white/85" /> : on ? <Check size={18} className="text-white" /> : null}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block font-display font-semibold">{sc.name} <span className="ml-1 text-[11px] font-normal text-muted">· {sc.layoutNote}</span></span>
                              <span className="block text-xs text-muted">{sc.blurb}</span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </Group>

                  <Group title="Fonts & text size" hint="Change how every word on the site looks. Saved on this device.">
                    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Font">
                      {FONTS.map((f) => {
                        const active = prefs.font === f.id
                        return (
                          <button key={f.id} role="radio" aria-checked={active} onClick={() => setFont(f.id)}
                            className={`rounded-2xl border px-3 py-2.5 text-left transition-colors ${active ? 'border-accent bg-accent/15' : 'border-line hover:border-fg/30'}`}>
                            <span className="block truncate text-base leading-tight" style={{ fontFamily: f.display }}>{f.label}</span>
                            <span className="block truncate text-xs text-muted" style={{ fontFamily: f.sans }}>Reality is stranger</span>
                          </button>
                        )
                      })}
                    </div>
                    <label className="mt-4 block text-sm font-semibold">
                      <span className="flex items-center justify-between"><span>Text size</span><span className="font-mono text-xs text-muted">{Math.round(prefs.fontScale * 100)}%</span></span>
                      <input type="range" min={FONT_SCALE_MIN} max={FONT_SCALE_MAX} step={0.05} value={prefs.fontScale} onChange={(e) => setFontScale(Number(e.target.value))} aria-label="Text size" className="mt-2 w-full accent-[var(--accent)]" />
                    </label>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button onClick={() => setFontItalic(!prefs.fontItalic)} aria-pressed={prefs.fontItalic} className={`rounded-full border px-4 py-1.5 text-sm italic transition-colors ${prefs.fontItalic ? 'border-accent bg-accent/15' : 'border-line hover:border-fg/30'}`}>Italic</button>
                      <button onClick={() => { setFont('default'); setFontScale(1); setFontItalic(true) }} className="rounded-full border border-line px-4 py-1.5 text-sm hover:border-fg/30">Reset text</button>
                    </div>
                  </Group>
                  <Group title="Accent color">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted/80">Presets</p>
                    <div className="grid grid-cols-4 gap-3">
                      {PRESETS.map((p) => {
                        const active = prefs.presetId === p.id
                        return (
                          <button key={p.id} onClick={() => setPreset(p.id)} aria-label={p.name} aria-pressed={active} title={p.name} className="group flex flex-col items-center gap-1.5">
                            <span className="flex h-11 w-11 items-center justify-center rounded-full transition-all group-hover:scale-110" style={{ background: p.accent, boxShadow: active ? `0 0 0 2px var(--fg)` : undefined }}>
                              {active && <Check size={18} className="text-black/80" />}
                            </span>
                          </button>
                        )
                      })}
                    </div>

                    <p className="mb-2 mt-5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-muted/80">Premium palettes {PRO_BADGE}</p>
                    <div className="grid grid-cols-4 gap-3">
                      {PREMIUM_PRESETS.map((p) => {
                        const active = isPro && prefs.accent.toLowerCase() === p.accent.toLowerCase()
                        return (
                          <button key={p.id} onClick={() => (isPro ? setAccent(p.accent) : openUpsell('premium themes'))} aria-label={isPro ? p.name : `${p.name} (Pro)`} aria-pressed={active} title={isPro ? p.name : `${p.name} — Pro`} className="group flex flex-col items-center gap-1.5">
                            <span className="relative flex h-11 w-11 items-center justify-center rounded-full transition-all group-hover:scale-110" style={{ background: p.accent, boxShadow: active ? `0 0 0 2px var(--fg)` : undefined }}>
                              {active ? <Check size={18} className="text-black/80" /> : !isPro && <Lock size={15} className="text-black/70" />}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                    {!isPro && <p className="mt-3 text-xs text-muted">Unlock {PREMIUM_PRESETS.length} extra palettes with Pro.</p>}

                    <p className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-widest text-muted/80">Custom HEX</p>
                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        value={normalizeHex(hex) ?? prefs.accent}
                        onChange={(e) => {
                          setHex(e.target.value)
                          commit(e.target.value)
                        }}
                        aria-label="Pick an accent color"
                        className="h-11 w-14 cursor-pointer rounded-xl border border-line bg-transparent p-1"
                      />
                      <input
                        value={hex}
                        onChange={(e) => {
                          setHex(e.target.value)
                          if (normalizeHex(e.target.value)) commit(e.target.value)
                        }}
                        spellCheck={false}
                        maxLength={7}
                        aria-label="Accent HEX value"
                        aria-invalid={invalid}
                        className={`min-w-0 flex-1 rounded-xl border bg-fg/5 px-4 py-2.5 font-mono text-sm uppercase outline-none ${invalid ? 'border-bad' : 'border-line focus:border-accent'}`}
                      />
                    </div>
                    {invalid && <p className="mt-2 text-xs text-bad">Enter a valid HEX color like #9461FF.</p>}
                    <div className="mt-4 flex items-center gap-3 rounded-2xl border border-line p-3">
                      <span className="h-9 w-9 rounded-xl bg-accent glow-sm" />
                      <span className="h-2 flex-1 rounded-full bg-gradient-to-r from-accent to-accent2" />
                      <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-onaccent">Preview</span>
                    </div>
                  </Group>
                </>
              )}

              {tab === 'seasonal' && (
                <>
                  <Group title="Seasonal themes">
                    <div className="space-y-2">
                      <Toggle
                        label="Halloween mode"
                        hint="Gothic purple, glowing orange, fog, bats and embers. Adds haunted history & creepy science."
                        on={prefs.halloween}
                        tone="orange"
                        icon={<Ghost size={22} className={prefs.halloween ? 'text-orange' : 'text-muted'} />}
                        onChange={() => {
                          const next = !prefs.halloween
                          setHalloween(next)
                          if (next) dispatch({ t: 'halloween' })
                        }}
                      />
                      <Toggle
                        label="Christmas mode"
                        badge={!isPro ? PRO_BADGE : undefined}
                        hint="Red & green, falling snow, twinkling lights, jingly music, holiday facts and trivia."
                        on={prefs.christmas}
                        tone="good"
                        icon={<Snowflake size={22} className={prefs.christmas ? 'text-cyan' : 'text-muted'} />}
                        onChange={() => (isPro ? setChristmas(!prefs.christmas) : openUpsell('Christmas mode'))}
                      />
                    </div>
                    {(prefs.halloween || prefs.christmas) && <p className="mt-3 text-xs text-muted">While a seasonal theme is on, the accent color is fixed. Your own accent returns when you switch it off.</p>}
                  </Group>

                  <Group title="Jumpscares" badge={<span className="rounded-full bg-orange px-2 py-0.5 text-[10px] font-bold normal-case tracking-normal text-[#1a0d02]">Halloween</span>}>
                    <p className="mb-3 rounded-xl border border-orange/40 bg-orange/10 p-3 text-xs text-orange">Warning: jumpscares show a sudden scary picture with a loud sound (Strong and Extreme also have one quick red flash). Extreme appears on roughly 1 in 10 clicks and is much louder — you will be asked to confirm. Not for anyone who is sensitive to sudden noise or flashing. They only happen in Halloween mode, at most once every few minutes, and never on the Pro, Wallet or Log in pages.</p>
                    <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Jumpscare level">
                      {([['off', 'Off'], ['mild', 'Mild'], ['strong', 'Strong'], ['extreme', 'Extreme']] as const).map(([v, label]) => (
                        <button key={v} role="radio" aria-checked={prefs.scares === v} onClick={() => { if (v === 'extreme' && !window.confirm('EXTREME jumpscares\n\nAbout 1 in 10 clicks (at most one every 30 seconds) can show a heavy, frightening image with a very LOUD sound, only in Halloween mode.\n\nDo NOT enable this if you or anyone using this device is sensitive to sudden loud noise, flashing, or has a heart condition, epilepsy or anxiety. Lower your volume first.\n\nYou can switch it off here at any time (clicks inside this panel never trigger it).\n\nEnable Extreme?')) return; setScares(v) }} className={`rounded-2xl border px-1 py-2.5 text-sm font-medium transition-colors ${prefs.scares === v ? 'border-orange bg-orange/20' : 'border-line hover:border-fg/30'}`}>{label}</button>
                      ))}
                    </div>
                    {prefs.scares !== 'off' && <button onClick={() => window.dispatchEvent(new Event('mythiq:scare-preview'))} className="mt-3 rounded-full border border-line px-3.5 py-1.5 text-xs hover:border-fg/30">Preview one now</button>}
                    {prefs.scares !== 'off' && !prefs.halloween && <p className="mt-2 text-xs text-muted">They appear on their own only while Halloween mode is on.</p>}
                  </Group>
                </>
              )}

              {tab === 'sound' && (
                <>
                  {prefs.focus && <p role="status" className="rounded-2xl border border-line bg-fg/5 p-3 text-xs text-muted">Focus mode is on, so all sound is off. Switch it off in the Effects tab to hear music and effects again.</p>}
                  <Group title="Music" hint="A playlist that matches your theme, with soft crossfades between tracks.">
                    <div className="space-y-3">
                      <Toggle label="Background music" hint="Plays quietly while you browse." on={prefs.music} onChange={() => { setMusic(!prefs.music); if (!prefs.music) window.setTimeout(() => audio.sfx('toggle'), 120) }} />
                      <div>
                        <p id="music-style-label" className="mb-1.5 text-sm font-semibold">Music style</p>
                        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-labelledby="music-style-label">
                          {([['calm', 'Calm'], ['normal', 'Normal'], ['energetic', 'Energetic']] as const).map(([v, label]) => (
                            <button key={v} role="radio" aria-checked={prefs.musicStyle === v} onClick={() => setMusicStyle(v)} className={`rounded-2xl border px-1 py-2 text-sm font-medium transition-colors ${prefs.musicStyle === v ? 'border-accent bg-accent/15' : 'border-line hover:border-fg/30'}`}>{label}</button>
                          ))}
                        </div>
                        <p className="mt-1.5 text-xs text-muted">Calm is slower and softer; Energetic is a little faster with livelier drums.</p>
                      </div>
                      <VolumeRow label="Music volume" value={prefs.musicVolume} onChange={setMusicVolume} />
                      <NowPlaying />
                    </div>
                  </Group>
                  <Group title="Effects" hint="Clicks, right and wrong answers, rewards.">
                    <div className="space-y-3">
                      <Toggle label="Sound effects" hint="Short, soft sounds for buttons and rewards." on={prefs.sfx} onChange={() => { setSfx(!prefs.sfx); if (!prefs.sfx) window.setTimeout(() => audio.sfx('toggle'), 120) }} />
                      <VolumeRow label="Effects volume" value={prefs.sfxVolume} onChange={setSfxVolume} onPreview={() => audio.sfx('correct')} />
                      <Toggle label="UI hover sounds" hint="A very quiet tick when the mouse moves over a button. Off by default." on={prefs.hover} onChange={() => setHover(!prefs.hover)} />
                    </div>
                  </Group>
                  <Group title="Master">
                    <div className="space-y-3">
                      <VolumeRow label="Master volume" value={prefs.volume} onChange={setVolume} onPreview={() => audio.sfx('click')} />
                      <button onClick={() => setMuted(!prefs.muted)} aria-pressed={prefs.muted} className={`flex w-full items-center justify-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-medium transition-colors ${prefs.muted ? 'border-accent bg-accent/15' : 'border-line hover:border-fg/30'}`}>
                        {prefs.muted ? <Volume2 size={16} /> : <VolumeX size={16} />} {prefs.muted ? 'Unmute' : 'Mute all'}
                      </button>
                    </div>
                  </Group>
                  <Group title="Behaviour">
                    <Toggle label="Pause when the tab is hidden" hint="Music pauses while you are on another tab and picks up again when you return." on={prefs.pauseHidden} onChange={() => setPauseHidden(!prefs.pauseHidden)} />
                  </Group>
                </>
              )}

              {tab === 'effects' && (
                <>
                  <Group title="Focus" hint="One plain background, nothing moving, nothing clickable floating around, and no sound at all.">
                    <Toggle label="Focus mode" hint="Mutes effects and music, and turns every effect below off. Your settings come back when you switch it off." on={prefs.focus} onChange={() => setFocus(!prefs.focus)} />
                  </Group>
                  <Group title="April Fools" hint="Silly roasts and fake purchase messages. Switches itself on every 1 April; here you can force it on or off.">
                    <Toggle label="April Fools mode" hint={prefs.focus ? 'Off while Focus mode is on.' : prefs.aprilFools === null ? 'Automatic: on only on 1 April. Flip it to choose for yourself.' : 'Jokes only — nothing real ever changes.'} on={aprilOn} onChange={() => setAprilFools(!aprilOn)} />
                  </Group>
                  <Group title="Effects & decorations" hint="Turn off anything you don’t like.">
                    <div className="space-y-2">
                      {([
                        ['critters', 'Clickable creatures', 'Ghosts, fish, butterflies… click one for +1 XP.'],
                        ['decor', 'Scenery', 'Planets, trees, jellyfish, pumpkins and other themed decor.'],
                        ['particles', 'Animated backdrop', 'Snow, bubbles, stars, fog, bats and fireflies.'],
                        ['trail', 'Cursor sparkle trail', 'A themed trail that follows the mouse.'],
                        ['cardfx', 'Card & depth effects', 'Glow, lift, tilt and background depth when you move the mouse.'],
                        ['bars', 'Music visualizer', 'The equalizer along the bottom edge.'],
                      ] as const).map(([k, label, hint]) => (
                        <Toggle key={k} label={label} hint={hint} on={prefs.fx[k]} onChange={() => setFx(k, !prefs.fx[k])} />
                      ))}
                    </div>
                  </Group>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              <p className="text-xs text-muted">Saved on this device.</p>
              <button onClick={resetTheme} className="flex items-center gap-2 rounded-full border border-line px-3.5 py-1.5 text-xs text-muted hover:border-fg/30 hover:text-fg">
                <RotateCcw size={14} /> Reset theme
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
