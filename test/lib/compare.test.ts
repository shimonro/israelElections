import { describe, expect, test } from 'vitest'
import { compareOf } from '../../scripts/lib/compare.mjs'

type Result = { id: string; name: string; seats: number; bloc: string }
type Term = { year: number; pm: string; results: Result[] }
type Pms = Record<string, { name: { en: string } }>

const res = (id: string, seats: number, bloc: string): Result => ({ id, name: id.toUpperCase(), seats, bloc })
const pmsOf = (...keys: string[]): Pms => Object.fromEntries(keys.map((k) => [k, { name: { en: `PM ${k}` } }]))

/** A synthetic country in the shape of src/countries/<code>/data.json (only what compareOf reads). */
function country(code: string, name: string, terms: Term[], pms: Pms = {}, flag?: string) {
  return {
    meta: { code, name: { en: name }, slug: code.toLowerCase(), ...(flag && { flag }) },
    pms,
    terms: terms.map((t) => ({ ...t, seats: t.results.reduce((a, r) => a + r.seats, 0) })),
  }
}

/** Country i of `n` with elections in `years`; `f(i, k)` gives the k-th election's results and head of government. */
const grid = (n: number, years: (i: number) => number[], f: (i: number, k: number, year: number) => { results: Result[]; pm: string }) =>
  Array.from({ length: n }, (_, i) =>
    country(`C${i}`, `Country ${i}`, years(i).map((year, k) => ({ year, ...f(i, k, year) })), pmsOf(...Array.from({ length: 12 }, (_, p) => `p${p}`))),
  )

const range = (from: number, to: number, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step)

/** Eight countries voting yearly through the 1990s; countries 0 and 4 give one party a majority; heads of government change in 1995. */
const nineties = (n = 8, years = (_i: number) => range(1990, 1999)) =>
  grid(n, years, (i, k) => {
    const big = i % 4 === 0
    const a = (big ? 60 : 50) - k
    const m = i + 1
    return {
      pm: k < 5 ? 'p1' : 'p2',
      results: [res('a', a * m, 'left'), res('b', (big ? 30 : 40) * m, 'right'), res('c', (big ? 10 + k : 10 + k) * m, 'far-right')],
    }
  })

/** Eight countries voting every five years from 1950 to 2020 (election e is in 1950 + 5e). */
const postwar = (opts: { far?: (i: number) => boolean } = {}) =>
  grid(8, () => range(1950, 2020, 5), (i, e) => {
    const m = (e + 1) * (i + 1) // scales the seats so that no two elections are identical
    const [a, b] = e <= 9 ? [70, 30] : e % 2 === 0 ? [50, 50] : [40, 60]
    return { pm: `p${Math.floor(e / (i + 2))}`, results: [res('a', a * m, 'left'), res('b', b * m, (opts.far ? opts.far(i) : true) ? 'far-right' : 'right')] }
  })

const find = (datas: ReturnType<typeof country>[], code: string) => compareOf(datas).countries.find((c) => c.code === code)!

describe('one country', () => {
  const dx = country(
    'DX',
    'Dx',
    [
      { year: 1990, pm: 'p1', results: [res('a', 50, 'left'), res('b', 30, 'centre'), res('c', 20, 'far-right')] },
      { year: 1992, pm: 'p1', results: [res('a', 50, 'left'), res('b', 30, 'centre'), res('c', 20, 'far-right')] }, // same result: not a new election
      { year: 1994, pm: 'p2', results: [res('a', 40, 'left'), res('b', 35, 'centre'), res('d', 15, 'arab'), res('others', 10, 'other')] },
      { year: 1996, pm: 'ghost', results: [res('a', 40, 'left'), res('b', 35, 'centre'), res('d', 15, 'arab'), res('others', 10, 'other')] },
      { year: 2001, pm: 'p3', results: [res('a', 60, 'right'), res('b', 40, 'liberal')] },
    ],
    { p1: { name: { en: 'Alice' } }, p2: { name: { en: 'Bob' } }, p3: { name: { en: 'Cara' } } },
  )

  test('every distinct election gets seat shares, fragmentation, volatility and bloc sides', () => {
    const c = find([dx, ...nineties()], 'DX')
    expect(c.elections).toEqual([
      { year: 1990, seats: 100, parties: 3, enp: 2.63, largest: 50, volatility: null, left: 50, centre: 30, right: 20, other: 0, farRight: 20 },
      // "others" has no share of its own but counts in the total and on the "other" side; arab is not left, centre or right
      { year: 1994, seats: 100, parties: 3, enp: 3.28, largest: 40, volatility: 25, left: 40, centre: 35, right: 0, other: 25, farRight: 0 },
      // liberal sits in the centre, a bloc that is not on the scale counts as "other"
      { year: 2001, seats: 100, parties: 2, enp: 1.92, largest: 60, volatility: 20, left: 0, centre: 40, right: 60, other: 0, farRight: 0 },
    ])
  })

  test('summarizes cycles, leaders and tenures, naming a head of government by key when it has no entry', () => {
    const c = find([dx, ...nineties()], 'DX')
    expect(c).toMatchObject({ code: 'DX', name: 'Dx', slug: 'dx', flag: null, first: 1990, last: 2001 })
    expect(c.gaps).toEqual([{ year: 1994, years: 4 }, { year: 2001, years: 7 }])
    expect(c.leaderStarts).toEqual([1994, 1996, 2001])
    expect(c.summary).toEqual({
      elections: 3,
      governments: 5,
      leaders: 4,
      avgCycle: 5.5,
      avgTenure: 3.7, // Alice 4 years, Bob 2, ghost 5
      longestLeader: { name: 'ghost', years: 5 },
      latest: c.elections[2],
    })
  })

  test('a country with one election has no cycle, no tenure and keeps its flag', () => {
    const solo = country('SO', 'Solo', [{ year: 2010, pm: 'p1', results: [res('a', 5, 'left'), res('b', 5, 'right')] }], pmsOf('p1'), 'so.png')
    const c = find([solo, ...nineties()], 'SO')
    expect(c.flag).toBe('so.png')
    expect(c.gaps).toEqual([])
    expect(c.leaderStarts).toEqual([])
    expect(c.summary).toMatchObject({ elections: 1, governments: 1, leaders: 1, avgCycle: 0, avgTenure: null, longestLeader: null })
    expect(c.elections[0]).toMatchObject({ enp: 2, largest: 50, volatility: null })
  })

  test('the first of equally long tenures is the longest; a zero-year tenure still counts', () => {
    const t = (year: number, pm: string, n: number): Term => ({ year, pm, results: [res('a', n, 'left')] })
    const tie = country('TI', 'Tie', [t(1990, 'p1', 1), t(1994, 'p2', 2), t(1998, 'p3', 3), t(2002, 'p4', 4)], pmsOf('p1', 'p2', 'p3', 'p4'))
    expect(find([tie, ...nineties()], 'TI').summary.longestLeader).toEqual({ name: 'PM p1', years: 4 })
    const zero = country('ZE', 'Zero', [t(2000, 'p1', 1), t(2000, 'p2', 2)], pmsOf('p1', 'p2'))
    const z = find([zero, ...nineties()], 'ZE')
    expect(z.summary.longestLeader).toEqual({ name: 'PM p1', years: 0 })
    expect(z.gaps).toEqual([{ year: 2000, years: 0.5 }]) // elections in one year count as half a year apart
  })

  test('heads of government who return later start a new run each time', () => {
    const t = (year: number, pm: string, n: number): Term => ({ year, pm, results: [res('a', n, 'left')] })
    const back = country('BK', 'Back', [t(1990, 'p1', 1), t(1993, 'p2', 2), t(1999, 'p1', 3)], pmsOf('p1', 'p2'))
    const c = find([back, ...nineties()], 'BK')
    expect(c.summary.leaders).toBe(3)
    expect(c.leaderStarts).toEqual([1993, 1999])
    expect(c.summary.longestLeader).toEqual({ name: 'PM p2', years: 6 })
  })

  test('a parliament with no seats at all does not divide by zero in the total', () => {
    const empty = country('EM', 'Empty', [{ year: 2000, pm: 'p1', results: [res('a', 0, 'left')] }], pmsOf('p1'))
    const e = find([empty, ...nineties()], 'EM').elections[0]
    expect(e).toMatchObject({ seats: 1, largest: 0, left: 0, parties: 1 })
  })

  test('two elections that return identical seats stay two elections when their parliament terms differ', () => {
    const same = [res('a', 8, 'left'), res('b', 7, 'right')]
    const terms = [
      { year: 1949, term: '1949–1953', pm: 'p0', results: same },
      { year: 1951, term: '1949–1953', pm: 'p1', results: same }, // a new government in the same parliament
      { year: 1953, term: '1953–1957', pm: 'p1', results: same },
      { year: 1957, term: '1957–1961', pm: 'p1', results: same },
    ] as unknown as Term[]
    const li = find([country('LI', 'Liechtenstein', terms, pmsOf('p0', 'p1'))], 'LI')
    expect(li.elections.map((e) => e.year)).toEqual([1949, 1953, 1957])
    expect(li.summary.avgCycle).toBe(4)
  })

  test('countries are sorted by English name', () => {
    const out = compareOf([...nineties(), country('AA', 'Aaa', [{ year: 2000, pm: 'p1', results: [res('a', 1, 'left')] }], pmsOf('p1'))])
    expect(out.countries.map((c) => c.name)).toEqual(['Aaa', ...range(0, 7).map((i) => `Country ${i}`)])
  })
})

describe('trends', () => {
  test('are medians of each country\'s last election in a five-year period, with the number of countries', () => {
    const t = compareOf(nineties()).trends
    // 1999 (k = 9): ordinary countries have 41/40/19 of 100 seats, the two with a majority 51/30/19.
    expect(t.enp.all).toEqual([{ x: 1995, v: 2.75, n: 8 }])
    expect(t.largest.all).toEqual([{ x: 1995, v: 41, n: 8 }])
    expect(t.parties.all).toEqual([{ x: 1995, v: 3, n: 8 }])
    expect(t.volatility.all).toEqual([{ x: 1995, v: 1, n: 8 }]) // a and c each move one seat in a hundred
    expect(t.left.all[0].v).toBe(41)
    expect(t.right.all[0].v).toBe(59) // far-right counts on the right: 40 + 19 (49 in the two majority countries)
    expect(t.seats.all[0].v).toBe(450) // 100..800 seats: the median of an even count is the mean of the middle two
    expect(t.enp.long).toEqual([]) // nobody has voted since 1950
  })

  test('the median of an odd number of countries is the middle one; far-right is a mean, not a median', () => {
    const world = grid(3, () => range(1990, 1999), (i, k) => ({
      pm: k < 5 ? 'p1' : 'p2',
      results: [res('a', (60 - k) * (i + 1), 'left'), res('b', 30 * (i + 1), 'right'), res('c', (10 + k) * (i + 1), i === 2 ? 'far-right' : 'right')],
    }))
    const t = compareOf(world).trends
    expect(t.seats.all).toEqual([{ x: 1995, v: 200, n: 3 }])
    // only country 2 has a far-right bloc: 19% of seats. mean(0, 0, 19) = 6.33, the median would be 0
    expect(t.farRight.all).toEqual([{ x: 1995, v: 6.33, n: 3 }])
  })

  test('a period is left out when fewer than 70% of the panel voted in it', () => {
    const years = (voters: number) => (i: number) => (i < voters ? range(1990, 2000) : range(1990, 1999))
    const five = compareOf(nineties(8, years(5))).trends.enp.all
    expect(five.map((p) => p.x)).toEqual([1995]) // 5 of 8 < 5.6
    const six = compareOf(nineties(8, years(6))).trends.enp.all
    expect(six.map((p) => [p.x, p.n])).toEqual([[1995, 8], [2000, 6]]) // 6 of 8 >= 5.6
  })

  test('a small panel still needs three countries', () => {
    const years = (voters: number) => (i: number) => (i < voters ? range(1990, 2000) : range(1990, 1999))
    expect(compareOf(nineties(4, years(2))).trends.enp.all.map((p) => p.x)).toEqual([1995])
    expect(compareOf(nineties(4, years(3))).trends.enp.all.map((p) => [p.x, p.n])).toEqual([[1995, 4], [2000, 3]])
  })

  test('the long panel is the countries voting by 1955, with trends from 1950; the first election has no volatility', () => {
    const newcomer = { ...nineties(1)[0], meta: { code: 'NEW', name: { en: 'Newcomer' }, slug: 'new' } }
    const out = compareOf([...postwar(), newcomer])
    expect(out.panels.long).toEqual(range(0, 7).map((i) => `C${i}`))
    expect(out.panels.all).toEqual([...range(0, 7).map((i) => `C${i}`), 'NEW'])
    expect(out.trends.enp.long.map((p) => p.x)).toEqual(range(1950, 2020, 5))
    expect(out.trends.enp.long[0]).toEqual({ x: 1950, v: 1.72, n: 8 })
    expect(out.trends.volatility.long.map((p) => p.x)).toEqual(range(1955, 2020, 5)) // 1950 is everyone's first election
    expect(out.trends.enp.all[0].x).toBe(1995)
  })

  test('a country whose first election is in 1956 is not in the long panel', () => {
    const late = grid(1, () => [1956, 1960], (_i, k) => ({ pm: 'p1', results: [res('a', 5 + k, 'left'), res('b', 5, 'right')] }))[0]
    const out = compareOf([...postwar(), { ...late, meta: { ...late.meta, code: 'LATE' } }])
    expect(out.panels.long).toHaveLength(8)
    expect(out.panels.all).toHaveLength(9)
  })
})

describe('decades', () => {
  test('pool election gaps, leader changes and majorities, leaving a decade blank when it has no data', () => {
    const { decades } = compareOf(nineties())
    expect(decades.map((d) => d.decade)).toEqual(range(1950, 2020, 10))
    expect(decades.find((d) => d.decade === 1990)).toEqual({
      decade: 1990,
      electionGap: 1, // 9 yearly gaps in each of 8 countries
      leaderChanges: 1, // every country changes head of government once, in 1995
      majorityShare: 25, // countries 0 and 4 of 8 have a party above 50% in each election
      elections: 80,
    })
    for (const d of decades.filter((x) => x.decade !== 1990)) expect(d).toEqual({ decade: d.decade, electionGap: null, leaderChanges: null, majorityShare: null, elections: 0 })
  })

  test('are reported from the data of a long history', () => {
    const { decades } = compareOf(postwar())
    expect(decades.map((d) => [d.decade, d.electionGap, d.leaderChanges, d.majorityShare, d.elections])).toEqual([
      [1950, 5, 0, 100, 16],
      [1960, 5, 0.3, 100, 16], // 2 of 8 countries change head of government (country 0 in 1960, country 1 in 1965)
      [1970, 5, 0.4, 100, 16],
      [1980, 5, 0.5, 100, 16],
      [1990, 5, 0.6, 100, 16],
      [2000, 5, 0.3, 50, 16], // 2000 is 50/50, 2005 is 40/60: only a 60% party is a majority
      [2010, 5, 0.5, 50, 16],
      [2020, 5, null, 0, 8], // nobody has data to the end of this decade yet
    ])
  })

  describe('thresholds: 8 gaps, 5 covering countries, 8 elections', () => {
    /** The 1990s base plus `n` countries that vote in 2001 and 2009 and change head of government in 2009. */
    const withNoughties = (n: number) =>
      compareOf([
        ...nineties(),
        ...grid(n, () => [2001, 2009], (i, k) => ({
          pm: k === 0 ? 'p1' : 'p2',
          results: [res('a', k === 0 ? 51 : 50, 'left'), res('b', k === 0 ? 49 : 50, 'right')].map((r) => ({ ...r, seats: r.seats * (i + 1) })),
        })).map((c, i) => ({ ...c, meta: { ...c.meta, code: `N${i}`, name: { en: `New ${i}` } } })),
      ]).decades.find((d) => d.decade === 2000)!

    test('too few of each gives null', () => {
      expect(withNoughties(4)).toEqual({ decade: 2000, electionGap: null, leaderChanges: null, majorityShare: 50, elections: 8 })
    })

    test('7 gaps is not enough, 8 is; one gap here is 8 years', () => {
      expect(withNoughties(7).electionGap).toBeNull()
      expect(withNoughties(8).electionGap).toBe(8)
    })

    test('5 countries covering the decade give leader changes; a majority needs more than 50%', () => {
      expect(withNoughties(5)).toEqual({ decade: 2000, electionGap: null, leaderChanges: 1, majorityShare: 50, elections: 10 })
      expect(withNoughties(3).majorityShare).toBeNull() // 6 elections
    })
  })
})

describe('insights', () => {
  const texts = (datas: ReturnType<typeof country>[], topic?: string) =>
    compareOf(datas).insights.filter((i) => !topic || i.topic === topic).map((i) => i.text)

  test('describe a long history in nine sentences, grouped by topic, with no correlation when every country is equally fragmented', () => {
    const insights = compareOf(postwar()).insights
    expect(insights.map((i) => i.topic)).toEqual([
      'Fragmentation', 'Fragmentation', 'Fragmentation', 'Stability', 'Parliament timeframe', 'Leaders', 'Politics', 'Politics', 'Size',
    ])
    const t = insights.map((i) => i.text)
    // two parties 70/30 until 1995 (1.72 effective parties, largest 70%), then 50/50 and 40/60 alternating
    expect(t[0]).toBe(
      "In the 8 countries with elections since 1950, the typical parliament had 1.7 effective parties between 1955 and 1984 and has 2 since 2015. The largest party's median share of seats fell from 70% to 55%.",
    )
    expect(t[1]).toBe(
      'Most fragmented at the latest election: Country 0 (2), Country 1 (2), Country 2 (2). Least: Country 7 (2), Country 6 (2), Country 5 (2). Effective parties is 1 divided by the sum of squared seat shares, so two equal parties score 2.',
    )
    expect(t[2]).toBe('A single party won more than half the seats in 100% of elections in the 1950s and in 0% in the 2020s.')
    expect(t[3]).toBe(
      'Median seat volatility rose from 0% (1955–84) to 10% (since 2015). Highest over their whole history: Country 0 (4.3%), Country 1 (4.3%), Country 2 (4.3%); lowest: Country 7 (4.3%), Country 6 (4.3%), Country 5 (4.3%). A party that renames or merges counts as a change, so new democracies score high.',
    )
    expect(t[4]).toBe(
      'Parliaments last 5 years on average between elections. Shortest cycles: Country 0 (5 years), Country 1 (5 years), Country 2 (5 years); longest: Country 7 (5), Country 6 (5), Country 5 (5). The average gap was 5 years in the 1950s and 5 in the 2020s.',
    )
    // country i changes head of government every i + 2 elections (5 years each): country 7 stays 45 years, country 0 10
    expect(t[5]).toBe(
      'Heads of government stay longest in Country 7 (45 years), Country 6 (40 years), Country 5 (35 years) and shortest in Country 0 (10), Country 1 (15), Country 2 (20). The longest single stretch in the data: PM p0, 45 years (Country 7).',
    )
    expect(t[6]).toBe(
      "8 countries had a far-right bloc holding at least 10% of seats in 2000–04; 8 in 2010–14; 8 since 2020. Largest now: Country 0 (50%), Country 1 (50%), Country 2 (50%). Which parties count as far-right follows each party's Wikidata alignment, so treat this as indicative.",
    )
    expect(t[7]).toBe(
      'Across all 8 countries, the median left share of seats went from 60% (1995–2004) to 50% since 2020, while the median right share moved from 40% to 50%.',
    )
    expect(t[8]).toBe('Chambers range from 1500 seats (Country 0) to 12000 (Country 7); the median is 6750.')
  })

  test('a single short history still gets the sentences it has data for, and no crash', () => {
    // one election only: no gap between elections, no completed tenure, no head-of-government change
    const insights = compareOf([country('X', 'Xland', [{ year: 2020, pm: 'p0', results: [res('a', 60, 'left'), res('b', 40, 'right')] }], pmsOf('p0'))]).insights
    expect(insights.map((i) => i.topic)).toEqual(['Fragmentation', 'Fragmentation', 'Stability', 'Politics', 'Politics', 'Size'])
  })

  test('says "1 country had" for a single country and "0 countries had" for none', () => {
    expect(texts(postwar({ far: (i) => i === 0 }), 'Politics')[0]).toMatch(
      /^1 country had a far-right bloc holding at least 10% of seats in 2000–04; 1 in 2010–14; 1 since 2020\. Largest now: Country 0 \(50%\), Country 1 \(0%\), Country 2 \(0%\)\./,
    )
    expect(texts(postwar({ far: () => false }), 'Politics')[0]).toMatch(/^0 countries had a far-right bloc holding at least 10% of seats in 2000–04; 0 in 2010–14; 0 since 2020\./)
  })

  test('counts a far-right bloc only from 10% of seats', () => {
    const world = grid(8, () => range(2000, 2009), (i, k) => {
      const far = i < 4 ? 10 : 9
      return { pm: k < 5 ? 'p1' : 'p2', results: [res('a', (100 - far) * (k + 1), 'left'), res('c', far * (k + 1), 'far-right')] }
    })
    expect(texts(world, 'Politics')[0]).toMatch(
      /^4 countries had a far-right bloc holding at least 10% of seats in 2000–04; 0 in 2010–14; 0 since 2020\. Largest now: Country 0 \(10%\), Country 1 \(10%\), Country 2 \(10%\)\./,
    )
  })

  test('only reports the majority trend when two decades have data', () => {
    expect(texts(nineties(), 'Fragmentation')).toHaveLength(2)
    expect(texts(postwar(), 'Fragmentation')).toHaveLength(3)
  })

  describe('the link between fragmentation and leader tenure', () => {
    /** Country i changes head of government every i + 1 years (tenure i + 1) and ends with s[i]% for one party; the last never changes. */
    const tenures = (s: number[]) =>
      grid(9, () => range(1990, 1999), (i, k) => {
        const share = i < 8 ? s[i] : 50
        const q = i < 8 ? i + 1 : 99
        return { pm: `p${Math.floor(k / q)}`, results: [res('a', share * (k + 1), 'left'), res('b', (100 - share) * (k + 1), 'right')] }
      })
    const leaders = (s: number[]) => texts(tenures(s), 'Leaders')

    test('is strongly positive when more parties go with longer tenures', () => {
      const [stay, corr] = leaders([95, 90, 85, 80, 75, 70, 65, 60])
      // country 8 never changes leader, so it has no tenure and is left out of these figures
      expect(stay).toBe(
        'Heads of government stay longest in Country 7 (8 years), Country 6 (7 years), Country 5 (6 years) and shortest in Country 0 (1), Country 1 (2), Country 2 (3). The longest single stretch in the data: PM p0, 8 years (Country 7).',
      )
      expect(corr).toBe("Across countries, the correlation between today's effective parties and average leader tenure is 1: more fragmented parliaments tend to have longer-serving leaders.")
    })

    test('is strongly negative when more parties go with shorter tenures', () => {
      expect(leaders([60, 65, 70, 75, 80, 85, 90, 95])[1]).toBe(
        "Across countries, the correlation between today's effective parties and average leader tenure is -1: fragmented parliaments tend to have shorter-serving leaders.",
      )
    })

    test('is called weak below 0.3 in either direction', () => {
      expect(leaders([70, 95, 60, 80, 90, 65, 75, 85])[1]).toBe(
        "Across countries, the correlation between today's effective parties and average leader tenure is -0.07: a weak link, so more parties does not clearly mean shorter-serving leaders.",
      )
      expect(leaders([95, 60, 90, 65, 85, 70, 80, 75])[1]).toBe(
        "Across countries, the correlation between today's effective parties and average leader tenure is 0.22: a weak link, so more parties does not clearly mean shorter-serving leaders.",
      )
    })

    test('ranks fragmentation by the latest election, countries without tenures included', () => {
      const [trend, rank] = texts(tenures([95, 90, 85, 80, 75, 70, 65, 60]), 'Fragmentation')
      expect(trend).toMatch(/^In the 0 countries with elections since 1950/)
      expect(rank).toBe(
        'Most fragmented at the latest election: Country 8 (2), Country 7 (1.92), Country 6 (1.83). Least: Country 0 (1.1), Country 1 (1.22), Country 2 (1.34). Effective parties is 1 divided by the sum of squared seat shares, so two equal parties score 2.',
      )
    })
  })

  test('ranks the average time between elections', () => {
    // country i votes every i + 1 years from 1990, so its cycle is i + 1 years
    const world = grid(5, (i) => range(1990, 2018, i + 1), (_i, k) => ({
      pm: k < 3 ? 'p0' : 'p1',
      results: [res('a', 10 * (k + 1), 'left'), res('b', 9 * (k + 1), 'right')],
    }))
    const [cycles] = texts(world, 'Parliament timeframe')
    expect(cycles).toContain(
      'Parliaments last 3 years on average between elections. Shortest cycles: Country 0 (1 years), Country 1 (2 years), Country 2 (3 years); longest: Country 4 (5), Country 3 (4), Country 2 (3).',
    )
  })
})
