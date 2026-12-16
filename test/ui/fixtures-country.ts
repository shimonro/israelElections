import type { Country, Party, Term } from '../../src/data'

export const party = (id: string | number, en: string, seats: number, bloc: string, he?: string): Party => ({
  id,
  name: he ? { en, he } : { en },
  seats,
  bloc,
})

const term = (t: Partial<Term> & Pick<Term, 'term' | 'year' | 'pm'>): Term => ({
  seats: 20,
  results: [party('red', 'Reds', 12, 'left', 'אדומים'), party(7, 'Blues', 8, 'right', 'כחולים')],
  ...t,
})

/**
 * A seven-term country. Years 2000, 2002, 2002, 2006, 2008, 2010, 2012 (so slugs are
 * 2000, 2002, 2002-2, 2006, ...). At a timeline width of 800 its year ticks sit on indexes 0, 3 and 6.
 */
export function makeCountry(overrides: Partial<Country> = {}): Country {
  return {
    meta: {
      code: 'xx',
      slug: 'xx',
      name: { en: 'Xland', he: 'איקסלנד' },
      languages: ['en', 'he'],
      emblem: null,
    },
    chamber: { en: 'Parliament', he: 'הפרלמנט' },
    termLabel: { en: 'Term', he: 'קדנציה' },
    blocs: [
      { key: 'left', name: { en: 'Left', he: 'שמאל' }, hue: 0 },
      { key: 'right', name: { en: 'Right', he: 'ימין' }, hue: 200 },
    ],
    pms: {
      anna: { name: { en: 'Anna Maria Baker', he: 'אנה בייקר' }, photo: '/countries/xx/anna.jpg' },
      ludwig: { name: { en: 'Ludwig van Beethoven' } },
      cher: { name: { en: 'Cher' } },
    },
    terms: [
      term({ term: 1, year: 2000, pm: 'anna', government: 1 }),
      term({ term: 2, year: 2002, pm: 'ludwig', government: 'Cabinet Two' }),
      term({ term: 2, year: 2002, pm: 'cher', government: { en: 'Coalition', he: 'קואליציה' }, note: { en: 'Snap election', he: 'בחירות מוקדמות' } }),
      term({ term: 3, year: 2006, pm: 'anna', government: null }),
      term({ term: 4, year: 2008, pm: 'anna', government: 4 }),
      term({ term: 5, year: 2010, pm: 'anna', government: 5, results: [party('red', 'Reds', 5, 'left', 'אדומים'), party(7, 'Blues', 15, 'right', 'כחולים')] }),
      term({ term: 6, year: 2012, pm: 'anna', government: 6, results: [party('green', 'Greens', 20, 'left')] }),
    ],
    sources: [
      { label: 'Wikipedia', url: 'https://example.org/wiki' },
      { label: 'Official', url: 'https://example.org/official' },
    ],
    credits: ['Photo of Anna by Someone (CC BY)'],
    ...overrides,
  }
}

/** The same country with no government names at all, like a presidential system. */
export function withoutGovernments(country: Country): Country {
  return { ...country, terms: country.terms.map(({ government: _g, ...t }) => t) }
}
