import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Compass, HelpCircle, Mic, MicOff, Send, Sparkles, X } from 'lucide-react'
import { HELP, TOUR, type HelpTopic } from '../data/help'
import { useNavigate, useRoute } from '../lib/router'
import { newMemory, respond } from '../lib/botbrain'
import { useVoice } from '../lib/useVoice'

interface Msg { from: 'bot' | 'me'; text: string[]; link?: { to: string; label: string }; actions?: { to: string; label: string }[] }

/** Other parts of the app (e.g. voice navigation) can hand a question to the guide with this event: detail = { text }. */
export const ASK_GUIDE_EVENT = 'mythiq:ask-guide'

const SEEN = 'mythiq:guide-seen'

/** Built-in help guide: pick a topic, ask a question or take a short tour. Free text is answered by the offline knowledge engine (lib/botbrain). This is only a help widget: the community chat is real players only. */
export function Assistant() {
  const [open, setOpen] = useState(false)
  const [nudge, setNudge] = useState(false)
  const [q, setQ] = useState('')
  const [tour, setTour] = useState<number | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([{ from: 'bot', text: ['Hi! I’m the MYTHIQ guide. I can show you how everything works.', 'Pick a topic below, ask me a question (try “how do I get Pro?” or “did you know”), or take the quick tour.', 'I’m a built-in guide with a keyword engine, not an AI, and I work offline.'] }])
  const nav = useNavigate()
  const { parts } = useRoute()
  const end = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const brain = useRef(newMemory())

  const pageTopic = useMemo(() => HELP.find((t) => t.page === (parts[0] ?? '')), [parts])

  useEffect(() => {
    try { if (!localStorage.getItem(SEEN)) { const id = window.setTimeout(() => setNudge(true), 4000); return () => window.clearTimeout(id) } } catch { /* ignore */ }
  }, [])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs, open])
  useEffect(() => {
    if (!open) return
    input.current?.focus()
    const on = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [open])

  const markSeen = () => { setNudge(false); try { localStorage.setItem(SEEN, '1') } catch { /* ignore */ } }
  const toggle = () => { markSeen(); setOpen((o) => !o) }

  const showTopic = (t: HelpTopic, asked?: string) =>
    setMsgs((m) => [...m, ...(asked ? [{ from: 'me', text: [asked] } as Msg] : []), { from: 'bot', text: t.steps, link: t.link }])

  const msgsRef = useRef(msgs)
  msgsRef.current = msgs
  const send = (raw: string) => {
    const text = raw.trim()
    if (!text) return
    setQ('')
    // context = the person's last few questions (the current one is not in `msgs` yet)
    const history = msgsRef.current.filter((m) => m.from === 'me').map((m) => m.text[0]).slice(-3)
    const r = respond(text, { history, mem: brain.current })
    const lines = r.intent === 'start' ? [...r.lines, 'Or tap “Quick tour” below for a guided walk.'] : r.lines
    setMsgs((m) => [...m, { from: 'me', text: [text] }, { from: 'bot', text: lines, link: r.link, actions: r.actions }])
    if (r.nav) nav(r.nav)
  }
  const sendRef = useRef(send)
  sendRef.current = send
  const ask = (e: React.FormEvent) => { e.preventDefault(); send(q) }

  // talk to the guide: speech fills the box, then it is sent
  const voice = useVoice({ onFinal: (text) => sendRef.current(text) })
  const micToggle = () => { if (!voice.listening) setQ(''); voice.toggle() }
  const stopVoice = voice.stop
  useEffect(() => { if (!open) stopVoice() }, [open, stopVoice])

  // questions handed over from elsewhere (voice navigation that did not match a command)
  useEffect(() => {
    const on = (e: Event) => {
      const text = (e as CustomEvent<{ text?: string }>).detail?.text
      if (!text) return
      markSeen()
      setOpen(true)
      sendRef.current(text)
    }
    window.addEventListener(ASK_GUIDE_EVENT, on)
    return () => window.removeEventListener(ASK_GUIDE_EVENT, on)
  }, [])

  const startTour = () => {
    setTour(0)
    setMsgs((m) => [...m, { from: 'me', text: ['Start the quick tour'] }, { from: 'bot', text: [TOUR[0].text] }])
    nav(TOUR[0].to)
  }
  const stepTour = (dir: 1 | -1) => {
    const next = (tour ?? 0) + dir
    if (next < 0) return
    if (next >= TOUR.length) {
      setTour(null)
      setMsgs((m) => [...m, { from: 'bot', text: ['That’s the tour! Ask me anything any time.'] }])
      return
    }
    setTour(next)
    setMsgs((m) => [...m, { from: 'bot', text: [`Step ${next + 1} of ${TOUR.length}: ${TOUR[next].text}`] }])
    nav(TOUR[next].to)
  }

  return (
    <>
      <div className="fixed bottom-5 right-4 z-[55] flex flex-col items-end gap-2 sm:right-6">
        <AnimatePresence>
          {nudge && !open && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="surface relative max-w-[15rem] !bg-bg2 p-3 pr-8 text-sm shadow-xl" style={{ borderRadius: '1.1rem' }}>
              New here? I can show you around.
              <button onClick={markSeen} aria-label="Dismiss" className="absolute right-1.5 top-1.5 rounded-full p-1 text-muted hover:text-fg"><X size={14} /></button>
            </motion.div>
          )}
        </AnimatePresence>
        <button onClick={toggle} aria-expanded={open} aria-label={open ? 'Close the guide' : 'Open the guide'} className="btn-shine flex h-14 w-14 items-center justify-center rounded-full bg-accent text-onaccent shadow-xl glow-sm hover:brightness-110">
          {open ? <X size={24} /> : <HelpCircle size={26} />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.section
            role="dialog" aria-label="MYTHIQ guide"
            initial={{ opacity: 0, y: 20, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 14, scale: 0.97 }}
            className="surface fixed bottom-24 right-4 z-[56] flex max-h-[min(34rem,calc(100vh-7rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden !bg-bg2 shadow-2xl sm:right-6"
            style={{ borderRadius: '1.5rem' }}
          >
            <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/20 text-accent2"><Sparkles size={17} /></span>
              <div className="min-w-0 flex-1"><p className="font-display font-bold leading-tight">MYTHIQ guide</p><p className="text-xs text-muted">How to use the site</p></div>
              <button onClick={() => setOpen(false)} aria-label="Close" className="rounded-full p-1.5 text-muted hover:bg-fg/10 hover:text-fg"><X size={17} /></button>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
              {msgs.map((m, i) => (
                <div key={i} className={m.from === 'me' ? 'flex justify-end' : 'flex'}>
                  <div className={`max-w-[88%] space-y-1.5 rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${m.from === 'me' ? 'bg-accent text-onaccent' : 'bg-fg/[0.07]'}`}>
                    {m.text.map((t, j) => <p key={j}>{t}</p>)}
                    {m.link && <button onClick={() => { nav(m.link!.to); setOpen(false) }} className="mt-1 inline-flex items-center gap-1 font-semibold text-accent2 hover:underline">{m.link.label} <ArrowRight size={13} /></button>}
                    {m.actions && m.actions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Other games">
                        {m.actions.map((a) => <button key={a.to} onClick={() => { nav(a.to); setOpen(false) }} className="rounded-full border border-line bg-bg2/60 px-3 py-1 text-xs font-medium hover:border-accent hover:text-fg">{a.label}</button>)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {tour !== null && (
                <div className="flex gap-2">
                  <button onClick={() => stepTour(-1)} disabled={tour === 0} className="rounded-full border border-line px-3.5 py-1.5 text-sm disabled:opacity-40">Back</button>
                  <button onClick={() => stepTour(1)} className="rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-onaccent">{tour + 1 >= TOUR.length ? 'Finish' : 'Next'}</button>
                </div>
              )}
              <div ref={end} />
            </div>

            <div className="border-t border-line px-3 pb-3 pt-2.5">
              <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Help topics">
                {pageTopic && <button onClick={() => showTopic(pageTopic, `Help with this page`)} className="shrink-0 rounded-full border border-accent bg-accent/15 px-3 py-1.5 text-xs font-medium">This page</button>}
                <button onClick={startTour} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line px-3 py-1.5 text-xs font-medium hover:border-fg/30"><Compass size={12} /> Quick tour</button>
                {HELP.map((t) => <button key={t.id} onClick={() => showTopic(t, t.title)} className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs hover:border-fg/30">{t.title}</button>)}
              </div>
              <form onSubmit={ask} className="flex gap-2">
                <input ref={input} value={voice.listening && voice.interim ? voice.interim : q} onChange={(e) => setQ(e.target.value)} readOnly={voice.listening} placeholder={voice.listening ? 'Listening… speak now' : 'Ask: how do I get Pro?'} aria-label="Ask the guide" className={`min-w-0 flex-1 rounded-full border bg-fg/5 px-4 py-2.5 text-sm outline-none focus:border-accent ${voice.listening ? 'border-accent' : 'border-line'}`} />
                {voice.supported && (
                  <button type="button" onClick={micToggle} aria-pressed={voice.listening} aria-label={voice.listening ? 'Stop listening' : 'Ask by voice'} title={voice.listening ? 'Stop listening' : 'Ask by voice'}
                    className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors ${voice.listening ? 'border-accent bg-accent/20 text-fg' : 'border-line text-muted hover:border-fg/30 hover:text-fg'}`}>
                    {voice.listening && <span aria-hidden className="absolute inset-0 rounded-full bg-accent/40 motion-safe:animate-ping" />}
                    {voice.listening ? <MicOff size={16} className="relative" /> : <Mic size={16} />}
                  </button>
                )}
                <button type="submit" aria-label="Send" disabled={!q.trim() || voice.listening} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-onaccent disabled:opacity-40"><Send size={16} /></button>
              </form>
              {voice.supported && (voice.listening || voice.error) && (
                <p role="status" className={`mt-1.5 flex items-center gap-1.5 px-2 text-xs ${voice.error && !voice.listening ? 'text-bad' : 'text-muted'}`}>
                  {voice.listening ? <><span aria-hidden className="h-2 w-2 rounded-full bg-accent motion-safe:animate-pulse" /> Listening… say your question.</> : voice.error}
                </p>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  )
}
