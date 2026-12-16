// A small synthetic stand-in for src/compare.json (the generated data changes whenever a country is added).
// Three countries: Alpha (flag, tenure 8), Beta (no flag, no tenure, starts in 1996), Gamma (flag, tenure 3.5).

export interface Election {
  year: number
  seats: number
  parties: number
  enp: number
  largest: number
  volatility: number | null
  left: number
  centre: number
  right: number
  other: number
  farRight: number
}

export const election = (year: number, o: Partial<Election> = {}): Election => ({
  year,
  seats: 100,
  parties: 4,
  enp: 3,
  largest: 40,
  volatility: 5,
  left: 30,
  centre: 20,
  right: 50,
  other: 0,
  farRight: 0,
  ...o,
})

const stats = (code: string, name: string, flag: string | null, elections: Election[], s: { governments: number; leaders: number; avgCycle: number; avgTenure: number | null }) => ({
  code,
  name,
  slug: name.toLowerCase(),
  flag,
  first: elections[0].year,
  last: elections[elections.length - 1].year,
  elections,
  summary: {
    elections: elections.length,
    governments: s.governments,
    leaders: s.leaders,
    avgCycle: s.avgCycle,
    avgTenure: s.avgTenure,
    longestLeader: null,
    latest: elections[elections.length - 1],
  },
})

const trend = (xs: number[], base: number) => xs.map((x, i) => ({ x, v: base + i, n: 2 + i }))
const trends = (base: number) => ({ long: trend([1950, 1975, 2000], base), all: trend([1995, 2020], base + 0.5) })

export function makeCompareData() {
  return {
    countries: [
      stats(
        'aa',
        'Alpha',
        '/flags/aa.svg',
        [
          election(1950, { volatility: null, enp: 2.5, largest: 55 }),
          election(1975, { enp: 3, largest: 45, volatility: 8, left: 60, right: 30 }),
          election(1999, { enp: 3.2, largest: 41, volatility: 7, left: 20, right: 80, farRight: 10 }),
          // Latest: right minus left = 17.2 (rounded from a long float).
          election(2020, { seats: 150, parties: 5, enp: 3.5, largest: 38.5, volatility: 6, left: 30.1, right: 47.3, farRight: 12 }),
        ],
        { governments: 6, leaders: 5, avgCycle: 17.5, avgTenure: 8 },
      ),
      stats(
        'bb',
        'Beta',
        null,
        [election(1996, { enp: 2, largest: 60, volatility: null }), election(2022, { seats: 60, parties: 3, enp: 2.25, largest: 52, volatility: 9, left: 55, right: 30, farRight: 0 })],
        { governments: 3, leaders: 2, avgCycle: 26, avgTenure: null },
      ),
      stats(
        'cc',
        'Gamma',
        '/flags/cc.svg',
        [
          election(1960, { volatility: null, enp: 4, largest: 30 }),
          election(2000, { enp: 5, left: 40, right: 40 }),
          // Same five-year period as 2000: the heat map shows the later one.
          election(2003, { enp: 5.5, left: 10, right: 70 }),
          election(2018, { seats: 200, parties: 7, enp: 6, largest: 25, volatility: 12, left: 35, right: 35, farRight: 20 }),
        ],
        { governments: 9, leaders: 8, avgCycle: 19.25, avgTenure: 3.5 },
      ),
    ],
    panels: { long: ['aa', 'cc'], all: ['aa', 'bb', 'cc'] },
    trends: {
      enp: trends(3),
      largest: trends(40),
      parties: trends(5),
      volatility: trends(6),
      left: trends(30),
      right: trends(45),
      farRight: trends(2),
      seats: trends(100),
    },
    decades: [
      { decade: 1950, electionGap: 5.5, leaderChanges: null, majorityShare: 50, elections: 4 },
      { decade: 1960, electionGap: 4, leaderChanges: 2.5, majorityShare: 0, elections: 6 },
      { decade: 1970, electionGap: null, leaderChanges: 3, majorityShare: null, elections: 1 },
    ],
    insights: [
      { topic: 'Fragmentation', text: 'Parliaments split more over time.' },
      { topic: 'Stability', text: 'Leaders last about six years.' },
      { topic: 'Fragmentation', text: 'Single-party majorities are rare.' },
    ],
  }
}
