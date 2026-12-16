// A small made-up country, "Freedonia", as Wikipedia and Wikidata would describe it, for testing
// scripts/fetch-country.mjs. `freedonia()` returns a fresh world every time; tests change what they need.
// `route(world, url)` answers every request the script makes (MediaWiki API, Wikidata API, SPARQL, Commons files).
import { instantTimers, jsonResponse, mockFetch } from '../lib/fetch-mock'
import { runScript, type Run } from './helpers'

type Claim = { rank?: string; mainsnak: { datavalue?: { value: unknown } }; qualifiers?: Record<string, unknown> }
export interface Entity {
  labels?: Record<string, { value: string }>
  sitelinks?: Record<string, { title: string }>
  claims?: Record<string, Claim[]>
}

export interface World {
  /** English Wikipedia articles: title -> wikitext. */
  articles: Record<string, string>
  /** Titles that answer an API error (not a throttle) from their n-th request on: title -> n (1-based). */
  failFrom: Record<string, number>
  /** What every list=search request returns. */
  search: string[]
  /** Redirects on English Wikipedia: from -> to. */
  redirects: Record<string, string>
  /** English Wikipedia title -> Wikidata id. */
  qids: Record<string, string>
  /** Wikidata items. */
  entities: Record<string, Entity>
  /** Office holders: office id -> terms [person id, start, end?]. */
  holders: Record<string, [string, string, string?][]>
  /** `{{party color|Title}}` answers: title -> wikitext (missing = the template gives nothing). */
  colors: Record<string, string>
  /** Other templates to expand: markup -> wikitext. */
  templates: Record<string, string>
  /** Article in another language: language -> English title -> title there. */
  langlinks: Record<string, Record<string, string>>
  /** Lead image (free licence) of an article: `${language}|${title}` -> file name with underscores. */
  pageimages: Record<string, string>
  /** File names that exist on Commons. */
  commons: string[]
  /** Commons credit metadata: file -> extmetadata. */
  credits: Record<string, Record<string, { value: string }>>
  /** Content type of downloaded files (default image/jpeg): file -> type. */
  fileTypes: Record<string, string>
  /** Files that cannot be downloaded (HTTP 404). */
  brokenFiles: string[]
  /** Requests answered so far, "METHOD host?query" in order. */
  seen: string[]
}

export const claim = (id: string, extra: Partial<Claim> = {}): Claim => ({ rank: 'normal', mainsnak: { datavalue: { value: { id } } }, ...extra })
export const text = (value: string): Claim => ({ rank: 'normal', mainsnak: { datavalue: { value } } })
const labels = (l: Record<string, string>) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { value: v }]))
const sitelinks = (l: Record<string, string>) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { title: v }]))

/** An election article: an infobox (previous/next links, date, chamber, country) and an {{Election results}} table. */
export function election(o: {
  date?: string
  previous?: string
  next?: string
  country?: string | null
  seats?: number | null
  /** Party cell and seats for each row. */
  rows: [string, number][]
  chamber?: boolean
}) {
  const box = [
    '{{Infobox legislative election',
    o.country === null ? '' : `| country = ${o.country ?? 'Freedonia'}`,
    o.previous ? `| previous_election = [[${o.previous}|previous]]` : '',
    o.next ? `| next_election = [[${o.next}|next]]` : '',
    o.date ? `| election_date = {{Start date|${o.date.replaceAll('-', '|').replace(/\|0/g, '|')}}}` : '',
    o.chamber === false || o.seats === null
      ? ''
      : `| seats_for_election = All [[Chamber of Deputies (Freedonia)|${o.seats ?? 100} seats]] in the [[Chamber of Deputies (Freedonia)|Chamber of Deputies]]`,
    '}}',
  ]
  const table = ['{{Election results', ...o.rows.flatMap(([party, seats], i) => [`| party${i + 1} = ${party}`, `| seats${i + 1} = ${seats}`]), '}}']
  return [...box, 'Some prose.', ...table].filter(Boolean).join('\n')
}

export const LABOUR = 'Labour Party (Freedonia)'
export const CONSERVATIVE = 'Conservative Party (Freedonia)'
export const GREENS = 'Green Alliance'
export const LIBERALS = 'Liberal Union'
const rows = (a: number, b: number, c: number, d: number): [string, number][] => [
  [`[[${LABOUR}|Labour]]`, a],
  [`[[${CONSERVATIVE}|Conservatives]]`, b],
  [`[[${GREENS}]]`, c],
  [`[[${LIBERALS}]]`, d],
]
export const E2010 = '2010 Freedonian general election'
export const E2014 = '2014 Freedonian general election'
export const E2018 = '2018 Freedonian general election'
export const E2022 = '2022 Freedonian general election'

export function freedonia(): World {
  return {
    articles: {
      [E2010]: election({ date: '2010-05-06', next: E2014, rows: rows(45, 40, 10, 5) }),
      [E2014]: election({ date: '2014-05-08', previous: E2010, next: E2018, rows: rows(38, 42, 12, 8) }),
      // The 2022 election is only a red link.
      [E2018]: election({ date: '2018-03-04', previous: E2014, next: E2022, rows: rows(30, 35, 15, 20) }),
    },
    failFrom: {},
    search: [E2018, E2014, E2010, `Opinion polling for the ${E2018}`, '2015 Freedonian by-election', '2099 Freedonian general election'],
    redirects: {},
    qids: {
      Freedonia: 'Q500',
      [LABOUR]: 'Q101',
      [CONSERVATIVE]: 'Q102',
      [GREENS]: 'Q103',
      [LIBERALS]: 'Q104',
      'Chamber of Deputies (Freedonia)': 'Q550',
      'Centre-left politics': 'Q811',
      'Centre-right politics': 'Q812',
    },
    entities: {
      Q500: {
        labels: labels({ en: 'Freedonia', fr: 'Freedonie' }),
        claims: { P37: [claim('Q401'), claim('Q402')], P1313: [claim('Q600')], P94: [text('Coat of arms of Freedonia.svg')], P41: [text('Flag of Freedonia.svg')] },
      },
      Q401: { claims: { P424: [text('fr')] } },
      Q402: { claims: { P424: [text('en')] } },
      Q550: { claims: { P17: [claim('Q500')] } },
      Q600: { labels: labels({ en: 'Prime Minister of Freedonia', fr: 'Premier ministre de Freedonie' }) },
      Q701: {
        labels: labels({ en: 'Alice Adams', fr: 'Alice Adams' }),
        sitelinks: sitelinks({ enwiki: 'Alice Adams', frwiki: 'Alice Adams (femme politique)' }),
        claims: { P18: [text('Alice Adams.jpg')] },
      },
      Q702: {
        labels: labels({ mul: 'Bob Brown' }),
        sitelinks: sitelinks({ enwiki: 'Bob Brown (politician)', frwiki: 'Bob Brown' }),
        claims: {},
      },
      Q703: { labels: labels({ en: 'Carol Clark' }), sitelinks: sitelinks({ enwiki: 'Carol Clark' }), claims: { P18: [text('Carol Clark.png')] } },
      Q101: { labels: labels({ en: 'Labour Party', fr: 'Parti travailliste' }), claims: { P1387: [claim('Q201')], P465: [text('CC0000')] } },
      Q102: { labels: labels({ en: 'Conservative Party' }), claims: { P1387: [claim('Q202')] } },
      Q103: { labels: labels({ en: 'Green Alliance', fr: 'Alliance verte' }), claims: { P1142: [claim('Q203')] } },
      Q104: { labels: labels({ en: 'Liberal Union' }), claims: {} },
      Q201: { labels: labels({ en: 'centre-left' }) },
      Q202: { labels: labels({ en: 'centre-right' }) },
      Q203: { labels: labels({ en: 'green politics' }) },
      Q811: { labels: labels({ en: 'Centre-left politics', fr: 'Centre gauche' }) },
      Q812: { labels: labels({ en: 'Centre-right politics', fr: 'Centre droit' }) },
    },
    holders: {
      Q600: [
        ['Q701', '2008-06-01T00:00:00Z', '2012-02-01T00:00:00Z'],
        ['Q702', '2012-02-01T00:00:00Z', '2014-07-01T00:00:00Z'],
        ['Q703', '2014-07-01T00:00:00Z'],
      ],
    },
    colors: { [CONSERVATIVE]: '&#35;0044AA', [GREENS]: '00aa00', [LIBERALS]: '#F8F9FA' },
    templates: {},
    langlinks: { fr: { [CONSERVATIVE]: 'Parti conservateur (Freedonie)', 'Chamber of Deputies (Freedonia)': 'Chambre des députés (Freedonie)' } },
    pageimages: { 'en|Bob Brown (politician)': 'Bob_Brown_local.jpg', 'fr|Bob Brown': 'Bob_Brown_2013.jpg' },
    commons: ['Alice Adams.jpg', 'Carol Clark.png', 'Bob Brown 2013.jpg'],
    credits: {
      'Alice Adams.jpg': { Artist: { value: '<a href="//x">Jane <b>Doe</b></a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } },
      'Bob Brown 2013.jpg': { Artist: { value: 'Photo Bob' } },
    },
    fileTypes: { 'Coat of arms of Freedonia.svg': 'image/png', 'Flag of Freedonia.svg': 'image/png', 'Carol Clark.png': 'image/png' },
    brokenFiles: [],
    seen: [],
  }
}


/** Answers a request the way MediaWiki, Wikidata, the SPARQL endpoint and Commons would. */
export function route(world: World, url: URL): Response {
  const q = url.searchParams
  world.seen.push(`${url.hostname}${url.pathname}?${[...q].map(([k, v]) => `${k}=${v}`).join('&')}`)
  if (url.hostname === 'query.wikidata.org') {
    const office = /wd:(Q\d+)/.exec(q.get('query') ?? '')![1]
    const bindings = (world.holders[office] ?? []).map(([person, start, end]) => ({
      p: { value: `http://www.wikidata.org/entity/${person}` },
      start: { value: start },
      ...(end && { end: { value: end } }),
    }))
    return jsonResponse({ results: { bindings } })
  }
  if (url.pathname.startsWith('/wiki/Special:FilePath/')) {
    const file = decodeURIComponent(url.pathname.split('/').pop()!)
    if (world.brokenFiles.includes(file)) return new Response('', { status: 404 })
    return new Response(Buffer.from(`IMG:${file}:${q.get('width')}`), { headers: { 'content-type': world.fileTypes[file] ?? 'image/jpeg' } })
  }
  if (url.hostname === 'www.wikidata.org') {
    const props = (q.get('props') ?? '').split('|')
    const out: Record<string, Entity> = {}
    for (const id of q.get('ids')!.split('|')) {
      const item = world.entities[id]
      if (item) out[id] = Object.fromEntries(Object.entries(item).filter(([k]) => props.includes(k)))
    }
    return jsonResponse({ entities: out })
  }
  const titles = (q.get('titles') ?? '').split('|')
  if (url.hostname === 'commons.wikimedia.org') {
    const pages = titles.map((title) => {
      const file = title.replace(/^File:/, '').replaceAll('_', ' ')
      if (!world.commons.includes(file)) return { title, missing: true }
      return { title, imageinfo: [{ extmetadata: world.credits[file] ?? {} }] }
    })
    return jsonResponse({ query: { pages } })
  }
  const lang = url.hostname.split('.')[0]
  const action = q.get('action')
  if (action === 'expandtemplates') {
    const markup = q.get('text')!
    const color = /^\{\{party color\|(.*)\}\}$/.exec(markup)
    return jsonResponse({ expandtemplates: { wikitext: color ? (world.colors[color[1]] ?? '') : (world.templates[markup] ?? '') } })
  }
  if (q.get('list') === 'search') return jsonResponse({ query: { search: world.search.map((title) => ({ title })) } })
  const redirects = titles.filter((t) => world.redirects[t]).map((t) => ({ from: t, to: world.redirects[t] }))
  const real = (t: string) => world.redirects[t] ?? t
  const base = { ...(redirects.length && { redirects }) }
  if (q.get('prop') === 'revisions') {
    const title = real(titles[0])
    const calls = world.seen.filter((s) => s.includes(`prop=revisions`) && s.includes(`titles=${titles[0]}`)).length
    const text = world.articles[title]
    if (text == null) return jsonResponse({ query: { ...base, pages: [{ title, missing: true }] } })
    if (world.failFrom[title] && calls >= world.failFrom[title]) return jsonResponse({ error: { code: 'internal', info: 'broken' } })
    return jsonResponse({ query: { ...base, pages: [{ title, revisions: [{ slots: { main: { content: text } } }] }] } })
  }
  if (q.get('prop') === 'pageprops') {
    const pages = [...new Set(titles.map(real))].map((title) => ({ title, ...(world.qids[title] && { pageprops: { wikibase_item: world.qids[title] } }) }))
    return jsonResponse({ query: { ...base, pages } })
  }
  if (q.get('prop') === 'langlinks') {
    const links = world.langlinks[q.get('lllang')!] ?? {}
    const pages = titles.map((title) => ({ title, ...(links[title] && { langlinks: [{ lang: q.get('lllang'), title: links[title] }] }) }))
    return jsonResponse({ query: { pages } })
  }
  if (q.get('prop') === 'pageimages') {
    const image = world.pageimages[`${lang}|${titles[0]}`]
    return jsonResponse({ query: { pages: [{ title: titles[0], ...(image && { pageimage: image }) }] } })
  }
  throw new Error(`Unexpected request ${url}`)
}

/** Runs `node scripts/fetch-country.mjs <args>` in a temp folder holding `files`, against `world`. `delays` are the waits asked of setTimeout. */
export async function go(args: string[], world: World = freedonia(), files: Record<string, unknown> = {}) {
  let delays: number[] = []
  const run = await runScript('fetch-country.mjs', args, files, () => {
    mockFetch((url) => route(world, url))
    delays = instantTimers()
  })
  return { run, world, delays }
}

export const sourceOf = (run: Run) => run.json('countries/fd/source.json')
export const rawOf = (run: Run) => run.json('countries/fd/raw.json')
export const warnings = (run: Run) => run.logs.filter((l) => l.startsWith('⚠ '))
/** The requests a world answered that match `pattern`. */
export const requests = (world: World, pattern: RegExp) => world.seen.filter((s) => pattern.test(s))
