// Research Lab: pure logic + persistence. No React, no network, no AI.
// Everything here works on notes the user typed themselves.
import { load, save } from './storage'

// ---------------------------------------------------------------- types

export type Status = 'observed' | 'assumed' | 'unknown'
export const STATUSES: Status[] = ['observed', 'assumed', 'unknown']
export const STATUS_LABEL: Record<Status, string> = { observed: 'Observed', assumed: 'Assumed (verify)', unknown: 'Unknown' }

export interface Answer { text: string; status: Status }

export interface Ref {
  id: string
  url: string
  title: string
  /** YYYY-MM-DD, the day the user looked at the site. User editable. */
  accessDate: string
  tags: string[]
  notes: string
  answers: Record<string, Answer>
}

export interface Choice { refId: string; questionId: string; include: boolean; reason?: string }

export interface PlanItem {
  refId: string
  refTitle: string
  refUrl: string
  questionId: string
  group: string
  label: string
  text: string
  status: Status
  reason?: string
}
export interface Conflict { questionId: string; group: string; label: string; options: PlanItem[] }
export interface Phase { name: string; goal: string; tasks: string[] }
export type Risk = PlanItem & { action: string }
export interface Attribution { sources: { refId: string; title: string; url: string; accessDate: string }[]; note: string }

export interface SynthesisPlan {
  vision: string
  selectedFeatures: PlanItem[]
  rejectedFeatures: PlanItem[]
  conflicts: Conflict[]
  designDirection: PlanItem[]
  architectureNotes: PlanItem[]
  userJourneys: PlanItem[]
  phases: Phase[]
  risks: Risk[]
  acceptanceCriteria: string[]
  attribution: Attribution
}
export type SectionKey = keyof SynthesisPlan

export interface Synthesis {
  id: string
  createdAt: string
  outcome: string
  picks: Choice[]
  plan: SynthesisPlan
  /** Sections that were re-run later with the then-current picks. */
  regenerated?: { section: SectionKey; at: string }[]
}

export interface Project {
  id: string
  title: string
  objective: string
  createdAt: string
  updatedAt: string
  refs: Ref[]
  syntheses: Synthesis[]
  /** Working copy of the Synthesis tab (outcome and include / reject choices). */
  draft?: { outcome: string; picks: Choice[] }
}

export interface LabData { projects: Project[] }

// ---------------------------------------------------------------- ids, dates

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

export function todayISO(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

const nowISO = () => new Date().toISOString()

// ---------------------------------------------------------------- URL validation

export type UrlResult = { ok: true; url: string; host: string } | { ok: false; error: string }

const BAD_SCHEME = /^(javascript|data|file|vbscript|blob|about|mailto|tel|ftp|ws|wss|chrome|view-source):/i

function isPrivateHost(h: string): boolean {
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan') || h.endsWith('.home.arpa')) return true
  if (h.startsWith('[') || h.includes(':')) return true // IPv6 literals (loopback, link-local ...)
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (m) return true // raw IP addresses are not website references
  return false
}

/** Accepts a web address typed by a person. Only http and https, public-looking host names. */
export function validateUrl(input: string): UrlResult {
  const raw = (input ?? '').trim()
  if (!raw) return { ok: false, error: 'Type a web address first, for example example.com.' }
  if (/\s/.test(raw)) return { ok: false, error: 'A web address cannot contain spaces.' }
  if (BAD_SCHEME.test(raw)) return { ok: false, error: 'Only http and https addresses are allowed. Addresses such as javascript:, data: or file: are not accepted.' }
  let candidate = raw
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(raw)
  if (scheme) {
    if (!/^https?$/i.test(scheme[1])) return { ok: false, error: `Only http and https addresses are allowed, not ${scheme[1].toLowerCase()}://.` }
  } else {
    candidate = `https://${raw.replace(/^\/+/, '')}`
  }
  let u: URL
  try {
    u = new URL(candidate)
  } catch {
    return { ok: false, error: 'That does not look like a valid web address.' }
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, error: 'Only http and https addresses are allowed.' }
  if (u.username || u.password) return { ok: false, error: 'Remove the user name and password from the address. Never store logins in a reference.' }
  const host = u.hostname.toLowerCase()
  if (isPrivateHost(host)) return { ok: false, error: 'Private, local or IP addresses cannot be used as references. Use a public website address such as example.com.' }
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z0-9-]{2,}$/.test(host) || !/\.([a-z]{2,}|xn--[a-z0-9-]+)$/.test(host)) {
    return { ok: false, error: 'That does not look like a public website address. It needs a name and an ending such as .com or .org.' }
  }
  return { ok: true, url: u.href, host }
}

// ---------------------------------------------------------------- checklist

export const GROUPS = [
  'Purpose & audience',
  'Navigation & structure',
  'Layout',
  'Typography',
  'Colour',
  'Motion & feel',
  'Mobile',
  'Accessibility',
  'Features & flows',
  'Performance (as the user noticed it)',
  'Content',
] as const
export type Group = (typeof GROUPS)[number]

export interface Question { id: string; group: Group; label: string; hint: string }

const q = (id: string, group: Group, label: string, hint: string): Question => ({ id, group, label, hint })

export const QUESTIONS: Question[] = [
  q('purpose', 'Purpose & audience', 'What is this site for?', 'Say it in one sentence, as a visitor would explain it.'),
  q('audience', 'Purpose & audience', 'Who seems to be the target audience?', 'Age, interests, experience. Note what made you think so.'),
  q('nav-main', 'Navigation & structure', 'How is the main navigation organised?', 'Top bar, sidebar, menu button? How many items, what are they called?'),
  q('nav-find', 'Navigation & structure', 'How easy was it to find a key page or answer?', 'What did you look for, how many clicks did it take?'),
  q('layout-home', 'Layout', 'How is the home page laid out?', 'Sections from top to bottom, columns, cards, hero area.'),
  q('layout-space', 'Layout', 'How dense or spacious does it feel?', 'Whitespace, size of blocks, how much is on screen at once.'),
  q('layout-cta', 'Layout', 'Where do the main calls to action appear?', 'Buttons or links that ask you to do something. Where and how prominent?'),
  q('type-fonts', 'Typography', 'Which kinds of fonts are used?', 'Serif, sans-serif, rounded, handwritten? One family or several?'),
  q('type-hierarchy', 'Typography', 'How does the text show what matters most?', 'Headline sizes, weights, line length, spacing between lines.'),
  q('colour-palette', 'Colour', 'What is the colour palette?', 'Main colours, background light or dark, accent colour.'),
  q('colour-use', 'Colour', 'How is colour used to guide attention?', 'Which things use the accent colour? Any colour that carries meaning?'),
  q('motion-anim', 'Motion & feel', 'What moves, and how?', 'Page transitions, hover effects, scrolling effects. Fast or slow? Can it be switched off?'),
  q('motion-tone', 'Motion & feel', 'What is the overall personality?', 'Playful, serious, calm, bold? Which details create that feeling?'),
  q('mobile-layout', 'Mobile', 'What changes on a phone-sized screen?', 'Resize the window or use a phone. What moves, hides or stacks?'),
  q('mobile-touch', 'Mobile', 'Is it comfortable to use by touch?', 'Size of buttons, space between them, anything hard to tap.'),
  q('a11y-keyboard', 'Accessibility', 'What happens when you use only the keyboard?', 'Press Tab. Can you see where you are? Can you reach everything?'),
  q('a11y-read', 'Accessibility', 'How readable is it?', 'Contrast, text size, image descriptions, captions on video.'),
  q('feat-core', 'Features & flows', 'What is the main thing a visitor can do?', 'Buy, read, play, search, book, learn. Describe the steps.'),
  q('feat-account', 'Features & flows', 'How do sign-up, log-in or contact work?', 'Number of steps, what is asked for, what feedback you get.'),
  q('feat-unique', 'Features & flows', 'Which feature stood out as useful or unusual?', 'Something you have not seen elsewhere, and why it works or not.'),
  q('perf-load', 'Performance (as the user noticed it)', 'How fast did it feel to load?', 'Only what you noticed yourself: waiting, jumping layout, slow images.'),
  q('perf-feedback', 'Performance (as the user noticed it)', 'What feedback appears while things load or save?', 'Spinners, skeleton screens, messages, or nothing at all.'),
  q('content-voice', 'Content', 'How does the writing sound?', 'Friendly, formal, funny? Short or long sentences? Any jargon?'),
  q('content-media', 'Content', 'What kind of images, video or illustration is used?', 'Photos, icons, drawings, 3D? Is the style consistent?'),
]

const QUESTION_BY_ID = new Map(QUESTIONS.map((x) => [x.id, x]))
export const questionById = (id: string) => QUESTION_BY_ID.get(id)

const clean = (s: string | undefined) => (s ?? '').trim()
/** An answer counts when it has text, or when the user explicitly marked it unknown. */
export const hasAnswer = (a: Answer | undefined): a is Answer => !!a && (clean(a.text) !== '' || a.status === 'unknown')

export interface Completion { answered: number; total: number; observed: number; assumed: number; unknown: number }

/** Plain counts only. There is deliberately no score or percentage. */
export function completion(ref: Pick<Ref, 'answers'>): Completion {
  const out: Completion = { answered: 0, total: QUESTIONS.length, observed: 0, assumed: 0, unknown: 0 }
  for (const question of QUESTIONS) {
    const a = ref.answers?.[question.id]
    if (!hasAnswer(a)) continue
    out.answered++
    out[a.status]++
  }
  return out
}

// ---------------------------------------------------------------- compare

export type CompareFlag = 'shared' | 'differs' | 'gap'
export interface CompareCell { refId: string; text: string; status: Status | null }
export interface CompareRow { question: Question; cells: CompareCell[]; flags: CompareFlag[] }

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

export function compareRefs(refs: Ref[], questionIds?: string[]): CompareRow[] {
  const list = questionIds ? questionIds.map((id) => QUESTION_BY_ID.get(id)).filter((x): x is Question => !!x) : QUESTIONS
  return list.map((question) => {
    const cells: CompareCell[] = refs.map((r) => {
      const a = r.answers?.[question.id]
      return hasAnswer(a) ? { refId: r.id, text: clean(a.text), status: a.status } : { refId: r.id, text: '', status: null }
    })
    const flags: CompareFlag[] = []
    if (cells.some((c) => c.status === null || c.status === 'unknown' || c.text === '')) flags.push('gap')
    const comparable = cells.filter((c) => c.status !== 'unknown' && c.text !== '').map((c) => norm(c.text))
    if (comparable.length >= 2) flags.push(new Set(comparable).size === 1 ? 'shared' : 'differs')
    return { question, cells, flags }
  })
}

export function compareCounts(rows: CompareRow[]) {
  return {
    shared: rows.filter((r) => r.flags.includes('shared')).length,
    differs: rows.filter((r) => r.flags.includes('differs')).length,
    gap: rows.filter((r) => r.flags.includes('gap')).length,
    total: rows.length,
  }
}

// ---------------------------------------------------------------- synthesis

const DESIGN_GROUPS: string[] = ['Layout', 'Typography', 'Colour', 'Motion & feel']
const JOURNEY_GROUPS: string[] = ['Navigation & structure', 'Features & flows']
const ARCH_GROUPS: string[] = ['Navigation & structure', 'Mobile', 'Accessibility', 'Performance (as the user noticed it)']
const FOUNDATION_GROUPS: string[] = ['Purpose & audience', 'Navigation & structure', 'Content']
const CORE_GROUPS: string[] = ['Features & flows']
const QUALITY_GROUPS: string[] = ['Mobile', 'Accessibility', 'Performance (as the user noticed it)']

export const ATTRIBUTION_NOTE = 'Ideas from other websites are inspiration, not permission to copy. Do not reuse their text, images, code, logos or brand names without permission. Build your own original version.'

export const SECTION_LABEL: Record<SectionKey, string> = {
  vision: 'Vision',
  selectedFeatures: 'Selected features',
  rejectedFeatures: 'Rejected features',
  conflicts: 'Conflicts to resolve',
  designDirection: 'Design direction',
  architectureNotes: 'Architecture notes',
  userJourneys: 'User journeys',
  phases: 'Phases',
  risks: 'Risks to verify',
  acceptanceCriteria: 'Acceptance criteria',
  attribution: 'Attribution',
}
export const SECTION_ORDER: SectionKey[] = ['vision', 'selectedFeatures', 'rejectedFeatures', 'conflicts', 'designDirection', 'architectureNotes', 'userJourneys', 'phases', 'risks', 'acceptanceCriteria', 'attribution']

function buildItems(refs: Ref[], picks: Choice[]): { selected: PlanItem[]; rejected: PlanItem[] } {
  const byKey = new Map<string, Choice>()
  for (const p of picks) byKey.set(`${p.refId}|${p.questionId}`, p) // last pick wins
  const selected: PlanItem[] = []
  const rejected: PlanItem[] = []
  for (const question of QUESTIONS) {
    for (const r of refs) {
      const p = byKey.get(`${r.id}|${question.id}`)
      const a = r.answers?.[question.id]
      if (!p || !hasAnswer(a)) continue
      const item: PlanItem = {
        refId: r.id, refTitle: r.title, refUrl: r.url, questionId: question.id, group: question.group, label: question.label,
        text: clean(a.text), status: a.status, ...(clean(p.reason) ? { reason: clean(p.reason) } : {}),
      }
      ;(p.include ? selected : rejected).push(item)
    }
  }
  return { selected, rejected }
}

function findConflicts(selected: PlanItem[]): Conflict[] {
  const byQ = new Map<string, PlanItem[]>()
  for (const it of selected) byQ.set(it.questionId, [...(byQ.get(it.questionId) ?? []), it])
  const out: Conflict[] = []
  for (const question of QUESTIONS) {
    const items = (byQ.get(question.id) ?? []).filter((i) => i.text !== '')
    const refIds = new Set(items.map((i) => i.refId))
    if (refIds.size < 2) continue
    if (new Set(items.map((i) => norm(i.text))).size < 2) continue
    out.push({ questionId: question.id, group: question.group, label: question.label, options: items })
  }
  return out
}

const inGroups = (items: PlanItem[], groups: string[]) => items.filter((i) => groups.includes(i.group))
const itemText = (i: PlanItem) => (i.text || 'no details recorded')

function tasksFor(items: PlanItem[], conflicts: Conflict[]): string[] {
  const conflicted = new Set(conflicts.map((c) => c.questionId))
  const tasks: string[] = []
  const seen = new Set<string>()
  for (const i of items) {
    if (conflicted.has(i.questionId)) {
      if (seen.has(i.questionId)) continue
      seen.add(i.questionId)
      const c = conflicts.find((x) => x.questionId === i.questionId)
      tasks.push(`Decide first: ${i.label} (your sources disagree). Options: ${(c?.options ?? []).map((o) => `"${itemText(o)}" from ${o.refTitle}`).join(' or ')}.`)
    } else {
      tasks.push(`${i.label} ${itemText(i)} (idea from ${i.refTitle}; build it your own way).`)
    }
  }
  return tasks
}

function buildPhases(outcome: string, objective: string, selected: PlanItem[], conflicts: Conflict[], risks: Risk[]): Phase[] {
  const goalText = clean(outcome) || clean(objective) || 'your product'
  const found = tasksFor(inGroups(selected, FOUNDATION_GROUPS), conflicts)
  const core = tasksFor(inGroups(selected, CORE_GROUPS), conflicts)
  const look = tasksFor(inGroups(selected, DESIGN_GROUPS), conflicts)
  const qual = tasksFor(inGroups(selected, QUALITY_GROUPS), conflicts)
  if (conflicts.length) qual.push(`Resolve the ${conflicts.length} conflict${conflicts.length === 1 ? '' : 's'} listed in this plan before building the affected parts.`)
  if (risks.length) qual.push(`Verify the ${risks.length} assumed or unknown observation${risks.length === 1 ? '' : 's'} listed under Risks by checking the source again yourself.`)
  qual.push('Check the finished product on a 390px wide phone screen and on a laptop, with keyboard only and with a screen zoomed to 200%.')
  return [
    { name: 'Phase 1: Foundation', goal: `Settle who it is for and how it is organised, for: ${goalText}`, tasks: found.length ? found : ['Write down in your own words who this is for and what they should be able to do. No selected observation covers this yet.'] },
    { name: 'Phase 2: Core features', goal: 'Build the smallest version that does the main job.', tasks: core.length ? core : ['Choose the one main thing a visitor can do and build only that first. No selected observation covers features yet.'] },
    { name: 'Phase 3: Look and feel', goal: 'Give it its own design direction.', tasks: look.length ? look : ['Choose your own layout, fonts, colours and motion. No selected observation covers design yet.'] },
    { name: 'Phase 4: Quality and verification', goal: 'Make it work for everyone and check what was only assumed.', tasks: qual },
  ]
}

function buildSection(section: SectionKey, refs: Ref[], outcome: string, picks: Choice[], objective: string): SynthesisPlan[SectionKey] {
  const { selected, rejected } = buildItems(refs, picks)
  const conflicts = findConflicts(selected)
  const risks: Risk[] = selected
    .filter((i) => i.status !== 'observed')
    .map((i) => ({ ...i, action: i.status === 'assumed' ? `Assumed, not seen: check "${itemText(i)}" again on ${i.refTitle} before relying on it.` : `Unknown: find out the answer to "${i.label}" on ${i.refTitle} before relying on it.` }))
  switch (section) {
    case 'vision': {
      const o = clean(outcome)
      const obj = clean(objective)
      const sources = new Set(selected.map((i) => i.refId)).size
      return `${o ? `Outcome you want: ${o}` : 'No outcome has been written yet. Describe what you want to build in the Synthesis tab.'}${obj ? `\nProject objective: ${obj}` : ''}\nAssembled from ${selected.length} selected observation${selected.length === 1 ? '' : 's'} across ${sources} reference${sources === 1 ? '' : 's'}, with ${rejected.length} rejected. This is a plan for an original product, not a copy of any of them.`
    }
    case 'selectedFeatures': return selected
    case 'rejectedFeatures': return rejected
    case 'conflicts': return conflicts
    case 'designDirection': return inGroups(selected, DESIGN_GROUPS)
    case 'architectureNotes': return inGroups(selected, ARCH_GROUPS)
    case 'userJourneys': return inGroups(selected, JOURNEY_GROUPS)
    case 'phases': return buildPhases(outcome, objective, selected, conflicts, risks)
    case 'risks': return risks
    case 'acceptanceCriteria': {
      const c: string[] = selected.filter((i) => i.text).map((i) => `${i.label} The product handles this in its own original way, in line with "${itemText(i)}", and you have checked it by using it yourself.`)
      for (const x of conflicts) c.push(`The conflict about "${x.label}" is resolved in writing, with one chosen answer.`)
      for (const r of risks) c.push(`The ${r.status} point "${r.label}" from ${r.refTitle} has been checked again and its status changed to observed.`)
      c.push('Every page works on a 390px wide phone screen and with the keyboard only.')
      c.push('No text, image, code, logo or brand name is copied from the referenced sites.')
      c.push('The attribution list is kept with the project.')
      return c
    }
    case 'attribution': {
      const used = new Set([...selected, ...rejected].map((i) => i.refId))
      const list = refs.filter((r) => used.has(r.id))
      const chosen = list.length ? list : refs
      return { sources: chosen.map((r) => ({ refId: r.id, title: r.title, url: r.url, accessDate: r.accessDate })), note: ATTRIBUTION_NOTE }
    }
  }
}

/** Assembles a plan from the user's own notes and choices using fixed templates. No AI, no fetching. */
export function synthesise(refs: Ref[], outcome: string, picks: Choice[], objective = ''): SynthesisPlan {
  const plan = {} as Record<SectionKey, unknown>
  for (const key of SECTION_ORDER) plan[key] = buildSection(key, refs, outcome, picks, objective)
  return plan as unknown as SynthesisPlan
}

/** Re-runs one section with the given (changed) picks and leaves the others as they were. */
export function regenerateSection(plan: SynthesisPlan, section: SectionKey, refs: Ref[], outcome: string, picks: Choice[], objective = ''): SynthesisPlan {
  return { ...plan, [section]: buildSection(section, refs, outcome, picks, objective) }
}

// ---------------------------------------------------------------- CRUD (immutable)

export const checkTitle = (t: string): string | null => (clean(t) ? (clean(t).length > 120 ? 'Keep the title under 120 characters.' : null) : 'Give the project a title.')

export function createProject(title: string, objective = ''): Project {
  const t = nowISO()
  return { id: uid(), title: clean(title) || 'Untitled project', objective: clean(objective), createdAt: t, updatedAt: t, refs: [], syntheses: [] }
}

export const addProject = (d: LabData, p: Project): LabData => ({ projects: [p, ...d.projects] })
export const removeProject = (d: LabData, id: string): LabData => ({ projects: d.projects.filter((p) => p.id !== id) })
export const updateProject = (d: LabData, id: string, fn: (p: Project) => Project): LabData => ({
  projects: d.projects.map((p) => (p.id === id ? { ...fn(p), updatedAt: nowISO() } : p)),
})

export const renameProject = (p: Project, title: string, objective?: string): Project => ({ ...p, title: clean(title) || p.title, objective: objective === undefined ? p.objective : clean(objective) })

export const parseTags = (s: string): string[] => {
  const out: string[] = []
  for (const t of s.split(/[,\n]/).map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean)) if (!out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t.slice(0, 30))
  return out.slice(0, 12)
}

export type NewRef = { ok: true; ref: Ref } | { ok: false; error: string }

export function createRef(p: Project, input: { url: string; title?: string; accessDate?: string; tags?: string }): NewRef {
  const v = validateUrl(input.url)
  if (!v.ok) return v
  if (p.refs.some((r) => r.url === v.url)) return { ok: false, error: 'This address is already in the project.' }
  const date = clean(input.accessDate) || todayISO()
  if (!isValidDate(date)) return { ok: false, error: 'Use a real date for the access date.' }
  return { ok: true, ref: { id: uid(), url: v.url, title: clean(input.title) || v.host.replace(/^www\./, ''), accessDate: date, tags: parseTags(input.tags ?? ''), notes: '', answers: {} } }
}

export const addRef = (p: Project, ref: Ref): Project => ({ ...p, refs: [...p.refs, ref] })

export const removeRef = (p: Project, refId: string): Project => ({
  ...p,
  refs: p.refs.filter((r) => r.id !== refId),
  draft: p.draft ? { ...p.draft, picks: p.draft.picks.filter((k) => k.refId !== refId) } : p.draft,
})

export const updateRef = (p: Project, refId: string, patch: Partial<Omit<Ref, 'id' | 'answers'>>): Project => ({ ...p, refs: p.refs.map((r) => (r.id === refId ? { ...r, ...patch } : r)) })

/** Sets text and/or status. Typing into an empty answer starts it as "observed". */
export function setAnswer(p: Project, refId: string, questionId: string, patch: Partial<Answer>): Project {
  if (!QUESTION_BY_ID.has(questionId)) return p
  return {
    ...p,
    refs: p.refs.map((r) => {
      if (r.id !== refId) return r
      const cur = r.answers[questionId] ?? { text: '', status: 'observed' as Status }
      return { ...r, answers: { ...r.answers, [questionId]: { text: patch.text ?? cur.text, status: patch.status ?? cur.status } } }
    }),
  }
}

export function clearAnswer(p: Project, refId: string, questionId: string): Project {
  return { ...p, refs: p.refs.map((r) => { if (r.id !== refId) return r; const { [questionId]: _gone, ...rest } = r.answers; return { ...r, answers: rest } }) }
}

const draftOf = (p: Project) => p.draft ?? { outcome: '', picks: [] }

export const setDraftOutcome = (p: Project, outcome: string): Project => ({ ...p, draft: { ...draftOf(p), outcome } })

/** include: true / false sets the choice, null returns the observation to "undecided". */
export function setPick(p: Project, refId: string, questionId: string, include: boolean | null, reason?: string): Project {
  const d = draftOf(p)
  const rest = d.picks.filter((k) => !(k.refId === refId && k.questionId === questionId))
  if (include === null) return { ...p, draft: { ...d, picks: rest } }
  const prev = d.picks.find((k) => k.refId === refId && k.questionId === questionId)
  return { ...p, draft: { ...d, picks: [...rest, { refId, questionId, include, reason: reason ?? prev?.reason }] } }
}

export function setPickReason(p: Project, refId: string, questionId: string, reason: string): Project {
  const d = draftOf(p)
  return { ...p, draft: { ...d, picks: d.picks.map((k) => (k.refId === refId && k.questionId === questionId ? { ...k, reason } : k)) } }
}

export function addSynthesis(p: Project, outcome: string, picks: Choice[]): { project: Project; synthesis: Synthesis } {
  const synthesis: Synthesis = { id: uid(), createdAt: nowISO(), outcome: clean(outcome), picks: picks.map((k) => ({ ...k })), plan: synthesise(p.refs, outcome, picks, p.objective) }
  return { project: { ...p, syntheses: [...p.syntheses, synthesis] }, synthesis }
}

export const removeSynthesis = (p: Project, id: string): Project => ({ ...p, syntheses: p.syntheses.filter((s) => s.id !== id) })

export function regenerateInSynthesis(p: Project, synthesisId: string, section: SectionKey): Project {
  const d = draftOf(p)
  return {
    ...p,
    syntheses: p.syntheses.map((s) => s.id === synthesisId
      ? { ...s, plan: regenerateSection(s.plan, section, p.refs, d.outcome, d.picks, p.objective), regenerated: [...(s.regenerated ?? []), { section, at: nowISO() }] }
      : s),
  }
}

// ---------------------------------------------------------------- persistence

export const labKey = (userId?: string | null) => `mythiq:lab:v1:${userId ?? 'guest'}`

const arr = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : [])
const isRec = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const str = (x: unknown, fallback = ''): string => (typeof x === 'string' ? x : fallback)

function sanitiseRef(r: Ref): Ref | null {
  if (!isRec(r) || typeof r.id !== 'string' || typeof r.url !== 'string') return null
  const answers: Record<string, Answer> = {}
  for (const [k, a] of Object.entries(isRec(r.answers) ? r.answers : {})) {
    if (isRec(a) && typeof a.text === 'string' && STATUSES.includes(a.status as Status)) answers[k] = { text: a.text, status: a.status as Status }
  }
  return {
    ...r,
    title: str(r.title, r.url),
    accessDate: str(r.accessDate, todayISO()),
    tags: arr<unknown>(r.tags).filter((t): t is string => typeof t === 'string'),
    notes: str(r.notes),
    answers,
  }
}

const sanitisePick = (k: unknown): k is Choice => isRec(k) && typeof k.refId === 'string' && typeof k.questionId === 'string' && typeof k.include === 'boolean'

/** A saved plan from an older or damaged save must never crash the page: keep it only when every part has the expected shape. */
function validPlan(p: unknown): p is SynthesisPlan {
  if (!isRec(p) || typeof p.vision !== 'string' || !isRec(p.attribution)) return false
  const lists = ['selectedFeatures', 'rejectedFeatures', 'conflicts', 'designDirection', 'architectureNotes', 'userJourneys', 'phases', 'risks', 'acceptanceCriteria']
  if (!lists.every((k) => Array.isArray(p[k]))) return false
  if (!Array.isArray(p.attribution.sources) || typeof p.attribution.note !== 'string') return false
  const items = ['selectedFeatures', 'rejectedFeatures', 'designDirection', 'architectureNotes', 'userJourneys', 'risks']
  if (!items.every((k) => (p[k] as unknown[]).every((i) => isRec(i) && typeof i.refId === 'string' && typeof i.questionId === 'string'))) return false
  if (!(p.conflicts as unknown[]).every((c) => isRec(c) && Array.isArray(c.options))) return false
  if (!(p.phases as unknown[]).every((ph) => isRec(ph) && Array.isArray(ph.tasks))) return false
  return true
}

function sanitiseProject(p: Project): Project | null {
  if (!isRec(p) || typeof p.id !== 'string') return null
  const now = nowISO()
  const syntheses = arr<Synthesis>(p.syntheses).filter((s) => isRec(s) && typeof s.id === 'string' && validPlan(s.plan)).map((s) => ({ ...s, createdAt: str(s.createdAt, now), outcome: str(s.outcome), picks: arr(s.picks).filter(sanitisePick), regenerated: arr<{ section: SectionKey; at: string }>(s.regenerated).filter((r) => isRec(r) && typeof r.section === 'string' && typeof r.at === 'string') }))
  const draft = isRec(p.draft) ? { outcome: str(p.draft.outcome), picks: arr(p.draft.picks).filter(sanitisePick) } : undefined
  return {
    ...p,
    title: str(p.title, 'Untitled project') || 'Untitled project',
    objective: str(p.objective),
    createdAt: str(p.createdAt, now),
    updatedAt: str(p.updatedAt, str(p.createdAt, now)),
    refs: arr<Ref>(p.refs).map(sanitiseRef).filter((r): r is Ref => r !== null),
    syntheses,
    draft,
  }
}

export function loadLab(userId?: string | null): LabData {
  const raw = load<LabData>(labKey(userId), { projects: [] })
  return { projects: arr<Project>(raw?.projects).map(sanitiseProject).filter((p): p is Project => p !== null) }
}

/** Returns false when the browser would not store it (storage full or blocked). */
export const saveLab = (userId: string | null | undefined, data: LabData): boolean => save(labKey(userId), data)

// ---------------------------------------------------------------- Markdown export

const one = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim()
const refLink = (i: PlanItem) => `[${one(i.refTitle)}](${i.refUrl})`
const itemLine = (i: PlanItem) => `- **${i.label}** ${i.text ? one(i.text) : '(no details recorded)'} - ${STATUS_LABEL[i.status]} - source: ${refLink(i)}${i.reason ? ` - your reason: ${one(i.reason)}` : ''}`

export function planToMarkdown(plan: SynthesisPlan, regenerated?: Synthesis['regenerated']): string {
  const L: string[] = []
  const section = (key: SectionKey) => L.push('', `### ${SECTION_LABEL[key]}`, '')
  const items = (key: 'selectedFeatures' | 'rejectedFeatures' | 'designDirection' | 'architectureNotes' | 'userJourneys') => {
    section(key)
    L.push(...(plan[key].length ? plan[key].map(itemLine) : ['_Nothing selected for this section._']))
  }
  section('vision'); L.push(...plan.vision.split('\n').map((l) => l))
  items('selectedFeatures')
  items('rejectedFeatures')
  section('conflicts')
  if (plan.conflicts.length) {
    for (const c of plan.conflicts) {
      L.push(`- **${c.label}** (${c.group}) - your sources disagree, you must choose:`)
      for (const o of c.options) L.push(`  - "${one(o.text)}" - ${STATUS_LABEL[o.status]} - ${refLink(o)}`)
    }
  } else L.push('_No conflicts between the included observations._')
  items('designDirection')
  items('architectureNotes')
  items('userJourneys')
  section('phases')
  for (const ph of plan.phases) { L.push(`**${ph.name}** - ${ph.goal}`); L.push(...ph.tasks.map((t) => `- ${t}`)); L.push('') }
  section('risks')
  L.push(...(plan.risks.length ? plan.risks.map((r) => `- ${r.action} (${STATUS_LABEL[r.status]}, ${refLink(r)})`) : ['_No assumed or unknown observations were included._']))
  section('acceptanceCriteria')
  L.push(...plan.acceptanceCriteria.map((c) => `- [ ] ${c}`))
  section('attribution')
  L.push(plan.attribution.note, '')
  L.push(...plan.attribution.sources.map((s) => `- ${one(s.title)} - ${s.url} - accessed ${s.accessDate}`))
  if (regenerated?.length) L.push('', `_Sections re-run later with changed picks: ${regenerated.map((r) => `${SECTION_LABEL[r.section]} (${r.at.slice(0, 10)})`).join(', ')}._`)
  return L.join('\n')
}

/** synthesisId undefined = newest saved version, null = no synthesis section. */
export function toMarkdown(project: Project, synthesisId?: string | null): string {
  const L: string[] = []
  L.push(`# ${one(project.title)}`, '')
  if (project.objective) L.push(`**Objective:** ${one(project.objective)}`, '')
  L.push(`_Research notes written by hand in the MYTHIQ Research Lab. Nothing was fetched from the websites and no AI was used. Created ${project.createdAt.slice(0, 10)}, last changed ${project.updatedAt.slice(0, 10)}._`, '')
  L.push('## References', '')
  if (!project.refs.length) L.push('_No references yet._', '')
  for (const r of project.refs) {
    const c = completion(r)
    L.push(`### ${one(r.title)}`, '', `- Source: ${r.url}`, `- Access date: ${r.accessDate}`)
    if (r.tags.length) L.push(`- Tags: ${r.tags.join(', ')}`)
    L.push(`- Checklist: ${c.answered} of ${c.total} answered (${c.observed} observed, ${c.assumed} assumed, ${c.unknown} unknown)`)
    if (clean(r.notes)) L.push('', `Notes: ${one(r.notes)}`)
    let group = ''
    for (const question of QUESTIONS) {
      const a = r.answers[question.id]
      if (!hasAnswer(a)) continue
      if (question.group !== group) { group = question.group; L.push('', `**${group}**`, '') }
      L.push(`- ${question.label} ${clean(a.text) ? one(a.text) : '(no details)'} [${STATUS_LABEL[a.status]}] - ${r.url}, accessed ${r.accessDate}`)
    }
    L.push('')
  }
  const syn = synthesisId === null ? undefined : synthesisId ? project.syntheses.find((s) => s.id === synthesisId) : project.syntheses[project.syntheses.length - 1]
  if (syn) {
    const n = project.syntheses.findIndex((s) => s.id === syn.id) + 1
    L.push(`## Synthesis, version ${n} - Assembled from your own notes - no AI was used`, '', `_Saved ${syn.createdAt.slice(0, 10)}. Built with fixed templates from the observations you included or rejected. Sources and access dates are listed under Attribution._`)
    L.push(planToMarkdown(syn.plan, syn.regenerated))
  }
  return L.join('\n') + '\n'
}

export const slug = (s: string) => clean(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'project'
