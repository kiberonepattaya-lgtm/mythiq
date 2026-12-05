import { describe, expect, test } from 'bun:test'
import {
  QUESTIONS, addRef, addSynthesis, compareRefs, completion, createProject, createRef, regenerateSection, setAnswer, setPick, synthesise, toMarkdown, validateUrl,
  type Choice, type Ref,
} from '../src/lib/lab'

const mkRef = (id: string, title: string, answers: Ref['answers'] = {}): Ref => ({ id, url: `https://${id}.example.com/`, title, accessDate: '2026-03-14', tags: [], notes: '', answers })

describe('validateUrl', () => {
  test('accepts a full https address and returns host', () => {
    const r = validateUrl('  https://www.Example.com/path?x=1 ')
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.url).toBe('https://www.example.com/path?x=1'); expect(r.host).toBe('www.example.com') }
  })
  test('adds https:// when the scheme is missing', () => {
    const r = validateUrl('example.org')
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.url).toBe('https://example.org/'); expect(r.host).toBe('example.org') }
  })
  test('keeps http', () => {
    const r = validateUrl('http://example.net')
    expect(r.ok && r.url).toBe('http://example.net/')
  })
  test.each(['javascript:alert(1)', 'data:text/html,<b>x</b>', 'file:///C:/secret.txt', 'ftp://example.com', 'mailto:a@b.com', 'JAVASCRIPT:alert(1)'])('rejects bad scheme %s', (s) => {
    const r = validateUrl(s)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.length).toBeGreaterThan(10)
  })
  test.each(['localhost', 'http://localhost:3000', 'http://127.0.0.1', '192.168.1.5', 'http://[::1]/', 'printer.local', 'asdf', 'not a url', 'https://user:pw@example.com'])('rejects local or garbage %s', (s) => {
    expect(validateUrl(s).ok).toBe(false)
  })
  test('rejects empty input with a message', () => {
    for (const s of ['', '   ']) {
      const r = validateUrl(s)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error).toContain('web address')
    }
  })
})

describe('checklist', () => {
  test('has about 24 questions with unique ids, all fields filled', () => {
    expect(QUESTIONS.length).toBe(24)
    expect(new Set(QUESTIONS.map((x) => x.id)).size).toBe(QUESTIONS.length)
    for (const x of QUESTIONS) { expect(x.label).toBeTruthy(); expect(x.hint).toBeTruthy(); expect(x.group).toBeTruthy() }
    expect(new Set(QUESTIONS.map((x) => x.group)).size).toBe(11)
  })
})

describe('completion', () => {
  test('counts only, no score', () => {
    const r = mkRef('a', 'A', {
      purpose: { text: 'Sells shoes', status: 'observed' },
      audience: { text: 'Probably teens', status: 'assumed' },
      'nav-main': { text: '', status: 'unknown' },
      'nav-find': { text: '   ', status: 'observed' }, // blank text, not unknown: not answered
    })
    const c = completion(r)
    expect(c).toEqual({ answered: 3, total: QUESTIONS.length, observed: 1, assumed: 1, unknown: 1 })
    expect(Object.keys(c).sort()).toEqual(['answered', 'assumed', 'observed', 'total', 'unknown'])
  })
  test('empty ref', () => {
    expect(completion(mkRef('a', 'A'))).toEqual({ answered: 0, total: QUESTIONS.length, observed: 0, assumed: 0, unknown: 0 })
  })
})

describe('compareRefs', () => {
  const a = mkRef('a', 'A', { purpose: { text: 'Sell Shoes', status: 'observed' }, 'type-fonts': { text: 'Serif', status: 'observed' }, 'colour-palette': { text: 'Blue', status: 'unknown' } })
  const b = mkRef('b', 'B', { purpose: { text: ' sell   shoes ', status: 'observed' }, 'type-fonts': { text: 'Sans', status: 'assumed' }, 'colour-palette': { text: 'Red', status: 'observed' } })
  const rows = compareRefs([a, b])
  const row = (id: string) => rows.find((r) => r.question.id === id)!
  test('one row per question with a cell per ref', () => {
    expect(rows.length).toBe(QUESTIONS.length)
    expect(row('purpose').cells.map((c) => c.refId)).toEqual(['a', 'b'])
    expect(row('type-fonts').cells[1]).toEqual({ refId: 'b', text: 'Sans', status: 'assumed' })
  })
  test('shared ignores case and spacing', () => {
    expect(row('purpose').flags).toEqual(['shared'])
  })
  test('differs', () => {
    expect(row('type-fonts').flags).toEqual(['differs'])
  })
  test('gap when one is unknown or missing', () => {
    expect(row('colour-palette').flags).toContain('gap')
    expect(row('motion-anim').flags).toEqual(['gap'])
    expect(row('colour-palette').cells[0].status).toBe('unknown')
  })
  test('questionIds filter', () => {
    expect(compareRefs([a, b], ['purpose', 'nope']).map((r) => r.question.id)).toEqual(['purpose'])
  })
})

describe('synthesise', () => {
  const a = mkRef('a', 'Alpha', {
    'feat-core': { text: 'Search with filters', status: 'observed' },
    'colour-palette': { text: 'Dark blue', status: 'observed' },
    'nav-main': { text: 'Top bar with 5 items', status: 'assumed' },
    'perf-load': { text: 'Felt slow', status: 'unknown' },
    'feat-unique': { text: 'Live chat', status: 'observed' },
  })
  const b = mkRef('b', 'Beta', { 'colour-palette': { text: 'Warm orange', status: 'observed' }, 'feat-core': { text: 'search with FILTERS', status: 'observed' } })
  const picks: Choice[] = [
    { refId: 'a', questionId: 'feat-core', include: true },
    { refId: 'b', questionId: 'feat-core', include: true },
    { refId: 'a', questionId: 'colour-palette', include: true },
    { refId: 'b', questionId: 'colour-palette', include: true },
    { refId: 'a', questionId: 'nav-main', include: true },
    { refId: 'a', questionId: 'perf-load', include: true },
    { refId: 'a', questionId: 'feat-unique', include: false, reason: 'Too costly for a first version' },
  ]
  const plan = synthesise([a, b], 'A shop for trainers', picks)

  test('selected and rejected features carry their source and reason', () => {
    expect(plan.selectedFeatures.length).toBe(6)
    expect(plan.selectedFeatures[0].refUrl).toMatch(/^https:\/\//)
    expect(plan.selectedFeatures.every((i) => i.refTitle)).toBe(true)
    expect(plan.rejectedFeatures).toHaveLength(1)
    expect(plan.rejectedFeatures[0].reason).toBe('Too costly for a first version')
  })
  test('detects a conflict only when included answers differ', () => {
    expect(plan.conflicts.map((c) => c.questionId)).toEqual(['colour-palette'])
    expect(plan.conflicts[0].options.map((o) => o.refTitle)).toEqual(['Alpha', 'Beta'])
  })
  test('every included assumed or unknown answer is a risk', () => {
    expect(plan.risks.map((r) => r.questionId).sort()).toEqual(['nav-main', 'perf-load'])
    expect(plan.risks.find((r) => r.questionId === 'nav-main')!.action).toContain('Assumed')
    expect(plan.risks.find((r) => r.questionId === 'perf-load')!.action).toContain('Unknown')
  })
  test('sections are derived from the right groups', () => {
    expect(plan.designDirection.map((i) => i.questionId)).toContain('colour-palette')
    expect(plan.userJourneys.map((i) => i.questionId)).toContain('feat-core')
    expect(plan.userJourneys.map((i) => i.questionId)).toContain('nav-main')
    expect(plan.architectureNotes.map((i) => i.questionId)).toContain('perf-load')
  })
  test('3-4 ordered phases, vision, acceptance criteria and attribution', () => {
    expect(plan.phases.length).toBeGreaterThanOrEqual(3)
    expect(plan.phases.length).toBeLessThanOrEqual(4)
    expect(plan.phases.every((p) => p.tasks.length > 0)).toBe(true)
    expect(plan.vision).toContain('A shop for trainers')
    expect(plan.acceptanceCriteria.some((c) => c.includes('Search with filters'))).toBe(true)
    expect(plan.attribution.sources.map((s) => s.url)).toEqual([a.url, b.url])
    expect(plan.attribution.sources[0].accessDate).toBe('2026-03-14')
    expect(plan.attribution.note).toContain('inspiration')
  })
  test('works with no picks without inventing content', () => {
    const empty = synthesise([a, b], '', [])
    expect(empty.selectedFeatures).toEqual([])
    expect(empty.risks).toEqual([])
    expect(empty.conflicts).toEqual([])
    expect(empty.vision).toContain('No outcome')
  })
  test('regenerateSection changes only that section', () => {
    const next = regenerateSection(plan, 'risks', [a, b], 'x', picks.filter((p) => p.questionId !== 'perf-load'))
    expect(next.risks.map((r) => r.questionId)).toEqual(['nav-main'])
    expect(next.selectedFeatures).toBe(plan.selectedFeatures)
    expect(next.vision).toBe(plan.vision)
  })
  test('same-answer includes do not conflict', () => {
    const p2 = synthesise([a, b], '', [picks[0], picks[1]])
    expect(p2.conflicts).toEqual([])
  })
})

describe('project helpers and toMarkdown', () => {
  test('createRef, setAnswer, setPick and addSynthesis feed the export', () => {
    let p = createProject('  Trainer shop ', 'Study three shops')
    const r = createRef(p, { url: 'shoes.example.com/home', title: 'Shoes', accessDate: '2026-04-02', tags: 'retail, Retail, shop' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.ref.tags).toEqual(['retail', 'shop'])
    p = addRef(p, r.ref)
    expect(createRef(p, { url: 'https://shoes.example.com/home' }).ok).toBe(false) // duplicate
    expect(createRef(p, { url: 'other.example.com', accessDate: '2026-02-31' }).ok).toBe(false)
    p = setAnswer(p, r.ref.id, 'purpose', { text: 'Sells trainers' })
    p = setAnswer(p, r.ref.id, 'audience', { text: 'Maybe teens', status: 'assumed' })
    p = setPick(p, r.ref.id, 'purpose', true)
    p = setPick(p, r.ref.id, 'audience', true, 'worth checking')
    const { project } = addSynthesis(p, 'A trainer shop', p.draft!.picks)
    const md = toMarkdown(project)
    expect(md).toContain('# Trainer shop')
    expect(md).toContain('https://shoes.example.com/home')
    expect(md).toContain('2026-04-02')
    expect(md).toContain('[Observed]')
    expect(md).toContain('[Assumed (verify)]')
    expect(md).toContain('Assembled from your own notes - no AI was used')
    expect(md).toContain('Risks to verify')
    expect(md).toContain('inspiration, not permission to copy')
    expect(toMarkdown(project, null)).not.toContain('Assembled from your own notes')
  })
  test('markdown without a synthesis still lists status and access date', () => {
    const ref = mkRef('a', 'A', { purpose: { text: 'Teaches maths', status: 'unknown' } })
    const p = { ...createProject('T'), refs: [ref] }
    const md = toMarkdown(p)
    expect(md).toContain('Unknown')
    expect(md).toContain('accessed 2026-03-14')
    expect(md).toContain(ref.url)
  })
})
