import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Mic, MicOff, X } from 'lucide-react'
import { useNavigate, useRoute } from '../lib/router'
import { useVoice } from '../lib/useVoice'
import { matchCommand, normalizeSpeech, type CommandMatch, type VoiceCommand } from '../lib/voice'
import { usePrefs } from '../state/prefs'
import { useToast } from '../state/toast'
import { useCalm } from '../lib/fx'
import { ASK_GUIDE_EVENT } from './Assistant'

type CmdId =
  | 'games' | 'f1' | 'plane' | 'trivia' | 'realfake' | 'mystery' | 'daily' | 'quests' | 'home' | 'library' | 'discover' | 'profile' | 'cabinet'
  | 'back' | 'down' | 'up' | 'top' | 'bottom' | 'dark' | 'light' | 'help' | 'cancel' | 'search'

interface Cmd extends VoiceCommand<CmdId> { say: string; does: string; to?: string }

/** Site voice commands. `say` is what the help list shows; `phrases` is what is matched (fuzzy, see lib/voice). */
export const VOICE_COMMANDS: Cmd[] = [
  { id: 'games', to: '/game', say: 'open games / play', does: 'Fly & Drive game', phrases: ['games', 'game', 'play', 'play a game', 'fly and drive', 'racing'] },
  { id: 'f1', to: '/game?v1=f1', say: 'formula one', does: 'Formula 1 game', phrases: ['formula one', 'formula 1', 'f1', 'f one', 'race car', 'drive'] },
  { id: 'plane', to: '/game?v1=plane', say: 'plane', does: 'Plane game', phrases: ['plane', 'airplane', 'aeroplane', 'fly', 'flight', 'fly a plane', 'flight simulator'] },
  { id: 'trivia', to: '/trivia', say: 'trivia', does: 'Trivia Arena', phrases: ['trivia', 'trivia arena', 'quiz'] },
  { id: 'realfake', to: '/real-or-fake', say: 'real or fake', does: 'Real or Fake', phrases: ['real or fake', 'real fake', 'true or false'] },
  { id: 'mystery', to: '/mystery', say: 'mystery', does: 'Mystery Lab', phrases: ['mystery', 'mystery lab', 'mysteries'] },
  { id: 'daily', to: '/daily', say: 'daily', does: 'Daily Challenge', phrases: ['daily', 'daily challenge', 'challenge'] },
  { id: 'quests', to: '/quests', say: 'quests', does: 'Quests', phrases: ['quests', 'quest', 'missions'] },
  { id: 'home', to: '/', say: 'home', does: 'Home page', phrases: ['home', 'home page', 'start page', 'go home', 'main page'] },
  { id: 'library', to: '/library', say: 'library', does: 'Library', phrases: ['library', 'all facts'] },
  { id: 'discover', to: '/discover', say: 'discover', does: 'Discover', phrases: ['discover', 'random facts', 'explore'] },
  { id: 'profile', to: '/profile', say: 'profile', does: 'Profile', phrases: ['profile', 'my profile'] },
  { id: 'cabinet', to: '/cabinet', say: 'cabinet', does: 'Your Cabinet', phrases: ['cabinet', 'my cabinet', 'dashboard'] },
  { id: 'search', say: 'search <words>', does: 'Search the Library', phrases: ['search', 'search for', 'find', 'look up', 'look for'] },
  { id: 'back', say: 'go back', does: 'Previous page', phrases: ['go back', 'back', 'previous page'] },
  { id: 'down', say: 'scroll down', does: 'Scroll down', phrases: ['scroll down', 'page down', 'down'] },
  { id: 'up', say: 'scroll up', does: 'Scroll up', phrases: ['scroll up', 'page up', 'up'] },
  { id: 'top', say: 'scroll to top', does: 'Jump to the top', phrases: ['scroll to top', 'to the top', 'top'] },
  { id: 'bottom', say: 'scroll to bottom', does: 'Jump to the bottom', phrases: ['scroll to bottom', 'to the bottom', 'bottom'] },
  { id: 'dark', say: 'dark mode', does: 'Dark theme', phrases: ['dark mode', 'dark theme', 'night mode', 'dark'] },
  { id: 'light', say: 'light mode', does: 'Light theme', phrases: ['light mode', 'light theme', 'day mode', 'light'] },
  { id: 'help', say: 'help', does: 'Show this list', phrases: ['help', 'what can i say', 'commands', 'voice commands'] },
  { id: 'cancel', say: 'cancel', does: 'Stop listening', phrases: ['cancel', 'stop', 'never mind', 'nevermind'] },
]

const NAV_PREFIX = /^(open|go to|goto|take me to|navigate to|show me|show|launch|bring me to|i want to go to)\s+/
const QUESTION = /^(what|why|how|who|when|where|which|is|are|was|were|does|do|did|can|could|tell me)\b/
const SEARCH = /^(search for|search|find me|find|look up|look for)\s+(.+)$/

/** Global voice navigation: header mic button + "V" shortcut + listening overlay + help list. Renders nothing where unsupported. */
export function VoiceButton() {
  const nav = useNavigate()
  const route = useRoute()
  const toast = useToast()
  const calm = useCalm()
  const { prefs, setMode } = usePrefs()
  const [help, setHelp] = useState(false)
  const [heard, setHeard] = useState('')

  const forcedDark = prefs.halloween || prefs.christmas || prefs.scene !== 'default'

  const run = (text: string, alts: string[]) => {
    setHeard(text)
    const title = `Heard “${text}”`
    const say = (what: string) => toast({ kind: 'info', title, text: what })
    const candidates = [text, ...alts.filter((a) => a && a !== text)]

    // "search ancient egypt" -> /library?q=ancient egypt
    for (const c of candidates) {
      const m = SEARCH.exec(normalizeSpeech(c))
      if (m && m[2].trim()) {
        const q = m[2].trim()
        nav(`/library?q=${encodeURIComponent(q)}`)
        return say(`Searching the Library for “${q}”`)
      }
    }

    let hit: CommandMatch<CmdId> | null = null
    for (const c of candidates) {
      const said = normalizeSpeech(c).replace(NAV_PREFIX, '')
      const m = matchCommand(said, VOICE_COMMANDS)
      // a long sentence or a question that merely contains a command word ("what is the dark side of the moon") is not a command
      const extra = said.split(' ').length - normalizeSpeech(m?.phrase ?? '').split(' ').length
      if (m && extra <= 2 && !(QUESTION.test(said) && extra > 0)) { hit = m; break }
    }
    if (!hit) {
      const words = normalizeSpeech(text).split(' ').filter(Boolean)
      if (words.length >= 2) {
        window.dispatchEvent(new CustomEvent(ASK_GUIDE_EVENT, { detail: { text } }))
        return say('Not a command, so I asked the guide.')
      }
      return toast({ kind: 'info', title: 'Didn’t catch that', text: 'Say “help” to see what you can say.' })
    }

    const cmd = VOICE_COMMANDS.find((c) => c.id === hit.id)!
    const step = () => Math.round(window.innerHeight * 0.8)
    const behavior: ScrollBehavior = calm ? 'auto' : 'smooth'
    switch (cmd.id) {
      case 'search': return say('Say “search” and then what to look for, e.g. “search sharks”.')
      case 'back': window.history.back(); return say('Going back')
      case 'down': window.scrollBy({ top: step(), behavior }); return say('Scrolling down')
      case 'up': window.scrollBy({ top: -step(), behavior }); return say('Scrolling up')
      case 'top': window.scrollTo({ top: 0, behavior }); return say('Back to the top')
      case 'bottom': window.scrollTo({ top: document.documentElement.scrollHeight, behavior }); return say('Down to the bottom')
      case 'dark': setMode('dark'); return say('Dark mode on')
      case 'light': setMode('light'); return say(forcedDark ? 'Light mode saved. The current seasonal theme or scene stays dark.' : 'Light mode on')
      case 'help': setHelp(true); return
      case 'cancel': return say('Okay, cancelled')
      default:
        if (cmd.to) { nav(cmd.to); return say(`Opening ${cmd.does}`) }
    }
  }
  const runRef = useRef(run)
  runRef.current = run

  const voice = useVoice({
    onFinal: (text, alts) => runRef.current(text, alts),
    onError: (code, message) => { if (code !== 'aborted') toast({ kind: 'info', title: 'Voice', text: message }) },
  })
  const { toggle, stop, listening, supported } = voice
  const start = useCallback(() => { setHeard(''); toggle() }, [toggle])

  // "V" (when not typing) starts / stops listening. Off on the game page, where keys belong to the game.
  const onGame = route.parts[0] === 'game'
  useEffect(() => {
    if (!supported) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (listening) stop(); setHelp(false); return }
      if ((e.key !== 'v' && e.key !== 'V') || e.ctrlKey || e.metaKey || e.altKey || e.repeat || onGame) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      e.preventDefault()
      start()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [supported, listening, stop, start, onGame])

  const helpClose = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (help) helpClose.current?.focus() }, [help])

  if (!supported) return null

  return (
    <>
      <button
        onClick={start}
        aria-pressed={listening}
        aria-label={listening ? 'Stop voice commands' : 'Voice commands (press V)'}
        title={listening ? 'Listening… click to stop' : 'Voice commands (V)'}
        className={`relative rounded-lg p-2 transition-colors hover:bg-fg/10 ${listening ? 'bg-accent/15 text-accent2' : 'text-muted hover:text-fg'}`}
      >
        {listening && <span aria-hidden className="absolute inset-1 rounded-lg bg-accent/30 motion-safe:animate-ping" />}
        {listening ? <MicOff size={19} className="relative" /> : <Mic size={19} />}
      </button>

      <AnimatePresence>
        {listening && (
          <motion.div
            key="voice-listening"
            role="status" aria-live="polite"
            initial={calm ? { opacity: 0 } : { opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="surface fixed left-1/2 top-20 z-[85] flex w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 items-center gap-3 !bg-bg2 px-4 py-3 shadow-2xl"
            style={{ borderRadius: '1.1rem' }}
          >
            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-onaccent">
              <span aria-hidden className="absolute inset-0 rounded-full bg-accent/50 motion-safe:animate-ping" />
              <Mic size={17} className="relative" />
            </span>
            <span className="min-w-0 flex-1 text-sm">
              <span className="block font-display font-semibold">{voice.interim ? `“${voice.interim}”` : 'Listening…'}</span>
              <span className="block text-xs text-muted">Try “open games”, “search sharks” or “help”. Esc to stop.</span>
            </span>
            <button onClick={stop} aria-label="Stop listening" className="rounded-full p-1.5 text-muted hover:bg-fg/10 hover:text-fg"><X size={16} /></button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {help && (
          <motion.div
            key="voice-help"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[86] flex items-start justify-center bg-black/50 px-4 pt-[10vh] backdrop-blur-sm"
            onMouseDown={(e) => { if (e.target === e.currentTarget) setHelp(false) }}
          >
            <motion.section
              role="dialog" aria-modal="true" aria-labelledby="voice-help-title"
              initial={calm ? false : { y: -12, scale: 0.98 }} animate={{ y: 0, scale: 1 }}
              className="surface max-h-[75vh] w-full max-w-md overflow-y-auto !bg-bg2 p-5 shadow-2xl"
              style={{ borderRadius: '1.5rem' }}
            >
              <div className="mb-3 flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/20 text-accent2"><Mic size={17} /></span>
                <h2 id="voice-help-title" className="flex-1 font-display text-lg font-bold">Voice commands</h2>
                <button ref={helpClose} onClick={() => setHelp(false)} aria-label="Close voice commands" className="rounded-full p-1.5 text-muted hover:bg-fg/10 hover:text-fg"><X size={17} /></button>
              </div>
              <p className="mb-3 text-sm text-muted">Press <kbd className="rounded border border-line px-1.5">V</kbd> or the mic in the header, then say:</p>
              <ul className="grid gap-1.5 text-sm">
                {VOICE_COMMANDS.map((c) => (
                  <li key={c.id} className="flex items-baseline justify-between gap-3 rounded-xl bg-fg/5 px-3 py-2">
                    <span className="font-medium">“{c.say}”</span>
                    <span className="text-right text-xs text-muted">{c.does}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted">Anything else goes to the MYTHIQ guide.{heard ? ` Last heard: “${heard}”.` : ''}</p>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
