import { describe, expect, test } from 'vitest'
import {
  ALIGNMENTS,
  alignmentBloc,
  alignmentOf,
  claimIds,
  entities,
  ideologyBloc,
  label,
  officeHolders,
  qidsOf,
  sparql,
} from '../../scripts/lib/wikidata.mjs'
import { instantTimers, jsonResponse, mockFetch } from './fetch-mock'

const urlOf = (call: unknown[]) => new URL(String(call[0]))
const params = (call: unknown[]) => urlOf(call).searchParams

describe('entities', () => {
  test('asks Wikidata (not Wikipedia) for the ids and returns the merged entities', async () => {
    const f = mockFetch((url) => {
      const ids = url.searchParams.get('ids')!.split('|')
      return jsonResponse({ entities: Object.fromEntries(ids.map((id) => [id, { id }])) })
    })
    expect(await entities(['Q1', 'Q2'])).toEqual({ Q1: { id: 'Q1' }, Q2: { id: 'Q2' } })
    const url = urlOf(f.mock.calls[0])
    expect(url.origin + url.pathname).toBe('https://www.wikidata.org/w/api.php')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      format: 'json',
      formatversion: '2',
      action: 'wbgetentities',
      ids: 'Q1|Q2',
      props: 'claims|labels|sitelinks',
    })
  })

  test('drops empty and repeated ids, and passes custom props', async () => {
    const f = mockFetch(() => jsonResponse({ entities: {} }))
    await entities(['Q1', undefined, 'Q1', '', null, 'Q2'], 'labels')
    expect(params(f.mock.calls[0]).get('ids')).toBe('Q1|Q2')
    expect(params(f.mock.calls[0]).get('props')).toBe('labels')
  })

  test('requests 50 ids at a time', async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `Q${i + 1}`)
    const f = mockFetch((url) => jsonResponse({ entities: Object.fromEntries(url.searchParams.get('ids')!.split('|').map((id) => [id, { id }])) }))
    const out = await entities(ids)
    expect(f.mock.calls.map((c) => params(c).get('ids')!.split('|').length)).toEqual([50, 50, 1])
    expect(Object.keys(out)).toHaveLength(101)
    expect(out.Q101).toEqual({ id: 'Q101' })
  })

  test('no ids means no request', async () => {
    const f = mockFetch(() => jsonResponse({ entities: {} }))
    expect(await entities([null, ''])).toEqual({})
    expect(f).not.toHaveBeenCalled()
  })
})

describe('qidsOf', () => {
  test('maps the titles asked for to Wikidata ids, through normalization and redirects', async () => {
    const f = mockFetch(() =>
      jsonResponse({
        query: {
          normalized: [{ from: 'labour party', to: 'Labour party' }],
          redirects: [{ from: 'Labour party', to: 'Labour Party (UK)' }],
          pages: [
            { title: 'Labour Party (UK)', pageprops: { wikibase_item: 'Q9630' } },
            { title: 'Direct', pageprops: { wikibase_item: 'Q5' } },
            { title: 'No item', pageprops: {} },
            { title: 'No props' },
          ],
        },
      }),
    )
    expect(await qidsOf(['labour party', 'Direct', 'No item', 'No props', '', 'Direct'])).toEqual({ 'labour party': 'Q9630', Direct: 'Q5' })
    const p = params(f.mock.calls[0])
    expect(p.get('prop')).toBe('pageprops')
    expect(p.get('ppprop')).toBe('wikibase_item')
    expect(p.get('titles')).toBe('labour party|Direct|No item|No props')
  })

  test('asks 50 titles at a time and skips the request when there are none', async () => {
    const f = mockFetch((url) =>
      jsonResponse({ query: { pages: url.searchParams.get('titles')!.split('|').map((title) => ({ title, pageprops: { wikibase_item: `Q-${title}` } })) } }),
    )
    const out = await qidsOf(Array.from({ length: 51 }, (_, i) => `T${i}`))
    expect(f).toHaveBeenCalledTimes(2)
    expect(out.T0).toBe('Q-T0')
    expect(out.T50).toBe('Q-T50')
    f.mockClear()
    expect(await qidsOf([null, ''])).toEqual({})
    expect(f).not.toHaveBeenCalled()
  })
})

describe('sparql', () => {
  test('sends the encoded query asking for SPARQL JSON and returns the bindings', async () => {
    const f = mockFetch(() => jsonResponse({ results: { bindings: [{ x: { value: '1' } }] } }))
    expect(await sparql('SELECT ?x WHERE { ?x wdt:P31 wd:Q5 } # & "ß"')).toEqual([{ x: { value: '1' } }])
    const url = urlOf(f.mock.calls[0])
    expect(url.origin + url.pathname).toBe('https://query.wikidata.org/sparql')
    expect(url.searchParams.get('query')).toBe('SELECT ?x WHERE { ?x wdt:P31 wd:Q5 } # & "ß"')
    const headers = (f.mock.calls[0][1] as RequestInit).headers as Record<string, string>
    expect(headers.Accept).toBe('application/sparql-results+json')
    expect(headers['User-Agent']).toMatch(/^election-lapser-bot/)
  })

  test('retries failures with a growing wait, then succeeds', async () => {
    const delays = instantTimers()
    const answers = [new Response('', { status: 429 }), new Response('', { status: 504 }), jsonResponse({ results: { bindings: [] } })]
    const f = mockFetch(() => answers.shift()!)
    expect(await sparql('q')).toEqual([])
    expect(f).toHaveBeenCalledTimes(3)
    expect(delays).toEqual([2000, 4000])
  })

  test('throws with the status after five attempts', async () => {
    const delays = instantTimers()
    const f = mockFetch(() => new Response('', { status: 503 }))
    await expect(sparql('q')).rejects.toThrow('SPARQL 503')
    expect(f).toHaveBeenCalledTimes(5)
    expect(delays).toEqual([2000, 4000, 6000, 8000])
  })
})

describe('claimIds', () => {
  const claim = (value: unknown, rank = 'normal') => ({ rank, mainsnak: { datavalue: value === undefined ? undefined : { value } } })

  test('returns [] for a missing entity, claims or property', () => {
    expect(claimIds(undefined, 'P1')).toEqual([])
    expect(claimIds({}, 'P1')).toEqual([])
    expect(claimIds({ claims: { P2: [claim('x')] } }, 'P1')).toEqual([])
  })

  test('unwraps entity ids and keeps plain values', () => {
    const e = { claims: { P1: [claim({ id: 'Q1', 'entity-type': 'item' }), claim('https://example.org'), claim({ time: '+2020-01-01' })] } }
    expect(claimIds(e, 'P1')).toEqual(['Q1', 'https://example.org', { time: '+2020-01-01' }])
  })

  test('drops deprecated claims and puts preferred ones first, keeping the rest in order', () => {
    const e = {
      claims: {
        P1: [claim({ id: 'Q1' }), claim({ id: 'Q2' }, 'deprecated'), claim({ id: 'Q3' }, 'preferred'), claim({ id: 'Q4' }), claim({ id: 'Q5' }, 'preferred')],
      },
    }
    expect(claimIds(e, 'P1')).toEqual(['Q3', 'Q5', 'Q1', 'Q4'])
  })

  test('drops claims without a value (somevalue/novalue) and empty values', () => {
    const e = { claims: { P1: [claim(undefined), claim(null), claim(''), claim({ id: 'Q7' })] } }
    expect(claimIds(e, 'P1')).toEqual(['Q7'])
  })
})

describe('label', () => {
  const e = { labels: { en: { value: 'Labour' }, mul: { value: 'Mul' } } }
  test('prefers the requested language, then "mul", then null', () => {
    expect(label(e, 'en')).toBe('Labour')
    expect(label(e, 'fr')).toBe('Mul')
    expect(label({ labels: { en: { value: 'x' } } }, 'fr')).toBeNull()
    expect(label({}, 'en')).toBeNull()
    expect(label(undefined, 'en')).toBeNull()
  })
})

describe('officeHolders', () => {
  const row = (qid: string, start: string, end?: string) => ({
    p: { value: `http://www.wikidata.org/entity/${qid}` },
    start: { value: `${start}T00:00:00Z` },
    ...(end && { end: { value: `${end}T00:00:00Z` } }),
  })
  const serve = (rows: unknown[]) => mockFetch(() => jsonResponse({ results: { bindings: rows } }))

  test('queries the office, merges one person\'s consecutive terms and drops acting holders and nested terms', async () => {
    const f = serve([
      row('Q1', '2000-01-01', '2004-01-01'),
      row('Q1', '2004-01-01', '2008-01-01'),
      row('Q2', '2008-01-05', '2008-01-20'), // 15 days: acting
      row('Q3', '2008-01-10', '2012-01-01'),
      row('Q4', '2009-01-01', '2009-06-01'), // starts inside Q3's term: data error
      row('Q5', '2011-12-15', '2013-01-01'), // starts only 17 days before Q3 ends: a real handover
      row('Q6', '2013-01-01'),
    ])
    expect(await officeHolders('Q14211')).toEqual([
      { qid: 'Q1', start: '2000-01-01', end: '2008-01-01' },
      { qid: 'Q3', start: '2008-01-10', end: '2012-01-01' },
      { qid: 'Q5', start: '2011-12-15', end: '2013-01-01' },
      { qid: 'Q6', start: '2013-01-01', end: null },
    ])
    const query = params(f.mock.calls[0]).get('query')!
    expect(query).toContain('wd:Q14211')
    expect(query).toContain('p:P39')
    expect(query).toContain('ORDER BY ?start')
  })

  test('minDays decides what counts as acting: a term of exactly that many days stays', async () => {
    serve([row('Q1', '2020-01-01', '2020-01-31'), row('Q2', '2020-02-01', '2020-03-01')])
    expect((await officeHolders('Q1', 30)).map((t) => t.qid)).toEqual(['Q1']) // 30 days stays, 29 days is acting
    serve([row('Q1', '2020-01-01', '2020-01-31'), row('Q2', '2020-02-01', '2020-03-01')])
    expect((await officeHolders('Q1', 31)).map((t) => t.qid)).toEqual([])
    serve([row('Q1', '2020-01-01', '2020-01-31'), row('Q2', '2020-02-01', '2020-03-01')])
    expect((await officeHolders('Q1', 29)).map((t) => t.qid)).toEqual(['Q1', 'Q2'])
  })

  test('a term still running (no end) is never short and never swallows a later term', async () => {
    serve([row('Q1', '2020-01-01'), row('Q2', '2020-01-10')])
    expect(await officeHolders('Q1')).toEqual([
      { qid: 'Q1', start: '2020-01-01', end: null },
      { qid: 'Q2', start: '2020-01-10', end: null },
    ])
  })

  test('two terms of the same person are not treated as one nested in the other', async () => {
    serve([row('Q1', '2000-01-01', '2010-01-01'), row('Q1', '2005-01-01', '2007-01-01')])
    const out = await officeHolders('Q1')
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ qid: 'Q1', start: '2000-01-01' })
  })

  test('returns terms in date order and does not mutate between calls', async () => {
    serve([row('Q2', '2010-01-01', '2012-01-01'), row('Q1', '2000-01-01', '2004-01-01')])
    expect((await officeHolders('Q1')).map((t) => t.qid)).toEqual(['Q1', 'Q2'])
  })

  test('no rows, no terms', async () => {
    serve([])
    expect(await officeHolders('Q1')).toEqual([])
  })
})

describe('alignments', () => {
  test('ALIGNMENTS lists the bloc scale from far-left to far-right', () => {
    expect(ALIGNMENTS).toEqual(['far-left', 'left', 'centre-left', 'centre', 'centre-right', 'right', 'far-right'])
  })

  test.each([
    ['far-left', 'far-left'],
    ['Far left', 'far-left'],
    ['radical left', 'far-left'],
    ['left-wing extremism', 'far-left'],
    ['left-wing radicalism', 'far-left'],
    ['left-wing populism', 'far-left'],
    ['far-right', 'far-right'],
    ['Far right politics', 'far-right'],
    ['radical right', 'far-right'],
    ['right-wing extremism', 'far-right'],
    ['right-wing radicalism', 'far-right'],
    ['right-wing populism', 'far-right'],
    ['extreme right', 'far-right'],
    ['centre-left', 'centre-left'],
    ['center-left', 'centre-left'],
    ['Centre-left politics', 'centre-left'],
    ['centre left', 'centre-left'],
    ['centre-right', 'centre-right'],
    ['Center-right politics', 'centre-right'],
    ['centre', 'centre'],
    ['Centrism', 'centre'],
    ['radical centrism', 'centre'],
    ['big tent', 'centre'],
    ['syncretic politics', 'centre'],
    ['left', 'left'],
    ['left-wing', 'left'],
    ['Left-wing politics', 'left'],
    ['right', 'right'],
    ['right-wing', 'right'],
    ['  right  ', 'right'],
  ])('%s -> %s', (text, bloc) => {
    expect(alignmentOf(text)).toBe(bloc)
  })

  test.each([[undefined], [null], [''], ['   '], ['liberalism'], ['left-wing nationalism'], ['rightist'], ['politics']])('%s is not an alignment', (text) => {
    expect(alignmentOf(text as string)).toBeNull()
  })

  test('alignmentBloc takes the first label that maps to a bloc', () => {
    expect(alignmentBloc(['big tent', 'unknown', 'left'])).toBe('centre')
    expect(alignmentBloc(['unknown', null, 'right-wing', 'left'])).toBe('right')
    expect(alignmentBloc(['unknown'])).toBeNull()
    expect(alignmentBloc([])).toBeNull()
  })
})

describe('ideologyBloc', () => {
  test.each([
    ['communism', 'far-left'],
    ['Marxism-Leninism', 'far-left'],
    ['anarchism', 'far-left'],
    ['democratic socialism', 'left'],
    ['eco-socialism', 'left'],
    ['social democracy', 'centre-left'],
    ['green politics', 'centre-left'],
    ['liberalism', 'centre'],
    ['agrarianism', 'centre'],
    ['Christian democracy', 'centre-right'],
    ['liberal conservatism', 'centre-right'],
    ['national conservatism', 'right'],
    ['nationalism', 'right'],
    ['neo-fascism', 'far-right'],
    ['ultranationalism', 'far-right'],
  ])('%s -> %s', (ideology, bloc) => {
    expect(ideologyBloc([ideology])).toBe(bloc)
  })

  test('takes the first ideology that implies a bloc, skipping unknown and missing labels', () => {
    expect(ideologyBloc(['environmentalism', null, undefined, 'Conservatism', 'communism'])).toBe('centre-right')
  })

  test('anchors the match: partial names do not count', () => {
    expect(ideologyBloc(['anti-communism', 'socialism and more'])).toBeNull()
  })

  test('no labels or no match gives null', () => {
    expect(ideologyBloc([])).toBeNull()
    expect(ideologyBloc(['pacifism', null])).toBeNull()
  })
})
