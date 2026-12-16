import { describe, expect, it } from 'vitest'
import { runScript, sampleRaw, sampleSource, type Run } from './helpers'

/** Builds country "xx". Both leaders get a photo unless `extra` brings its own pm pictures (or is null). */
const build = async (source: any, raw: any, extra: Record<string, unknown> | null = {}) => {
  const files = extra ?? {}
  const photos = extra === null || Object.keys(files).some((f) => f.includes('/pm/')) ? {} : { 'public/countries/xx/pm/anne.jpg': 'x', 'public/countries/xx/pm/bobby.jpg': 'x' }
  return runScript('build-country.mjs', ['xx'], { 'countries/xx/source.json': source, 'countries/xx/raw.json': raw, ...photos, ...files })
}

const written = (run: Run) => ({ data: run.json('src/countries/xx/data.json'), meta: run.json('src/countries/xx/meta.json') })
const problemLines = (run: Run) => run.stderr.split('\n')
const nothingWritten = (run: Run) => expect(run.exists('src')).toBe(false)

describe('build-country', () => {
  it('prints the usage and exits 1 without a country code', async () => {
    const run = await runScript('build-country.mjs', [], {})
    expect(run.exitCode).toBe(1)
    expect(run.stderr).toBe('Usage: node scripts/build-country.mjs <code>')
    expect(run.logs).toEqual([])
  })

  it('writes data.json and meta.json for a valid country', async () => {
    const run = await build(sampleSource(), sampleRaw(), { 'public/countries/xx/pm/anne.jpg': 'x', 'public/countries/xx/pm/bobby.png': 'x' })
    expect(run.exitCode).toBeUndefined()
    expect(run.stdout).toBe('Wrote src/countries/xx/data.json: 2 terms, 2000–2004')
    expect(run.list('src/countries/xx')).toEqual(['data.json', 'meta.json'])
    expect(run.read('src/countries/xx/data.json')).toMatch(/\n$/)
    const { data, meta } = written(run)
    expect(data).toEqual({
      meta: { code: 'xx', slug: 'xland', name: { en: 'Xland', de: 'Xlandia' }, languages: ['en', 'de'], emblem: null, flag: null },
      chamber: { en: 'Parliament', de: 'Parlament' },
      termLabel: 'Parliament',
      blocs: [
        { key: 'left', name: { en: 'Left' }, hue: 0, color: '#dc2626' },
        { key: 'right', name: { en: 'Right' }, hue: 222, color: '#2563eb' },
      ],
      pms: { anne: { name: { en: 'Ann Doe' }, photo: '/countries/xx/pm/anne.jpg' }, bobby: { name: { en: 'Bob Roe' }, photo: '/countries/xx/pm/bobby.png' } },
      terms: [
        {
          term: '2000–2004',
          year: 2000,
          pm: 'anne',
          seats: 100,
          results: [
            { id: 'alpha', name: { en: 'Alpha', de: 'Alpha DE' }, seats: 60, bloc: 'left', color: '#ff0000' },
            { id: 'beta', name: { en: 'Beta', de: 'Beta DE' }, seats: 40, bloc: 'right' },
          ],
        },
        {
          term: '2004–',
          year: 2004,
          pm: 'bobby',
          seats: 100,
          results: [
            { id: 'beta', name: { en: 'Beta', de: 'Beta DE' }, seats: 70, bloc: 'right' },
            { id: 'alpha', name: { en: 'Alpha', de: 'Alpha DE' }, seats: 30, bloc: 'left', color: '#ff0000' },
          ],
        },
      ],
      sources: [{ name: 'Wikipedia', url: 'https://en.wikipedia.org' }],
      credits: ['Ann Doe: A. Photographer, CC BY 4.0, via Wikimedia Commons'],
    })
    expect(Object.keys(data.terms[0])).not.toContain('government')
    expect(data).not.toHaveProperty('leaderTitle')
    // meta.json is the landing page's summary of data.json, on one line.
    expect(run.read('src/countries/xx/meta.json').trim().split('\n')).toHaveLength(1)
    expect(meta).toEqual({
      ...data.meta,
      years: [2000, 2004],
      chamber: data.chamber,
      blocs: [{ key: 'left', hue: 0, color: '#dc2626' }, { key: 'right', hue: 222, color: '#2563eb' }],
      latest: {
        year: 2004,
        seats: 100,
        results: [{ id: 'beta', seats: 70, bloc: 'right' }, { id: 'alpha', seats: 30, bloc: 'left', color: '#ff0000' }],
      },
    })
  })

  describe('problems', () => {
    it('lists every problem, exits 1 and writes nothing', async () => {
      const source = sampleSource()
      delete source.chamber
      source.parties.Beta.bloc = 'martian'
      source.governments[1].pm = 'zedd'
      const raw = sampleRaw()
      raw.results['2000'].rows.push({ link: 'Gamma', seats: 5 })
      const run = await build(source, raw)
      expect(run.exitCode).toBe(1)
      expect(run.logs).toEqual([])
      // The unknown bloc is found in both elections (5 problems), but listed once.
      expect(problemLines(run)).toEqual([
        '5 problem(s) in countries/xx/source.json:',
        '- The chamber has no name; set "chamber": { "en": "..." } in source.json',
        '- Party "Beta" has bloc "martian", not one of left',
        '- 2000: party "Gamma" is not in parties (run fetch-country.mjs again)',
        '- Government 2 (2004): leader "zedd" is not in pms',
      ])
      nothingWritten(run)
    })

    it('needs a chamber name', async () => {
      for (const chamber of [undefined, {}, { de: 'Parlament' }]) {
        const source = sampleSource()
        source.chamber = chamber
        const run = await build(source, sampleRaw())
        expect(run.exitCode).toBe(1)
        expect(run.stderr).toBe('1 problem(s) in countries/xx/source.json:\n- The chamber has no name; set "chamber": { "en": "..." } in source.json')
        nothingWritten(run)
      }
    })

    it('rejects a party that is not in parties, but ignores such a row with no seats', async () => {
      const raw = sampleRaw()
      raw.results['2000'].rows.push({ link: 'Gamma', seats: 0 })
      raw.results['2004'].rows.push({ link: 'Delta', seats: 3 })
      const run = await build(sampleSource(), raw)
      expect(run.exitCode).toBe(1)
      expect(run.stderr).toBe('1 problem(s) in countries/xx/source.json:\n- 2004: party "Delta" is not in parties (run fetch-country.mjs again)')
      nothingWritten(run)
    })

    it('rejects an unknown bloc, also one set by blocByYear for that election only', async () => {
      const source = sampleSource()
      source.parties.Beta.bloc = 'martian'
      let run = await build(source, sampleRaw())
      expect(run.exitCode).toBe(1)
      expect(run.stderr).toBe('2 problem(s) in countries/xx/source.json:\n- Party "Beta" has bloc "martian", not one of left')

      const s2 = sampleSource()
      s2.parties.Beta.blocByYear = { '2004': 'venusian' }
      run = await build(s2, sampleRaw())
      expect(run.exitCode).toBe(1)
      expect(run.stderr).toBe('1 problem(s) in countries/xx/source.json:\n- Party "Beta" has bloc "venusian", not one of left,right')
    })

    it('rejects a bloc that is neither listed nor standard, and lists the country\'s own blocs', async () => {
      const source = sampleSource()
      source.blocs = [{ key: 'arab', name: { en: 'Arab' }, hue: 120, color: '#0a0' }]
      source.parties.Beta.bloc = 'mystery'
      const run = await build(source, sampleRaw())
      expect(run.stderr).toContain('Party "Beta" has bloc "mystery", not one of arab,left')
    })

    it('rejects an election missing from raw.json', async () => {
      const source = sampleSource()
      source.governments.push({ election: 2008, year: 2008, pm: 'anne' })
      const run = await build(source, sampleRaw())
      expect(run.exitCode).toBe(1)
      expect(run.stderr).toBe('1 problem(s) in countries/xx/source.json:\n- Government 3: no election "2008" in raw.json')
    })

    it('rejects an election with no seats and points at the article', async () => {
      const raw = sampleRaw()
      raw.results['2004'].rows = [{ link: 'Alpha', seats: 0 }]
      const run = await build(sampleSource(), raw)
      expect(run.exitCode).toBe(1)
      expect(run.stderr).toBe(
        '1 problem(s) in countries/xx/source.json:\n- 2004: no seats in "2004 Xland election" (its results may be on a separate article for the parliament); add "fixes" or leave the election out',
      )
      nothingWritten(run)
    })

    it('rejects a leader missing from pms (and builds no entry for them)', async () => {
      const source = sampleSource()
      source.governments[0].pm = 'zedd'
      const run = await build(source, sampleRaw())
      expect(run.exitCode).toBe(1)
      expect(run.stderr).toBe('1 problem(s) in countries/xx/source.json:\n- Government 1 (2000): leader "zedd" is not in pms')
      nothingWritten(run)
    })

    it('rejects seat totals that do not add up, with the table and chamber numbers', async () => {
      const raw = sampleRaw()
      raw.results['2000'].rows[0].seats = 50 // 90 of 100: a gap of 10%, over the 5% allowed
      const run = await build(sampleSource(), raw)
      expect(run.exitCode).toBe(1)
      expect(run.stderr).toBe('1 problem(s) in countries/xx/source.json:\n- 2000: parties add up to 90 seats, but the chamber has 100; add a fix')
      nothingWritten(run)
    })

    it('reports a problem once even when several governments repeat it, but counts every one', async () => {
      const source = sampleSource()
      source.governments.push({ election: '2004', year: 2005, pm: 'bobby' })
      const raw = sampleRaw()
      raw.results['2004'].rows.push({ link: 'Gamma', seats: 5 })
      const run = await build(source, raw)
      expect(problemLines(run)).toEqual(['2 problem(s) in countries/xx/source.json:', '- 2004: party "Gamma" is not in parties (run fetch-country.mjs again)'])
    })

    it('rejects two different Wikidata items under one key, naming both', async () => {
      const source = sampleSource()
      source.parties['Alpha (old)'] = { key: 'alpha', name: { en: 'Alpha' }, bloc: 'left', wikidata: 'Q99' }
      const run = await build(source, sampleRaw())
      expect(run.exitCode).toBe(1)
      expect(run.stderr).toBe('1 problem(s) in countries/xx/source.json:\n- Parties "Alpha" and "Alpha (old)" share the key "alpha"; give one another key')
    })

    it('accepts several titles of one Wikidata item under one key, and parties without a Wikidata item', async () => {
      const source = sampleSource()
      source.parties['Alpha (renamed)'] = { key: 'alpha', name: { en: 'Alpha' }, bloc: 'left', wikidata: 'Q1' }
      source.parties['Gamma'] = { key: 'alpha', name: { en: 'Gamma' }, bloc: 'left' }
      const raw = sampleRaw()
      raw.results['2000'].rows = [{ link: 'Alpha', seats: 30 }, { link: 'Alpha (renamed)', seats: 20 }, { link: 'Gamma', seats: 10 }, { link: 'Beta', seats: 40 }]
      const run = await build(source, raw)
      expect(run.exitCode).toBeUndefined()
      const { terms } = written(run).data
      // One result: the seats of all three titles, with the name and colour of the first.
      expect(terms[0].results).toEqual([
        { id: 'alpha', name: { en: 'Alpha', de: 'Alpha DE' }, seats: 60, bloc: 'left', color: '#ff0000' },
        { id: 'beta', name: { en: 'Beta', de: 'Beta DE' }, seats: 40, bloc: 'right' },
      ])
    })
  })

  describe('seats', () => {
    it('applies fixes to a row and adds a row for a party the table lacks', async () => {
      const source = sampleSource()
      source.parties.Gamma = { key: 'gamma', name: { en: 'Gamma', de: 'Gamma DE' }, bloc: 'left' }
      source.fixes = { '2000': { Alpha: 50, Gamma: 10 } }
      const raw = sampleRaw()
      const run = await build(source, raw)
      expect(run.exitCode).toBeUndefined()
      const { terms } = written(run).data
      expect(terms[0].results.map((r: any) => [r.id, r.seats])).toEqual([['alpha', 50], ['beta', 40], ['gamma', 10]])
      expect(terms[0].seats).toBe(100)
      // The other election is untouched.
      expect(terms[1].results.map((r: any) => [r.id, r.seats])).toEqual([['beta', 70], ['alpha', 30]])
    })

    it('a fix of 0 seats removes a party', async () => {
      const source = sampleSource()
      source.fixes = { '2000': { Beta: 0, Alpha: 100 } }
      const run = await build(source, sampleRaw())
      expect(written(run).data.terms[0].results.map((r: any) => [r.id, r.seats])).toEqual([['alpha', 100]])
    })

    it('a fix for a party that is not in parties is a problem', async () => {
      const source = sampleSource()
      source.fixes = { '2000': { Nobody: 5 } }
      const run = await build(source, sampleRaw())
      expect(run.exitCode).toBe(1)
      expect(run.stderr).toContain('2000: party "Nobody" is not in parties')
    })

    it('does not change raw.json', async () => {
      const source = sampleSource()
      source.fixes = { '2000': { Alpha: 50, Gamma: 10 } }
      source.parties.Gamma = { key: 'gamma', name: { en: 'Gamma' }, bloc: 'left' }
      const raw = sampleRaw()
      const run = await build(source, raw)
      expect(run.json('countries/xx/raw.json')).toEqual(raw)
    })

    it('shows a small shortfall as "Others" in the other bloc, with a note', async () => {
      const raw = sampleRaw()
      raw.results['2000'].rows[1].seats = 37 // 97 of 100
      const run = await build(sampleSource(), raw)
      expect(run.exitCode).toBeUndefined()
      expect(run.logs[0]).toBe('note: 2000: 3 of 100 seats not in Wikipedia\'s table, shown as "Others"')
      const { data } = written(run)
      expect(data.terms[0].seats).toBe(100)
      expect(data.terms[0].results).toEqual([
        { id: 'alpha', name: { en: 'Alpha', de: 'Alpha DE' }, seats: 60, bloc: 'left', color: '#ff0000' },
        { id: 'beta', name: { en: 'Beta', de: 'Beta DE' }, seats: 37, bloc: 'right' },
        { id: 'others', name: { en: 'Others' }, seats: 3, bloc: 'other' },
      ])
      // The "other" bloc is added (once, at the end of the scale) because Others uses it.
      expect(data.blocs.map((b: any) => b.key)).toEqual(['left', 'right', 'other'])
      expect(data.blocs[2]).toEqual({ key: 'other', name: { en: 'Other' }, color: '#94a3b8' })
    })

    it('allows a gap of exactly maxGap (default 5%) but not more', async () => {
      const raw = sampleRaw()
      raw.results['2000'].rows[1].seats = 35 // exactly 5 of 100
      let run = await build(sampleSource(), raw)
      expect(run.exitCode).toBeUndefined()
      expect(written(run).data.terms[0].results.at(-1)).toMatchObject({ id: 'others', seats: 5 })

      raw.results['2000'].rows[1].seats = 34
      run = await build(sampleSource(), raw)
      expect(run.exitCode).toBe(1)
      expect(run.stderr).toContain('2000: parties add up to 94 seats, but the chamber has 100; add a fix')
    })

    it('uses source.maxGap for the largest allowed gap', async () => {
      const raw = sampleRaw()
      raw.results['2000'].rows[1].seats = 30 // 90 of 100
      const source = sampleSource()
      source.maxGap = 0.1
      const run = await build(source, raw)
      expect(run.exitCode).toBeUndefined()
      expect(written(run).data.terms[0].results.at(-1)).toMatchObject({ id: 'others', seats: 10 })

      source.maxGap = 0.09
      expect((await build(source, raw)).exitCode).toBe(1)
      source.maxGap = 0
      raw.results['2000'].rows[1].seats = 39
      expect((await build(source, raw)).exitCode).toBe(1)
    })

    it('keeps one "other" bloc when several elections have Others, or a party is already in it', async () => {
      const raw = sampleRaw()
      raw.results['2000'].rows[1].seats = 38
      raw.results['2004'].rows[1].seats = 68
      let run = await build(sampleSource(), raw)
      expect(written(run).data.blocs.map((b: any) => b.key)).toEqual(['left', 'right', 'other'])
      expect(run.logs.filter((l) => l.includes('Others'))).toHaveLength(2)

      const source = sampleSource()
      source.parties.Beta.bloc = 'other'
      source.blocs = [{ key: 'other', name: { en: 'Misc' }, color: '#000' }]
      run = await build(source, raw)
      expect(written(run).data.blocs).toEqual([
        { key: 'left', name: { en: 'Left' }, hue: 0, color: '#dc2626' },
        { key: 'other', name: { en: 'Misc' }, color: '#000' },
      ])
    })

    it('trusts a table with more seats than the infobox and says so', async () => {
      const raw = sampleRaw()
      raw.results['2000'].seats = 95
      const run = await build(sampleSource(), raw)
      expect(run.exitCode).toBeUndefined()
      expect(run.logs[0]).toBe('note: 2000: the table has 100 seats, the infobox 95; using 100')
      const { data } = written(run)
      expect(data.terms[0].seats).toBe(100)
      expect(data.terms[0].results.map((r: any) => r.id)).not.toContain('others')
    })

    it('builds an election whose infobox has no seat count from the table alone', async () => {
      for (const seats of [0, undefined]) {
        const raw = sampleRaw()
        raw.results['2000'].seats = seats
        const run = await build(sampleSource(), raw)
        expect(run.exitCode).toBeUndefined()
        // A table with seats against an infobox without any is noted when the infobox says 0, and silently trusted when it says nothing.
        expect(run.logs.filter((l) => l.startsWith('note:'))).toEqual(seats === 0 ? ['note: 2000: the table has 100 seats, the infobox 0; using 100'] : [])
        const { terms } = written(run).data
        expect(terms[0].seats).toBe(100)
        expect(terms[0].results.map((r: any) => r.id)).toEqual(['alpha', 'beta'])
      }
    })
  })

  describe('terms', () => {
    it('names terms by year range unless termStart numbers the parliaments', async () => {
      const source = sampleSource()
      source.termStart = 20
      const run = await build(source, sampleRaw())
      expect(written(run).data.terms.map((t: any) => t.term)).toEqual([20, 21])
    })

    it('labels each government by its election, even when two governments share one', async () => {
      const source = sampleSource()
      source.elections.push({ year: 2008, wiki: '2008 Xland election' })
      source.governments.splice(1, 0, { election: '2000', year: 2002, pm: 'bobby' })
      source.governments.push({ election: '2008', year: 2008, pm: 'anne' })
      const raw = sampleRaw()
      raw.results['2008'] = { wiki: '2008', seats: 100, rows: [{ link: 'Alpha', seats: 100 }] }
      const run = await build(source, raw)
      const { terms, pms } = written(run).data
      expect(terms.map((t: any) => [t.term, t.year, t.pm])).toEqual([
        ['2000–2004', 2000, 'anne'],
        ['2000–2004', 2002, 'bobby'],
        ['2004–2008', 2004, 'bobby'],
        ['2008–', 2008, 'anne'],
      ])
      // Each leader once, in order of first appearance.
      expect(Object.keys(pms)).toEqual(['anne', 'bobby'])
      expect(run.stdout).toContain('4 terms, 2000–2008')
    })

    it('shows the government name only when the source names it (null means none was formed)', async () => {
      const source = sampleSource()
      source.governments[0].label = 'Cabinet Ann I'
      source.governments[0].note = 'Minority'
      source.governments[1].label = null
      const run = await build(source, sampleRaw())
      const { terms } = written(run).data
      expect(terms[0]).toMatchObject({ government: 'Cabinet Ann I', note: 'Minority' })
      expect(terms[1]).toHaveProperty('government', null)
      expect(terms[1]).not.toHaveProperty('note')
    })

    it('uses a bloc per election from blocByYear and falls back to bloc', async () => {
      const source = sampleSource()
      source.parties.Beta.blocByYear = { '2004': 'left', 1999: 'far-right' }
      const run = await build(source, sampleRaw())
      const { data } = written(run)
      expect(data.terms[0].results.find((r: any) => r.id === 'beta').bloc).toBe('right')
      expect(data.terms[1].results.find((r: any) => r.id === 'beta').bloc).toBe('left')
      // Only blocs some term uses are kept: 'far-right' (only listed for 1999) is not.
      expect(data.blocs.map((b: any) => b.key)).toEqual(['left', 'right'])
    })

    it('adds the standard blocs that parties use, in left-to-right order, around the country\'s own', async () => {
      const source = sampleSource()
      source.blocs = [{ key: 'arab', name: { en: 'Arab' }, hue: 120, color: '#0a0' }]
      source.parties.Beta.bloc = 'far-right'
      source.parties.Gamma = { key: 'gamma', name: { en: 'Gamma', de: 'Gamma DE' }, bloc: 'centre' }
      source.parties.Delta = { key: 'delta', name: { en: 'Delta', de: 'Delta DE' }, bloc: 'arab' }
      const raw = sampleRaw()
      raw.results['2004'].rows = [{ link: 'Alpha', seats: 20 }, { link: 'Beta', seats: 40 }, { link: 'Gamma', seats: 30 }, { link: 'Delta', seats: 10 }]
      const run = await build(source, raw)
      expect(run.exitCode).toBeUndefined()
      // Parties are listed Alpha(left), Beta(far-right), Gamma(centre), Delta(arab): far-right goes after
      // the unordered 'arab' entry's tail, then centre goes before far-right, left before centre.
      expect(written(run).data.blocs.map((b: any) => b.key)).toEqual(['arab', 'left', 'centre', 'far-right'])
    })

    it('keeps listed blocs where the source put them and replaces the colours it overrides', async () => {
      const source = sampleSource()
      source.blocs = [
        { key: 'right', name: { en: 'Republicans' }, hue: 0, color: '#d00' },
        { key: 'left', name: { en: 'Democrats' }, hue: 220, color: '#00d' },
        { key: 'unused', name: { en: 'Unused' }, hue: 1, color: '#111' },
      ]
      const run = await build(source, sampleRaw())
      expect(written(run).data.blocs.map((b: any) => [b.key, b.color])).toEqual([['right', '#d00'], ['left', '#00d']])
    })

    it('includes leaderTitle only when the source has one', async () => {
      const source = sampleSource()
      source.leaderTitle = 'Chancellor'
      const run = await build(source, sampleRaw())
      expect(written(run).data.leaderTitle).toBe('Chancellor')
    })

    it('copies the source name, slug and sources', async () => {
      const source = sampleSource()
      source.slug = 'xlandia'
      source.sources = [{ name: 'Other', url: 'https://example.org' }]
      const run = await build(source, sampleRaw())
      expect(written(run).data.sources).toEqual([{ name: 'Other', url: 'https://example.org' }])
      expect(written(run).meta.slug).toBe('xlandia')
    })
  })

  describe('leaders and pictures', () => {
    it('notes a leader without a photo (not a problem) and still builds', async () => {
      const source = sampleSource()
      delete source.pms.bobby.wiki
      const run = await build(source, sampleRaw(), { 'public/countries/xx/pm/anne.webp': 'x' })
      expect(run.exitCode).toBeUndefined()
      expect(run.logs).toEqual([
        'note: No photo for bobby; showing initials (add public/countries/xx/pm/bobby.jpg)',
        'Wrote src/countries/xx/data.json: 2 terms, 2000–2004',
      ])
      expect(run.stderr).toBe('')
      const { pms } = written(run).data
      expect(pms.anne).toEqual({ name: { en: 'Ann Doe' }, photo: '/countries/xx/pm/anne.webp' })
      expect(pms.bobby).toEqual({ name: { en: 'Bob Roe' } })
    })

    it('names the leader by Wikipedia title in the photo note', async () => {
      const run = await build(sampleSource(), sampleRaw(), null)
      expect(run.logs.slice(0, 2)).toEqual([
        'note: No photo for Ann Doe; showing initials (add public/countries/xx/pm/anne.jpg)',
        'note: No photo for Bob Roe; showing initials (add public/countries/xx/pm/bobby.jpg)',
      ])
    })

    it('prints a note once however many governments repeat it', async () => {
      const source = sampleSource()
      source.governments[1].pm = 'anne'
      const run = await build(source, sampleRaw(), null)
      expect(run.logs.filter((l) => l.startsWith('note:'))).toHaveLength(1)
    })

    it('prefers jpg, then png, webp, gif for photos', async () => {
      const files: Record<string, string> = {}
      for (const f of ['anne.gif', 'anne.webp', 'anne.png', 'anne.jpg', 'bobby.gif', 'bobby.webp', 'bobby.png']) files[`public/countries/xx/pm/${f}`] = 'x'
      const source = sampleSource()
      source.governments.push({ election: '2004', year: 2005, pm: 'cyrus' })
      source.pms.cyrus = { name: { en: 'Cy' } }
      const run = await build(source, sampleRaw(), { ...files, 'public/countries/xx/pm/cyrus.gif': 'x' })
      const { pms } = written(run).data
      expect([pms.anne.photo, pms.bobby.photo, pms.cyrus.photo]).toEqual(['/countries/xx/pm/anne.jpg', '/countries/xx/pm/bobby.png', '/countries/xx/pm/cyrus.gif'])
      expect(run.logs.filter((l) => l.startsWith('note:'))).toEqual([])
    })

    it('finds emblem and flag in public/countries/<code>/', async () => {
      const run = await build(sampleSource(), sampleRaw(), { 'public/countries/xx/emblem.png': 'x', 'public/countries/xx/flag.webp': 'x', 'public/countries/xx/flag.gif': 'x' })
      const { data, meta } = written(run)
      expect(data.meta.emblem).toBe('/countries/xx/emblem.png')
      expect(data.meta.flag).toBe('/countries/xx/flag.webp')
      expect(meta.emblem).toBe('/countries/xx/emblem.png')
      expect(meta.flag).toBe('/countries/xx/flag.webp')
    })

    it('does not look at another country\'s pictures', async () => {
      const run = await build(sampleSource(), sampleRaw(), { 'public/countries/yy/flag.png': 'x', 'public/countries/yy/pm/anne.jpg': 'x' })
      expect(written(run).data.meta.flag).toBeNull()
      expect(written(run).data.pms.anne.photo).toBeUndefined()
    })

    it('credits only leaders that are in the data, in the credits order', async () => {
      const raw = sampleRaw()
      raw.credits = {
        bobby: { author: 'B. Photographer', license: 'CC0' },
        stranger: { author: 'Nobody', license: 'CC0' },
        anne: { author: 'A. Photographer', license: 'CC BY 4.0' },
      }
      const run = await build(sampleSource(), raw)
      expect(written(run).data.credits).toEqual([
        'Bob Roe: B. Photographer, CC0, via Wikimedia Commons',
        'Ann Doe: A. Photographer, CC BY 4.0, via Wikimedia Commons',
      ])
    })

    it('credits a leader by key when they have no English name, and builds with no credits at all', async () => {
      const source = sampleSource()
      source.pms.anne = { name: { de: 'Anna' } }
      source.pms.bobby = { wiki: 'Bob Roe' }
      const raw = sampleRaw()
      raw.credits = { anne: { author: 'A', license: 'L' }, bobby: { author: 'B', license: 'L' } }
      let run = await build(source, raw, null)
      expect(written(run).data.credits).toEqual(['anne: A, L, via Wikimedia Commons', 'bobby: B, L, via Wikimedia Commons'])
      expect(written(run).data.pms.bobby).toEqual({})

      delete raw.credits
      run = await build(source, raw, null)
      expect(written(run).data.credits).toEqual([])
    })
  })

  describe('languages', () => {
    const noGerman = () => {
      const source = sampleSource()
      // German names equal English ones, or are missing: none of the parties is named differently.
      source.parties.Alpha.name = { en: 'Alpha', de: 'Alpha' }
      source.parties.Beta.name = { en: 'Beta' }
      return source
    }

    it('keeps a language that names at least 40% of the parties differently from English', async () => {
      const source = sampleSource()
      source.parties.Beta.name = { en: 'Beta' } // 1 of 2 parties: 50%
      const run = await build(source, sampleRaw())
      expect(written(run).data.meta.languages).toEqual(['en', 'de'])
      expect(written(run).meta.languages).toEqual(['en', 'de'])
      expect(run.logs.some((l) => l.includes('dropped'))).toBe(false)
    })

    it('counts each party once however many terms it is in, and keeps exactly 40%', async () => {
      const source = sampleSource()
      for (const [title, key] of [['Gamma', 'gamma'], ['Delta', 'delta'], ['Eps', 'eps']]) source.parties[title] = { key, name: { en: title }, bloc: 'left' }
      source.parties.Beta.name = { en: 'Beta' }
      const raw = sampleRaw()
      for (const y of ['2000', '2004']) raw.results[y].rows = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Eps'].map((link) => ({ link, seats: 20 }))
      // Only Alpha of five parties has a German name: 20%.
      let run = await build(source, raw)
      expect(written(run).data.meta.languages).toEqual(['en'])
      expect(run.logs).toContain('note: dropped de from languages: too few names are translated')
      // Alpha and Gamma: 2 of 5 is exactly 40%.
      source.parties.Gamma.name.de = 'Gamma DE'
      run = await build(source, raw)
      expect(written(run).data.meta.languages).toEqual(['en', 'de'])
    })

    it('drops a language that rarely differs from English, says so, and records the rest', async () => {
      const source = noGerman()
      source.languages = ['en', 'de', 'fr']
      source.parties.Alpha.name.fr = 'Alphe'
      source.parties.Beta.name.fr = 'Bête'
      const run = await build(source, sampleRaw())
      expect(run.logs[0]).toBe('note: dropped de from languages: too few names are translated')
      const { data, meta } = written(run)
      expect(data.meta.languages).toEqual(['en', 'fr'])
      expect(meta.languages).toEqual(['en', 'fr'])
    })

    it('lists every dropped language, and always keeps English', async () => {
      const source = noGerman()
      source.languages = ['en', 'de', 'it']
      source.parties.Alpha.name.it = 'Alpha'
      const run = await build(source, sampleRaw())
      expect(run.logs[0]).toBe('note: dropped de, it from languages: too few names are translated')
      expect(written(run).data.meta.languages).toEqual(['en'])
    })

    it('strips the names in a dropped language from the data', async () => {
      const source = noGerman()
      source.parties.Alpha.name.de = 'Alfa' // one of two parties would be 50%: make it 1 of 3
      source.parties.Gamma = { key: 'gamma', name: { en: 'Gamma' }, bloc: 'left' }
      source.parties.Delta = { key: 'delta', name: { en: 'Delta' }, bloc: 'left' }
      const raw = sampleRaw()
      raw.results['2000'].rows = [{ link: 'Alpha', seats: 40 }, { link: 'Beta', seats: 30 }, { link: 'Gamma', seats: 20 }, { link: 'Delta', seats: 10 }]
      const run = await build(source, raw)
      expect(written(run).data.meta.languages).toEqual(['en'])
      const text = run.read('src/countries/xx/data.json')
      expect(text).not.toContain('Alfa')
      expect(text).not.toContain('Xlandia')
      expect(text).not.toContain('Parlament')
    })

    it('strips languages that were removed from source.languages', async () => {
      const source = sampleSource()
      source.languages = ['en']
      const run = await build(source, sampleRaw())
      expect(run.logs.some((l) => l.includes('dropped'))).toBe(false)
      const text = run.read('src/countries/xx/data.json')
      expect(text).not.toContain('Alpha DE')
      expect(text).not.toContain('Xlandia')
      expect(written(run).data.meta.languages).toEqual(['en'])
    })

    it('strips regional codes such as zh-tw too, and only strips objects made entirely of language codes', async () => {
      const source = sampleSource()
      source.languages = ['en', 'zh-tw']
      source.name = { en: 'Xland', 'zh-tw': 'X地', ami: 'Xami' }
      for (const party of Object.values(source.parties) as { name: Record<string, string> }[]) party.name['zh-tw'] = `${party.name.en}甲`
      const run = await build(source, sampleRaw())
      const { data } = written(run)
      expect(data.meta.name).toEqual({ en: 'Xland', 'zh-tw': 'X地' })
    })
  })
})
