import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { load, save } from '../lib/storage'
import { mix, onColor, normalizeHex } from '../lib/color'
import { FONT_BY_ID, FONT_SCALE_MAX, FONT_SCALE_MIN, loadFont } from '../data/fonts'
import { CHRISTMAS_ACCENT, DEFAULT_ACCENT, HALLOWEEN_ACCENT, PRESETS, SCENE_BY_ID, activeTheme, shellOf, type SceneId } from '../data/themes'
import { audio, type MusicStyle } from '../lib/audio'

export type { MusicStyle }
export interface Fx { decor: boolean; particles: boolean; critters: boolean; trail: boolean; cardfx: boolean; bars: boolean }
export type FxKey = keyof Fx
export type Scares = 'off' | 'mild' | 'strong' | 'extreme'
const FX_ON: Fx = { decor: true, particles: true, critters: true, trail: true, cardfx: true, bars: true }

export interface Prefs {
  mode: 'dark' | 'light'
  halloween: boolean
  accent: string
  presetId: string | null
  halloweenPromptDismissed: boolean
  christmas: boolean
  christmasPromptDismissed: boolean
  scene: SceneId
  sfx: boolean
  music: boolean
  /** master volume */
  volume: number
  /** mixer: music-only and effects-only volumes (multiplied with the master volume) */
  musicVolume: number
  sfxVolume: number
  /** very quiet tick on buttons when the pointer moves over them (off by default) */
  hover: boolean
  /** pause the music while the tab is hidden and resume when it comes back */
  pauseHidden: boolean
  musicStyle: MusicStyle
  /** "Mute all": effects and music are off; mutedWas remembers what to bring back */
  muted: boolean
  mutedWas: { sfx: boolean; music: boolean } | null
  focus: boolean
  fx: Fx
  scares: Scares
  /** April Fools jokes: null = automatic (on only on 1 April), true / false = the player's choice */
  aprilFools: boolean | null
  /** font choice id (data/fonts.ts), text size multiplier and italic switch */
  font: string
  fontScale: number
  fontItalic: boolean
}

const DEFAULTS: Prefs = {
  mode: 'dark',
  halloween: false,
  accent: DEFAULT_ACCENT,
  presetId: 'mythiq',
  halloweenPromptDismissed: false,
  christmas: false,
  christmasPromptDismissed: false,
  scene: 'default',
  sfx: true,
  music: false,
  volume: 0.5,
  musicVolume: 0.8,
  sfxVolume: 0.8,
  hover: false,
  pauseHidden: true,
  musicStyle: 'normal',
  muted: false,
  mutedWas: null,
  focus: false,
  fx: FX_ON,
  scares: 'off',
  aprilFools: null,
  font: 'default',
  fontScale: 1,
  fontItalic: false,
}

interface PrefsApi {
  prefs: Prefs
  setMode: (m: Prefs['mode']) => void
  setHalloween: (on: boolean) => void
  setAccent: (hex: string) => boolean
  setPreset: (id: string) => void
  dismissHalloweenPrompt: () => void
  setChristmas: (on: boolean) => void
  setScene: (id: SceneId) => void
  dismissChristmasPrompt: () => void
  setSfx: (on: boolean) => void
  setMusic: (on: boolean) => void
  setVolume: (v: number) => void
  setMusicVolume: (v: number) => void
  setSfxVolume: (v: number) => void
  setHover: (on: boolean) => void
  setPauseHidden: (on: boolean) => void
  setMusicStyle: (s: MusicStyle) => void
  setMuted: (on: boolean) => void
  setFocus: (on: boolean) => void
  setFx: (k: FxKey, on: boolean) => void
  setScares: (v: Scares) => void
  setAprilFools: (on: boolean) => void
  setFont: (id: string) => void
  setFontScale: (n: number) => void
  setFontItalic: (on: boolean) => void
  resetTheme: () => void
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0)
const Ctx = createContext<PrefsApi | null>(null)
const KEY = 'mythiq:prefs'

function applyTheme(p: Prefs) {
  const root = document.documentElement
  const xmas = p.christmas && !p.halloween
  const key = activeTheme(p)
  const scene = key !== 'default' && key !== 'halloween' && key !== 'christmas' ? key : null
  const accent = p.halloween ? HALLOWEEN_ACCENT : xmas ? CHRISTMAS_ACCENT : scene ? SCENE_BY_ID[scene].accent : p.accent
  const dark = p.halloween || xmas || !!scene || p.mode === 'dark'
  if (scene) root.dataset.scene = scene
  else delete root.dataset.scene
  root.dataset.layout = shellOf(key)
  root.dataset.cardfx = p.fx.cardfx && !p.focus ? 'on' : 'off'
  if (p.focus) root.dataset.focus = 'on'
  else delete root.dataset.focus
  if (p.focus) root.dataset.focus = 'on'
  else delete root.dataset.focus
  // fonts and text size
  const fc = FONT_BY_ID[p.font] ?? FONT_BY_ID.default
  if (fc.id === 'default') {
    root.style.removeProperty('--font-sans'); root.style.removeProperty('--font-display'); root.style.removeProperty('--font-serif')
  } else {
    loadFont(fc)
    root.style.setProperty('--font-sans', fc.sans); root.style.setProperty('--font-display', fc.display); root.style.setProperty('--font-serif', fc.serif)
  }
  const sc = Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, Number(p.fontScale) || 1))
  root.style.fontSize = sc === 1 ? '' : `${Math.round(sc * 100)}%`
  if (p.fontItalic) root.dataset.fontstyle = 'italic'
  else delete root.dataset.fontstyle
  root.dataset.mode = dark ? 'dark' : 'light'
  if (p.halloween) root.dataset.halloween = 'true'
  else delete root.dataset.halloween
  if (xmas) root.dataset.christmas = 'true'
  else delete root.dataset.christmas
  // In light mode the accent is deepened slightly so text and borders keep contrast.
  const a = dark ? accent : mix(accent, '#000000', 0.18)
  root.style.setProperty('--accent', a)
  root.style.setProperty('--accent2', mix(a, dark ? '#ffffff' : '#000000', dark ? 0.32 : 0.2))
  root.style.setProperty('--on-accent', onColor(a))
  const meta = document.querySelector('meta[name="theme-color"]')
  meta?.setAttribute('content', p.halloween ? '#07040C' : xmas ? '#0A1410' : scene ? '#05060F' : dark ? '#0B0A12' : '#F6F3FF')
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(() => load<Prefs>(KEY, DEFAULTS))

  useEffect(() => {
    applyTheme(prefs)
    save(KEY, prefs)
    // Focus mode silences everything: no music, no effects (and so no hover ticks either)
    const quiet = prefs.focus
    audio.configure({
      sfx: prefs.sfx && !quiet,
      music: prefs.music && !quiet,
      hover: prefs.hover && prefs.sfx && !quiet,
      volume: prefs.volume,
      musicVolume: prefs.musicVolume,
      sfxVolume: prefs.sfxVolume,
      pauseHidden: prefs.pauseHidden,
      style: prefs.musicStyle,
      theme: activeTheme(prefs),
    })
  }, [prefs])
  // nothing may keep playing after the app unmounts
  useEffect(() => () => audio.shutdown(), [])

  const setMode = useCallback((mode: Prefs['mode']) => setPrefs((p) => ({ ...p, mode })), [])
  const setHalloween = useCallback((halloween: boolean) => setPrefs((p) => ({ ...p, halloween, christmas: halloween ? false : p.christmas })), [])
  const setScene = useCallback((scene: SceneId) => setPrefs((p) => ({ ...p, scene, halloween: false, christmas: false })), [])
  const setChristmas = useCallback((christmas: boolean) => setPrefs((p) => ({ ...p, christmas, halloween: christmas ? false : p.halloween })), [])
  const dismissChristmasPrompt = useCallback(() => setPrefs((p) => ({ ...p, christmasPromptDismissed: true })), [])
  const setFx = useCallback((k: FxKey, on: boolean) => setPrefs((p) => ({ ...p, fx: { ...p.fx, [k]: on } })), [])
  const setScares = useCallback((scares: Scares) => setPrefs((p) => ({ ...p, scares })), [])
  const setFont = useCallback((font: string) => setPrefs((p) => ({ ...p, font })), [])
  const setFontScale = useCallback((fontScale: number) => setPrefs((p) => ({ ...p, fontScale })), [])
  const setFontItalic = useCallback((fontItalic: boolean) => setPrefs((p) => ({ ...p, fontItalic })), [])
  const setAprilFools = useCallback((aprilFools: boolean) => setPrefs((p) => ({ ...p, aprilFools })), [])
  const setFocus = useCallback((focus: boolean) => setPrefs((p) => ({ ...p, focus })), [])
  // turning a sound back on by hand also ends "Mute all"
  const setSfx = useCallback((sfx: boolean) => setPrefs((p) => ({ ...p, sfx, ...(sfx && p.muted ? { muted: false, mutedWas: null } : {}) })), [])
  const setMusic = useCallback((music: boolean) => setPrefs((p) => ({ ...p, music, ...(music && p.muted ? { muted: false, mutedWas: null } : {}) })), [])
  const setVolume = useCallback((volume: number) => setPrefs((p) => ({ ...p, volume: clamp01(volume) })), [])
  const setMusicVolume = useCallback((v: number) => setPrefs((p) => ({ ...p, musicVolume: clamp01(v) })), [])
  const setSfxVolume = useCallback((v: number) => setPrefs((p) => ({ ...p, sfxVolume: clamp01(v) })), [])
  const setHover = useCallback((hover: boolean) => setPrefs((p) => ({ ...p, hover })), [])
  const setPauseHidden = useCallback((pauseHidden: boolean) => setPrefs((p) => ({ ...p, pauseHidden })), [])
  const setMusicStyle = useCallback((musicStyle: MusicStyle) => setPrefs((p) => ({ ...p, musicStyle })), [])
  const setMuted = useCallback((on: boolean) => setPrefs((p) => {
    if (on) return p.muted ? p : { ...p, muted: true, mutedWas: { sfx: p.sfx, music: p.music }, sfx: false, music: false }
    if (!p.muted) return p
    return { ...p, muted: false, sfx: p.mutedWas?.sfx ?? true, music: p.mutedWas?.music ?? p.music, mutedWas: null }
  }), [])
  const setAccent = useCallback((hex: string) => {
    const n = normalizeHex(hex)
    if (!n) return false
    const preset = PRESETS.find((x) => x.accent.toLowerCase() === n)
    setPrefs((p) => ({ ...p, accent: n, presetId: preset?.id ?? null }))
    return true
  }, [])
  const setPreset = useCallback((id: string) => {
    const preset = PRESETS.find((x) => x.id === id)
    if (preset) setPrefs((p) => ({ ...p, accent: preset.accent, presetId: id }))
  }, [])
  const dismissHalloweenPrompt = useCallback(() => setPrefs((p) => ({ ...p, halloweenPromptDismissed: true })), [])
  const resetTheme = useCallback(() => setPrefs((p) => ({ ...DEFAULTS, halloweenPromptDismissed: true, christmasPromptDismissed: p.christmasPromptDismissed, sfx: p.sfx, music: p.music, volume: p.volume, musicVolume: p.musicVolume, sfxVolume: p.sfxVolume, hover: p.hover, pauseHidden: p.pauseHidden, musicStyle: p.musicStyle, muted: p.muted, mutedWas: p.mutedWas, focus: p.focus, fx: p.fx, scares: p.scares, aprilFools: p.aprilFools, scene: 'default' })), [])

  const api = useMemo(
    () => ({ prefs, setMode, setHalloween, setAccent, setPreset, dismissHalloweenPrompt, setChristmas, setScene, dismissChristmasPrompt, setSfx, setMusic, setVolume, setMusicVolume, setSfxVolume, setHover, setPauseHidden, setMusicStyle, setMuted, setFocus, setFx, setScares, setAprilFools, setFont, setFontScale, setFontItalic, resetTheme }),
    [prefs, setMode, setHalloween, setAccent, setPreset, dismissHalloweenPrompt, setChristmas, setScene, dismissChristmasPrompt, setSfx, setMusic, setVolume, setMusicVolume, setSfxVolume, setHover, setPauseHidden, setMusicStyle, setMuted, setFocus, setFx, setScares, setAprilFools, setFont, setFontScale, setFontItalic, resetTheme],
  )
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function usePrefs() {
  const c = useContext(Ctx)
  if (!c) throw new Error('usePrefs outside provider')
  return c
}
