// scripts/fetch-country.mjs, part 2: heads of government, governments, photos, credits, emblem and flag.
import { describe, expect, test } from 'vitest'
import { E2010, E2014, E2018, freedonia, go, rawOf, requests, sourceOf, warnings } from './fetch-fixtures'

const commons = 'https://commons.wikimedia.org/wiki/Special:FilePath'
const PM = 'public/countries/fd/pm'
const held = (qid: string, start: string, end?: string): [string, string, string?] => [qid, `${start}T00:00:00Z`, end && `${end}T00:00:00Z`]
const electionsOnly = [
  { year: 2010, wiki: E2010 },
  { year: 2014, wiki: E2014 },
  { year: 2018, wiki: E2018 },
]

describe('heads of government', () => {
  test('are every office holder since the first election, keyed by their English name, with names in each language', async () => {
    const { run } = await go(['fd', E2018])
    expect(sourceOf(run).pms).toEqual({
      'alice-adams': { wiki: 'Alice Adams', wikidata: 'Q701', image: 'Alice Adams.jpg', name: { en: 'Alice Adams', fr: 'Alice Adams' } },
      // Only the multilingual label exists on Wikidata for Bob Brown.
      'bob-brown': { wiki: 'Bob Brown (politician)', wikidata: 'Q702', image: 'Bob Brown 2013.jpg', name: { en: 'Bob Brown', fr: 'Bob Brown' } },
      'carol-clark': { wiki: 'Carol Clark', wikidata: 'Q703', image: 'Carol Clark.png', name: { en: 'Carol Clark' } },
    })
    expect(run.logs.at(-1)).toBe('Wrote countries/fd/source.json (4 governments, 3 leaders) and countries/fd/raw.json')
  })

  test('a holder with no Wikidata item is keyed by the id', async () => {
    const world = freedonia()
    world.holders.Q600.push(held('Q704', '2018-09-01'))
    const { run, world: w } = await go(['fd', E2018], world)
    expect(sourceOf(run).pms.q704).toEqual({ wikidata: 'Q704', name: { en: 'Q704' } })
    expect(sourceOf(run).governments.at(-1)).toEqual({ year: 2018, date: '2018-09-01', election: '2018', pm: 'q704' })
    expect(requests(w, /pageimages/)).toHaveLength(2)
  })

  test('hand-written leaders are kept and matched by Wikidata id or by article, their edits winning', async () => {
    const { run } = await go(['fd'], freedonia(), {
      'countries/fd/source.json': {
        elections: electionsOnly,
        pms: {
          alice: { wikidata: 'Q701', image: 'Hand Alice.jpg', name: { en: 'Alice A.' } },
          bobby: { wiki: 'Bob Brown (politician)', name: { en: 'Bobby', de: 'Bobbi' } },
          'old-guy': { name: { en: 'Old Guy' } },
        },
      },
    })
    const { pms } = sourceOf(run)
    expect(Object.keys(pms).sort()).toEqual(['alice', 'bobby', 'carol-clark', 'old-guy'])
    expect(pms.alice).toEqual({ wiki: 'Alice Adams', wikidata: 'Q701', image: 'Hand Alice.jpg', name: { en: 'Alice A.', fr: 'Alice Adams' } })
    expect(pms.bobby).toEqual({
      wiki: 'Bob Brown (politician)',
      wikidata: 'Q702',
      image: 'Bob Brown 2013.jpg',
      name: { en: 'Bobby', fr: 'Bob Brown', de: 'Bobbi' },
    })
    expect(pms['old-guy']).toEqual({ name: { en: 'Old Guy' } })
    // The governments use the hand-written keys.
    expect(sourceOf(run).governments.map((g: any) => g.pm)).toEqual(['alice', 'bobby', 'carol-clark', 'carol-clark'])
    expect(warnings(run)).toContain(`⚠ No photo for old-guy; add ${PM}/old-guy.jpg by hand`)
    // The photo the hand-written entry names is the one downloaded and credited.
    expect(run.read(`${PM}/alice.jpg`)).toBe('IMG:Hand Alice.jpg:330')
    expect(rawOf(run).credits.alice.file).toBe('Hand Alice.jpg')
  })
})

describe('governments', () => {
  const governments = async (holders: ReturnType<typeof held>[], files: Record<string, unknown> = {}, world = freedonia()) => {
    world.holders.Q600 = holders
    const { run } = await go(['fd', E2018], world, files)
    return sourceOf(run).governments.map((g: any) => `${g.date} ${g.election} ${g.pm}`)
  }

  test('are one per election plus one per change of leader; a leader soon after an election replaces its caretaker', async () => {
    expect(await governments(freedonia().holders.Q600)).toEqual([
      '2010-05-06 2010 alice-adams',
      // Bob took office long (over 150 days) after the 2010 election.
      '2012-02-01 2010 bob-brown',
      // The 2014 election is held under Bob, but Carol took office 54 days later and replaces that caretaker.
      '2014-07-01 2014 carol-clark',
      '2018-03-04 2018 carol-clark',
    ])
  })

  test('a leader who takes office the day of an election does not add a second government', async () => {
    expect(await governments([held('Q701', '2008-06-01', '2012-02-01'), held('Q702', '2012-02-01', '2018-03-04'), held('Q703', '2018-03-04')])).toEqual([
      '2010-05-06 2010 alice-adams',
      '2012-02-01 2010 bob-brown',
      '2014-05-08 2014 bob-brown',
      '2018-03-04 2018 carol-clark',
    ])
  })

  test('a leader following a mid-term leader within 150 days has a government of their own', async () => {
    expect(
      await governments([held('Q701', '2008-06-01', '2012-02-01'), held('Q702', '2012-02-01', '2012-04-01'), held('Q704', '2012-04-01', '2014-07-01'), held('Q703', '2014-07-01')]),
    ).toEqual([
      '2010-05-06 2010 alice-adams',
      '2012-02-01 2010 bob-brown',
      '2012-04-01 2010 q704',
      '2014-07-01 2014 carol-clark',
      '2018-03-04 2018 carol-clark',
    ])
  })

  test('an election before the first holder began has no government', async () => {
    expect(await governments([held('Q702', '2012-02-01', '2014-07-01'), held('Q703', '2014-07-01')])).toEqual([
      '2012-02-01 2010 bob-brown',
      '2014-07-01 2014 carol-clark',
      '2018-03-04 2018 carol-clark',
    ])
  })

  test('a leader whose term ended on the day of the first election is not one of its leaders', async () => {
    const world = freedonia()
    world.holders.Q600 = [held('Q701', '2008-06-01', '2010-05-06'), held('Q702', '2010-05-06', '2014-07-01'), held('Q703', '2014-07-01')]
    const { run } = await go(['fd', E2018], world)
    expect(Object.keys(sourceOf(run).pms)).toEqual(['bob-brown', 'carol-clark'])
    expect(sourceOf(run).governments.map((g: any) => `${g.date} ${g.pm}`)).toEqual(['2010-05-06 bob-brown', '2014-07-01 carol-clark', '2018-03-04 carol-clark'])
  })

  test('a leader who kept office across two elections gets one government for each', async () => {
    expect(await governments([held('Q703', '2008-06-01')])).toEqual(['2010-05-06 2010 carol-clark', '2014-05-08 2014 carol-clark', '2018-03-04 2018 carol-clark'])
  })

  test('without holders on Wikidata there are none, and the script says so', async () => {
    const world = freedonia()
    world.holders.Q600 = []
    const { run } = await go(['fd', E2018], world)
    const source = sourceOf(run)
    expect(source.governments).toEqual([])
    expect(source.pms).toEqual({})
    expect(warnings(run)).toContain('⚠ No heads of government found for office Q600; fill "governments" and "pms" by hand')
    expect(run.logs.at(-1)).toBe('Wrote countries/fd/source.json (0 governments, 0 leaders) and countries/fd/raw.json')
    expect(rawOf(run).credits).toEqual({})
    expect(run.list(PM)).toEqual([])
  })

  test('without an office on Wikidata there are no holders either, and no leader title', async () => {
    const world = freedonia()
    delete world.entities.Q500.claims!.P1313
    const { run, world: w } = await go(['fd', E2018], world)
    expect(warnings(run)).toContain('⚠ No heads of government found for office undefined; fill "governments" and "pms" by hand')
    expect(sourceOf(run).leaderTitle).toEqual({})
    expect(sourceOf(run)).not.toHaveProperty('office')
    expect(requests(w, /sparql/)).toHaveLength(0)
  })

  test('"office" in source.json replaces the country\'s, and its label becomes the short title', async () => {
    const world = freedonia()
    world.entities.Q601 = { labels: { en: { value: 'President of the Council (Freedonia)' }, fr: { value: 'Président du Conseil' } } }
    world.holders.Q601 = [held('Q701', '2008-06-01')]
    const { run, world: w } = await go(['fd', E2018], world, { 'countries/fd/source.json': { office: 'Q601' } })
    const source = sourceOf(run)
    expect(source.leaderTitle).toEqual({ en: 'President', fr: 'Président' })
    expect(source.governments.map((g: any) => g.pm)).toEqual(['alice-adams', 'alice-adams', 'alice-adams'])
    expect(requests(w, /sparql/).join()).toContain('wd:Q601')
    expect(requests(w, /sparql/).join()).not.toContain('wd:Q600')
  })

  test('a title without "of" is kept whole', async () => {
    const world = freedonia()
    world.entities.Q600.labels!.en.value = 'Taoiseach'
    const { run } = await go(['fd', E2018], world)
    expect(sourceOf(run).leaderTitle).toEqual({ en: 'Taoiseach', fr: 'Premier ministre' })
  })

  describe('already in source.json', () => {
    const hand = (governments: unknown[]) => ({
      'countries/fd/source.json': {
        elections: electionsOnly,
        pms: { alice: { wikidata: 'Q701' }, bobby: { wiki: 'Bob Brown (politician)' } },
        governments,
      },
    })

    test('are kept as written and extended with only the governments that began later', async () => {
      const first = { year: 2010, date: '2010-05-06', election: '2010', pm: 'alice', label: { en: 'Adams I' } }
      const second = { year: 2012, date: '2012-02-01', election: '2010', pm: 'bobby', note: { en: 'Mid-term' } }
      const { run } = await go(['fd'], freedonia(), hand([first, second]))
      expect(sourceOf(run).governments).toEqual([
        first,
        second,
        { year: 2014, date: '2014-07-01', election: '2014', pm: 'carol-clark' },
        { year: 2018, date: '2018-03-04', election: '2018', pm: 'carol-clark' },
      ])
    })

    test('without dates, only elections after the last one add governments', async () => {
      const { run } = await go(['fd'], freedonia(), hand([{ election: '2010', pm: 'alice' }, { election: 2014, pm: 'bobby' }]))
      expect(sourceOf(run).governments).toEqual([
        { election: '2010', pm: 'alice' },
        { election: 2014, pm: 'bobby' },
        { year: 2018, date: '2018-03-04', election: '2018', pm: 'carol-clark' },
      ])
    })

    test('nothing is added when the last one is the latest', async () => {
      const all = [{ year: 2018, date: '2018-03-04', election: '2018', pm: 'carol-clark' }]
      const { run } = await go(['fd'], freedonia(), hand(all))
      expect(sourceOf(run).governments).toEqual(all)
    })
  })
})

describe('photos', () => {
  test('come from Wikidata, else a free Commons lead image from the leader\'s article in any of the languages', async () => {
    const { run, world } = await go(['fd', E2018])
    expect(run.list(PM)).toEqual(['alice-adams.jpg', 'bob-brown.jpg', 'carol-clark.png'])
    expect(run.read(`${PM}/alice-adams.jpg`)).toBe('IMG:Alice Adams.jpg:330')
    expect(run.read(`${PM}/bob-brown.jpg`)).toBe('IMG:Bob Brown 2013.jpg:330')
    expect(run.read(`${PM}/carol-clark.png`)).toBe('IMG:Carol Clark.png:330')
    // Bob has no Wikidata photo: English Wikipedia's image is a local (non-Commons) file, French Wikipedia's is free.
    const lookups = requests(world, /pilicense=free|prop=imageinfo&titles=File/)
    expect(lookups.map((l) => l.replace(/\/w\/api\.php\?format=json&formatversion=2(&redirects=1)?&action=query&/, ' '))).toEqual([
      'en.wikipedia.org prop=pageimages&piprop=name&pilicense=free&titles=Bob Brown (politician)',
      'commons.wikimedia.org prop=imageinfo&titles=File:Bob_Brown_local.jpg',
      'fr.wikipedia.org prop=pageimages&piprop=name&pilicense=free&titles=Bob Brown',
      'commons.wikimedia.org prop=imageinfo&titles=File:Bob_Brown_2013.jpg',
    ])
    // Leaders with a Wikidata photo are not searched for.
    expect(lookups.join()).not.toMatch(/Alice|Carol/)
  })

  test('a leader without a free photo anywhere is reported with the file to add by hand', async () => {
    const world = freedonia()
    world.commons = world.commons.filter((f) => f !== 'Bob Brown 2013.jpg')
    delete world.entities.Q703.claims!.P18
    world.holders.Q600.push(held('Q704', '2018-09-01'))
    const { run } = await go(['fd', E2018], world)
    expect(warnings(run).filter((w) => w.includes('No photo'))).toEqual([
      `⚠ No photo for Bob Brown (politician); add ${PM}/bob-brown.jpg by hand`,
      `⚠ No photo for Carol Clark; add ${PM}/carol-clark.jpg by hand`,
      `⚠ No photo for q704; add ${PM}/q704.jpg by hand`,
    ])
    expect(run.list(PM)).toEqual(['alice-adams.jpg'])
    expect(sourceOf(run).pms['bob-brown']).not.toHaveProperty('image')
    expect(Object.keys(rawOf(run).credits)).toEqual(['alice-adams'])
  })

  test('photos already in the folder (any extension) are not searched for or downloaded again', async () => {
    const { run, world } = await go(['fd', E2018], freedonia(), {
      [`${PM}/bob-brown.jpg`]: 'mine',
      [`${PM}/alice-adams.webp`]: 'webp',
    })
    expect(run.list(PM)).toEqual(['alice-adams.webp', 'bob-brown.jpg', 'carol-clark.png'])
    expect(run.read(`${PM}/bob-brown.jpg`)).toBe('mine')
    expect(requests(world, /pageimages/)).toHaveLength(0)
    expect(requests(world, /Alice/).filter((r) => r.includes('FilePath'))).toHaveLength(0)
    // Credits are still collected for the photos the source names.
    expect(Object.keys(rawOf(run).credits).sort()).toEqual(['alice-adams', 'carol-clark'])
    expect(warnings(run).filter((w) => w.includes('No photo'))).toEqual([])
  })

  test('a download that keeps failing is retried with growing waits, then reported; the rest carry on', async () => {
    const world = freedonia()
    world.brokenFiles = ['Alice Adams.jpg', 'Flag of Freedonia.svg']
    const { run, delays, world: w } = await go(['fd', E2018], world)
    expect(warnings(run).filter((x) => x.includes('download'))).toEqual([
      `⚠ Could not download ${commons}/Alice%20Adams.jpg?width=330`,
      `⚠ Could not download ${commons}/Flag%20of%20Freedonia.svg?width=160`,
    ])
    expect(delays).toEqual([2000, 4000, 8000, 16000, 2000, 4000, 8000, 16000])
    expect(requests(w, /FilePath\/Alice/)).toHaveLength(5)
    expect(run.list(PM)).toEqual(['bob-brown.jpg', 'carol-clark.png'])
    expect(run.list('public/countries/fd')).toEqual(['emblem.png', 'pm'])
    expect(rawOf(run).credits['alice-adams'].file).toBe('Alice Adams.jpg')
  })
})

describe('credits', () => {
  test('give each photo\'s author without markup and its licence, or "Unknown" and "see Commons"', async () => {
    const { run } = await go(['fd', E2018])
    expect(rawOf(run).credits).toEqual({
      'alice-adams': { file: 'Alice Adams.jpg', author: 'Jane Doe', license: 'CC BY-SA 4.0' },
      'bob-brown': { file: 'Bob Brown 2013.jpg', author: 'Photo Bob', license: 'see Commons' },
      'carol-clark': { file: 'Carol Clark.png', author: 'Unknown', license: 'see Commons' },
    })
  })
})

describe('emblem and flag', () => {
  test('are Wikidata\'s coat of arms (160 px wide) and flag, saved with the extension the server sends', async () => {
    const { run } = await go(['fd', E2018])
    expect(run.read('public/countries/fd/emblem.png')).toBe('IMG:Coat of arms of Freedonia.svg:160')
    expect(run.read('public/countries/fd/flag.png')).toBe('IMG:Flag of Freedonia.svg:160')
  })

  test('"emblemFile" and "flagFile" in source.json replace them', async () => {
    const world = freedonia()
    world.fileTypes['Custom arms.png'] = 'image/webp'
    world.fileTypes['Custom flag.gif'] = 'image/gif'
    const { run, world: w } = await go(['fd', E2018], world, { 'countries/fd/source.json': { emblemFile: 'Custom arms.png', flagFile: 'Custom flag.gif' } })
    expect(run.list('public/countries/fd')).toEqual(['emblem.webp', 'flag.gif', 'pm'])
    expect(run.read('public/countries/fd/emblem.webp')).toBe('IMG:Custom arms.png:160')
    expect(run.read('public/countries/fd/flag.gif')).toBe('IMG:Custom flag.gif:160')
    expect(requests(w, /Coat|Flag%20of/)).toHaveLength(0)
    expect(sourceOf(run)).toMatchObject({ emblemFile: 'Custom arms.png', flagFile: 'Custom flag.gif' })
  })

  test('already-present files are kept, and a country with neither on Wikidata gets none', async () => {
    const kept = await go(['fd', E2018], freedonia(), { 'public/countries/fd/emblem.gif': 'arms', 'public/countries/fd/flag.jpg': 'flag' })
    expect(kept.run.list('public/countries/fd')).toEqual(['emblem.gif', 'flag.jpg', 'pm'])
    expect(kept.run.read('public/countries/fd/emblem.gif')).toBe('arms')
    expect(requests(kept.world, /Special:FilePath\/(Coat|Flag)/)).toHaveLength(0)

    const world = freedonia()
    delete world.entities.Q500.claims!.P94
    delete world.entities.Q500.claims!.P41
    const none = await go(['fd', E2018], world)
    expect(none.run.list('public/countries/fd')).toEqual(['pm'])
  })
})
