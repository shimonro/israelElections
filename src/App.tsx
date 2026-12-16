import { Suspense, lazy, useEffect, useState } from 'react'
import CountryView from './CountryView'
import Landing from './Landing'
import { countries, loadCountry } from './data'
import type { Country } from './data'
import { usePath } from './nav'
import { SoundProvider } from './sound'

const Compare = lazy(() => import('./Compare'))

// The site launched as Israel only, at "/#<term>"; keep those links working.
if (location.pathname === '/' && /^#\d{4}/.test(location.hash)) history.replaceState(null, '', `/israel${location.hash.replace(/^(#\d{4})-k.*/, '$1')}`)

export default function App() {
  const path = usePath().replace(/\/$/, '')
  const meta = countries.find((c) => `/${c.slug}` === path)
  const [country, setCountry] = useState<Country | null>(null)

  useEffect(() => {
    // A slow load of a country the visitor has already left must not replace the one they opened since.
    let current = true
    if (meta) loadCountry(meta.code).then((c) => current && setCountry(c))
    return () => {
      current = false
    }
  }, [meta])

  return (
    <SoundProvider>
      {path === '/compare' ? (
        <Suspense fallback={null}>
          <Compare />
        </Suspense>
      ) : !meta ? <Landing /> : country?.meta.code === meta.code ? <CountryView key={meta.code} country={country} /> : null}
    </SoundProvider>
  )
}
