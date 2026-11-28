import { Archive, BarChart3, BookOpen, Brain, Clover, Crown, Gauge, IdCard, Layers, Library, PenLine, Palette, ShieldOff, Snowflake, Sparkles, SwatchBook, type LucideIcon } from 'lucide-react'
import type { PerkId } from '../data/pro'

export const PERK_ICONS: Record<PerkId, LucideIcon> = {
  themes: Palette,
  palettes: SwatchBook,
  avatars: IdCard,
  title: Crown,
  deep: BookOpen,
  vault: Library,
  trivia: Gauge,
  surge: Clover,
  cap: Sparkles,
  facts: PenLine,
  daily: Archive,
  freeze: Snowflake,
  study: Brain,
  stats: BarChart3,
  unlimited: Layers,
  ads: ShieldOff,
}
