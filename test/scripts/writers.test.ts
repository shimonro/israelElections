import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runScript, sampleData } from './helpers'

vi.mock('../../scripts/lib/wikidata.mjs', async (importActual) => ({
  ...(await importActual<typeof import('../../scripts/lib/wikidata.mjs')>()),
  entities: vi.fn(),
}))
vi.mock('../../scripts/lib/wiki.mjs', async (importActual) => ({
  ...(await importActual<typeof import('../../scripts/lib/wiki.mjs')>()),
  downloadImage: vi.fn(),
}))
const { entities } = vi.mocked(await import('../../scripts/lib/wikidata.mjs'))
const { downloadImage } = vi.mocked(await import('../../scripts/lib/wiki.mjs'))

describe('write-meta', () => {
  const expectedMeta = (code: string, name: string) => ({
    code,
    slug: name.toLowerCase(),
    name: { en: name },
    languages: ['en'],
    emblem: null,
    flag: `/countries/${code}/flag.png`,
    years: [2000, 2004],
    chamber: { en: 'Parliament' },
    blocs: [
      { key: 'left', hue: 0, color: '#dc2626' },
      { key: 'right', hue: 222, color: '#2563eb' },
    ],
    latest: {
      year: 2004,
      seats: 100,
      results: [
        { id: 'beta', seats: 70, bloc: 'right' },
        { id: 'alpha', seats: 30, bloc: 'left', color: '#ff0000' },
      ],
    },
  })
  const files = () => ({
    'src/countries/aa/data.json': sampleData('aa', 'Aa'),
    'src/countries/aa/meta.json': { stale: true },
    'src/countries/bb/data.json': sampleData('bb', 'Bb'),
    'src/countries/bb/meta.json': { stale: true },
  })

  it('rewrites meta.json from data.json for the countries named, and no others', async () => {
    const run = await runScript('write-meta.mjs', ['bb'], files())
    expect(run.exitCode).toBeUndefined()
    expect(run.logs).toEqual(['Wrote src/countries/bb/meta.json'])
    expect(run.json('src/countries/bb/meta.json')).toEqual(expectedMeta('bb', 'Bb'))
    expect(run.json('src/countries/aa/meta.json')).toEqual({ stale: true })
    // One line plus a newline, like build-country writes it.
    expect(run.read('src/countries/bb/meta.json')).toBe(JSON.stringify(expectedMeta('bb', 'Bb')) + '\n')
  })

  it('handles several countries in the order given', async () => {
    const run = await runScript('write-meta.mjs', ['bb', 'aa'], files())
    expect(run.logs).toEqual(['Wrote src/countries/bb/meta.json', 'Wrote src/countries/aa/meta.json'])
    expect(run.json('src/countries/aa/meta.json')).toEqual(expectedMeta('aa', 'Aa'))
    expect(run.json('src/countries/bb/meta.json')).toEqual(expectedMeta('bb', 'Bb'))
  })

  it('does every country when none is named', async () => {
    const run = await runScript('write-meta.mjs', [], files())
    expect(run.logs.sort()).toEqual(['Wrote src/countries/aa/meta.json', 'Wrote src/countries/bb/meta.json'])
    expect(run.json('src/countries/aa/meta.json')).toEqual(expectedMeta('aa', 'Aa'))
    expect(run.json('src/countries/bb/meta.json')).toEqual(expectedMeta('bb', 'Bb'))
  })

  it('creates a missing meta.json, and fails for a country without data.json', async () => {
    const run = await runScript('write-meta.mjs', ['aa'], { 'src/countries/aa/data.json': sampleData('aa', 'Aa') })
    expect(run.json('src/countries/aa/meta.json')).toEqual(expectedMeta('aa', 'Aa'))
    await expect(runScript('write-meta.mjs', ['nowhere'], { 'src/countries/aa/data.json': sampleData('aa', 'Aa') })).rejects.toThrow(/ENOENT.*nowhere/)
  })
})

describe('write-compare', () => {
  it('writes src/compare.json from every country and reports the counts', async () => {
    // Directory order is aa, zz; the page sorts by name.
    const run = await runScript('write-compare.mjs', [], {
      'src/countries/aa/data.json': sampleData('aa', 'Zedland', [1990, 1994]),
      'src/countries/zz/data.json': sampleData('zz', 'Alphaland', [2000, 2004]),
    })
    expect(run.exitCode).toBeUndefined()
    const out = run.json('src/compare.json')
    expect(run.read('src/compare.json')).toBe(JSON.stringify(out) + '\n')
    expect(run.logs).toEqual([`Wrote src/compare.json: 2 countries, ${out.insights.length} insights`])
    expect(out.insights.length).toBeGreaterThan(0)
    expect(out.countries.map((c: any) => [c.code, c.name])).toEqual([['zz', 'Alphaland'], ['aa', 'Zedland']])
    expect(out.panels.all).toEqual(['zz', 'aa'])
    expect(out.countries[0]).toMatchObject({ first: 2000, last: 2004, summary: { elections: 2, governments: 2, leaders: 2 } })
    expect(out.countries[0].elections.map((e: any) => [e.year, e.largest])).toEqual([[2000, 60], [2004, 70]])
  })

  it('fails when a country has no data.json', async () => {
    await expect(runScript('write-compare.mjs', [], { 'src/countries/aa/note.txt': 'x' })).rejects.toThrow(/ENOENT.*aa\/data\.json/)
  })
})

describe('fetch-flags', () => {
  const flagEntity = (...files: string[]) => ({ claims: { P41: files.map((f) => ({ rank: 'normal', mainsnak: { datavalue: { value: f } } })) } })
  const url = (file: string) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=160`

  beforeEach(() => {
    entities.mockReset()
    downloadImage.mockReset().mockResolvedValue(true)
  })

  it('downloads the flag of each country that has a source.json and lacks one', async () => {
    entities.mockImplementation((async (ids: string[]) => ({ [ids[0]]: flagEntity(ids[0] === 'Q1' ? 'Flag of Aa.svg' : 'Flag of Bb.svg') })) as unknown as typeof entities)
    const run = await runScript('fetch-flags.mjs', [], {
      'countries/aa/source.json': { wikidata: 'Q1' },
      'countries/bb/source.json': { wikidata: 'Q2' },
      'countries/il/readme.txt': 'hand-curated: no source.json',
    })
    expect(run.exitCode).toBeUndefined()
    expect(entities.mock.calls).toEqual([[['Q1']], [['Q2']]])
    expect(downloadImage.mock.calls).toEqual([
      [url('Flag of Aa.svg'), 'public/countries/aa/flag'],
      [url('Flag of Bb.svg'), 'public/countries/bb/flag'],
    ])
    expect(run.logs).toEqual(['aa: Flag of Aa.svg ok', 'bb: Flag of Bb.svg ok'])
  })

  it.each(['png', 'jpg', 'webp', 'gif'])('skips a country that already has a flag.%s', async (ext) => {
    entities.mockResolvedValue({ Q2: flagEntity('Flag of Bb.svg') })
    const run = await runScript('fetch-flags.mjs', [], {
      'countries/aa/source.json': { wikidata: 'Q1' },
      'countries/bb/source.json': { wikidata: 'Q2' },
      [`public/countries/aa/flag.${ext}`]: 'x',
    })
    expect(entities.mock.calls).toEqual([[['Q2']]])
    expect(run.logs).toEqual(['bb: Flag of Bb.svg ok'])
  })

  it('does not count an emblem or another country\'s flag as a flag', async () => {
    entities.mockResolvedValue({ Q1: flagEntity('F.svg') })
    const run = await runScript('fetch-flags.mjs', [], {
      'countries/aa/source.json': { wikidata: 'Q1' },
      'public/countries/aa/emblem.png': 'x',
      'public/countries/bb/flag.png': 'x',
    })
    expect(run.logs).toEqual(['aa: F.svg ok'])
  })

  it('reports FAILED when the image cannot be downloaded', async () => {
    downloadImage.mockResolvedValue(false)
    entities.mockResolvedValue({ Q1: flagEntity('F.svg') })
    const run = await runScript('fetch-flags.mjs', [], { 'countries/aa/source.json': { wikidata: 'Q1' } })
    expect(run.logs).toEqual(['aa: F.svg FAILED'])
    expect(run.exitCode).toBeUndefined()
  })

  it('warns when Wikidata has no flag, downloads nothing for it, and goes on', async () => {
    entities.mockImplementation((async (ids: string[]) => (ids[0] === 'Q1' ? { Q1: { claims: {} } } : { Q2: flagEntity('Flag of Bb.svg') })) as unknown as typeof entities)
    const run = await runScript('fetch-flags.mjs', [], {
      'countries/aa/source.json': { wikidata: 'Q1' },
      'countries/bb/source.json': { wikidata: 'Q2' },
    })
    expect(run.logs).toEqual(['⚠ aa: no flag on Wikidata Q1', 'bb: Flag of Bb.svg ok'])
    expect(downloadImage.mock.calls).toEqual([[url('Flag of Bb.svg'), 'public/countries/bb/flag']])
  })

  it('warns when Wikidata does not know the item at all', async () => {
    entities.mockResolvedValue({})
    const run = await runScript('fetch-flags.mjs', [], { 'countries/aa/source.json': { wikidata: 'Q1' } })
    expect(run.logs).toEqual(['⚠ aa: no flag on Wikidata Q1'])
  })

  it('takes the countries named on the command line, even without a source.json', async () => {
    entities.mockResolvedValue({ Q1: flagEntity('Flag of Aa.svg') })
    const run = await runScript('fetch-flags.mjs', ['aa'], {
      'countries/aa/source.json': { wikidata: 'Q1' },
      'countries/bb/source.json': { wikidata: 'Q2' },
    })
    expect(entities.mock.calls).toEqual([[['Q1']]])
    expect(run.logs).toEqual(['aa: Flag of Aa.svg ok'])
  })

  it('--qid overrides the Wikidata item, wherever it stands, for hand-curated countries', async () => {
    entities.mockResolvedValue({ Q801: flagEntity('Flag of Israel.svg') })
    let run = await runScript('fetch-flags.mjs', ['il', '--qid', 'Q801'], {})
    expect(entities.mock.calls).toEqual([[['Q801']]])
    expect(downloadImage.mock.calls).toEqual([[url('Flag of Israel.svg'), 'public/countries/il/flag']])
    expect(run.logs).toEqual(['il: Flag of Israel.svg ok'])

    entities.mockClear()
    run = await runScript('fetch-flags.mjs', ['--qid', 'Q801', 'il'], { 'countries/il/source.json': { wikidata: 'Q1' } })
    expect(entities.mock.calls).toEqual([[['Q801']]])
    expect(run.logs).toEqual(['il: Flag of Israel.svg ok'])
  })

  it('--qid alone applies to every country with a source.json that lacks a flag', async () => {
    entities.mockResolvedValue({ Q5: { claims: {} } })
    const run = await runScript('fetch-flags.mjs', ['--qid', 'Q5'], { 'countries/aa/source.json': { wikidata: 'Q1' } })
    expect(run.logs).toEqual(['⚠ aa: no flag on Wikidata Q5'])
  })

  it('a --qid with no value falls back to the source.json item', async () => {
    entities.mockResolvedValue({ Q1: flagEntity('F.svg') })
    const run = await runScript('fetch-flags.mjs', ['aa', '--qid'], { 'countries/aa/source.json': { wikidata: 'Q1' } })
    expect(entities.mock.calls).toEqual([[['Q1']]])
    expect(run.logs).toEqual(['aa: F.svg ok'])
  })

  it('does nothing when every country has a flag', async () => {
    const run = await runScript('fetch-flags.mjs', ['aa', 'bb'], { 'public/countries/aa/flag.png': 'x', 'public/countries/bb/flag.jpg': 'x' })
    expect(run.logs).toEqual([])
    expect(entities).not.toHaveBeenCalled()
    expect(downloadImage).not.toHaveBeenCalled()
  })
})
