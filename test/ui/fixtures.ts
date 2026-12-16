// Small made-up countries for the Landing and App tests, so they do not depend on the real data.
import type { CountryMeta } from '../../src/data'

const blocs = [{ key: 'left', hue: 0, color: '#ef4444' }, { key: 'right', hue: 220, color: '#3b82f6' }]

const meta = (code: string, slug: string, extra: Partial<CountryMeta>): CountryMeta => ({
  code,
  slug,
  name: { en: slug[0].toUpperCase() + slug.slice(1) },
  languages: ['en'],
  emblem: null,
  years: [1950, 2020],
  chamber: { en: 'Senate' },
  blocs,
  latest: {
    year: 2020,
    seats: 10,
    results: [
      { id: 1, name: { en: 'Reds' }, seats: 6, bloc: 'left' },
      { id: 2, name: { en: 'Blues' }, seats: 4, bloc: 'right' },
    ],
  },
  ...extra,
})

export const fixtureCountries: CountryMeta[] = [
  // Has a flag and an emblem, and names in Hebrew.
  meta('aa', 'alpha', { name: { en: 'Alpha', he: 'ב' }, languages: ['en', 'he'], emblem: '/e/aa.png', flag: '/f/aa.png', chamber: { en: 'Senate', he: 'הסנאט' }, years: [1950, 2020] }),
  // Has neither a flag nor an emblem, and only English names.
  meta('bb', 'beta', { languages: ['en', 'hu'], chamber: { en: 'Assembly' }, years: [1990, 2022] }),
  // Has a flag but no emblem.
  meta('cc', 'gamma', { name: { en: 'Gamma', he: 'א' }, languages: ['en', 'fr'], flag: '/f/cc.png', chamber: { en: 'House', he: 'הבית' }, years: [1948, 2018] }),
  // The target of the legacy "/#2026" links.
  meta('il', 'israel', { chamber: { en: 'Knesset' }, years: [1949, 2022] }),
]
