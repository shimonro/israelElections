// scripts/fetch-country.mjs, part 3: parties, blocs and the labels and defaults of source.json.
import { describe, expect, test } from 'vitest'
import { claim, CONSERVATIVE, E2010, E2014, E2018, election, freedonia, GREENS, go, LABOUR, LIBERALS, rawOf, requests, sourceOf, text, warnings } from './fetch-fixtures'

const lab = `[[${LABOUR}|Labour]]`
const con = `[[${CONSERVATIVE}|Conservatives]]`
const grn = `[[${GREENS}]]`
const lib = `[[${LIBERALS}]]`
/** Replaces a world's election article: same infobox as the standard ones, other rows. */
const rewrite = (world: ReturnType<typeof freedonia>, title: string, rows: [string, number][], extra: object = {}) => {
  const links: Record<string, object> = {
    [E2010]: { date: '2010-05-06', next: E2014 },
    [E2014]: { date: '2014-05-08', previous: E2010, next: E2018 },
    [E2018]: { date: '2018-03-04', previous: E2014 },
  }
  world.articles[title] = election({ ...links[title], rows, ...extra })
}

describe('parties', () => {
  test('get a key, English and native names, a bloc and a colour from Wikipedia and Wikidata', async () => {
    const { run } = await go(['fd', E2018])
    expect(run.logs).toContain('Added 4 parties')
    expect(sourceOf(run).parties).toEqual({
      [LABOUR]: {
        key: 'labour-party',
        wikidata: 'Q101',
        // The English name is the article title without its qualifier; the French one is Wikidata's label.
        name: { en: 'Labour Party', fr: 'Parti travailliste' },
        bloc: 'centre-left',
        // No colour on Wikipedia: Wikidata's "color" statement.
        color: '#CC0000',
      },
      [CONSERVATIVE]: {
        key: 'conservative-party',
        wikidata: 'Q102',
        // No French label: the title of the French article, without its qualifier.
        name: { en: 'Conservative Party', fr: 'Parti conservateur' },
        bloc: 'centre-right',
        // Wikipedia's party colour comes back as "&#35;0044AA".
        color: '#0044AA',
      },
      [GREENS]: {
        key: 'green-alliance',
        wikidata: 'Q103',
        name: { en: 'Green Alliance', fr: 'Alliance verte' },
        // No alignment on Wikidata: its ideology (green politics) says centre-left.
        bloc: 'centre-left',
        // A colour without the "#".
        color: '#00aa00',
      },
      [LIBERALS]: {
        key: 'liberal-union',
        wikidata: 'Q104',
        name: { en: 'Liberal Union' },
        // Nothing on Wikidata, and Wikipedia's colour is the grey placeholder.
        bloc: 'other',
      },
    })
    expect(warnings(run).filter((w) => w.includes('alignment'))).toEqual([
      '⚠ Party "Liberal Union" has no political alignment or telling ideology on Wikidata; set its bloc (now "other")',
    ])
  })

  test('the alignment wins over the ideology; an alignment that maps to no bloc falls back to the ideology; bad colours are ignored', async () => {
    const world = freedonia()
    const label = (id: string, en: string) => (world.entities[id] = { labels: { en: { value: en } } })
    label('Q204', 'populism')
    label('Q205', 'liberalism')
    label('Q206', 'conservatism')
    // Labour: centre-left alignment, conservative ideology -> the alignment.
    world.entities.Q101.claims!.P1142 = [claim('Q206')]
    // Liberals: an alignment that is no position, then an ideology -> the ideology; the colour is the placeholder, so Wikidata's.
    world.entities.Q104.claims = { P1387: [claim('Q204')], P1142: [claim('Q205')], P465: [text('ABCDEF')] }
    // Conservatives: Wikipedia answers with text that is no colour, Wikidata's is not hex.
    world.colors[CONSERVATIVE] = 'Template:Party colour/doc'
    world.entities.Q102.claims!.P465 = [text('blue')]
    // Greens: a Wikipedia colour beats Wikidata's.
    world.entities.Q103.claims!.P465 = [text('FFFFFF')]
    world.colors[GREENS] = '#12ab34'
    const { run } = await go(['fd', E2018], world)
    const { parties } = sourceOf(run)
    expect(parties[LABOUR]).toMatchObject({ bloc: 'centre-left', color: '#CC0000' })
    expect(parties[LIBERALS]).toMatchObject({ bloc: 'centre', color: '#ABCDEF' })
    expect(parties[CONSERVATIVE]).toEqual({ key: 'conservative-party', wikidata: 'Q102', name: { en: 'Conservative Party', fr: 'Parti conservateur' }, bloc: 'centre-right' })
    expect(parties[GREENS].color).toBe('#12ab34')
    expect(warnings(run).filter((w) => w.includes('alignment'))).toEqual([])
  })

  test('a joint list sits at the average of its members; one whose members say nothing, or a party with no article, is "other"', async () => {
    const world = freedonia()
    const joint = `${grn}–[[${CONSERVATIVE}|Conservatives]]`
    const unknownJoint = `${lib}–[[Independents]]`
    rewrite(world, E2018, [[lab, 30], [joint, 35], [unknownJoint, 15], ['[[Independents (Freedonia)|Independents]]', 20]])
    const { run, world: w } = await go(['fd', E2018], world)
    const { parties } = sourceOf(run)
    // Green Alliance (centre-left via its ideology) and the Conservatives (centre-right): the average is the centre.
    expect(parties['Green Alliance–Conservatives']).toEqual({ key: 'green-alliance-conservatives', name: { en: 'Green Alliance–Conservatives' }, bloc: 'centre' })
    expect(parties['Liberal Union–Independents']).toEqual({ key: 'liberal-union-independents', name: { en: 'Liberal Union–Independents' }, bloc: 'other' })
    expect(parties['Independents (Freedonia)']).toEqual({ key: 'independents', name: { en: 'Independents' }, bloc: 'other' })
    expect(rawOf(run).results['2018'].rows[1]).toEqual({ name: 'Green Alliance–Conservatives', link: 'Green Alliance–Conservatives', seats: 35, parts: [GREENS, CONSERVATIVE] })
    expect(warnings(run).filter((x) => x.includes('alignment'))).toEqual([
      '⚠ Party "Liberal Union" has no political alignment or telling ideology on Wikidata; set its bloc (now "other")',
      '⚠ Party "Liberal Union–Independents" has no political alignment or telling ideology on Wikidata; set its bloc (now "other")',
      '⚠ Party "Independents (Freedonia)" has no political alignment or telling ideology on Wikidata; set its bloc (now "other")',
    ])
    // The members were looked up as one batch.
    expect(requests(w, /prop=pageprops.*titles=Green Alliance\|Conservative Party \(Freedonia\)$/)).toHaveLength(1)
    // 'Independents' has no article: only the other joint list's members that exist were read.
    expect(requests(w, /titles=Liberal Union\|Independents$/)).toHaveLength(1)
  })

  test('titles that are one Wikidata item (a redirect) share a key', async () => {
    const world = freedonia()
    world.redirects['Labour (Freedonia)'] = LABOUR
    rewrite(world, E2010, [['[[Labour (Freedonia)|Labour]]', 45], [con, 40], [grn, 10], [lib, 5]])
    const { run } = await go(['fd', E2018], world)
    const { parties } = sourceOf(run)
    expect(parties['Labour (Freedonia)']).toMatchObject({ key: 'labour', wikidata: 'Q101', name: { en: 'Labour', fr: 'Parti travailliste' } })
    expect(parties[LABOUR]).toMatchObject({ key: 'labour', wikidata: 'Q101', name: { en: 'Labour Party', fr: 'Parti travailliste' } })
    expect(run.logs).toContain('Added 5 parties')
  })

  test('different parties with one name get different keys, qualifier first', async () => {
    const world = freedonia()
    rewrite(world, E2014, [[lab, 35], [con, 42], [grn, 12], [lib, 8], ['[[Union]]', 1], ['[[Union (1979)]]', 1], ['Union 1979', 1], ['Union-1979', 1]])
    const { run } = await go(['fd', E2018], world)
    const { parties } = sourceOf(run)
    expect(Object.fromEntries(['Union', 'Union (1979)', 'Union 1979', 'Union-1979'].map((t) => [t, parties[t].key]))).toEqual({
      Union: 'union',
      'Union (1979)': 'union-1979',
      'Union 1979': 'union-1979-2',
      'Union-1979': 'union-1979-3',
    })
    expect(parties['Union (1979)'].name).toEqual({ en: 'Union' })
    expect(parties['Union 1979'].name).toEqual({ en: 'Union 1979' })
    expect(new Set(Object.values(parties).map((p: any) => p.key)).size).toBe(8)
  })

  test('parties already in source.json are kept as written; new ones avoid their keys and share their Wikidata items', async () => {
    const world = freedonia()
    world.redirects['Labour (Freedonia)'] = LABOUR
    rewrite(world, E2010, [['[[Labour (Freedonia)|Labour]]', 45], [con, 40], [grn, 10], [lib, 5], [lab, 0]])
    const hand = { key: 'labour', wikidata: 'Q101', name: { en: 'Labour' }, bloc: 'left', color: '#111111' }
    const { run } = await go(['fd', E2018], world, {
      'countries/fd/source.json': {
        parties: { [LABOUR]: hand, 'Greens (hand)': { key: 'green-alliance', name: { en: 'Greens' }, bloc: 'left' } },
      },
    })
    const { parties } = sourceOf(run)
    expect(parties[LABOUR]).toEqual(hand)
    expect(parties['Greens (hand)']).toEqual({ key: 'green-alliance', name: { en: 'Greens' }, bloc: 'left' })
    // The alias is the same Wikidata item as the hand-written party: same key.
    expect(parties['Labour (Freedonia)'].key).toBe('labour')
    // A new party whose natural key is taken gets another.
    expect(parties[GREENS].key).toBe('green-alliance-2')
    expect(parties[CONSERVATIVE].key).toBe('conservative-party')
    expect(run.logs).toContain('Added 4 parties')
  })

  test('with every party already in source.json, none is looked up or added', async () => {
    const hand = (key: string, bloc: string) => ({ key, name: { en: key }, bloc })
    const { run, world } = await go(['fd', E2018], freedonia(), {
      'countries/fd/source.json': {
        parties: { [LABOUR]: hand('lab', 'left'), [CONSERVATIVE]: hand('con', 'right'), [GREENS]: hand('grn', 'left'), [LIBERALS]: hand('lib', 'centre') },
      },
    })
    expect(run.logs.some((l) => l.startsWith('Added'))).toBe(false)
    expect(requests(world, /party color|prop=pageprops.*(Labour|Green Alliance)/)).toHaveLength(0)
    expect(Object.keys(sourceOf(run).parties)).toEqual([LABOUR, CONSERVATIVE, GREENS, LIBERALS])
    // The blocs offered are those the parties use.
    expect(sourceOf(run).blocs.map((b: any) => b.key)).toEqual(['left', 'centre', 'right'])
  })
})

describe('blocs', () => {
  test('are the standard ones the parties use, named in the native language from the standard articles', async () => {
    const { run } = await go(['fd', E2018])
    expect(sourceOf(run).blocs).toEqual([
      { key: 'centre-left', name: { en: 'Centre-left', fr: 'Centre gauche' }, hue: 12, color: '#f87171' },
      { key: 'centre-right', name: { en: 'Centre-right', fr: 'Centre droit' }, hue: 200, color: '#38bdf8' },
      { key: 'other', name: { en: 'Other' }, color: '#94a3b8' },
    ])
  })

  test('are English only, with no lookups, when the country has no other language', async () => {
    const world = freedonia()
    world.entities.Q500.claims!.P37 = [claim('Q402')]
    const { run, world: w } = await go(['fd', E2018], world)
    expect(sourceOf(run).languages).toEqual(['en'])
    expect(sourceOf(run).blocs).toEqual([
      { key: 'centre-left', name: { en: 'Centre-left' }, hue: 12, color: '#f87171' },
      { key: 'centre-right', name: { en: 'Centre-right' }, hue: 200, color: '#38bdf8' },
      { key: 'other', name: { en: 'Other' }, color: '#94a3b8' },
    ])
    expect(requests(w, /langlinks|Centre-left politics/)).toHaveLength(0)
    // Names are English only.
    expect(Object.values(sourceOf(run).parties).every((p: any) => Object.keys(p.name).join() === 'en')).toBe(true)
  })

  test('written in source.json are used as they are, without looking up the standard names', async () => {
    const blocs = [{ key: 'centre-left', name: { en: 'Soft left' }, hue: 1, color: '#123456' }]
    const { run, world } = await go(['fd', E2018], freedonia(), { 'countries/fd/source.json': { blocs } })
    expect(sourceOf(run).blocs).toEqual(blocs)
    expect(requests(world, /Centre-left politics/)).toHaveLength(0)
  })
})

describe('the rest of source.json', () => {
  test('gets defaults: chamber names, term label, sources and the language list', async () => {
    const { run } = await go(['fd', E2018, '--from', '2000'])
    const source = sourceOf(run)
    expect(source).toMatchObject({
      code: 'fd',
      slug: 'freedonia',
      from: 2000,
      office: 'Q600',
      chamber: { en: 'Chamber of Deputies', fr: 'Chambre des députés' },
      termLabel: { en: 'Term' },
      leaderTitle: { en: 'Prime Minister', fr: 'Premier ministre' },
      sources: [{ label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/2018_Freedonian_general_election' }],
    })
    expect(Object.keys(source)).toEqual([
      'code', 'slug', 'name', 'languages', 'from', 'wikidata', 'office', 'chamber', 'termLabel', 'leaderTitle', 'blocs', 'sources', 'elections', 'governments', 'pms', 'parties',
    ])
    expect(run.read('countries/fd/source.json')).toMatch(/\n$/)
    expect(run.read('countries/fd/source.json')).toMatch(/^{\n {2}"code"/)
    expect(run.list('countries/fd')).toEqual(['raw.json', 'source.json'])
  })

  test('the source URL encodes the latest article\'s title', async () => {
    const world = freedonia()
    const odd = '2018 Freedonian general election (March)'
    world.articles[odd] = world.articles[E2018]
    const { run } = await go(['fd', odd], world)
    expect(sourceOf(run).sources[0].url).toBe('https://en.wikipedia.org/wiki/2018_Freedonian_general_election_(March)')
  })

  test('keeps everything written by hand, including fields the script does not know', async () => {
    const mine = {
      slug: 'free',
      name: { en: 'Free Land' },
      chamber: { en: 'The House' },
      termLabel: { en: 'Parliament' },
      termStart: 1,
      leaderTitle: { en: 'Premier' },
      sources: [{ label: 'Mine', url: 'https://example.org' }],
      maxGap: 0.1,
      fixes: { '2014': { [LABOUR]: 40 } },
    }
    const { run } = await go(['fd', E2018], freedonia(), { 'countries/fd/source.json': mine })
    expect(sourceOf(run)).toMatchObject(mine)
    expect(sourceOf(run).elections).toHaveLength(3)
  })

  test('writes raw.json with every result and the credits, indented one space', async () => {
    const { run } = await go(['fd', E2018])
    const raw = run.read('countries/fd/raw.json')
    expect(raw).toMatch(/^{\n "results": {\n {2}"2010"/)
    expect(raw).toMatch(/\n$/)
    expect(Object.keys(rawOf(run))).toEqual(['results', 'credits'])
    expect(rawOf(run).results['2010'].rows.map((r: any) => r.seats)).toEqual([45, 40, 10, 5])
  })

  test('running again fills nothing twice: a refresh reproduces the first run\'s files', async () => {
    const first = await go(['fd', E2018])
    const files = {
      'countries/fd/source.json': sourceOf(first.run),
      ...Object.fromEntries(first.run.list('public/countries/fd/pm').map((f) => [`public/countries/fd/pm/${f}`, first.run.read(`public/countries/fd/pm/${f}`)])),
      'public/countries/fd/emblem.png': 'x',
      'public/countries/fd/flag.png': 'x',
    }
    const second = await go(['fd'], freedonia(), files)
    expect(sourceOf(second.run)).toEqual(sourceOf(first.run))
    expect(rawOf(second.run)).toEqual(rawOf(first.run))
    expect(second.run.logs.some((l) => l.startsWith('Added'))).toBe(false)
    expect(requests(second.world, /FilePath|list=search|pageimages/)).toHaveLength(0)
  })
})
