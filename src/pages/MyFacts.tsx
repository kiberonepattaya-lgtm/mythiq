import { useState } from 'react'
import { motion } from 'framer-motion'
import { Crown, Download, Lock, Pencil, PenLine, Plus, Trash2 } from 'lucide-react'
import { Button, EmptyState, Eyebrow, LinkButton, Page } from '../components/ui'
import { CatIcon } from '../components/CatIcon'
import { CATEGORIES } from '../data/categories'
import type { CategoryId } from '../data/types'
import { usePro } from '../state/pro'
import { useToast } from '../state/toast'
import { openUpsell } from '../components/Ads'
import { download, factsToMarkdown } from '../lib/exportData'

const field = 'w-full rounded-xl border border-line bg-fg/5 px-4 py-2.5 text-sm outline-none focus:border-accent'

export default function MyFacts() {
  const { isPro, customFacts, addFact, updateFact, deleteFact } = usePro()
  const toast = useToast()
  const [editing, setEditing] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [source, setSource] = useState('')
  const [cat, setCat] = useState<CategoryId>('science')
  const [err, setErr] = useState<string | null>(null)

  const reset = () => { setEditing(null); setTitle(''); setBody(''); setSource(''); setErr(null) }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!isPro) return openUpsell('your own facts')
    const t = title.trim()
    const b = body.trim()
    if (t.length < 4) return setErr('Give your fact a title (at least 4 characters).')
    if (b.length < 15) return setErr('Write the fact itself (at least 15 characters).')
    const data = { cat, title: t.slice(0, 120), body: b.slice(0, 1200), source: source.trim().slice(0, 200) }
    if (editing) { updateFact(editing, data); toast({ kind: 'success', title: 'Fact updated' }) }
    else { addFact(data); toast({ kind: 'success', title: 'Fact saved', text: 'It lives on this device.' }) }
    reset()
  }

  const edit = (id: string) => {
    const f = customFacts.find((x) => x.id === id)
    if (!f) return
    setEditing(id); setTitle(f.title); setBody(f.body); setSource(f.source); setCat(f.cat); setErr(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <Page>
      <div className="mb-10">
        <Eyebrow className="mb-3">Pro · Create</Eyebrow>
        <h1 className="display-l">My <span className="text-gradient">facts</span></h1>
        <p className="mt-3 max-w-xl text-muted">Write down the amazing things you learn, with a source, and keep them in your own collection.</p>
      </div>

      {!isPro && (
        <div className="surface glow mb-8 flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/20 text-accent2"><Lock size={22} /></div>
            <div><p className="font-display text-lg font-bold">Creating facts is a Pro feature</p><p className="text-sm text-muted">{customFacts.length ? 'Your saved facts are safe — upgrade to edit or add more.' : 'Start a free trial to try it.'}</p></div>
          </div>
          <LinkButton to="/pro" icon={<Crown size={16} />}>See Pro</LinkButton>
        </div>
      )}

      {customFacts.length > 0 && (
        <div className="mb-6 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon={<Download size={15} />} onClick={() => (isPro ? download('my-mythiq-facts.md', factsToMarkdown('My MYTHIQ facts', customFacts), 'text/markdown') : openUpsell('exporting your facts'))}>Export Markdown</Button>
          <Button variant="outline" size="sm" icon={<Download size={15} />} onClick={() => (isPro ? download('my-mythiq-facts.json', JSON.stringify(customFacts, null, 2), 'application/json') : openUpsell('exporting your facts'))}>Export JSON</Button>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[22rem_1fr]">
        <form onSubmit={submit} className="surface h-fit space-y-3 rounded-3xl p-6" noValidate>
          <h2 className="flex items-center gap-2 font-display text-xl font-bold"><PenLine size={18} className="text-accent2" /> {editing ? 'Edit fact' : 'New fact'}</h2>
          <label className="block text-xs font-medium text-muted">Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Octopuses have three hearts" className={`${field} mt-1`} disabled={!isPro} />
          </label>
          <label className="block text-xs font-medium text-muted">Category
            <select value={cat} onChange={(e) => setCat(e.target.value as CategoryId)} className={`${field} mt-1`} disabled={!isPro}>
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="block text-xs font-medium text-muted">The fact
            <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1200} rows={5} placeholder="Two pump blood through the gills, one around the body…" className={`${field} mt-1 resize-y`} disabled={!isPro} />
          </label>
          <label className="block text-xs font-medium text-muted">Source (optional)
            <input value={source} onChange={(e) => setSource(e.target.value)} maxLength={200} placeholder="Book, article or link" className={`${field} mt-1`} disabled={!isPro} />
          </label>
          {err && <p role="alert" className="text-sm text-bad">{err}</p>}
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" icon={isPro ? <Plus size={16} /> : <Lock size={16} />}>{isPro ? (editing ? 'Save changes' : 'Add fact') : 'Unlock to add'}</Button>
            {editing && <Button type="button" variant="ghost" onClick={reset}>Cancel</Button>}
          </div>
        </form>

        <div>
          {customFacts.length === 0 ? (
            <EmptyState icon={<PenLine size={26} />} title="No facts yet" text="Your own facts will appear here. Add the first one from the form." />
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {customFacts.map((f) => {
                const c = CATEGORIES.find((x) => x.id === f.cat)
                return (
                  <motion.li key={f.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="surface flex flex-col rounded-3xl p-5">
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-accent2"><CatIcon cat={f.cat} size={13} /> {c?.name}</p>
                    <h3 className="font-display text-lg font-bold">{f.title}</h3>
                    <p className="mt-2 flex-1 whitespace-pre-wrap text-sm text-muted">{f.body}</p>
                    {f.source && <p className="mt-3 text-xs text-muted/80">Source: {f.source}</p>}
                    <div className="mt-4 flex gap-1">
                      <button onClick={() => (isPro ? edit(f.id) : openUpsell('editing your facts'))} aria-label={`Edit ${f.title}`} className="rounded-full p-2 text-muted hover:bg-fg/10 hover:text-fg"><Pencil size={16} /></button>
                      <button onClick={() => { deleteFact(f.id); if (editing === f.id) reset(); toast({ kind: 'info', title: 'Fact deleted' }) }} aria-label={`Delete ${f.title}`} className="rounded-full p-2 text-muted hover:bg-bad/15 hover:text-bad"><Trash2 size={16} /></button>
                    </div>
                  </motion.li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </Page>
  )
}
