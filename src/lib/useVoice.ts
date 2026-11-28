import { useCallback, useEffect, useRef, useState } from 'react'
import { isVoiceSupported, listen, voiceErrorMessage, type Listener, type VoiceError } from './voice'

export interface UseVoiceOptions {
  continuous?: boolean
  onFinal?: (text: string, alternatives: string[]) => void
  onError?: (code: VoiceError, message: string) => void
}

/** React wrapper around lib/voice: listening state, the interim transcript and start / stop / toggle. */
export function useVoice(o: UseVoiceOptions = {}) {
  const [supported] = useState(isVoiceSupported)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string | null>(null)
  const opts = useRef(o)
  opts.current = o
  const l = useRef<Listener | null>(null)

  const stop = useCallback(() => { l.current?.stop() }, [])
  const start = useCallback(() => {
    if (!supported) { setError(voiceErrorMessage('unsupported')); return }
    setError(null)
    setInterim('')
    l.current = listen({
      continuous: opts.current.continuous,
      onStart: () => setListening(true),
      onInterim: setInterim,
      onFinal: (text, _c, alts) => { setInterim(''); opts.current.onFinal?.(text, alts) },
      onError: (code, msg) => {
        if (code === 'aborted') return
        setError(msg)
        opts.current.onError?.(code, msg)
      },
      onEnd: () => { setListening(false); setInterim(''); l.current = null },
    })
    setListening(true)
  }, [supported])
  const toggle = useCallback(() => (l.current ? stop() : start()), [start, stop])

  useEffect(() => () => l.current?.abort(), [])

  return { supported, listening, interim, error, start, stop, toggle }
}
