// scripts/fetch-country.mjs, part 1: arguments, the election chain, results and the country.
import { describe, expect, test } from 'vitest'
import {
  claim,
  E2010,
  E2014,
  E2018,
  E2022,
  election,
  freedonia,
  go,
  LABOUR,
  rawOf,
  requests,
  sourceOf,
  text,
  warnings,
  CONSERVATIVE,
  GREENS,
  LIBERALS,
} from './fetch-fixtures'

const rows = (a: number, b: number, c: number, d: number): [string, number][] => [
  [`[[${LABOUR}|Labour]]`, a],
  [`[[${CONSERVATIVE}|Conservatives]]`, b],
  [`[[${GREENS}]]`, c],
  [`[[${LIBERALS}]]`, d],
]
const SEARCH = /list=search/

describe('arguments', () => {
  test('without a country code it prints the usage, exits 1 and touches nothing', async () => {
    const { run, world } = await go([])
    expect(run.exitCode).toBe(1)
    expect(run.stderr).toBe('Usage: node scripts/fetch-country.mjs <code> ["<latest election article>"] [--from <year>] [--lang <code>]')
    expect(run.exists('countries')).toBe(false)
    expect(world.seen).toEqual([])
  })

  test('a first run without an election article exits 1 and writes no source.json', async () => {
    const { run, world } = await go(['fd'])
    expect(run.exitCode).toBe(1)
    expect(run.stderr).toBe('First run: pass the latest election article.')
    expect(run.exists('countries/fd/source.json')).toBe(false)
    expect(world.seen).toEqual([])
  })

  test('a phrase that matches no article exits 1 with a hint', async () => {
    const { run, world } = await go(['fd', 'Atlantean parliamentary election'])
    expect(run.exitCode).toBe(1)
    expect(run.stderr).toBe(
      'No Wikipedia article found for "Atlantean parliamentary election"; give an article title such as "2025 Albanian parliamentary election"',
    )
    expect(run.logs).toEqual([])
    expect(run.exists('countries')).toBe(false)
    expect(requests(world, SEARCH)).toHaveLength(1)
  })

  test('a phrase is turned into the latest matching article, ignoring future years, polls and by-elections', async () => {
    const { run, world } = await go(['fd', 'Freedonian general election'])
    expect(run.exitCode).toBeUndefined()
    expect(run.logs[0]).toBe(`Found article: ${E2018}`)
    expect(sourceOf(run).sources[0].url).toBe('https://en.wikipedia.org/wiki/2018_Freedonian_general_election')
    expect(requests(world, SEARCH)[0]).toContain('srsearch=intitle:"Freedonian general election"')
  })

  test('an article title that starts with a year is used as given', async () => {
    const { run, world } = await go(['fd', E2018])
    expect(run.logs.some((l) => l.startsWith('Found article'))).toBe(false)
    // Only the walk back to the first election searched (it has no previous link).
    expect(requests(world, SEARCH)).toHaveLength(1)
    expect(sourceOf(run).elections.map((e: any) => e.year)).toEqual([2010, 2014, 2018])
  })
})

describe('the election chain', () => {
  test('walks back through the infobox links and prints each election', async () => {
    const { run } = await go(['fd', E2018])
    expect(run.logs.slice(0, 4)).toEqual([
      'Found 3 elections: 2010, 2014, 2018',
      '2010: 4 parties, 100 seats (Election results)',
      '2014: 4 parties, 100 seats (Election results)',
      '2018: 4 parties, 100 seats (Election results)',
    ])
    expect(sourceOf(run).elections).toEqual([
      { year: 2010, wiki: E2010, date: '2010-05-06', key: '2010' },
      { year: 2014, wiki: E2014, date: '2014-05-08', key: '2014' },
      { year: 2018, wiki: E2018, date: '2018-03-04', key: '2018' },
    ])
    expect(Object.keys(rawOf(run).results)).toEqual(['2010', '2014', '2018'])
    expect(rawOf(run).results['2014']).toEqual({
      wiki: E2014,
      date: '2014-05-08',
      seats: 100,
      table: 'Election results',
      rows: [
        { name: 'Labour', link: LABOUR, seats: 38 },
        { name: 'Conservatives', link: CONSERVATIVE, seats: 42 },
        { name: 'Green Alliance', link: GREENS, seats: 12 },
        { name: 'Liberal Union', link: LIBERALS, seats: 8 },
      ],
      chamber: { link: 'Chamber of Deputies (Freedonia)', text: 'Chamber of Deputies' },
    })
  })

  test('an older election is advanced to the latest one that has results; an upcoming one is left alone', async () => {
    const world = freedonia()
    world.articles[E2022] = election({ date: '2030-05-01', previous: E2018, rows: rows(0, 0, 0, 0) })
    const { run } = await go(['fd', E2014], world)
    expect(run.logs[0]).toBe(`Newer election found: ${E2018}`)
    expect(run.logs[1]).toBe('Found 3 elections: 2010, 2014, 2018')
    expect(sourceOf(run).sources[0].url).toMatch(/2018_Freedonian_general_election$/)
  })

  test('a missing previous-election link falls back to a title search, which ignores polls and by-elections', async () => {
    const world = freedonia()
    world.articles[E2018] = election({ date: '2018-03-04', rows: rows(30, 35, 15, 20) })
    world.articles[E2014] = election({ date: '2014-05-08', rows: rows(38, 42, 12, 8) })
    world.search.push('2012 Freedonian by-election', `Opinion polling for the ${E2014}`, 'Primary 2016 Freedonian general election')
    const { run } = await go(['fd', E2018], world)
    expect(run.logs[0]).toBe('Found 3 elections: 2010, 2014, 2018')
    expect(sourceOf(run).elections.map((e: any) => e.wiki)).toEqual([E2010, E2014, E2018])
    // 2018, 2014 and 2010 all lack a link.
    expect(requests(world, SEARCH)).toHaveLength(3)
  })

  test('the search fallback honours --from', async () => {
    const world = freedonia()
    world.articles[E2018] = election({ date: '2018-03-04', rows: rows(30, 35, 15, 20) })
    const { run } = await go(['fd', E2018, '--from', '2016'], world)
    expect(run.logs[0]).toBe('Found 1 elections: 2018')
    expect(sourceOf(run).from).toBe(2016)
  })

  test('a red link (an election with no article) ends the chain', async () => {
    const world = freedonia()
    world.articles[E2010] = election({ date: '2010-05-06', previous: '2006 Freedonian general election', next: E2014, rows: rows(45, 40, 10, 5) })
    const { run, world: w } = await go(['fd', E2018], world)
    expect(run.exitCode).toBeUndefined()
    expect(run.logs[0]).toBe('Found 3 elections: 2010, 2014, 2018')
    // Without an article there is nothing to search for either.
    expect(requests(w, SEARCH)).toHaveLength(0)
    expect(requests(w, /titles=2006 Freedonian general election/)).toHaveLength(1)
  })

  test('links that go round in a circle stop at the first repeat', async () => {
    const world = freedonia()
    world.articles[E2010] = election({ date: '2010-05-06', previous: E2018, next: E2014, rows: rows(45, 40, 10, 5) })
    const { run } = await go(['fd', E2018], world)
    expect(run.logs[0]).toBe('Found 3 elections: 2010, 2014, 2018')
  })

  test('--from stops before older elections, wherever the flag is, and drops leaders who left office before the first one', async () => {
    const { run } = await go(['--from', '2012', 'fd', E2018])
    expect(run.logs[0]).toBe('Found 2 elections: 2014, 2018')
    const source = sourceOf(run)
    expect(source.from).toBe(2012)
    expect(source.elections.map((e: any) => e.year)).toEqual([2014, 2018])
    expect(Object.keys(rawOf(run).results)).toEqual(['2014', '2018'])
    // Alice left office in 2012-02, before the first election kept.
    expect(Object.keys(source.pms)).toEqual(['bob-brown', 'carol-clark'])
  })

  test('the first article failing to load is an error, not an empty chain', async () => {
    const world = freedonia()
    // latestElection reads the article twice; the script's own read is the third.
    world.failFrom[E2018] = 3
    await expect(go(['fd', E2018], world)).rejects.toThrow(/broken/)
  })

  test('two elections in one year get the keys 1974 and 1974-2, and each is its own government', async () => {
    const world = freedonia()
    const feb = '1974 Freedonian general election (February)'
    const oct = '1974 Freedonian general election (October)'
    world.articles = {
      [feb]: election({ date: '1974-02-28', next: oct, rows: rows(50, 40, 6, 4) }),
      [oct]: election({ date: '1974-10-10', previous: feb, rows: rows(55, 35, 6, 4) }),
    }
    world.holders.Q600 = [['Q701', '1970-01-01T00:00:00Z', '1980-01-01T00:00:00Z']]
    const { run } = await go(['fd', oct, '--from', '1970'], world)
    expect(run.logs.slice(0, 3)).toEqual([
      'Found 2 elections: 1974, 1974',
      '1974: 4 parties, 100 seats (Election results)',
      '1974-2: 4 parties, 100 seats (Election results)',
    ])
    const source = sourceOf(run)
    expect(source.elections).toEqual([
      { year: 1974, wiki: feb, date: '1974-02-28', key: '1974' },
      { year: 1974, wiki: oct, date: '1974-10-10', key: '1974-2' },
    ])
    expect(source.governments).toEqual([
      { year: 1974, date: '1974-02-28', election: '1974', pm: 'alice-adams' },
      { year: 1974, date: '1974-10-10', election: '1974-2', pm: 'alice-adams' },
    ])
    const { results } = rawOf(run)
    expect(results['1974'].wiki).toBe(feb)
    expect(results['1974'].rows[0].seats).toBe(50)
    expect(results['1974-2'].wiki).toBe(oct)
    expect(results['1974-2'].rows[0].seats).toBe(55)
  })

  test('says so when the infobox seat count differs from the table, and uses the table total when the infobox has none', async () => {
    const world = freedonia()
    world.articles[E2018] = election({ date: '2018-03-04', previous: E2014, rows: rows(30, 35, 15, 15) })
    world.articles[E2014] = election({ date: '2014-05-08', previous: E2010, seats: null, rows: rows(38, 42, 12, 7) })
    const { run } = await go(['fd', E2018], world)
    expect(run.logs).toContain('2018: 4 parties, 95 seats (Election results)  (infobox says 100 seats)')
    expect(run.logs).toContain('2014: 4 parties, 99 seats (Election results)')
    expect(rawOf(run).results['2018'].seats).toBe(100)
    expect(rawOf(run).results['2014'].seats).toBe(99)
    expect(rawOf(run).results['2014'].chamber).toBeNull()
  })

  test('elections without a date in the infobox are dated January 1st for the governments, and keep a null date', async () => {
    const world = freedonia()
    world.articles[E2010] = election({ rows: rows(45, 40, 10, 5) })
    const { run } = await go(['fd', E2018], world)
    const source = sourceOf(run)
    expect(source.elections[0]).toEqual({ year: 2010, wiki: E2010, date: null, key: '2010' })
    expect(rawOf(run).results['2010'].date).toBeNull()
    // Alice (2008-2012) holds office on 2010-01-01.
    expect(source.governments[0]).toEqual({ year: 2010, date: '2010-01-01', election: '2010', pm: 'alice-adams' })
  })

  test('rows named by a template are expanded through the API once, however many elections use them', async () => {
    const world = freedonia()
    const green = '{{Freedonian party|green}}'
    const ind = '{{Freedonian party|ind}}'
    world.articles[E2014] = election({ date: '2014-05-08', previous: E2010, next: E2018, rows: [[`[[${LABOUR}|Labour]]`, 50], [green, 30], [ind, 20]] })
    world.articles[E2018] = election({ date: '2018-03-04', previous: E2014, rows: [[`[[${LABOUR}|Labour]]`, 40], [green, 40], [ind, 20]] })
    world.templates[green] = `[[${GREENS}|Greens]]`
    world.templates[ind] = 'Independents'
    const { run } = await go(['fd', E2018], world)
    const { results } = rawOf(run)
    expect(results['2014'].rows).toEqual([
      { name: 'Labour', link: LABOUR, seats: 50 },
      { name: 'Greens', link: GREENS, seats: 30 },
      { name: 'Independents', link: 'Independents', seats: 20 },
    ])
    expect(results['2018'].rows.map((r: any) => [r.name, r.link, r.template])).toEqual([
      ['Labour', LABOUR, undefined],
      ['Greens', GREENS, undefined],
      ['Independents', 'Independents', undefined],
    ])
    expect(requests(world, new RegExp(`action=expandtemplates&.*text=${green.replace(/[{}|]/g, '.')}`))).toHaveLength(1)
    expect(requests(world, new RegExp(`action=expandtemplates&.*text=${ind.replace(/[{}|]/g, '.')}`))).toHaveLength(1)
    // The expanded party's name is the English one, and it is its Wikidata item that gives it an alignment.
    expect(sourceOf(run).parties[GREENS].bloc).toBe('centre-left')
  })

  test('a refresh re-reads the elections listed in source.json without searching, keeping their keys and dates', async () => {
    const { run, world } = await go(['fd'], freedonia(), {
      'countries/fd/source.json': {
        elections: [
          { year: 2014, wiki: E2014, key: 'fourteen', date: '2014-05-09' },
          { year: 2018, wiki: E2018 },
        ],
      },
    })
    expect(run.logs.some((l) => l.startsWith('Found') && l.includes('elections'))).toBe(false)
    expect(requests(world, SEARCH)).toHaveLength(0)
    expect(sourceOf(run).elections).toEqual([
      { year: 2014, wiki: E2014, key: 'fourteen', date: '2014-05-09' },
      { year: 2018, wiki: E2018, date: '2018-03-04', key: '2018' },
    ])
    // The hand-set date is kept for the governments; the table's own date is what raw.json records.
    expect(Object.keys(rawOf(run).results).sort()).toEqual(['2018', 'fourteen'])
    expect(rawOf(run).results.fourteen.date).toBe('2014-05-08')
  })

  test('giving the latest article again re-walks the chain even though source.json lists elections', async () => {
    const { run } = await go(['fd', E2018], freedonia(), { 'countries/fd/source.json': { elections: [{ year: 2010, wiki: E2010 }] } })
    expect(run.logs[0]).toBe('Found 3 elections: 2010, 2014, 2018')
    expect(sourceOf(run).elections).toHaveLength(3)
  })

  test('the first year comes from --from, else source.json, else 1945', async () => {
    const source = (extra: object) => ({ 'countries/fd/source.json': extra })
    const fromSource = await go(['fd', E2018], freedonia(), source({ from: 2014 }))
    expect(sourceOf(fromSource.run).from).toBe(2014)
    expect(sourceOf(fromSource.run).elections.map((e: any) => e.year)).toEqual([2014, 2018])
    const flagWins = await go(['fd', E2018, '--from', '2010'], freedonia(), source({ from: 2018 }))
    expect(sourceOf(flagWins.run).elections).toHaveLength(3)
    expect(sourceOf(flagWins.run).from).toBe(2010)
    const none = await go(['fd', E2018])
    expect(sourceOf(none.run).from).toBe(1945)
  })
})

describe('the country', () => {
  const noCountry = (world = freedonia()) => {
    for (const title of [E2010, E2014, E2018]) world.articles[title] = world.articles[title].replace('| country = Freedonia\n', '')
    return world
  }

  test('is the infobox country, looked up on Wikidata', async () => {
    const { run, world } = await go(['fd', E2018])
    expect(sourceOf(run)).toMatchObject({ wikidata: 'Q500', slug: 'freedonia', name: { en: 'Freedonia', fr: 'Freedonie' } })
    expect(requests(world, /prop=pageprops.*titles=Freedonia$/)).toHaveLength(1)
  })

  test('with no country in the infobox it is the country of the legislature', async () => {
    const { run, world } = await go(['fd', E2018], noCountry())
    expect(sourceOf(run).wikidata).toBe('Q500')
    expect(requests(world, /prop=pageprops.*titles=Chamber of Deputies \(Freedonia\)$/).length).toBeGreaterThan(0)
    expect(requests(world, /titles=Freedonian$/)).toHaveLength(0)
  })

  test('with neither, it is guessed from the first word of the article title after the year', async () => {
    const world = noCountry()
    for (const title of [E2010, E2014, E2018]) world.articles[title] = world.articles[title].replace(/\| seats_for_election.*\n/, '')
    world.qids.Freedonian = 'Q500'
    const { run, world: w } = await go(['fd', E2018], world)
    expect(sourceOf(run).wikidata).toBe('Q500')
    expect(requests(w, /titles=Freedonian$/)).toHaveLength(1)
    // No chamber in the infobox: no chamber names, and no native-language lookup for it.
    expect(sourceOf(run).chamber).toEqual({})
    expect(requests(w, /prop=langlinks/)).toHaveLength(1)
  })

  test('without a Wikidata item the script stops and says which field to set', async () => {
    const world = noCountry()
    for (const title of [E2010, E2014, E2018]) world.articles[title] = world.articles[title].replace(/\| seats_for_election.*\n/, '')
    await expect(go(['fd', E2018], world)).rejects.toThrow('No Wikidata item for country "Freedonian"; set "countryWiki" in countries/fd/source.json')
  })

  test('"countryWiki" in source.json overrides the infobox', async () => {
    const world = freedonia()
    for (const title of [E2010, E2014, E2018]) world.articles[title] = world.articles[title].replace('Freedonia\n', 'Atlantis\n')
    const { run, world: w } = await go(['fd', E2018], world, { 'countries/fd/source.json': { countryWiki: 'Freedonia' } })
    expect(sourceOf(run)).toMatchObject({ wikidata: 'Q500', countryWiki: 'Freedonia' })
    expect(requests(w, /titles=Atlantis/)).toHaveLength(0)
  })

  test('"wikidata" in source.json is used as is, without looking the country up', async () => {
    const world = freedonia()
    for (const title of [E2010, E2014, E2018]) world.articles[title] = world.articles[title].replace('Freedonia\n', 'Atlantis\n')
    const { run, world: w } = await go(['fd', E2018], world, { 'countries/fd/source.json': { wikidata: 'Q500' } })
    expect(sourceOf(run).name).toEqual({ en: 'Freedonia', fr: 'Freedonie' })
    expect(requests(w, /prop=pageprops.*titles=(Atlantis|Freedonia)$/)).toHaveLength(0)
  })

  const kingdom = (world = freedonia()) => {
    for (const title of [E2010, E2014, E2018]) world.articles[title] = world.articles[title].replace('Freedonia\n', 'Kingdom of Freedonia\n')
    world.qids['Kingdom of Freedonia'] = 'Q510'
    world.entities.Q510 = { labels: { en: { value: 'Kingdom of Freedonia' } }, claims: { P41: [text('Royal flag.svg')] } }
    return world
  }

  test('a kingdom with no languages of its own is replaced by the country its legislature belongs to', async () => {
    const { run, world } = await go(['fd', E2018], kingdom())
    const source = sourceOf(run)
    // Everything but the Wikidata id comes from the country (Freedonia), not the kingdom: languages, names, office, flag.
    expect(source).toMatchObject({ languages: ['en', 'fr'], slug: 'freedonia', name: { en: 'Freedonia', fr: 'Freedonie' }, office: 'Q600', wikidata: 'Q510' })
    expect(run.exists('public/countries/fd/flag.png')).toBe(true)
    expect(run.read('public/countries/fd/flag.png')).toBe('IMG:Flag of Freedonia.svg:160')
    expect(requests(world, /Royal/)).toHaveLength(0)
  })

  test('the kingdom stays when its legislature belongs to a country without languages either', async () => {
    const world = kingdom()
    world.entities.Q500.claims!.P37 = []
    const { run } = await go(['fd', E2018], world)
    expect(sourceOf(run)).toMatchObject({ languages: ['en'], slug: 'kingdom-of-freedonia', name: { en: 'Kingdom of Freedonia' }, wikidata: 'Q510' })
    expect(run.read('public/countries/fd/flag.jpg')).toBe('IMG:Royal flag.svg:160')
  })

  test('a country with no label at all is slugged by its code', async () => {
    const world = freedonia()
    world.entities.Q500.labels = {}
    const { run } = await go(['fd', E2018], world)
    expect(sourceOf(run)).toMatchObject({ slug: 'fd', name: {} })
  })

  test('languages given in source.json are not looked up', async () => {
    const world = kingdom()
    const { run, world: w } = await go(['fd', E2018], world, { 'countries/fd/source.json': { languages: ['en', 'fr'] } })
    expect(sourceOf(run).languages).toEqual(['en', 'fr'])
    // The kingdom is kept, since nothing asked for its languages.
    expect(sourceOf(run).name).toEqual({ en: 'Kingdom of Freedonia' })
    expect(requests(w, /prop=pageprops.*titles=Chamber/)).toHaveLength(0)
  })
})

describe('languages', () => {
  test('are English plus the codes of the national official languages', async () => {
    const { run } = await go(['fd', E2018])
    expect(sourceOf(run).languages).toEqual(['en', 'fr'])
  })

  test('skip regional, deprecated and valueless statements, and are capped at three', async () => {
    const world = freedonia()
    const lang = (id: string, code: string) => (world.entities[id] = { claims: { P424: [text(code)] } })
    for (const [id, code] of [['Q403', 'de'], ['Q404', 'it'], ['Q405', 'rm'], ['Q406', 'es'], ['Q407', 'nl'], ['Q408', 'pt']]) lang(id, code)
    world.entities.Q500.claims!.P37 = [
      claim('Q401'),
      claim('Q404', { qualifiers: { P518: [{}] } }),
      claim('Q405', { qualifiers: { P1001: [{}] } }),
      claim('Q406', { qualifiers: { P3005: [{}] } }),
      claim('Q407', { rank: 'deprecated' }),
      { rank: 'normal', mainsnak: {} },
      claim('Q403', { qualifiers: { P642: [{}] } }),
      claim('Q402'),
      claim('Q408'),
    ]
    const { run } = await go(['fd', E2018], world)
    // fr, de, en and pt are national; "en" is not repeated; the cap keeps three.
    expect(sourceOf(run).languages).toEqual(['en', 'fr', 'de'])
  })

  test('--lang replaces the languages of Wikidata', async () => {
    const { run } = await go(['fd', E2018, '--lang', 'de'])
    const source = sourceOf(run)
    expect(source.languages).toEqual(['en', 'de'])
    expect(source.name).toEqual({ en: 'Freedonia' })
    expect(source.chamber).toEqual({ en: 'Chamber of Deputies' })
  })

  test('--lang en leaves English alone', async () => {
    const { run, world } = await go(['--lang', 'en', 'fd', E2018])
    expect(sourceOf(run).languages).toEqual(['en'])
    expect(requests(world, /prop=langlinks/)).toHaveLength(0)
  })

  test('a country without languages on Wikidata gets English only', async () => {
    const world = freedonia()
    world.entities.Q500.claims!.P37 = []
    const { run } = await go(['fd', E2018], world)
    expect(sourceOf(run).languages).toEqual(['en'])
  })
})
