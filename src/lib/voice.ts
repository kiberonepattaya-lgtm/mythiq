/*
 * MYTHIQ voice: a tiny, framework-free wrapper around the Web Speech API (SpeechRecognition).
 *
 *   isVoiceSupported()                    -> true in Chrome / Edge (and other browsers that expose the API)
 *   const l = listen({ continuous, onInterim, onFinal, onError, onStart, onEnd })
 *   l.stop()                              -> stop and deliver what was heard so far;  l.abort() -> drop it
 *   matchCommand(transcript, commands)    -> best { id, phrase, score, rest } or null (fuzzy-ish)
 *   voiceErrorMessage(code)               -> a short, human message for a VoiceError code
 *
 * Single utterance (default): one phrase, then it ends by itself.
 * Continuous: keeps listening (and quietly restarts when the browser times out) until stop()/abort().
 * Only one recognizer runs at a time: starting a new one aborts the previous one.
 * Language is 'en-US'. The browser asks for microphone permission the first time; speech is processed by the
 * browser's own service (Chrome sends audio to its servers, so it needs a connection and https or localhost).
 *
 * matchCommand is generic so pages / games can reuse it, e.g. in-game commands:
 *   matchCommand(text, [{ id: 'pit', phrases: ['pit stop', 'box box'] }, { id: 'drs', phrases: ['drs', 'open drs'] },
 *                       { id: 'throttle', phrases: ['throttle up', 'faster'] }, { id: 'pause', phrases: ['pause'] }])
 * It normalises both sides (case, punctuation, filler words like "please"/"the", spelled letters "d r s" -> "drs"),
 * then prefers: exact phrase > phrase contained as whole words > phrase words found in order with small typos.
 * `rest` is what was said after the matched phrase ("search ancient egypt" -> rest "ancient egypt").
 */

/* ---------------------------------------------------------------- types */

export type VoiceError = 'not-allowed' | 'no-speech' | 'network' | 'audio-capture' | 'aborted' | 'unsupported' | 'other'

export interface ListenOptions {
  /** keep listening until stop() (default false: one utterance) */
  continuous?: boolean
  /** deliver partial results through onInterim (default true) */
  interim?: boolean
  /** BCP-47 language (default 'en-US') */
  lang?: string
  onStart?: () => void
  /** the text heard so far for the current phrase (not final yet) */
  onInterim?: (text: string) => void
  /** a finished phrase; `alternatives` holds the other guesses, best first (including `text`) */
  onFinal?: (text: string, confidence: number, alternatives: string[]) => void
  onError?: (code: VoiceError, message: string) => void
  /** always called once when listening is over (after stop, abort, error or the end of the utterance) */
  onEnd?: () => void
}

export interface Listener {
  stop: () => void
  abort: () => void
  readonly active: boolean
}

export interface VoiceCommand<Id extends string = string> { id: Id; phrases: string[] }
export interface CommandMatch<Id extends string = string> {
  id: Id
  /** the phrase that matched (as written in the command list) */
  phrase: string
  /** 0..1, 1 = exact */
  score: number
  /** normalised words said after the matched phrase ('' if none) */
  rest: string
}

/* ---------------------------------------------------------------- feature detection */

interface RecAlt { transcript: string; confidence: number }
interface RecResult { readonly isFinal: boolean; readonly length: number; [i: number]: RecAlt }
interface RecEvent { resultIndex: number; results: { readonly length: number; [i: number]: RecResult } }
interface Recognizer {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onstart: (() => void) | null
  onresult: ((e: RecEvent) => void) | null
  onerror: ((e: { error: string; message?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type RecognizerCtor = new () => Recognizer

function ctor(): RecognizerCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

/** True when this browser can do speech recognition (Chrome, Edge, Safari 14.1+). Hide voice UI otherwise. */
export function isVoiceSupported(): boolean {
  return ctor() !== null
}

/* ---------------------------------------------------------------- listening */

const MESSAGES: Record<VoiceError, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it from the icon in the address bar and try again.',
  'no-speech': 'I did not hear anything. Try again a little closer to the mic.',
  network: 'The speech service could not be reached. Voice needs an internet connection.',
  'audio-capture': 'No microphone was found.',
  aborted: 'Listening was cancelled.',
  unsupported: 'Voice is not supported in this browser. Try Chrome or Edge.',
  other: 'Voice stopped unexpectedly. Try again.',
}
export const voiceErrorMessage = (code: VoiceError): string => MESSAGES[code]

const toCode = (e: string): VoiceError =>
  e === 'not-allowed' || e === 'service-not-allowed' ? 'not-allowed'
    : e === 'no-speech' || e === 'network' || e === 'audio-capture' || e === 'aborted' ? e
      : 'other'

let current: { abort: () => void } | null = null

/** Start listening. Never throws: problems arrive through onError (then onEnd). */
export function listen(o: ListenOptions = {}): Listener {
  const C = ctor()
  let active = false
  if (!C) {
    queueMicrotask(() => { o.onError?.('unsupported', MESSAGES.unsupported); o.onEnd?.() })
    return { stop: () => {}, abort: () => {}, get active() { return false } }
  }
  current?.abort()

  let rec: Recognizer | null = null
  let wanted = true // false once stop()/abort() was called or a fatal error happened
  let ended = false
  let restarts = 0

  const finish = () => {
    if (ended) return
    ended = true
    active = false
    if (current === self) current = null
    o.onEnd?.()
  }

  const boot = () => {
    const r = new C()
    rec = r
    r.lang = o.lang ?? 'en-US'
    r.continuous = !!o.continuous
    r.interimResults = o.interim !== false
    r.maxAlternatives = 3
    r.onstart = () => { if (!active) { active = true; o.onStart?.() } }
    r.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        const best = res[0]
        if (!best) continue
        if (res.isFinal) {
          const alts: string[] = []
          for (let j = 0; j < res.length; j++) if (res[j]?.transcript) alts.push(res[j].transcript.trim())
          const text = best.transcript.trim()
          if (text) o.onFinal?.(text, best.confidence ?? 0, alts)
          restarts = 0
        } else interim += best.transcript
      }
      if (interim.trim()) o.onInterim?.(interim.trim())
    }
    r.onerror = (e) => {
      const code = toCode(e.error)
      // in continuous mode silence is normal: keep going instead of reporting it
      if (code === 'no-speech' && o.continuous && wanted) return
      if (code === 'aborted' && !wanted) return
      wanted = false
      o.onError?.(code, MESSAGES[code])
    }
    r.onend = () => {
      // browsers end continuous sessions after a while: restart quietly (bounded, so it cannot spin)
      if (o.continuous && wanted && restarts < 25) {
        restarts++
        try { boot(); return } catch { /* fall through */ }
      }
      finish()
    }
    try { r.start() } catch {
      wanted = false
      o.onError?.('other', MESSAGES.other)
      finish()
    }
  }

  const self = {
    stop: () => { wanted = false; try { rec?.stop() } catch { finish() } },
    abort: () => { wanted = false; try { rec?.abort() } catch { /* ignore */ } finish() },
    get active() { return active && !ended },
  }
  current = self
  boot()
  return self
}

/** Stop whatever recognizer is running (e.g. when a page unmounts). */
export function stopListening() {
  current?.abort()
}

/* ---------------------------------------------------------------- command matching */

const FILLER = new Set(['please', 'the', 'a', 'an', 'um', 'uh', 'hey', 'ok', 'okay', 'now', 'just', 'mythiq'])

/** Lowercase, strip accents and punctuation, drop filler words, join spelled letters ("d r s" -> "drs"). */
export function normalizeSpeech(text: string): string {
  const words = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/).filter((w) => w && !FILLER.has(w))
  const out: string[] = []
  let letters = ''
  for (const w of words) {
    if (w.length === 1 && /[a-z]/.test(w) && w !== 'a' && w !== 'i') { letters += w; continue }
    if (letters) { out.push(letters); letters = '' }
    out.push(w)
  }
  if (letters) out.push(letters)
  return out.join(' ')
}

/** Optimal string alignment distance, capped at 3. */
function dist(a: string, b: string): number {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > 2) return 3
  const m = a.length, n = b.length
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array<number>(n).fill(0)])
  for (let j = 0; j <= n; j++) d[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return Math.min(3, d[m][n])
}

/** Similarity of two words: 1 exact, plural/-ing forms 0.9, one typo 0.8 (4+ letters), two typos 0.65 (8+ letters). */
function wordSim(a: string, b: string): number {
  if (a === b) return 1
  const forms = (w: string) => [w, w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/ing$/, ''), w.replace(/ing$/, 'e')]
  if (a.length > 3 && b.length > 3) { const fb = forms(b); if (forms(a).some((x) => x.length > 2 && fb.includes(x))) return 0.9 }
  if (Math.min(a.length, b.length) < 4 || /\d/.test(a + b)) return 0
  const d = dist(a, b)
  if (d === 1) return 0.8
  if (d === 2 && Math.min(a.length, b.length) >= 8) return 0.65
  return 0
}

interface Scored { score: number; end: number }

/** Find the phrase words in the transcript words, in order. Returns the score and the index after the last match. */
function scorePhrase(said: string[], phrase: string[]): Scored | null {
  if (!phrase.length || !said.length) return null
  // exact, contiguous, whole words
  for (let i = 0; i + phrase.length <= said.length; i++) {
    if (phrase.every((w, k) => said[i + k] === w)) {
      const exact = said.length === phrase.length
      const extra = said.length - phrase.length
      return { score: exact ? 1 : Math.max(0.78, 0.94 - extra * 0.02), end: i + phrase.length }
    }
  }
  // fuzzy, in order (gaps allowed but cost a little)
  let pos = 0, total = 0, gaps = 0, first = -1
  for (const w of phrase) {
    let best = 0, at = -1
    for (let i = pos; i < said.length; i++) {
      const s = wordSim(said[i], w)
      if (s > best) { best = s; at = i }
      if (s === 1) break
    }
    if (at < 0 || best < 0.6) return null
    if (first < 0) first = at
    else gaps += at - pos
    total += best
    pos = at + 1
  }
  const avg = total / phrase.length
  const extra = said.length - phrase.length
  const score = avg * 0.9 - gaps * 0.05 - Math.max(0, extra) * 0.02
  return { score: Math.max(0, score), end: pos }
}

/**
 * Best command for a transcript, or null when nothing scores at least `minScore` (default 0.6).
 * Ties go to the longer phrase ("real or fake" beats "real").
 */
export function matchCommand<Id extends string>(transcript: string, commands: VoiceCommand<Id>[], minScore = 0.6): CommandMatch<Id> | null {
  const said = normalizeSpeech(transcript).split(' ').filter(Boolean)
  if (!said.length) return null
  let best: (CommandMatch<Id> & { len: number }) | null = null
  for (const c of commands) {
    for (const phrase of c.phrases) {
      const p = normalizeSpeech(phrase).split(' ').filter(Boolean)
      let s = scorePhrase(said, p)
      // run-together words: "pitstop" / "pit-stop" still match "pit stop"
      if (!s && p.length > 1) {
        const joined = p.join('')
        const at = said.findIndex((w) => w === joined || (w.length >= 6 && wordSim(w, joined) >= 0.8))
        if (at >= 0) s = { score: said.length === 1 ? 0.92 : 0.85, end: at + 1 }
      }
      if (!s || s.score < minScore) continue
      const better = !best || s.score > best.score + 1e-9 || (Math.abs(s.score - best.score) < 1e-9 && p.length > best.len)
      if (better) best = { id: c.id, phrase, score: s.score, rest: said.slice(s.end).join(' '), len: p.length }
    }
  }
  return best && { id: best.id, phrase: best.phrase, score: best.score, rest: best.rest }
}
