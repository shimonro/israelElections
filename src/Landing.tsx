import { useEffect, useState } from 'react'
import { Hemicycle } from './charts'
import { RTL, countries, tr } from './data'
import { languageName, ui } from './i18n'
import { GlobeIcon } from './icons'
import { Link, navigate } from './nav'
import { SoundButton } from './sound'
import updated from './updated.json'

const LANGS = ['en', ...new Set(countries.flatMap((c) => c.languages).filter((l) => l !== 'en'))]

export default function Landing() {
  const [lang, setLang] = useState(() => LANGS.find((l) => navigator.language.startsWith(l)) ?? 'en')
  const s = ui(lang)
  const sorted = [...countries].sort((a, b) => tr(a.name, lang).localeCompare(tr(b.name, lang), lang))
  const updatedOn = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(updated.date))

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = RTL.has(lang) ? 'rtl' : 'ltr'
    document.title = s.siteTitle
  }, [lang, s])

  return (
    <div className="app landing">
      <header className="top">
        <div className="brand">
          <div>
            <h1>{s.siteTitle}</h1>
            <p>{s.siteIntro}</p>
            <p className="updated">{s.updated(updatedOn)}</p>
          </div>
        </div>
        <nav className="controls" aria-label="Menu">
          <Link className="button with-icon" href="/compare">
            <GlobeIcon /> {s.compare}
          </Link>
          <select className="picker" value="" onChange={(e) => e.target.value && navigate(`/${e.target.value}`)} aria-label={s.goTo}>
            <option value="">{s.goTo}</option>
            {sorted.map((c) => (
              <option key={c.code} value={c.slug}>
                {tr(c.name, lang)} ({tr(c.chamber, lang)} · {c.years[0]}–{c.years[1]})
              </option>
            ))}
          </select>
          <SoundButton lang={lang} />
          <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language">
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {languageName(l)}
              </option>
            ))}
          </select>
        </nav>
      </header>
      <ul className="country-grid">
        {countries.map((c) => (
          <li key={c.code}>
            <Link className="card country" href={`/${c.slug}`}>
              {c.flag && <img className="flag" src={c.flag} alt="" height="22" />}
              <div className="country-head">
                {c.emblem && <img src={c.emblem} alt="" height="56" />}
                <div>
                  <h2>{tr(c.name, lang)}</h2>
                  <p>
                    {tr(c.chamber, lang)} · {c.years[0]}–{c.years[1]}
                  </p>
                </div>
              </div>
              <Hemicycle results={c.latest.results} blocs={c.blocs} lang={lang} seats={c.latest.seats} />
              <span className="country-cta">
                {s.latest(c.latest.year)} <span aria-hidden>→</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <footer>
        v{__APP_VERSION__}
        {__APP_COMMIT__ && (
          <>
            {' · '}
            <a
              href={`https://github.com/shimonro/election-lapser/commit/${__APP_COMMIT__}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {__APP_COMMIT__}
            </a>
          </>
        )}
        {' · '}
        <a href="https://github.com/shimonro/election-lapser" target="_blank" rel="noopener noreferrer">
          GitHub
        </a>
      </footer>
    </div>
  )
}
