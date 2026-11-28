import type { Progress } from '../state/progress'
import { FACT_BY_ID } from './facts'
import { dailyStreak } from '../lib/daily'

export interface Achievement {
  id: string
  name: string
  desc: string
  icon: 'sparkles' | 'compass' | 'heart' | 'folder' | 'check' | 'flame' | 'target' | 'search' | 'sun' | 'ghost' | 'layers' | 'zap'
  test: (p: Progress) => boolean
  /** Secret achievements show as "???" until unlocked. */
  hidden?: boolean
}

const categoriesSeen = (p: Progress) => new Set(p.discovered.map((id) => FACT_BY_ID[id]?.cat).filter(Boolean)).size

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-spark', name: 'First Spark', desc: 'Discover your first fact.', icon: 'sparkles', test: (p) => p.discovered.length >= 1 },
  { id: 'curious-ten', name: 'Curious Mind', desc: 'Discover 10 facts.', icon: 'compass', test: (p) => p.discovered.length >= 10 },
  { id: 'explorer-fifty', name: 'Deep Diver', desc: 'Discover 50 facts.', icon: 'layers', test: (p) => p.discovered.length >= 50 },
  { id: 'polymath', name: 'Polymath', desc: 'Discover facts from all 12 categories.', icon: 'target', test: (p) => categoriesSeen(p) >= 12 },
  { id: 'collector', name: 'Collector', desc: 'Save 5 favorite facts.', icon: 'heart', test: (p) => p.favorites.length >= 5 },
  { id: 'curator', name: 'Curator', desc: 'Create your first collection.', icon: 'folder', test: (p) => p.collections.length >= 1 },
  { id: 'sharp-eye', name: 'Sharp Eye', desc: 'Get 10 Real or Fake answers right.', icon: 'check', test: (p) => p.stats.rfCorrect >= 10 },
  { id: 'hot-streak', name: 'Hot Streak', desc: 'Reach a streak of 5 in Real or Fake.', icon: 'flame', test: (p) => p.stats.rfBestStreak >= 5 },
  { id: 'perfect-round', name: 'Flawless', desc: 'Score 100% in a trivia round of 5 or more.', icon: 'zap', test: (p) => p.history.some((h) => h.kind !== 'realfake' && h.total >= 5 && h.score === h.total) },
  { id: 'detective', name: 'Detective', desc: 'Solve your first Mystery Lab case.', icon: 'search', test: (p) => p.stats.mysterySolved.length >= 1 },
  { id: 'master-detective', name: 'Master Detective', desc: 'Solve 6 mysteries.', icon: 'search', test: (p) => p.stats.mysterySolved.length >= 6 },
  { id: 'daily-first', name: 'Daily Ritual', desc: 'Complete a Daily Challenge.', icon: 'sun', test: (p) => Object.values(p.daily).some((d) => d.done) },
  { id: 'daily-streak', name: 'Three-Day Streak', desc: 'Complete the Daily Challenge three days in a row.', icon: 'flame', test: (p) => dailyStreak(p.daily) >= 3 },
  { id: 'first-save', name: 'Bookmarked', desc: 'Save your first fact.', icon: 'heart', test: (p) => p.favorites.length >= 1 },
  { id: 'bookworm', name: 'Bookworm', desc: 'Save 10 facts.', icon: 'heart', test: (p) => p.favorites.length >= 10 },
  { id: 'centurion', name: 'Centurion', desc: 'Discover 100 facts.', icon: 'layers', test: (p) => p.discovered.length >= 100 },
  { id: 'quiz-rookie', name: 'Quiz Rookie', desc: 'Finish your first quiz round.', icon: 'zap', test: (p) => p.history.length >= 1 },
  { id: 'rising-star', name: 'Rising Star', desc: 'Reach level 5.', icon: 'sparkles', test: (p) => p.xp >= 960 },
  { id: 'night-owl', name: 'Night Owl', desc: 'Try Halloween mode.', icon: 'ghost', test: (p) => p.stats.halloweenUsed },
  // Secret achievements: the easter eggs (src/components/EasterEggs.tsx).
  { id: 'secret-konami', name: 'Cheat Code', desc: 'Entered the legendary code.', icon: 'zap', hidden: true, test: (p) => p.stats.secrets.includes('konami') },
  { id: 'secret-logo', name: 'Logo Whisperer', desc: 'Poked the logo until it talked.', icon: 'sparkles', hidden: true, test: (p) => p.stats.secrets.includes('logo') },
  { id: 'secret-search', name: 'Magic Words', desc: 'Searched for something that is not a fact.', icon: 'search', hidden: true, test: (p) => p.stats.secrets.includes('search') },
  { id: 'secret-page', name: 'Off the Map', desc: 'Found the page that is not on any menu.', icon: 'compass', hidden: true, test: (p) => p.stats.secrets.includes('page') },
  { id: 'secret-hunter', name: 'Egg Hunter', desc: 'Found every MYTHIQ easter egg.', icon: 'target', hidden: true, test: (p) => ['konami', 'logo', 'search', 'page'].every((id) => p.stats.secrets.includes(id)) },
]
