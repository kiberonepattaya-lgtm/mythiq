import type { Category, CategoryId } from './types'

export const CATEGORIES: Category[] = [
  { id: 'space', name: 'Space & Astronomy', blurb: 'Cosmic oddities from our backyard to the edge of the observable universe.', hue: ['#6B3DFF', '#55DDF5'] },
  { id: 'science', name: 'Science', blurb: 'The strange rules that quietly run everything.', hue: ['#55DDF5', '#3A7BFF'] },
  { id: 'animals', name: 'Animals', blurb: 'Evolution got creative. Very creative.', hue: ['#FF914D', '#FFC857'] },
  { id: 'psychology', name: 'Human Psychology', blurb: 'The unexpected ways your own mind works.', hue: ['#B58AFF', '#FF6FB5'] },
  { id: 'history', name: 'History', blurb: 'True stories that sound made up.', hue: ['#FF914D', '#C2410C'] },
  { id: 'ancient', name: 'Ancient Civilizations', blurb: 'Lost knowledge and clever ancestors.', hue: ['#E2B65C', '#9A5B1E'] },
  { id: 'geography', name: 'Geography', blurb: 'Planet Earth, but weirder.', hue: ['#3DDC97', '#1E8E6E'] },
  { id: 'technology', name: 'Technology', blurb: 'The hidden stories behind the machines.', hue: ['#55DDF5', '#9461FF'] },
  { id: 'ocean', name: 'Ocean & Deep Sea', blurb: 'The deep is still mostly unmapped.', hue: ['#1E6BFF', '#0B2A5B'] },
  { id: 'mysteries', name: 'Mysteries', blurb: 'Unsolved, half-solved and surprisingly solved.', hue: ['#9461FF', '#2B1B5E'] },
  { id: 'weird', name: 'Weird & Unbelievable', blurb: 'Verified, documented — and still hard to believe.', hue: ['#FF6FB5', '#FF914D'] },
  { id: 'spooky', name: 'Spooky Discoveries', blurb: 'Eerie history and creepy science, with the receipts.', hue: ['#FF914D', '#4B1D7A'] },
]

export const CAT_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<CategoryId, Category>
