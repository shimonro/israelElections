import { afterEach, describe, expect, test, vi } from 'vitest'
import { RTL, blocColor, bySpectrum, countries, loadCountry, majorityOf, partyColor, termSlugs, tr } from '../../src/data'
import type { Bloc, Party, Term } from '../../src/data'
import { languageName, ui } from '../../src/i18n'

afterEach(() => vi.unstubAllGlobals())

const party = (id: string | number, bloc: string, seats = 1, color?: string): Party => ({ id, name: { en: String(id) }, seats, bloc, color })

describe('tr', () => {
  test('prefers the requested language, then English, then any language', () => {
    expect(tr({ en: 'Germany', de: 'Deutschland' }, 'de')).toBe('Deutschland')
    expect(tr({ en: 'Germany', de: 'Deutschland' }, 'he')).toBe('Germany')
    expect(tr({ de: 'Deutschland', fr: 'Allemagne' }, 'he')).toBe('Deutschland')
  })
  test('is an empty string without text', () => {
    expect(tr(undefined, 'en')).toBe('')
  })
  test('keeps an empty translation instead of falling back', () => {
    expect(tr({ en: 'x', he: '' }, 'he')).toBe('')
  })
})

test('right-to-left languages', () => {
  for (const l of ['he', 'ar', 'fa', 'ur', 'yi']) expect(RTL.has(l)).toBe(true)
  for (const l of ['en', 'hu', 'de']) expect(RTL.has(l)).toBe(false)
})

test('majority is more than half of the seats', () => {
  expect(majorityOf(120)).toBe(61)
  expect(majorityOf(121)).toBe(61)
  expect(majorityOf(1)).toBe(1)
})

describe('blocColor', () => {
  test('uses the bloc colour, else a colour from its hue', () => {
    const blocs: Bloc[] = [{ key: 'a', color: '#123456', hue: 10 }, { key: 'b', hue: 200 }, { key: 'c' }]
    expect(blocColor(blocs, 'a')).toBe('#123456')
    expect(blocColor(blocs, 'b')).toBe('hsl(200 70% 52%)')
    expect(blocColor(blocs, 'c')).toBe('hsl(0 70% 52%)')
    expect(blocColor(blocs, 'missing')).toBe('hsl(0 70% 52%)')
  })
})

describe('partyColor', () => {
  const blocs: Bloc[] = [{ key: 'flat', color: '#94a3b8' }, { key: 'hued', hue: 200, color: '#111111' }, { key: 'plain', hue: 100 }]

  test('keeps a party colour that is bright enough, in any hex case', () => {
    expect(partyColor(blocs, party(1, 'plain', 1, '#2563eb'))).toBe('#2563eb')
    expect(partyColor(blocs, party(1, 'plain', 1, '#FFFFFF'))).toBe('#FFFFFF')
  })
  test('lightens colours too dark for the dark background', () => {
    expect(partyColor(blocs, party(1, 'plain', 1, '#000000'))).toBe('rgb(115 115 115)')
    expect(partyColor(blocs, party(1, 'plain', 1, '#0A0A0A'))).toBe('rgb(120 120 120)')
    expect(partyColor(blocs, party(1, 'plain', 1, '#000080'))).toBe('rgb(115 115 185)')
    expect(partyColor(blocs, party(1, 'plain', 1, '#2c2c2c'))).toBe('rgb(139 139 139)')
    expect(partyColor(blocs, party(1, 'plain', 1, '#2e2e2e'))).toBe('#2e2e2e')
    expect(partyColor(blocs, party(1, 'plain', 1, '#1e3a8a'))).toBe('#1e3a8a')
  })
  test('returns colours that are not 6-digit hex as they are', () => {
    expect(partyColor(blocs, party(1, 'plain', 1, 'black'))).toBe('black')
    expect(partyColor(blocs, party(1, 'plain', 1, '#000'))).toBe('#000')
    expect(partyColor(blocs, party(1, 'plain', 1, 'rgb(0 0 0)'))).toBe('rgb(0 0 0)')
  })
  test('a party of a bloc with a colour but no hue gets the bloc colour', () => {
    expect(partyColor(blocs, party('x', 'flat'))).toBe('#94a3b8')
    expect(partyColor(blocs, party(7, 'flat'))).toBe('#94a3b8')
  })
  test('a party colour wins over its bloc colour', () => {
    expect(partyColor(blocs, party('x', 'flat', 1, '#ffffff'))).toBe('#ffffff')
  })

  const parse = (c: string) => {
    const m = c.match(/^hsl\((-?\d+) (\d+)% (\d+)%\)$/)
    expect(m, c).not.toBeNull()
    return m!.slice(1).map(Number)
  }
  test('other parties get a stable shade near their bloc hue', () => {
    const ids: (string | number)[] = [0, 1, 2, 99, 12345, '', 'a', 'cdu', 'spd', 'some-long-party-id']
    for (const id of ids) {
      for (const bloc of ['hued', 'plain']) {
        const base = blocs.find((b) => b.key === bloc)!.hue!
        const color = partyColor(blocs, party(id, bloc))
        const [h, s, l] = parse(color)
        expect(h).toBeGreaterThanOrEqual(base - 8)
        expect(h).toBeLessThanOrEqual(base + 8)
        expect(s).toBeGreaterThanOrEqual(58)
        expect(s).toBeLessThan(86)
        expect(l).toBeGreaterThanOrEqual(38)
        expect(l).toBeLessThan(67)
        expect(partyColor(blocs, party(id, bloc, 50))).toBe(color)
      }
    }
  })
  test('different parties of a bloc mostly get different shades', () => {
    const shades = new Set(['cdu', 'spd', 'fdp', 'afd', 'greens', 'left', 'csu', 'bsw'].map((id) => partyColor(blocs, party(id, 'plain'))))
    expect(shades.size).toBeGreaterThan(4)
    const numbered = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((id) => partyColor(blocs, party(id, 'plain'))))
    expect(numbered.size).toBeGreaterThan(4)
  })
  test('a party of an unknown bloc is shaded around hue 0', () => {
    const [h] = parse(partyColor(blocs, party('x', 'nowhere')))
    expect(h).toBeGreaterThanOrEqual(-8)
    expect(h).toBeLessThanOrEqual(8)
  })
})

describe('bySpectrum', () => {
  const blocs: Bloc[] = [{ key: 'left' }, { key: 'centre' }, { key: 'right' }]
  test('orders by bloc along the spectrum, then by seats, without changing the input', () => {
    const results = [party('r1', 'right', 5), party('l1', 'left', 3), party('c1', 'centre', 9), party('l2', 'left', 8), party('r2', 'right', 6)]
    const copy = [...results]
    expect(bySpectrum(blocs, results).map((p) => p.id)).toEqual(['l2', 'l1', 'c1', 'r2', 'r1'])
    expect(results).toEqual(copy)
  })
})

describe('termSlugs', () => {
  const term = (year: number) => ({ year }) as Term
  test('uses the year, with a counter when a year has several terms', () => {
    expect(termSlugs([1965, 1969, 1969, 1973, 1969].map(term))).toEqual(['1965', '1969', '1969-2', '1973', '1969-3'])
    expect(termSlugs([])).toEqual([])
  })
})

describe('countries and loadCountry', () => {
  test('lists every country from its meta.json, sorted by English name', () => {
    expect(countries.length).toBeGreaterThan(0)
    const names = countries.map((c) => c.name.en)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
    expect(new Set(countries.map((c) => c.code)).size).toBe(countries.length)
    expect(new Set(countries.map((c) => c.slug)).size).toBe(countries.length)
    expect(countries.find((c) => c.code === 'il')?.slug).toBe('israel')
  })
  test('loads the data of a country by code', async () => {
    const meta = countries[0]
    const data = await loadCountry(meta.code)
    expect(data.meta.code).toBe(meta.code)
    expect(data.terms.length).toBeGreaterThan(0)
    expect(data.chamber).toEqual(meta.chamber)
  })
  test('every country in the list has data under its code', async () => {
    const all = await Promise.all(countries.map((c) => loadCountry(c.code)))
    expect(all.map((d) => d.meta.code)).toEqual(countries.map((c) => c.code))
  })
  test('fails for a country that does not exist', () => {
    expect(() => loadCountry('zz')).toThrow()
  })
})

describe('ui', () => {
  test('falls back to English for a language without strings', () => {
    expect(ui('fr')).toBe(ui('en'))
    expect(ui('').siteTitle).toBe('Election Lapser')
  })
  test('has its own strings for Hebrew and Hungarian', () => {
    expect(ui('he')).not.toBe(ui('en'))
    expect(ui('hu')).not.toBe(ui('en'))
    expect(ui('he')).not.toBe(ui('hu'))
  })
  test('English strings', () => {
    const s = ui('en')
    expect(s.title('Bundestag')).toBe('Bundestag elections')
    expect(s.subtitle(1949, 2025)).toBe('Every government, 1949–2025')
    expect(s.latest(2025)).toBe('Latest: 2025')
    expect(s.updated('Dec 1, 2026')).toBe('Data updated Dec 1, 2026')
    expect(s.compare).toBe('Global analysis')
    expect(s.goTo).toBe('Go to a country')
    expect(s.soundOn).toBe('Turn music on')
    expect(s.soundOff).toBe('Turn music off')
    expect(s.soundMissing).toBe('No music track added yet')
  })
  test('Hebrew strings', () => {
    const s = ui('he')
    expect(s.title('הכנסת')).toBe('הבחירות לכנסת')
    expect(s.title('בונדסטאג')).toBe('הבחירות לבונדסטאג')
    expect(s.subtitle(1949, 2025)).toBe('כל הממשלות, 1949–2025')
    expect(s.latest(2025)).toBe('אחרונות: 2025')
    expect(s.updated('1 בדצמ׳ 2026')).toBe('הנתונים עודכנו ב-1 בדצמ׳ 2026')
    expect(s.langName).toBe('עברית')
  })
  test('Hungarian strings', () => {
    const s = ui('hu')
    expect(s.title('Országgyűlés')).toBe('Országgyűlési választások')
    expect(s.subtitle(1990, 2022)).toBe('Minden kormány, 1990–2022')
    expect(s.latest(2022)).toBe('Legutóbbi: 2022')
    expect(s.updated('2026. dec. 1.')).toBe('Adatok frissítve: 2026. dec. 1.')
    expect(s.langName).toBe('Magyar')
  })
  test('every language defines the same keys', () => {
    const keys = Object.keys(ui('en')).sort()
    expect(Object.keys(ui('he')).sort()).toEqual(keys)
    expect(Object.keys(ui('hu')).sort()).toEqual(keys)
  })
})

describe('languageName', () => {
  test('uses the language of the interface strings when there are some', () => {
    expect(languageName('en')).toBe('English')
    expect(languageName('he')).toBe('עברית')
    expect(languageName('hu')).toBe('Magyar')
  })
  test('names other languages in themselves, with a capital letter', () => {
    expect(languageName('de')).toBe('Deutsch')
    expect(languageName('fr')).toBe('Français')
    expect(languageName('es')).toBe('Español')
  })
  test('capitalises with the rules of the language itself', () => {
    expect(languageName('tr')).toBe('Türkçe')
  })
  test('falls back to the code for a language Intl cannot name', () => {
    expect(languageName('zz')).toBe('Zz')
    class NoNames {
      of() {
        return undefined
      }
    }
    vi.stubGlobal('Intl', { ...Intl, DisplayNames: NoNames })
    expect(languageName('qq')).toBe('Qq')
  })
})
