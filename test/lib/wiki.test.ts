import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  api,
  clean,
  commonsCredit,
  commonsUrl,
  downloadImage,
  electionChain,
  electionResults,
  findElection,
  INFOBOX,
  langTitles,
  latestElection,
  mapLimit,
  parseDate,
  previousByTitle,
  resolver,
  template,
  wikitext,
} from '../../scripts/lib/wiki.mjs'
import { instantTimers, jsonResponse, mockFetch, revisionsAnswer } from './fetch-mock'

const search = (...titles: string[]) => jsonResponse({ query: { search: titles.map((title) => ({ title })) } })

describe('api', () => {
  test('requests JSON from English Wikipedia with redirects, the bot user agent, and skips null params', async () => {
    const f = mockFetch(() => jsonResponse({ query: { ok: 1 } }))
    const body = await api({ action: 'query', titles: 'A|B', skipped: null, alsoSkipped: undefined })
    expect(body).toEqual({ query: { ok: 1 } })
    const url = f.mock.calls[0][0] as unknown as URL
    expect(`${url.origin}${url.pathname}`).toBe('https://en.wikipedia.org/w/api.php')
    expect(Object.fromEntries(url.searchParams)).toEqual({ format: 'json', formatversion: '2', redirects: '1', action: 'query', titles: 'A|B' })
    expect((f.mock.calls[0][1]!.headers as Record<string, string>)['User-Agent']).toMatch(/^election-lapser-bot/)
  })

  test('another API base gets no redirects parameter, and explicit params override the defaults', async () => {
    const f = mockFetch(() => jsonResponse({ ok: true }))
    await api({ action: 'x', formatversion: '1' }, 'https://commons.wikimedia.org/w/api.php')
    const url = f.mock.calls[0][0] as unknown as URL
    expect(url.origin).toBe('https://commons.wikimedia.org')
    expect(Object.fromEntries(url.searchParams)).toEqual({ format: 'json', formatversion: '1', action: 'x' })
  })

  test('an API error that is not a throttle fails at once with its info', async () => {
    const f = mockFetch(() => jsonResponse({ error: { code: 'badvalue', info: 'Unrecognized value' } }))
    await expect(api({ action: 'query' })).rejects.toThrow(/^200 Unrecognized value https:\/\/en\.wikipedia\.org/)
    expect(f).toHaveBeenCalledTimes(1)
  })

  test('a 404 fails at once without retrying', async () => {
    const f = mockFetch(() => new Response('nope', { status: 404 }))
    await expect(api({ action: 'query' })).rejects.toThrow(/^404 {2}https:/)
    expect(f).toHaveBeenCalledTimes(1)
  })

  test('retries a 429 waiting as long as Retry-After says', async () => {
    const delays = instantTimers()
    const answers = [new Response('', { status: 429, headers: { 'retry-after': '7' } }), jsonResponse({ done: true })]
    const f = mockFetch(() => answers.shift()!)
    expect(await api({ action: 'query' })).toEqual({ done: true })
    expect(f).toHaveBeenCalledTimes(2)
    expect(delays).toEqual([7000])
  })

  test('retries server errors and lag errors with exponential backoff', async () => {
    const delays = instantTimers()
    const answers = [
      new Response('', { status: 503 }),
      jsonResponse({ error: { code: 'maxlag', info: 'lagged' } }),
      jsonResponse({ error: { code: 'ratelimited', info: 'slow down' } }),
      jsonResponse({ fine: 1 }),
    ]
    mockFetch(() => answers.shift()!)
    expect(await api({ action: 'query' })).toEqual({ fine: 1 })
    expect(delays).toEqual([1000, 2000, 4000])
  })

  test('gives up after seven attempts', async () => {
    const delays = instantTimers()
    const f = mockFetch(() => new Response('', { status: 500 }))
    await expect(api({ action: 'query' })).rejects.toThrow(/^500 /)
    expect(f).toHaveBeenCalledTimes(7)
    expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 32000])
  })
})

describe('mapLimit', () => {
  test('keeps the order of results and passes the index', async () => {
    const out = await mapLimit(['a', 'b', 'c', 'd'], 2, async (x: string, i: number) => {
      await new Promise((r) => setTimeout(r, x === 'a' ? 15 : 1))
      return `${x}${i}`
    })
    expect(out).toEqual(['a0', 'b1', 'c2', 'd3'])
  })

  test('never runs more than `limit` calls at once, and does use the whole limit', async () => {
    let running = 0
    let peak = 0
    await mapLimit(Array.from({ length: 9 }, (_, i) => i), 3, async () => {
      peak = Math.max(peak, ++running)
      await new Promise((r) => setTimeout(r, 2))
      running--
    })
    expect(peak).toBe(3)
  })

  test('with fewer items than the limit it runs each once; with none it returns an empty list', async () => {
    const fn = vi.fn(async (x: number) => x * 2)
    expect(await mapLimit([1, 2], 10, fn)).toEqual([2, 4])
    expect(fn).toHaveBeenCalledTimes(2)
    expect(await mapLimit([], 4, fn)).toEqual([])
  })
})

describe('wikitext', () => {
  test('returns the resolved title and the main-slot content', async () => {
    const f = mockFetch((url) => jsonResponse(revisionsAnswer({ 'Real title': 'hello {{x}}' }, url.searchParams.get('titles')!)))
    expect(await wikitext('Real title')).toEqual({ title: 'Real title', text: 'hello {{x}}' })
    const p = (f.mock.calls[0][0] as unknown as URL).searchParams
    expect(p.get('prop')).toBe('revisions')
    expect(p.get('rvslots')).toBe('main')
    expect(p.get('titles')).toBe('Real title')
  })

  test('throws for a missing article, naming it', async () => {
    mockFetch((url) => jsonResponse(revisionsAnswer({}, url.searchParams.get('titles')!)))
    await expect(wikitext('Nope')).rejects.toThrow('No Wikipedia article "Nope"')
  })
})

describe('findElection', () => {
  const titles = [
    '2025 Albanian parliamentary election',
    '2021 Albanian parliamentary election',
    '2023 Albanian parliamentary election (June)',
    '2026 Albanian parliamentary election', // after "today"
    '2024 Albanian parliamentary by-election',
    '2024 Albanian parliamentary election opinion polling',
    '2024 Albanian local election',
    'Albanian parliamentary election', // no year
    '2019 Albanian presidential election', // other wording
  ]

  test('picks the latest matching article no later than today, searching the main namespace', async () => {
    const f = mockFetch(() => search(...titles))
    expect(await findElection('Albanian parliamentary election', 2025)).toBe('2025 Albanian parliamentary election')
    const p = (f.mock.calls[0][0] as unknown as URL).searchParams
    expect(p.get('srsearch')).toBe('intitle:"Albanian parliamentary election"')
    expect(p.get('srnamespace')).toBe('0')
    expect(p.get('srlimit')).toBe('100')
  })

  test('skips a year that is still ahead and understands a "(June)" suffix and case differences', async () => {
    mockFetch(() => search(...titles))
    expect(await findElection('albanian PARLIAMENTARY election', 2024)).toBe('2023 Albanian parliamentary election (June)')
  })

  test('skips referendums, polls, candidates and the like even when the wording matches', async () => {
    mockFetch(() => search('2020 Foo election referendum', '2020 Foo primary election', '2019 Foo election candidates', '2018 Foo municipal election', '2017 Foo results election'))
    expect(await findElection('election', 2025)).toBeNull()
  })

  test('returns null when nothing matches', async () => {
    mockFetch(() => search('Something else entirely'))
    expect(await findElection('Albanian parliamentary election', 2025)).toBeNull()
  })

  test('uses the current year as "today" by default', async () => {
    mockFetch(() => search('2001 Zed election', '2010 Zed election', '2999 Zed election'))
    expect(await findElection('Zed election')).toBe('2010 Zed election')
  })
})

describe('latestElection', () => {
  const infobox = (next: string | null, date: string | null, extra = '') =>
    `{{Infobox legislative election\n${next ? `| next_election = [[${next}]]\n` : ''}${date ? `| election_date = {{Start date|${date}}}\n` : ''}${extra}}}`
  const results = '{{Election results\n|party1=[[Party X]]\n|seats1=10\n}}'
  const serve = (pages: Record<string, string | null>, aliases: Record<string, string> = {}) =>
    mockFetch((url) => {
      const asked = url.searchParams.get('titles')!
      const real = aliases[asked] ?? asked
      const answer = revisionsAnswer(pages, real)
      return jsonResponse(answer)
    })

  test('follows next-election links to the latest election that has happened and has seats', async () => {
    serve({
      'Election 2010': `${infobox('Election 2014', '2010|05|01')}${results}`,
      'Election 2014': `${infobox('Election 2018', '2014|05|01')}${results}`,
      'Election 2018': `${infobox('Election 2022', '2018|05|01')}${results}`,
      'Election 2022': infobox('Election 2026', '2022|03|03'),
    })
    expect(await latestElection('Election 2010', '2030-01-01')).toBe('Election 2018') // 2022 is dated but has no seats yet
    expect(await latestElection('Election 2010', '2018-05-01')).toBe('Election 2018') // dated today counts
    expect(await latestElection('Election 2010', '2018-04-30')).toBe('Election 2014') // 2018 is still ahead
  })

  test('an election with seats but no date has not happened', async () => {
    serve({ A: `${infobox('B', '2010|01|01')}${results}`, B: `${infobox(null, null)}${results}` })
    expect(await latestElection('A', '2030-01-01')).toBe('A')
  })

  test('stops where the next article does not exist, where there is no next link, and on loops', async () => {
    serve({
      Start: `${infobox('Gone', '2001|01|01')}${results}`,
      Only: `${infobox(null, '2001|01|01')}${results}`,
      L1: `${infobox('L2', '2001|01|01')}${results}`,
      L2: `${infobox('L1', '2002|01|01')}${results}`,
    })
    expect(await latestElection('Start', '2030-01-01')).toBe('Start')
    expect(await latestElection('Only', '2030-01-01')).toBe('Only')
    expect(await latestElection('L1', '2030-01-01')).toBe('L2')
  })

  test('starts from the title a redirect resolves to, and defaults "today" to the current date', async () => {
    serve(
      {
        'Election 2010': `${infobox('Election 2014', '2010|05|01')}${results}`,
        'Election 2014': `${infobox('Election 2999', '2014|05|01')}${results}`,
        'Election 2999': `${infobox(null, '2999|01|01')}${results}`,
      },
      { Alias: 'Election 2010' },
    )
    expect(await latestElection('Alias')).toBe('Election 2014')
  })
})

describe('template', () => {
  test('returns null when the template is absent', () => {
    expect(template('no templates {{Other|a=1}}', 'Election results')).toBeNull()
  })

  test('reads parameters, trimming names and values', () => {
    expect(template('{{Election results | party1 = Foo | seats1=  5 }}', 'Election results')).toEqual({ party1: 'Foo', seats1: '5' })
  })

  test('is case-insensitive and accepts the parameters starting on the next line', () => {
    expect(template('{{election results\n|a=1\n|b=2\n}}', 'Election results')).toEqual({ a: '1', b: '2' })
  })

  test('the name may be a regex alternation', () => {
    expect(template('{{Infobox election|x=1}}', INFOBOX)).toEqual({ x: '1' })
    expect(template('{{Infobox legislative election|x=2}}', INFOBOX)).toEqual({ x: '2' })
    expect(template('{{Infobox person|x=3}}', INFOBOX)).toBeNull()
  })

  test('only splits on top-level pipes, keeping nested templates and links whole', () => {
    const t = template('{{Infobox election|party1=[[Labour Party (UK)|Labour]]|seats=1{{efn|a|b}}|c={{Start date|2024|07|04}}}} tail|z=9', INFOBOX)
    expect(t).toEqual({ party1: '[[Labour Party (UK)|Labour]]', seats: '1{{efn|a|b}}', c: '{{Start date|2024|07|04}}' })
  })

  test('ignores HTML comments, including ones that hide parameters or contain braces', () => {
    const t = template('{{Election results|a=1<!-- |b=2 }} -->|c=3}}', 'Election results')
    expect(t).toEqual({ a: '1', c: '3' })
  })

  test('ignores pieces without an equals sign or with an empty name', () => {
    expect(template('{{Election results|loose|=orphan|k=v=w}}', 'Election results')).toEqual({ k: 'v=w' })
  })

  test('stops at the end of the first template, not a later one', () => {
    expect(template('{{Election results|a=1}} {{Election results|a=2}}', 'Election results')).toEqual({ a: '1' })
  })
})

describe('clean', () => {
  test('defaults to an empty value', () => {
    expect(clean()).toEqual({ text: '', link: null })
  })

  test('removes references, self-closing references and comments', () => {
    expect(clean('Labour<ref name="a" />Party<ref>Source {{cite web|x=1}}</ref><!-- note -->')).toEqual({ text: 'LabourParty', link: null })
  })

  test('removes nested templates, innermost first', () => {
    expect(clean('Fidesz{{efn|see {{sfn|Smith|2020}} here}}')).toEqual({ text: 'Fidesz', link: null })
  })

  test('keeps the target of the first link as `link` and the displayed text as `text`', () => {
    expect(clean('[[Labour Party (UK)|Labour]]')).toEqual({ text: 'Labour', link: 'Labour Party (UK)' })
    expect(clean('[[Green Party]] and [[Other|x]]')).toEqual({ text: 'Green Party and x', link: 'Green Party' })
  })

  test('drops a section anchor from the link target', () => {
    expect(clean('[[Labour Party#History|Labour]]').link).toBe('Labour Party')
  })

  test('strips bold/italic quotes, tags and non-breaking spaces', () => {
    expect(clean("'''Bold''' and ''italic''<br/>&nbsp;<small>tiny</small>").text).toBe('Bold and italic tiny')
  })
})

describe('electionResults', () => {
  test('reads seats per party from an {{Election results}} table, keeping the party article as link', () => {
    const text = `{{Election results
|party1 = [[Labour Party (UK)|Labour]]
|seats1 = 411
|party2 = [[Conservative Party (UK)|Conservative]]<ref>x</ref>
|seats2 = 121
|party3 = Independents
|seats3 = 6
}}`
    expect(electionResults(text)).toEqual({
      source: 'Election results',
      rows: [
        { name: 'Labour', link: 'Labour Party (UK)', seats: 411 },
        { name: 'Conservative', link: 'Conservative Party (UK)', seats: 121 },
        { name: 'Independents', link: 'Independents', seats: 6 },
      ],
    })
  })

  test('rows may skip numbers and are taken in ascending order; zero-seat and unnamed rows are dropped', () => {
    const text = `{{Election results
|party10 = [[Ten]]
|seats10 = 1
|party2 = [[Two]]
|seats2 = 2,345
|party3 = [[Zero]]
|seats3 = 0
|party4 =
|seats4 = 9
|party5 = [[NoSeats]]
}}`
    expect(electionResults(text).rows.map((r) => [r.name, r.seats])).toEqual([['Two', 2345], ['Ten', 1]])
  })

  test('adds extra seat columns: seats_2, seats_3 and every seattype column', () => {
    const text = `{{Election results
|seattype1 = Constituency
|seattype2 = List
|party1 = [[A]]
|seats1 = 10
|seats1_2 = 5
|seats1_3 = 2
|st1t1 = 3
|st2t1 = 4
|party2 = [[B]]
|st1t2 = 7
}}`
    expect(electionResults(text).rows).toEqual([
      { name: 'A', link: 'A', seats: 24 },
      { name: 'B', link: 'B', seats: 7 },
    ])
  })

  test('a seattype column that is a total is used instead of adding the others', () => {
    const text = `{{Election results
|seattype1 = Constituency
|seattype2 = Total seats
|party1 = [[A]]
|seats1 = 10
|st1t1 = 3
|st2t1 = 20
|party2 = [[B]]
|st2t2 = 5
}}`
    expect(electionResults(text).rows.map((r) => [r.name, r.seats])).toEqual([['A', 20], ['B', 5]])
  })

  test('totseats overrides the seat columns', () => {
    const text = '{{Election results|party1=[[A]]|seats1=3|totseats1=30|party2=[[B]]|seats2=1|totseats2=0}}'
    expect(electionResults(text).rows.map((r) => [r.name, r.seats])).toEqual([['A', 30]])
  })

  test('alliance rows are read like party rows, and party wins when both exist', () => {
    const text = '{{Election results|alliance1=[[Alliance A]]|seats1=8|party2=[[Party B]]|alliance2=[[Not used]]|seats2=3}}'
    expect(electionResults(text).rows.map((r) => r.name)).toEqual(['Alliance A', 'Party B'])
  })

  test('a joint list keeps its member articles as parts and is identified by its text', () => {
    const text = '{{Election results|party1=[[CDU]]/[[CSU]]|seats1=197}}'
    expect(electionResults(text).rows).toEqual([{ name: 'CDU/CSU', link: 'CDU/CSU', seats: 197, parts: ['CDU', 'CSU'] }])
  })

  test('a party named by a template keeps the markup to expand later', () => {
    const name = '{{Canadian party colour|CA|Liberal|name}}'
    const rows = electionResults(`{{Election results|party1=${name}|seats1=160}}`).rows
    expect(rows).toEqual([{ name: '', link: '', seats: 160, template: name }])
  })

  test('a link that only appears inside a reference does not become the party link', () => {
    const rows = electionResults('{{Election results|party1=<ref>[[Source]]</ref>Plain party|seats1=4}}').rows
    expect(rows).toEqual([{ name: 'Plain party', link: 'Plain party', seats: 4 }])
  })

  test('falls back to the infobox when the table has no seats, preferring alliance over party', () => {
    const text = `{{Election results|party1=|votes1=100}}
{{Infobox legislative election
| party1 = [[Party A]]
| seats1 = 30
| alliance2 = [[Bloc B]]
| party2 = [[Party B]]
| seats_after2 = 20
| party3 = [[Zero]]
| seats3 = 0
| party4 =
| seats4 = 5
}}`
    expect(electionResults(text)).toEqual({
      source: 'Infobox election',
      rows: [
        { name: 'Party A', link: 'Party A', seats: 30 },
        { name: 'Bloc B', link: 'Bloc B', seats: 20 },
      ],
    })
  })

  test('falls back to the infobox without the table\'s zero-seat rows', () => {
    const text = `{{Election results|party1=[[Votes only]]|votes1=100}}
{{Infobox election|party1=[[Party A]]|seats1=30}}`
    expect(electionResults(text).rows).toEqual([{ name: 'Party A', link: 'Party A', seats: 30 }])
  })

  test('uses the infobox when there is no table, and `seats` wins over `seats_after`', () => {
    const text = '{{Infobox election|party1=[[A]]|seats1=5|seats_after1=9}}'
    expect(electionResults(text)).toEqual({ source: 'Infobox election', rows: [{ name: 'A', link: 'A', seats: 5 }] })
  })

  test('with neither a table nor an infobox there are no rows', () => {
    expect(electionResults('Just prose.')).toEqual({ source: 'Infobox election', rows: [] })
  })
})

describe('electionChain', () => {
  const uk = `{{Infobox legislative election
| election_name = 2024 United Kingdom general election
| country = [[United Kingdom]]<ref>x</ref>
| previous_election = 2019 United Kingdom general election
| next_election = [[Next United Kingdom general election|Next]]
| election_date = {{Start date|2024|07|04|df=y}}
| seats_for_election = All [[Members of Parliament (United Kingdom)|650 seats]] in the [[House of Commons of the United Kingdom|House of Commons]]
| majority_seats = 326
| after_election = [[Keir Starmer]]
}}`

  test('reads neighbours, date, size, chamber, country and the next head of government', () => {
    expect(electionChain(uk)).toEqual({
      previous: '2019 United Kingdom general election',
      next: 'Next United Kingdom general election',
      date: '2024-07-04',
      seats: 650,
      majority: 326,
      chamber: { link: 'House of Commons of the United Kingdom', text: 'House of Commons' },
      country: 'United Kingdom',
      after: 'Keir Starmer',
    })
  })

  test('a link target wins over the displayed text; plain text is used when there is no link', () => {
    const c = electionChain('{{Infobox election|previous_election=[[1999 Foo election|the last one]]|next_election=Not yet known}}')
    expect(c.previous).toBe('1999 Foo election')
    expect(c.next).toBe('Not yet known')
  })

  test('a neighbour that is only a template or note has no title', () => {
    const c = electionChain('{{Infobox election|previous_election={{TBD}}|next_election=<ref>later</ref>|after_election=}}')
    expect([c.previous, c.next, c.after]).toEqual([null, null, null])
  })

  test('a chamber link without a label uses the target as text, and links with digits are not the chamber', () => {
    const c = electionChain('{{Infobox election|seats_for_election=[[Seanad|40 seats]] of [[Dáil Éireann]]}}')
    expect(c.chamber).toEqual({ link: 'Dáil Éireann', text: 'Dáil Éireann' })
    expect(c.seats).toBe(40)
  })

  test('no chamber link means a null chamber', () => {
    expect(electionChain('{{Infobox election|seats_for_election=All 120 seats}}').chamber).toBeNull()
  })

  test('a missing infobox gives empty values', () => {
    expect(electionChain('nothing here')).toEqual({ previous: null, next: null, date: null, seats: 0, majority: 0, chamber: null, country: null, after: null })
  })
})

describe('parseDate', () => {
  test('reads {{Start date}}-like templates and zero-pads', () => {
    expect(parseDate('{{Start date|2017|9|4}}')).toBe('2017-09-04')
    expect(parseDate('{{Election date|2017|09|24}}')).toBe('2017-09-24')
    expect(parseDate('{{date|2001|1|2}}')).toBe('2001-01-02')
  })

  test('with several rounds in templates the last one is used', () => {
    expect(parseDate('{{Start date|2017|04|23}} and {{Start date|2017|05|07}}')).toBe('2017-05-07')
  })

  test('reads "4 July 2024" and "July 4, 2024"', () => {
    expect(parseDate('4 July 2024')).toBe('2024-07-04')
    expect(parseDate('July 4, 2024')).toBe('2024-07-04')
    expect(parseDate('[[September 9]] 2024')).toBe('2024-09-09')
  })

  test('a day range uses its first day, and several dates give the latest', () => {
    expect(parseDate('3–4 May 2024')).toBe('2024-05-03')
    expect(parseDate('1 March 2020 (first round), 15 March 2020 (second round)')).toBe('2020-03-15')
    expect(parseDate('March 15, 2020 and 1 February 2021')).toBe('2021-02-01')
  })

  test('ignores words that are not months', () => {
    expect(parseDate('5 Foo 2020 and 7 June 2020')).toBe('2020-06-07')
  })

  test('only a year gives January 1st; nothing at all gives null', () => {
    expect(parseDate('sometime in 2019')).toBe('2019-01-01')
    expect(parseDate('soon')).toBeNull()
    expect(parseDate()).toBeNull()
  })
})

describe('previousByTitle', () => {
  const results = [
    '1990 German federal election',
    '1987 West German federal election',
    '1983 West German federal election',
    '1980 West German federal election',
    '1987 West German federal election results',
    '1986 West German federal election opinion polling',
    '1985 West German federal by-election',
    'March 1976 West German federal election',
    '1994 German federal election',
    '1987 Austrian federal election',
  ]

  test('finds the latest earlier election with the same wording, searching by that wording', async () => {
    const f = mockFetch(() => search(...results))
    expect(await previousByTitle('1990 German federal election')).toBe('1987 West German federal election')
    expect((f.mock.calls[0][0] as unknown as URL).searchParams.get('srsearch')).toBe('intitle:"German federal election"')
  })

  test('`from` is the earliest year allowed and a leading month word is understood', async () => {
    mockFetch(() => search(...results))
    expect(await previousByTitle('1990 German federal election', 1988)).toBeNull()
    expect(await previousByTitle('1980 German federal election')).toBe('March 1976 West German federal election')
    expect(await previousByTitle('1980 German federal election', 1976)).toBe('March 1976 West German federal election')
    expect(await previousByTitle('1980 German federal election', 1977)).toBeNull()
  })

  test('drops a trailing parenthesis from the wording', async () => {
    const f = mockFetch(() => search('2019 Foo election', '2023 Foo election (May)'))
    expect(await previousByTitle('2023 Foo election (May)')).toBe('2019 Foo election')
    expect((f.mock.calls[0][0] as unknown as URL).searchParams.get('srsearch')).toBe('intitle:"Foo election"')
  })

  test('returns null without searching when the title has no year or no wording', async () => {
    const f = mockFetch(() => search())
    expect(await previousByTitle('German federal election')).toBeNull()
    expect(await previousByTitle('1990')).toBeNull()
    expect(f).not.toHaveBeenCalled()
  })

  test('returns null when no candidate is earlier', async () => {
    mockFetch(() => search('2000 Foo election', 'Foo election', '2001 Foo election'))
    expect(await previousByTitle('2000 Foo election')).toBeNull()
  })
})

describe('resolver', () => {
  test('maps through normalization and then redirects', () => {
    const r = resolver({ query: { normalized: [{ from: 'foo bar', to: 'Foo bar' }], redirects: [{ from: 'Foo bar', to: 'Foo Bar (party)' }] } })
    expect(r('foo bar')).toBe('Foo Bar (party)')
    expect(r('Foo bar')).toBe('Foo Bar (party)')
    expect(r('Other')).toBe('Other')
  })

  test('works when the API sent neither list', () => {
    expect(resolver({ query: {} })('X')).toBe('X')
  })

  test('follows at most five hops, so a redirect loop ends', () => {
    const loop = resolver({ query: { redirects: [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }] } })
    expect(loop('a')).toBe('b')
    const chain = Object.fromEntries('abcdefgh'.split('').slice(0, -1).map((c, i) => [c, 'abcdefgh'[i + 1]]))
    const long = resolver({ query: { redirects: Object.entries(chain).map(([from, to]) => ({ from, to })) } })
    expect(long('a')).toBe('f')
  })
})

describe('langTitles', () => {
  test('returns the other-language title without its disambiguation, following redirects', async () => {
    const f = mockFetch(() =>
      jsonResponse({
        query: {
          normalized: [{ from: 'fidesz', to: 'Fidesz' }],
          redirects: [{ from: 'Old name', to: 'Jobbik' }],
          pages: [
            { title: 'Fidesz', langlinks: [{ lang: 'hu', title: 'Fidesz (párt)' }] },
            { title: 'Jobbik', langlinks: [{ lang: 'hu', title: 'Jobbik' }] },
            { title: 'No link' },
          ],
        },
      }),
    )
    expect(await langTitles(['fidesz', 'Old name', 'No link'], 'hu')).toEqual({ fidesz: 'Fidesz', 'Old name': 'Jobbik' })
    const p = (f.mock.calls[0][0] as unknown as URL).searchParams
    expect(p.get('lllang')).toBe('hu')
    expect(p.get('titles')).toBe('fidesz|Old name|No link')
  })

  test('asks 50 titles at a time', async () => {
    const titles = Array.from({ length: 120 }, (_, i) => `T${i}`)
    const f = mockFetch((url) =>
      jsonResponse({ query: { pages: url.searchParams.get('titles')!.split('|').map((title) => ({ title, langlinks: [{ title: `${title}-hu` }] })) } }),
    )
    const out = await langTitles(titles, 'hu')
    expect(f).toHaveBeenCalledTimes(3)
    expect(f.mock.calls.map((c) => (c[0] as unknown as URL).searchParams.get('titles')!.split('|').length)).toEqual([50, 50, 20])
    expect(Object.keys(out)).toHaveLength(120)
    expect(out.T119).toBe('T119-hu')
  })

  test('no titles means no request', async () => {
    const f = mockFetch(() => jsonResponse({}))
    expect(await langTitles([], 'hu')).toEqual({})
    expect(f).not.toHaveBeenCalled()
  })
})

describe('commonsCredit', () => {
  test('returns the author and license with markup removed, asking Commons for the file', async () => {
    const f = mockFetch(() =>
      jsonResponse({
        query: {
          pages: [
            {
              imageinfo: [
                {
                  extmetadata: {
                    Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:X">Jane\n  Doe</a> <i>(photo)</i>' },
                    LicenseShortName: { value: 'CC BY-SA 4.0' },
                  },
                },
              ],
            },
          ],
        },
      }),
    )
    expect(await commonsCredit('Jane Doe.jpg')).toEqual({ author: 'Jane Doe (photo)', license: 'CC BY-SA 4.0' })
    const url = f.mock.calls[0][0] as unknown as URL
    expect(url.origin).toBe('https://commons.wikimedia.org')
    expect(url.searchParams.get('titles')).toBe('File:Jane Doe.jpg')
    expect(url.searchParams.get('iiprop')).toBe('extmetadata')
    expect(url.searchParams.has('redirects')).toBe(false)
  })

  test('falls back to "Unknown" and "see Commons" when metadata is missing or blank', async () => {
    mockFetch(() => jsonResponse({ query: { pages: [{ imageinfo: [{ extmetadata: { Artist: { value: '<b> </b>' } } }] }] } }))
    expect(await commonsCredit('A.jpg')).toEqual({ author: 'Unknown', license: 'see Commons' })
    mockFetch(() => jsonResponse({ query: { pages: [{ missing: true }] } }))
    expect(await commonsCredit('B.jpg')).toEqual({ author: 'Unknown', license: 'see Commons' })
    mockFetch(() => jsonResponse({ query: { pages: [] } }))
    expect(await commonsCredit('C.jpg')).toEqual({ author: 'Unknown', license: 'see Commons' })
  })
})

describe('commonsUrl', () => {
  test('builds a Special:FilePath URL with the file name encoded and the width', () => {
    expect(commonsUrl("Flag of Côte d'Ivoire.svg", 320)).toBe(
      `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent("Flag of Côte d'Ivoire.svg")}?width=320`,
    )
    expect(commonsUrl('A&B.png', 64)).toBe('https://commons.wikimedia.org/wiki/Special:FilePath/A%26B.png?width=64')
  })
})

describe('downloadImage', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'wiki-dl-'))
  })
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  const image = (type: string | null, bytes = [1, 2, 3]) =>
    new Response(new Uint8Array(bytes), { status: 200, headers: type ? { 'content-type': type } : {} })

  test.each([
    ['image/png', 'png'],
    ['image/webp', 'webp'],
    ['image/gif', 'gif'],
    ['image/jpeg', 'jpg'],
    ['application/octet-stream', 'jpg'],
    [null, 'jpg'],
  ])('saves a %s response as .%s with the exact bytes', async (type, ext) => {
    const f = mockFetch(() => image(type, [9, 8, 7, 255]))
    expect(await downloadImage('https://example.org/a', join(dir, 'pic'))).toBe(true)
    expect(readdirSync(dir)).toEqual([`pic.${ext}`])
    expect([...readFileSync(join(dir, `pic.${ext}`))]).toEqual([9, 8, 7, 255])
    expect(f.mock.calls[0][0]).toBe('https://example.org/a')
    expect((f.mock.calls[0][1]!.headers as Record<string, string>)['User-Agent']).toMatch(/election-lapser-bot/)
  })

  test('retries a throttled download with doubling waits, then saves it', async () => {
    const delays = instantTimers()
    const answers = [new Response('', { status: 429 }), new Response('', { status: 503 }), image('image/png')]
    const f = mockFetch(() => answers.shift()!)
    expect(await downloadImage('https://example.org/a', join(dir, 'pic'))).toBe(true)
    expect(f).toHaveBeenCalledTimes(3)
    expect(delays).toEqual([2000, 4000])
    expect(readdirSync(dir)).toEqual(['pic.png'])
  })

  test('gives up with false after five attempts and writes nothing', async () => {
    const delays = instantTimers()
    const f = mockFetch(() => new Response('', { status: 429 }))
    expect(await downloadImage('https://example.org/a', join(dir, 'pic'))).toBe(false)
    expect(f).toHaveBeenCalledTimes(5)
    expect(delays).toEqual([2000, 4000, 8000, 16000])
    expect(readdirSync(dir)).toEqual([])
  })
})
