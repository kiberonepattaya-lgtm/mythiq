import { useEffect, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowLeft, ChevronDown, Copy, Download, ExternalLink, FolderOpen, Info, Microscope, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Button, Chip, EmptyState, Eyebrow, Page } from '../components/ui'
import { useAuth } from '../state/auth'
import { useToast } from '../state/toast'
import { download } from '../lib/exportData'
import {
  GROUPS, QUESTIONS, SECTION_LABEL, SECTION_ORDER, STATUSES, STATUS_LABEL,
  addProject, addRef, addSynthesis, checkTitle, clearAnswer, compareCounts, compareRefs, completion, createProject, createRef, hasAnswer, isValidDate,
  loadLab, parseTags, regenerateInSynthesis, removeProject, removeRef, removeSynthesis, renameProject, saveLab, setAnswer, setDraftOutcome, setPick, setPickReason,
  slug, todayISO, toMarkdown, updateProject, updateRef, validateUrl,
  type CompareFlag, type LabData, type PlanItem, type Project, type Ref, type SectionKey, type Status, type Synthesis, type SynthesisPlan,
} from '../lib/lab'

type Update = (fn: (p: Project) => Project) => void

const INPUT = 'w-full rounded-xl border border-line bg-fg/5 px-3 py-2 text-sm outline-none transition-colors placeholder:text-muted focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40'
const LINK = 'text-accent2 underline underline-offset-2 hover:text-fg focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const STATUS_STYLE: Record<Status, string> = {
  observed: 'border-good/40 bg-good/10 text-good',
  assumed: 'border-orange/40 bg-orange/10 text-orange',
  unknown: 'border-line bg-fg/5 text-muted',
}
const FLAG_STYLE: Record<CompareFlag, { label: string; cls: string; title: string }> = {
  shared: { label: 'Shared', cls: 'border-good/40 bg-good/10 text-good', title: 'Every answered source says the same thing' },
  differs: { label: 'Differs', cls: 'border-orange/40 bg-orange/10 text-orange', title: 'The sources answered differently' },
  gap: { label: 'Gap', cls: 'border-dashed border-fg/40 text-muted', title: 'At least one source has no answer, or marked it unknown' },
}

const fmtDate = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}
const fmtDateTime = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function StatusTag({ status }: { status: Status }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>
}

function Field({ label, htmlFor, hint, children, className = '' }: { label: string; htmlFor: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  )
}

function Alert({ children }: { children: ReactNode }) {
  return <p role="alert" className="mt-3 rounded-xl border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">{children}</p>
}

/** Delete button that asks again in place (no pop-up), keyboard friendly. */
function ConfirmButton({ label, confirmText, onConfirm, size = 'sm' }: { label: string; confirmText: string; onConfirm: () => void; size?: 'sm' | 'md' }) {
  const [ask, setAsk] = useState(false)
  if (!ask) return <Button type="button" size={size} variant="outline" icon={<Trash2 size={14} aria-hidden />} onClick={() => setAsk(true)}>{label}</Button>
  return (
    <span role="group" aria-label={confirmText} className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-bad/40 bg-bad/10 px-2 py-1 text-sm">
      <span className="px-1">{confirmText}</span>
      <Button type="button" size="sm" variant="orange" autoFocus onClick={() => { setAsk(false); onConfirm() }}>Yes, delete</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setAsk(false)}>Cancel</Button>
    </span>
  )
}

/** Text input that keeps its own draft and commits on blur / Enter. onCommit returns an error message or null. */
function CommitInput({ id, value, onCommit, type = 'text', placeholder }: { id: string; value: string; onCommit: (v: string) => string | null; type?: string; placeholder?: string }) {
  const [v, setV] = useState(value)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => setV(value), [value])
  const commit = () => {
    if (v === value) { setErr(null); return }
    const e = onCommit(v)
    setErr(e)
    if (e) setV(value)
  }
  return (
    <>
      <input id={id} type={type} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } }} aria-invalid={err ? true : undefined} className={INPUT} />
      {err && <Alert>{err}</Alert>}
    </>
  )
}

// ================================================================ page

export default function Lab() {
  const { user } = useAuth()
  return (
    <Page>
      <LabApp key={user?.id ?? 'guest'} userId={user?.id ?? null} />
    </Page>
  )
}

function InfoBox() {
  return (
    <aside aria-labelledby="lab-info" className="surface mb-8 rounded-3xl p-5">
      <h2 id="lab-info" className="mb-3 flex items-center gap-2 font-display text-lg font-bold"><Info size={18} className="text-accent2" aria-hidden /> What the Research Lab can and cannot do</h2>
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <p className="mb-1 font-semibold">It can</p>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>Keep a list of the websites you studied, with the date you looked at each.</li>
            <li>Guide you with a {QUESTIONS.length}-question checklist, and mark each answer as observed, assumed or unknown.</li>
            <li>Line your notes up side by side and show where they agree, differ or have gaps.</li>
            <li>Assemble a plan for your own product from the observations you choose, using fixed templates.</li>
            <li>Export everything as a Markdown file with sources and dates.</li>
          </ul>
        </div>
        <div>
          <p className="mb-1 font-semibold">It cannot</p>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>Visit or read other websites. Browsers block that, so you open each site yourself in a new tab and type what you see.</li>
            <li>Analyse anything automatically. No AI is used: every sentence in a plan comes from your own notes.</li>
            <li>Sync to other devices. Your notes stay on this device in this browser. Clearing site data deletes them, so export a copy you want to keep.</li>
          </ul>
        </div>
      </div>
    </aside>
  )
}

function LabApp({ userId }: { userId: string | null }) {
  const toast = useToast()
  const [data, setData] = useState<LabData>(() => loadLab(userId))
  const [openId, setOpenId] = useState<string | null>(null)
  useEffect(() => { saveLab(userId, data) }, [userId, data])
  const project = openId ? data.projects.find((p) => p.id === openId) ?? null : null
  const update: Update = (fn) => { if (openId) setData((d) => updateProject(d, openId, fn)) }

  return (
    <>
      <div className="mb-6">
        <Eyebrow className="mb-3">Research Lab</Eyebrow>
        <h1 className="display-l">Study sites. <span className="text-gradient">Build your own.</span></h1>
        <p className="mt-3 max-w-2xl text-muted">A workspace for looking closely at websites you admire and combining what you learn into an original plan. You do the looking, the Lab keeps your notes in order.</p>
      </div>
      <InfoBox />
      {project ? (
        <ProjectView key={project.id} project={project} update={update} onBack={() => setOpenId(null)} />
      ) : (
        <ProjectList
          data={data}
          onOpen={setOpenId}
          onCreate={(title, objective) => { const p = createProject(title, objective); setData((d) => addProject(d, p)); setOpenId(p.id); toast({ kind: 'success', title: 'Project created', text: p.title }) }}
          onDelete={(p) => { setData((d) => removeProject(d, p.id)); toast({ kind: 'info', title: 'Project deleted', text: p.title }) }}
        />
      )}
    </>
  )
}

// ================================================================ project list

function ProjectList({ data, onOpen, onCreate, onDelete }: { data: LabData; onOpen: (id: string) => void; onCreate: (title: string, objective: string) => void; onDelete: (p: Project) => void }) {
  const id = useId()
  const [title, setTitle] = useState('')
  const [objective, setObjective] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const err = checkTitle(title)
    if (err) { setError(err); return }
    setError(null)
    onCreate(title, objective)
    setTitle('')
    setObjective('')
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_1fr]">
      <form onSubmit={submit} className="surface h-fit rounded-3xl p-5" aria-label="New project" noValidate>
        <h2 className="mb-4 font-display text-lg font-bold">New project</h2>
        <Field label="Title" htmlFor={`${id}-t`} className="mb-3">
          <input id={`${id}-t`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: A better revision site" className={INPUT} aria-invalid={error ? true : undefined} />
        </Field>
        <Field label="Objective (optional)" htmlFor={`${id}-o`} hint="What do you want to learn or build?" className="mb-4">
          <textarea id={`${id}-o`} value={objective} onChange={(e) => setObjective(e.target.value)} rows={3} className={INPUT} />
        </Field>
        <Button type="submit" icon={<Plus size={16} aria-hidden />}>Create project</Button>
        {error && <Alert>{error}</Alert>}
      </form>

      <section aria-label="Your projects">
        {data.projects.length === 0 ? (
          <EmptyState icon={<Microscope size={26} />} title="No projects yet" text="Create your first project on the left. Then add the websites you want to study." />
        ) : (
          <ul className="grid gap-3">
            {data.projects.map((p) => (
              <li key={p.id} className="surface rounded-3xl p-5">
                <h3 className="font-display text-lg font-bold">{p.title}</h3>
                {p.objective && <p className="mt-1 text-sm text-muted">{p.objective}</p>}
                <p className="mt-2 text-xs text-muted">{p.refs.length} reference{p.refs.length === 1 ? '' : 's'} · {p.syntheses.length} saved plan{p.syntheses.length === 1 ? '' : 's'} · changed {fmtDate(p.updatedAt)}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" icon={<FolderOpen size={14} aria-hidden />} onClick={() => onOpen(p.id)} aria-label={`Open project ${p.title}`}>Open</Button>
                  <ConfirmButton label="Delete" confirmText={`Delete "${p.title}" and everything in it?`} onConfirm={() => onDelete(p)} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

// ================================================================ project view

type Tab = 'refs' | 'compare' | 'synth' | 'export'
const TABS: { id: Tab; label: string }[] = [
  { id: 'refs', label: 'References' },
  { id: 'compare', label: 'Compare' },
  { id: 'synth', label: 'Synthesis' },
  { id: 'export', label: 'Export' },
]

function ProjectView({ project, update, onBack }: { project: Project; update: Update; onBack: () => void }) {
  const base = useId()
  const [tab, setTab] = useState<Tab>('refs')
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(project.title)
  const [objective, setObjective] = useState(project.objective)
  const [titleErr, setTitleErr] = useState<string | null>(null)

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null
    if (n === null) return
    e.preventDefault()
    const next = TABS[(n + TABS.length) % TABS.length]
    setTab(next.id)
    document.getElementById(`${base}-tab-${next.id}`)?.focus()
  }

  return (
    <div>
      <Button type="button" variant="ghost" size="sm" icon={<ArrowLeft size={15} aria-hidden />} onClick={onBack} className="mb-3 -ml-2">All projects</Button>
      <div className="mb-5">
        {editing ? (
          <form
            className="surface rounded-3xl p-5"
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              const err = checkTitle(title)
              if (err) { setTitleErr(err); return }
              setTitleErr(null)
              update((p) => renameProject(p, title, objective))
              setEditing(false)
            }}
          >
            <Field label="Title" htmlFor={`${base}-title`} className="mb-3"><input id={`${base}-title`} value={title} onChange={(e) => setTitle(e.target.value)} className={INPUT} /></Field>
            <Field label="Objective" htmlFor={`${base}-obj`} className="mb-3"><textarea id={`${base}-obj`} rows={2} value={objective} onChange={(e) => setObjective(e.target.value)} className={INPUT} /></Field>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm">Save</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setEditing(false); setTitle(project.title); setObjective(project.objective); setTitleErr(null) }}>Cancel</Button>
            </div>
            {titleErr && <Alert>{titleErr}</Alert>}
          </form>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold sm:text-3xl [overflow-wrap:anywhere]">{project.title}</h2>
              {project.objective && <p className="mt-1 max-w-2xl text-muted">{project.objective}</p>}
            </div>
            <Button type="button" size="sm" variant="outline" icon={<Pencil size={14} aria-hidden />} onClick={() => { setTitle(project.title); setObjective(project.objective); setEditing(true) }}>Rename</Button>
          </div>
        )}
      </div>

      <div role="tablist" aria-label="Project sections" className="mb-6 flex gap-1 overflow-x-auto border-b border-line pb-px">
        {TABS.map((t, i) => (
          <button
            key={t.id}
            id={`${base}-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`${base}-panel`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={`shrink-0 rounded-t-xl border-b-2 px-4 py-2.5 font-display text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${tab === t.id ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg'}`}
          >
            {t.label}
            {t.id === 'refs' && <span className="ml-1.5 text-xs text-muted">{project.refs.length}</span>}
            {t.id === 'synth' && project.syntheses.length > 0 && <span className="ml-1.5 text-xs text-muted">{project.syntheses.length}</span>}
          </button>
        ))}
      </div>

      <div id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-tab-${tab}`}>
        {tab === 'refs' && <RefsTab project={project} update={update} />}
        {tab === 'compare' && <CompareTab project={project} />}
        {tab === 'synth' && <SynthTab project={project} update={update} />}
        {tab === 'export' && <ExportTab project={project} />}
      </div>
    </div>
  )
}

// ================================================================ references

function RefsTab({ project, update }: { project: Project; update: Update }) {
  const id = useId()
  const toast = useToast()
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayISO())
  const [tags, setTags] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const res = createRef(project, { url, title, accessDate: date, tags })
    if (!res.ok) { setError(res.error); return }
    setError(null)
    update((p) => addRef(p, res.ref))
    setOpen(res.ref.id)
    setUrl(''); setTitle(''); setTags(''); setDate(todayISO())
    toast({ kind: 'success', title: 'Reference added', text: res.ref.title })
  }

  return (
    <div className="grid gap-6">
      <form onSubmit={submit} noValidate aria-label="Add a reference" className="surface rounded-3xl p-5">
        <h3 className="mb-1 font-display text-lg font-bold">Add a reference</h3>
        <p className="mb-4 text-sm text-muted">Paste the address of a website you want to study. Nothing is loaded from it. You will open it yourself and write down what you see.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Web address" htmlFor={`${id}-url`} hint="Only http and https addresses, for example example.com" className="sm:col-span-2">
            <input id={`${id}-url`} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="example.com" inputMode="url" autoComplete="off" aria-invalid={error ? true : undefined} className={INPUT} />
          </Field>
          <Field label="Name (optional)" htmlFor={`${id}-title`} hint="Leave empty to use the site name">
            <input id={`${id}-title`} value={title} onChange={(e) => setTitle(e.target.value)} className={INPUT} />
          </Field>
          <Field label="Date you looked at it" htmlFor={`${id}-date`}>
            <input id={`${id}-date`} type="date" value={date} onChange={(e) => setDate(e.target.value)} max={todayISO()} className={INPUT} />
          </Field>
          <Field label="Tags (optional)" htmlFor={`${id}-tags`} hint="Separate with commas, for example shop, dark theme" className="sm:col-span-2">
            <input id={`${id}-tags`} value={tags} onChange={(e) => setTags(e.target.value)} className={INPUT} />
          </Field>
        </div>
        <Button type="submit" className="mt-4" icon={<Plus size={16} aria-hidden />}>Add reference</Button>
        {error && <Alert>{error}</Alert>}
      </form>

      {project.refs.length === 0 ? (
        <EmptyState icon={<Microscope size={26} />} title="No references yet" text="Add a website above. Aim for two or three so the Compare tab has something to compare." />
      ) : (
        <ul className="grid gap-3">
          {project.refs.map((r) => (
            <RefCard key={r.id} r={r} project={project} update={update} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />
          ))}
        </ul>
      )}
    </div>
  )
}

function RefCard({ r, project, update, open, onToggle }: { r: Ref; project: Project; update: Update; open: boolean; onToggle: () => void }) {
  const id = useId()
  const toast = useToast()
  const c = completion(r)
  return (
    <li className="surface rounded-3xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg font-bold [overflow-wrap:anywhere]">{r.title}</h3>
          <p className="text-sm text-muted [overflow-wrap:anywhere]">{r.url} · looked at {fmtDate(r.accessDate)}</p>
          {r.tags.length > 0 && <ul aria-label="Tags" className="mt-2 flex flex-wrap gap-1.5">{r.tags.map((t) => <li key={t} className="rounded-md border border-line px-2 py-0.5 text-xs text-muted">{t}</li>)}</ul>}
          <p className="mt-2 text-sm">{c.answered} of {c.total} questions answered: {c.observed} observed, {c.assumed} assumed, {c.unknown} unknown</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={r.url} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1.5 rounded-xl border border-fg/25 px-3.5 py-2 font-display text-sm font-semibold hover:bg-fg/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}>
            <ExternalLink size={14} aria-hidden /> Open the site in a new tab<span className="sr-only"> (opens another website: {r.title})</span>
          </a>
          <Button type="button" size="sm" variant="primary" aria-expanded={open} aria-controls={`${id}-body`} onClick={onToggle} icon={<ChevronDown size={14} aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />}>
            {open ? 'Hide checklist' : 'Fill in checklist'}
          </Button>
        </div>
      </div>

      {open && (
        <div id={`${id}-body`} className="mt-5 border-t border-line pt-5">
          <div className="mb-6 grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor={`${id}-n`}>
              <CommitInput id={`${id}-n`} value={r.title} onCommit={(v) => { if (!v.trim()) return 'The name cannot be empty.'; update((p) => updateRef(p, r.id, { title: v.trim() })); return null }} />
            </Field>
            <Field label="Date you looked at it" htmlFor={`${id}-d`}>
              <CommitInput id={`${id}-d`} type="date" value={r.accessDate} onCommit={(v) => { if (!isValidDate(v)) return 'Use a real date.'; update((p) => updateRef(p, r.id, { accessDate: v })); return null }} />
            </Field>
            <Field label="Web address" htmlFor={`${id}-u`} className="sm:col-span-2">
              <CommitInput id={`${id}-u`} value={r.url} onCommit={(v) => {
                const res = validateUrl(v)
                if (!res.ok) return res.error
                if (project.refs.some((x) => x.id !== r.id && x.url === res.url)) return 'This address is already in the project.'
                update((p) => updateRef(p, r.id, { url: res.url }))
                return null
              }} />
            </Field>
            <Field label="Tags" htmlFor={`${id}-t`} hint="Separate with commas" className="sm:col-span-2">
              <CommitInput id={`${id}-t`} value={r.tags.join(', ')} onCommit={(v) => { update((p) => updateRef(p, r.id, { tags: parseTags(v) })); return null }} />
            </Field>
            <Field label="General notes" htmlFor={`${id}-notes`} hint="Anything that does not fit a question below." className="sm:col-span-2">
              <textarea id={`${id}-notes`} rows={3} value={r.notes} onChange={(e) => update((p) => updateRef(p, r.id, { notes: e.target.value }))} className={INPUT} />
            </Field>
          </div>

          <p className="mb-4 rounded-xl border border-line bg-fg/5 px-3 py-2 text-sm text-muted">
            <strong className="text-fg">How to answer.</strong> Open the site in a new tab and look. Write what you actually saw and choose <em>Observed</em>. If you are guessing, choose <em>Assumed</em>. If you could not tell, choose <em>Unknown</em>. Honest labels make the plan reliable.
          </p>

          {GROUPS.map((g) => (
            <fieldset key={g} className="mb-6 min-w-0">
              <legend className="mb-3 font-display text-base font-bold text-accent2">{g}</legend>
              <div className="grid gap-5">
                {QUESTIONS.filter((x) => x.group === g).map((x) => {
                  const a = r.answers[x.id]
                  const qid = `${id}-${x.id}`
                  return (
                    <div key={x.id}>
                      <label htmlFor={qid} className="block text-sm font-semibold">{x.label}</label>
                      <p id={`${qid}-h`} className="mb-1.5 text-xs text-muted">{x.hint}</p>
                      <textarea id={qid} aria-describedby={`${qid}-h`} rows={2} value={a?.text ?? ''} onChange={(e) => update((p) => setAnswer(p, r.id, x.id, { text: e.target.value }))} className={INPUT} />
                      <div role="group" aria-label={`How sure are you about: ${x.label}`} className="mt-2 flex flex-wrap items-center gap-2">
                        {STATUSES.map((s) => <Chip key={s} active={a?.status === s} onClick={() => update((p) => setAnswer(p, r.id, x.id, { status: s }))}>{STATUS_LABEL[s]}</Chip>)}
                        {a && <button type="button" onClick={() => update((p) => clearAnswer(p, r.id, x.id))} className={`ml-1 text-xs ${LINK}`}>Clear this answer</button>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </fieldset>
          ))}

          <div className="flex justify-end border-t border-line pt-4">
            <ConfirmButton label="Remove this reference" confirmText={`Remove "${r.title}" and its answers?`} onConfirm={() => { update((p) => removeRef(p, r.id)); toast({ kind: 'info', title: 'Reference removed', text: r.title }) }} />
          </div>
        </div>
      )}
    </li>
  )
}

// ================================================================ compare

function CompareTab({ project }: { project: Project }) {
  const refs = project.refs
  const [sel, setSel] = useState<string[]>(() => refs.slice(0, 2).map((r) => r.id))
  const [group, setGroup] = useState<string>('all')
  const [flag, setFlag] = useState<'all' | CompareFlag>('all')
  const chosen = useMemo(() => refs.filter((r) => sel.includes(r.id)), [refs, sel])
  const ids = useMemo(() => QUESTIONS.filter((x) => group === 'all' || x.group === group).map((x) => x.id), [group])
  const rows = useMemo(() => compareRefs(chosen, ids), [chosen, ids])
  const counts = compareCounts(rows)
  const shown = rows.filter((r) => flag === 'all' || r.flags.includes(flag))

  if (refs.length < 2) {
    return <EmptyState icon={<Microscope size={26} />} title="Add at least two references" text="Comparing needs two or more websites. Add them in the References tab and answer some questions." />
  }

  return (
    <div>
      <fieldset className="mb-5">
        <legend className="mb-2 text-sm font-semibold">Choose two or more references to compare</legend>
        <div className="flex flex-wrap gap-2">
          {refs.map((r) => <Chip key={r.id} active={sel.includes(r.id)} onClick={() => setSel((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))}>{r.title}</Chip>)}
        </div>
      </fieldset>

      {chosen.length < 2 ? (
        <p className="rounded-2xl border border-line p-4 text-sm text-muted" role="status">Select at least two references above to see the comparison.</p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="lab-group" className="mb-1 block text-sm font-medium">Topic</label>
              <select id="lab-group" value={group} onChange={(e) => setGroup(e.target.value)} className={`${INPUT} w-auto max-w-full`}>
                <option value="all">All topics</option>
                {GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div role="group" aria-label="Show only" className="flex flex-wrap gap-2">
              <Chip active={flag === 'all'} onClick={() => setFlag('all')}>All ({counts.total})</Chip>
              <Chip active={flag === 'shared'} onClick={() => setFlag('shared')}>Shared ({counts.shared})</Chip>
              <Chip active={flag === 'differs'} onClick={() => setFlag('differs')}>Differs ({counts.differs})</Chip>
              <Chip active={flag === 'gap'} onClick={() => setFlag('gap')}>Gaps ({counts.gap})</Chip>
            </div>
          </div>
          <p className="mb-3 text-sm text-muted" role="status">
            Of {counts.total} question{counts.total === 1 ? '' : 's'}: {counts.shared} shared, {counts.differs} differ, {counts.gap} with a gap. These are counts of your own notes, not a score. A question can be both &quot;differs&quot; and &quot;gap&quot; when only some sources answered.
          </p>
          {shown.length === 0 ? (
            <p className="rounded-2xl border border-line p-4 text-sm text-muted">No questions match this filter.</p>
          ) : (
            <div className="surface overflow-x-auto rounded-3xl">
              <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
                <caption className="sr-only">Answers of the selected references, question by question</caption>
                <thead>
                  <tr className="border-b border-line">
                    <th scope="col" className="w-[14rem] p-3 font-display font-semibold">Question</th>
                    {chosen.map((r) => <th key={r.id} scope="col" className="min-w-[12rem] p-3 font-display font-semibold">{r.title}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row, i) => {
                    const newGroup = i === 0 || shown[i - 1].question.group !== row.question.group
                    return (
                      <FragmentRows key={row.question.id} group={newGroup ? row.question.group : null} span={chosen.length + 1}>
                        <tr className={`border-b border-line align-top ${row.flags.includes('differs') ? 'bg-orange/5' : row.flags.includes('shared') ? 'bg-good/5' : ''}`}>
                          <th scope="row" className="p-3 font-medium">
                            <span className="block">{row.question.label}</span>
                            <span className="mt-1.5 flex flex-wrap gap-1">
                              {row.flags.map((f) => <span key={f} title={FLAG_STYLE[f].title} className={`rounded-md border px-1.5 py-0.5 text-xs font-medium ${FLAG_STYLE[f].cls}`}>{FLAG_STYLE[f].label}</span>)}
                            </span>
                          </th>
                          {row.cells.map((cell) => (
                            <td key={cell.refId} className="p-3">
                              {cell.status === null ? <span className="text-muted">Not answered</span> : (
                                <>
                                  {cell.text ? <span className="block [overflow-wrap:anywhere]">{cell.text}</span> : <span className="block text-muted">No details</span>}
                                  <span className="mt-1.5 inline-block"><StatusTag status={cell.status} /></span>
                                </>
                              )}
                            </td>
                          ))}
                        </tr>
                      </FragmentRows>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function FragmentRows({ group, span, children }: { group: string | null; span: number; children: ReactNode }) {
  return (
    <>
      {group && <tr className="bg-fg/5"><th colSpan={span} scope="colgroup" className="p-2.5 px-3 font-display text-xs font-semibold uppercase tracking-wider text-accent2">{group}</th></tr>}
      {children}
    </>
  )
}

// ================================================================ synthesis

function SynthTab({ project, update }: { project: Project; update: Update }) {
  const id = useId()
  const toast = useToast()
  const draft = project.draft ?? { outcome: '', picks: [] }
  const [error, setError] = useState<string | null>(null)
  const [viewId, setViewId] = useState<string | null>(null)
  const current = project.syntheses.find((s) => s.id === viewId) ?? project.syntheses[project.syntheses.length - 1] ?? null

  const candidates = useMemo(() => QUESTIONS.map((x) => ({
    q: x,
    items: project.refs.filter((r) => { const a = r.answers[x.id]; return hasAnswer(a) && a.text.trim() !== '' }).map((r) => ({ r, a: r.answers[x.id] })),
  })).filter((c) => c.items.length > 0), [project.refs])
  const hiddenUnknown = project.refs.reduce((n, r) => n + Object.values(r.answers).filter((a) => a.status === 'unknown' && a.text.trim() === '').length, 0)
  const included = draft.picks.filter((p) => p.include).length
  const rejected = draft.picks.filter((p) => !p.include).length
  const total = candidates.reduce((n, c) => n + c.items.length, 0)

  const generate = () => {
    if (included === 0) { setError('Include at least one observation before generating a plan. Press "Include" next to the ideas you want to use.'); return }
    setError(null)
    const { project: next, synthesis } = addSynthesis(project, draft.outcome, draft.picks)
    update(() => next)
    setViewId(synthesis.id)
    toast({ kind: 'success', title: 'Plan saved', text: 'Assembled from your own notes.' })
  }

  return (
    <div className="grid gap-6">
      <section className="surface rounded-3xl p-5" aria-labelledby={`${id}-h`}>
        <h3 id={`${id}-h`} className="mb-1 font-display text-lg font-bold">1. Say what you want to build</h3>
        <Field label="Desired outcome" htmlFor={`${id}-o`} hint="One or two sentences in your own words. It becomes the vision of the plan.">
          <textarea id={`${id}-o`} rows={3} value={draft.outcome} onChange={(e) => update((p) => setDraftOutcome(p, e.target.value))} className={INPUT} />
        </Field>
      </section>

      <section aria-labelledby={`${id}-p`}>
        <h3 id={`${id}-p`} className="mb-1 font-display text-lg font-bold">2. Choose which observations to use</h3>
        <p className="mb-4 text-sm text-muted">Include the ideas you want to learn from, and reject the ones you do not, with a short reason. Observations you leave undecided are left out of the plan.</p>
        {candidates.length === 0 ? (
          <EmptyState icon={<Microscope size={26} />} title="Nothing to choose from yet" text="Answer some checklist questions with real notes in the References tab. They will appear here." />
        ) : (
          <>
            <p className="mb-3 text-sm" role="status">{included} included, {rejected} rejected, {total - included - rejected} undecided.{hiddenUnknown > 0 ? ` ${hiddenUnknown} unknown answer${hiddenUnknown === 1 ? '' : 's'} without details cannot be used.` : ''}</p>
            <div className="grid gap-4">
              {candidates.map(({ q: x, items }) => (
                <div key={x.id} className="surface rounded-3xl p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent2">{x.group}</p>
                  <h4 className="mb-3 font-display font-bold">{x.label}</h4>
                  <ul className="grid gap-3">
                    {items.map(({ r, a }) => {
                      const pick = draft.picks.find((k) => k.refId === r.id && k.questionId === x.id)
                      const rid = `${id}-${r.id}-${x.id}`
                      return (
                        <li key={r.id} className="rounded-2xl border border-line p-3">
                          <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-semibold">{r.title}</span><StatusTag status={a.status} />
                          </div>
                          <p className="mb-2 text-sm [overflow-wrap:anywhere]">{a.text}</p>
                          <div role="group" aria-label={`Decision for ${r.title}: ${x.label}`} className="flex flex-wrap items-center gap-2">
                            <Chip active={pick?.include === true} onClick={() => update((p) => setPick(p, r.id, x.id, pick?.include === true ? null : true))}>Include</Chip>
                            <Chip active={pick?.include === false} onClick={() => update((p) => setPick(p, r.id, x.id, pick?.include === false ? null : false))}>Reject</Chip>
                          </div>
                          {pick && (
                            <div className="mt-2">
                              <label htmlFor={rid} className="mb-1 block text-xs text-muted">Reason (optional)</label>
                              <input id={rid} value={pick.reason ?? ''} onChange={(e) => update((p) => setPickReason(p, r.id, x.id, e.target.value))} className={INPUT} />
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="surface rounded-3xl p-5" aria-labelledby={`${id}-g`}>
        <h3 id={`${id}-g`} className="mb-1 font-display text-lg font-bold">3. Generate a plan</h3>
        <p className="mb-4 text-sm text-muted">The plan is put together from your choices with fixed templates. No AI is used, so it contains nothing you did not write or choose. Each time you generate, a new version is saved, so you can compare versions after changing your picks.</p>
        <Button type="button" onClick={generate} icon={<RefreshCw size={16} aria-hidden />}>Generate plan</Button>
        {error && <Alert>{error}</Alert>}
      </section>

      {project.syntheses.length > 0 && current && (
        <section aria-labelledby={`${id}-v`}>
          <h3 id={`${id}-v`} className="mb-3 font-display text-lg font-bold">Saved versions</h3>
          <ul className="mb-6 flex flex-wrap gap-2">
            {project.syntheses.map((s, i) => (
              <li key={s.id} className="flex items-center gap-1">
                <Chip active={s.id === current.id} onClick={() => setViewId(s.id)}>Version {i + 1} · {fmtDateTime(s.createdAt)}</Chip>
              </li>
            ))}
          </ul>
          <PlanView
            synth={current}
            version={project.syntheses.findIndex((s) => s.id === current.id) + 1}
            onRegenerate={(section) => { update((p) => regenerateInSynthesis(p, current.id, section)); toast({ kind: 'success', title: `${SECTION_LABEL[section]} regenerated`, text: 'Used your current picks and outcome.' }) }}
            onDelete={() => { update((p) => removeSynthesis(p, current.id)); setViewId(null); toast({ kind: 'info', title: 'Version deleted' }) }}
          />
        </section>
      )}
    </div>
  )
}

function ItemList({ items, empty }: { items: PlanItem[]; empty: string }) {
  if (!items.length) return <p className="text-sm text-muted">{empty}</p>
  return (
    <ul className="grid gap-2">
      {items.map((i) => (
        <li key={`${i.refId}-${i.questionId}`} className="rounded-2xl border border-line p-3 text-sm">
          <p className="font-semibold">{i.label}</p>
          <p className="[overflow-wrap:anywhere]">{i.text || 'No details recorded'}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <StatusTag status={i.status} />
            <span>Source: <a href={i.refUrl} target="_blank" rel="noopener noreferrer" className={LINK}>{i.refTitle}</a></span>
          </p>
          {i.reason && <p className="mt-1 text-xs">Your reason: {i.reason}</p>}
        </li>
      ))}
    </ul>
  )
}

function PlanSection({ section, synth, onRegenerate, children }: { section: SectionKey; synth: Synthesis; onRegenerate: (s: SectionKey) => void; children: ReactNode }) {
  const id = useId()
  const again = synth.regenerated?.filter((r) => r.section === section).pop()
  return (
    <section aria-labelledby={id} className="mb-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h4 id={id} className="font-display text-base font-bold">{SECTION_LABEL[section]}</h4>
        <Button type="button" size="sm" variant="ghost" icon={<RefreshCw size={13} aria-hidden />} onClick={() => onRegenerate(section)} aria-label={`Regenerate the ${SECTION_LABEL[section]} section using your current picks and outcome`}>Regenerate this section</Button>
      </div>
      {again && <p className="mb-2 text-xs text-muted">Re-run on {fmtDateTime(again.at)} with the picks and outcome at that time.</p>}
      {children}
    </section>
  )
}

function PlanView({ synth, version, onRegenerate, onDelete }: { synth: Synthesis; version: number; onRegenerate: (s: SectionKey) => void; onDelete: () => void }) {
  const plan: SynthesisPlan = synth.plan
  const P = (section: SectionKey, children: ReactNode) => <PlanSection key={section} section={section} synth={synth} onRegenerate={onRegenerate}>{children}</PlanSection>
  const sections: Record<SectionKey, ReactNode> = {
    vision: P('vision', <p className="whitespace-pre-line text-sm">{plan.vision}</p>),
    selectedFeatures: P('selectedFeatures', <ItemList items={plan.selectedFeatures} empty="Nothing was included." />),
    rejectedFeatures: P('rejectedFeatures', <ItemList items={plan.rejectedFeatures} empty="Nothing was rejected." />),
    conflicts: P('conflicts', plan.conflicts.length === 0 ? <p className="text-sm text-muted">No conflicts between the included observations.</p> : (
      <ul className="grid gap-3">
        {plan.conflicts.map((c) => (
          <li key={c.questionId} className="rounded-2xl border border-orange/40 bg-orange/5 p-3 text-sm">
            <p className="font-semibold">{c.label}</p>
            <p className="mb-2 text-muted">Your sources disagree. You have to choose one answer before building this part.</p>
            <ul className="grid gap-1.5">{c.options.map((o) => <li key={o.refId}>&quot;{o.text}&quot; <StatusTag status={o.status} /> from <a href={o.refUrl} target="_blank" rel="noopener noreferrer" className={LINK}>{o.refTitle}</a></li>)}</ul>
          </li>
        ))}
      </ul>
    )),
    designDirection: P('designDirection', <ItemList items={plan.designDirection} empty="No layout, typography, colour or motion observations were included." />),
    architectureNotes: P('architectureNotes', <ItemList items={plan.architectureNotes} empty="No navigation, mobile, accessibility or performance observations were included." />),
    userJourneys: P('userJourneys', <ItemList items={plan.userJourneys} empty="No navigation or feature observations were included." />),
    phases: P('phases', (
      <ol className="grid gap-3">
        {plan.phases.map((ph) => (
          <li key={ph.name} className="rounded-2xl border border-line p-3 text-sm">
            <p className="font-semibold">{ph.name}</p>
            <p className="mb-2 text-muted">{ph.goal}</p>
            <ul className="list-disc space-y-1 pl-5">{ph.tasks.map((t, i) => <li key={i}>{t}</li>)}</ul>
          </li>
        ))}
      </ol>
    )),
    risks: P('risks', plan.risks.length === 0 ? <p className="text-sm text-muted">No assumed or unknown observations were included.</p> : (
      <ul className="grid gap-2">{plan.risks.map((r) => <li key={`${r.refId}-${r.questionId}`} className="rounded-2xl border border-orange/40 bg-orange/5 p-3 text-sm"><StatusTag status={r.status} /> <span className="[overflow-wrap:anywhere]">{r.action}</span></li>)}</ul>
    )),
    acceptanceCriteria: P('acceptanceCriteria', <ul className="list-disc space-y-1 pl-5 text-sm">{plan.acceptanceCriteria.map((c, i) => <li key={i}>{c}</li>)}</ul>),
    attribution: P('attribution', (
      <div className="text-sm">
        <p className="mb-2">{plan.attribution.note}</p>
        <ul className="grid gap-1">{plan.attribution.sources.map((s) => <li key={s.refId} className="[overflow-wrap:anywhere]">{s.title}: <a href={s.url} target="_blank" rel="noopener noreferrer" className={LINK}>{s.url}</a>, accessed {s.accessDate}</li>)}</ul>
      </div>
    )),
  }
  return (
    <article className="surface rounded-3xl p-5" aria-label={`Plan, version ${version}`}>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div>
          <h3 className="font-display text-xl font-bold">Plan, version {version}</h3>
          <p className="text-sm text-muted">Assembled from your own notes - no AI was used. Saved {fmtDateTime(synth.createdAt)}.</p>
        </div>
        <ConfirmButton label="Delete this version" confirmText={`Delete version ${version}?`} onConfirm={onDelete} />
      </div>
      {SECTION_ORDER.map((k) => sections[k])}
    </article>
  )
}

// ================================================================ export

function ExportTab({ project }: { project: Project }) {
  const id = useId()
  const toast = useToast()
  const [which, setWhich] = useState<string>('latest')
  const [error, setError] = useState<string | null>(null)
  const md = useMemo(() => toMarkdown(project, which === 'latest' ? undefined : which === 'none' ? null : which), [project, which])

  const copy = async () => {
    setError(null)
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(md)
      else {
        const ta = document.createElement('textarea')
        ta.value = md
        ta.setAttribute('readonly', '')
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        const ok = document.execCommand('copy')
        ta.remove()
        if (!ok) throw new Error('copy refused')
      }
      toast({ kind: 'success', title: 'Copied to the clipboard' })
    } catch {
      setError('Copying was blocked by the browser. Use "Download .md" instead, or select the text in the preview and copy it by hand.')
    }
  }

  return (
    <div>
      <p className="mb-4 max-w-2xl text-sm text-muted">The file lists every reference with its web address, the date you looked at it and whether each answer was observed, assumed or unknown. Nothing leaves your device unless you share the file yourself.</p>
      <div className="mb-4 max-w-md">
        <label htmlFor={`${id}-w`} className="mb-1 block text-sm font-medium">Include which plan?</label>
        <select id={`${id}-w`} value={which} onChange={(e) => setWhich(e.target.value)} className={INPUT}>
          <option value="latest">{project.syntheses.length ? 'Newest saved version' : 'No plan saved yet'}</option>
          {project.syntheses.map((s, i) => <option key={s.id} value={s.id}>Version {i + 1} · {fmtDateTime(s.createdAt)}</option>)}
          <option value="none">Notes only, no plan</option>
        </select>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button type="button" icon={<Download size={16} aria-hidden />} onClick={() => { download(`mythiq-lab-${slug(project.title)}.md`, md, 'text/markdown'); toast({ kind: 'success', title: 'Markdown downloaded' }) }}>Download .md</Button>
        <Button type="button" variant="outline" icon={<Copy size={16} aria-hidden />} onClick={copy}>Copy to clipboard</Button>
      </div>
      {error && <Alert>{error}</Alert>}
      <h3 className="mb-2 mt-4 font-display text-base font-bold">Preview</h3>
      <pre tabIndex={0} aria-label="Markdown preview" className="surface max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-2xl p-4 text-xs [overflow-wrap:anywhere]">{md}</pre>
    </div>
  )
}
