export type CategoryId =
  | 'space' | 'science' | 'animals' | 'psychology' | 'history' | 'ancient'
  | 'geography' | 'technology' | 'ocean' | 'mysteries' | 'weird' | 'spooky'

export type Difficulty = 'easy' | 'medium' | 'hard'

/** How solid is the claim? Keeps established science apart from theory, uncertainty and myth. */
export type Status = 'established' | 'theory' | 'uncertain' | 'myth'

export interface Fact {
  id: string
  cat: CategoryId
  title: string
  hook: string
  body: string
  source: string
  status: Status
  tags?: ('haunted-history' | 'creepy-science')[]
}

export interface RealFakeItem {
  id: string
  cat: CategoryId
  diff: Difficulty
  statement: string
  real: boolean
  explanation: string
  extra: string
  source: string
}

export interface TriviaItem {
  id: string
  cat: CategoryId
  diff: Difficulty
  q: string
  /** options[0] is always the correct answer in the data; order is shuffled at runtime. */
  options: [string, string, string, string]
  explanation: string
}

export type MysteryKind =
  | 'Animal' | 'Historical event' | 'Scientific discovery'
  | 'Famous place' | 'Object' | 'Natural phenomenon'

export interface MysteryItem {
  id: string
  kind: MysteryKind
  answer: string
  aliases: string[]
  clues: string[]
  reveal: string
  source: string
}

export interface Category {
  id: CategoryId
  name: string
  blurb: string
  hue: [string, string]
}

/** Pro-only "Deep dive" block shown under a fact. */
export interface DeepDive {
  /** 2–3 sentences of background and how we know this. */
  context: string
  /** 1–2 sentences: the part most people have never heard. */
  surprising: string
  /** exactly 3 short bullet points (key numbers, dates, names). */
  keyPoints: string[]
  /** ids of OTHER facts that already exist in data/facts/*.ts (optional; ids must exist). */
  related?: string[]
}
