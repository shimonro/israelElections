import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { ui } from './i18n'

const TRACK = '/music/times-they-are-a-changin.mp3'

/* v8 ignore next -- the default toggle is only reachable without a provider, where the button is disabled */
const SoundContext = createContext({ on: false, available: false, toggle: () => {} })

/** Holds the one audio element for the whole site; sound starts off on every visit. */
export function SoundProvider({ children }: { children: React.ReactNode }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [on, setOn] = useState(false)
  const [available, setAvailable] = useState(__HAS_MUSIC__)

  useEffect(() => {
    const el = audio.current
    if (!el) return
    if (on) el.play().catch(() => setOn(false))
    else el.pause()
  }, [on])

  return (
    <SoundContext.Provider value={{ on, available, toggle: () => setOn((v) => !v) }}>
      {children}
      {__HAS_MUSIC__ && (
        <audio
          ref={audio}
          src={TRACK}
          loop
          preload="none"
          onError={() => {
            setAvailable(false)
            setOn(false)
          }}
        />
      )}
    </SoundContext.Provider>
  )
}

/** The speaker icon in the top menu: grey while sound is off, which is the default. */
export function SoundButton({ lang }: { lang: string }) {
  const { on, available, toggle } = useContext(SoundContext)
  const s = ui(lang)
  const label = !available ? s.soundMissing : on ? s.soundOff : s.soundOn
  return (
    <button className="sound" onClick={toggle} aria-pressed={on} disabled={!available} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" />
        {on ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
      </svg>
    </button>
  )
}
