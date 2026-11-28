export interface ThemePreset {
  id: string
  name: string
  accent: string
}

export const PRESETS: ThemePreset[] = [
  { id: 'mythiq', name: 'Mythiq Purple', accent: '#9461FF' },
  { id: 'violet', name: 'Violet', accent: '#B58AFF' },
  { id: 'cyan', name: 'Signal Cyan', accent: '#55DDF5' },
  { id: 'ember', name: 'Ember', accent: '#FF914D' },
  { id: 'rose', name: 'Rose Quartz', accent: '#FF6FB5' },
  { id: 'toxic', name: 'Toxic Green', accent: '#3DDC97' },
  { id: 'gold', name: 'Gilded', accent: '#E2B65C' },
]

export const DEFAULT_ACCENT = '#9461FF'
export const HALLOWEEN_ACCENT = '#9B4DFF'
export const CHRISTMAS_ACCENT = '#E8384F'

/* ---------- scenes: full visual + layout + music themes ---------- */

export type SceneId = 'default' | 'space' | 'ocean' | 'arcade' | 'forest'
export type Shell = 'top' | 'side' | 'dock' | 'hud' | 'center' | 'crypt' | 'garland'

export interface Scene {
  id: SceneId
  name: string
  blurb: string
  accent: string
  shell: Shell
  layoutNote: string
}

export const SCENES: Scene[] = [
  { id: 'default', name: 'Classic', blurb: 'The original MYTHIQ look.', accent: DEFAULT_ACCENT, shell: 'top', layoutNote: 'Top bar' },
  { id: 'space', name: 'Cosmos', blurb: 'Deep space, drifting stars and a mission-control sidebar.', accent: '#7C8CFF', shell: 'side', layoutNote: 'Side panel' },
  { id: 'ocean', name: 'Deep Sea', blurb: 'Bubbles, caustic light and a floating dock.', accent: '#27C5E8', shell: 'dock', layoutNote: 'Bottom dock' },
  { id: 'arcade', name: 'Arcade', blurb: 'Neon grid, pixel frames and a game-HUD header.', accent: '#FF2E93', shell: 'hud', layoutNote: 'HUD tabs' },
  { id: 'forest', name: 'Forest', blurb: 'Fireflies, leaf-shaped cards and a centered canopy layout.', accent: '#58C47A', shell: 'center', layoutNote: 'Centered' },
]

export const SCENE_BY_ID = Object.fromEntries(SCENES.map((s) => [s.id, s])) as Record<SceneId, Scene>

export type ThemeKey = SceneId | 'halloween' | 'christmas'

/** Which theme is actually showing: Halloween beats Christmas beats the chosen scene. */
export function activeTheme(p: { halloween: boolean; christmas: boolean; scene: SceneId }): ThemeKey {
  return p.halloween ? 'halloween' : p.christmas ? 'christmas' : p.scene
}

export const shellOf = (k: ThemeKey): Shell => (k === 'halloween' ? 'crypt' : k === 'christmas' ? 'garland' : SCENE_BY_ID[k].shell)
