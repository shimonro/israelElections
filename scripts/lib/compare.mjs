// Cross-country statistics for the Compare page, computed from every country's data.json
// (src/compare.json). Pure functions of the data, so the output only changes when the data does.

// Where each bloc sits for the left/right balance. Blocs not listed (arab, sectorial, other) count as "other".
const SIDE = {
  'far-left': 'L', left: 'L', 'centre-left': 'L', green: 'L',
  centre: 'C', liberal: 'C',
  'centre-right': 'R', right: 'R', 'far-right': 'R', religious: 'R',
}
const r1 = (x) => Math.round(x * 10) / 10
const r2 = (x) => Math.round(x * 100) / 100
const median = (xs) => {
  const s = xs.filter((x) => x != null).sort((a, b) => a - b)
  /* v8 ignore next -- unreachable: trend() only aggregates 3+ values and the insights only take medians of full lists */
  if (!s.length) return null
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const mean = (xs) => {
  const s = xs.filter((x) => x != null)
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null
}
const decadeOf = (year) => Math.floor(year / 10) * 10

/** One country: a point per election, plus summary figures. */
function countryOf(data) {
  const elections = []
  let seen = null
  let prev = null
  for (const t of data.terms) {
    // A change of government inside one parliament repeats its term and results; a new election changes the term,
    // even when a small chamber happens to return the same seats.
    const signature = `${t.term}|${t.results.map((r) => `${r.id}:${r.seats}`).join()}`
    if (signature === seen) continue
    seen = signature
    const total = t.results.reduce((a, r) => a + r.seats, 0) || 1
    const named = t.results.filter((r) => r.id !== 'others')
    const share = Object.fromEntries(named.map((r) => [r.id, r.seats / total]))
    const side = { L: 0, C: 0, R: 0, O: 0 }
    let far = 0
    for (const r of t.results) {
      side[SIDE[r.bloc] ?? 'O'] += r.seats / total
      if (r.bloc === 'far-right') far += r.seats / total
    }
    const largest = Math.max(...Object.values(share))
    elections.push({
      year: t.year,
      seats: total,
      parties: named.length,
      enp: r2(1 / Object.values(share).reduce((a, s) => a + s * s, 0)),
      largest: r1(largest * 100),
      // Half the seat share that changed hands between parties since the previous election.
      volatility: prev ? r1(50 * [...new Set([...Object.keys(share), ...Object.keys(prev)])].reduce((a, k) => a + Math.abs((share[k] ?? 0) - (prev[k] ?? 0)), 0)) : null,
      left: r1(side.L * 100), centre: r1(side.C * 100), right: r1(side.R * 100), other: r1(side.O * 100),
      farRight: r1(far * 100),
    })
    prev = share
  }
  const years = elections.map((e) => e.year)
  const first = years[0]
  const last = years[years.length - 1]
  const gaps = years.slice(1).map((y, i) => Math.max(0.5, y - years[i]))
  // Heads of government in order; the one in office now is left out of tenure figures.
  const runs = []
  for (const t of data.terms) if (runs[runs.length - 1]?.pm !== t.pm) runs.push({ pm: t.pm, from: t.year })
  const tenures = runs.slice(0, -1).map((r, i) => ({ name: data.pms[r.pm]?.name.en ?? r.pm, years: runs[i + 1].from - r.from }))
  const longest = tenures.reduce((a, b) => (b.years > (a?.years ?? -1) ? b : a), null)
  return {
    code: data.meta.code,
    name: data.meta.name.en,
    slug: data.meta.slug,
    flag: data.meta.flag ?? null,
    first, last,
    elections,
    gaps: gaps.map((g, i) => ({ year: years[i + 1], years: g })),
    leaderStarts: runs.slice(1).map((r) => r.from),
    summary: {
      elections: elections.length,
      governments: data.terms.length,
      leaders: runs.length,
      avgCycle: r1((last - first) / Math.max(1, elections.length - 1)),
      avgTenure: tenures.length ? r1(mean(tenures.map((t) => t.years))) : null,
      longestLeader: longest,
      latest: elections[elections.length - 1],
    },
  }
}

/** A metric across `panel` countries per five-year period: the value of each country's last election in the period, aggregated. Periods where under 70% of the panel voted are left out. */
function trend(panel, metric, from, agg = median) {
  const out = []
  for (let b = from; b <= 2025; b += 5) {
    const vals = panel.map((c) => {
      const e = c.elections.filter((x) => x.year >= b && x.year < b + 5)
      return e.length ? e[e.length - 1][metric] : null
    }).filter((v) => v != null)
    if (vals.length >= Math.max(3, panel.length * 0.7)) out.push({ x: b, v: r2(agg(vals)), n: vals.length })
  }
  return out
}

const pearson = (xs, ys) => {
  const mx = mean(xs), my = mean(ys)
  const cov = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0)
  return cov / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0))
}

export function compareOf(datas) {
  const countries = datas.map(countryOf).sort((a, b) => a.name.localeCompare(b.name))
  // The long panel is the countries with elections since 1950, so a trend does not move just because countries join.
  const long = countries.filter((c) => c.first <= 1955)
  const metrics = ['enp', 'largest', 'parties', 'volatility', 'left', 'right', 'farRight', 'seats']
  const trends = Object.fromEntries(
    metrics.map((m) => {
      const agg = m === 'farRight' ? mean : median
      return [m, { long: trend(long, m, 1950, agg), all: trend(countries, m, 1995, agg) }]
    }),
  )

  // Pooled by decade: how often elections come, how often leaders change, how often one party wins a majority.
  const decades = []
  for (let d = 1950; d <= 2020; d += 10) {
    const gaps = countries.flatMap((c) => c.gaps.filter((g) => decadeOf(g.year) === d).map((g) => g.years))
    const elections = countries.flatMap((c) => c.elections.filter((e) => decadeOf(e.year) === d))
    const covered = countries.filter((c) => c.first <= d + 2 && c.last >= Math.min(d + 9, 2024))
    decades.push({
      decade: d,
      electionGap: gaps.length >= 8 ? r1(mean(gaps)) : null,
      leaderChanges: covered.length >= 5 ? r1(mean(covered.map((c) => c.leaderStarts.filter((y) => decadeOf(y) === d).length))) : null,
      majorityShare: elections.length >= 8 ? Math.round((100 * elections.filter((e) => e.largest > 50).length) / elections.length) : null,
      elections: elections.length,
    })
  }

  return {
    countries,
    panels: { long: long.map((c) => c.code), all: countries.map((c) => c.code) },
    trends,
    decades,
    insights: insightsOf(countries, long, trends, decades),
  }
}

function insightsOf(countries, long, t, decades) {
  const out = []
  const list = (arr, f) => arr.map(f).join(', ')
  const byLatest = (k) => [...countries].sort((a, b) => b.summary.latest[k] - a.summary.latest[k])
  const avgOf = (line, from, to) => mean(line.filter((p) => p.x >= from && p.x < to).map((p) => p.v))

  // Fragmentation
  out.push({ topic: 'Fragmentation', text: `In the ${long.length} countries with elections since 1950, the typical parliament had ${r1(avgOf(t.enp.long, 1955, 1985))} effective parties between 1955 and 1984 and has ${r1(avgOf(t.enp.long, 2015, 2030))} since 2015. The largest party's median share of seats fell from ${r1(avgOf(t.largest.long, 1955, 1985))}% to ${r1(avgOf(t.largest.long, 2015, 2030))}%.` })
  const frag = byLatest('enp')
  out.push({ topic: 'Fragmentation', text: `Most fragmented at the latest election: ${list(frag.slice(0, 3), (c) => `${c.name} (${c.summary.latest.enp})`)}. Least: ${list(frag.slice(-3).reverse(), (c) => `${c.name} (${c.summary.latest.enp})`)}. Effective parties is 1 divided by the sum of squared seat shares, so two equal parties score 2.` })
  const maj = decades.filter((d) => d.majorityShare != null)
  if (maj.length > 1) out.push({ topic: 'Fragmentation', text: `A single party won more than half the seats in ${maj[0].majorityShare}% of elections in the ${maj[0].decade}s and in ${maj[maj.length - 1].majorityShare}% in the ${maj[maj.length - 1].decade}s.` })

  // Stability
  const vol = (c) => mean(c.elections.map((e) => e.volatility))
  const byVol = [...countries].sort((a, b) => vol(b) - vol(a))
  out.push({ topic: 'Stability', text: `Median seat volatility rose from ${r1(avgOf(t.volatility.long, 1955, 1985))}% (1955–84) to ${r1(avgOf(t.volatility.long, 2015, 2030))}% (since 2015). Highest over their whole history: ${list(byVol.slice(0, 3), (c) => `${c.name} (${r1(vol(c))}%)`)}; lowest: ${list(byVol.slice(-3).reverse(), (c) => `${c.name} (${r1(vol(c))}%)`)}. A party that renames or merges counts as a change, so new democracies score high.` })
  const cyc = [...countries].sort((a, b) => a.summary.avgCycle - b.summary.avgCycle)
  const gaps = decades.filter((d) => d.electionGap != null)
  if (gaps.length) out.push({ topic: 'Parliament timeframe', text: `Parliaments last ${r1(median(countries.map((c) => c.summary.avgCycle)))} years on average between elections. Shortest cycles: ${list(cyc.slice(0, 3), (c) => `${c.name} (${c.summary.avgCycle} years)`)}; longest: ${list(cyc.slice(-3).reverse(), (c) => `${c.name} (${c.summary.avgCycle})`)}. The average gap was ${gaps[0].electionGap} years in the ${gaps[0].decade}s and ${gaps[gaps.length - 1].electionGap} in the ${gaps[gaps.length - 1].decade}s.` })
  const ten = countries.filter((c) => c.summary.avgTenure != null).sort((a, b) => b.summary.avgTenure - a.summary.avgTenure)
  const top = countries.map((c) => ({ c, l: c.summary.longestLeader })).filter((x) => x.l).sort((a, b) => b.l.years - a.l.years)[0]
  if (top) out.push({ topic: 'Leaders', text: `Heads of government stay longest in ${list(ten.slice(0, 3), (c) => `${c.name} (${c.summary.avgTenure} years)`)} and shortest in ${list(ten.slice(-3).reverse(), (c) => `${c.name} (${c.summary.avgTenure})`)}. The longest single stretch in the data: ${top.l.name}, ${top.l.years} years (${top.c.name}).` })
  const rr = pearson(ten.map((c) => c.summary.latest.enp), ten.map((c) => c.summary.avgTenure))
  // With no spread in either figure there is nothing to correlate.
  if (Number.isFinite(rr)) out.push({ topic: 'Leaders', text: `Across countries, the correlation between today's effective parties and average leader tenure is ${r2(rr)}: ${Math.abs(rr) < 0.3 ? 'a weak link, so more parties does not clearly mean shorter-serving leaders' : rr < 0 ? 'fragmented parliaments tend to have shorter-serving leaders' : 'more fragmented parliaments tend to have longer-serving leaders'}.` })

  // Politics
  const farNow = byLatest('farRight')
  const farCount = (from, to) => countries.filter((c) => c.elections.some((e) => e.year >= from && e.year < to && e.farRight >= 10)).length
  const far0 = farCount(2000, 2005)
  out.push({ topic: 'Politics', text: `${far0} ${far0 === 1 ? 'country had' : 'countries had'} a far-right bloc holding at least 10% of seats in 2000–04; ${farCount(2010, 2015)} in 2010–14; ${farCount(2020, 2030)} since 2020. Largest now: ${list(farNow.slice(0, 3), (c) => `${c.name} (${c.summary.latest.farRight}%)`)}. Which parties count as far-right follows each party's Wikidata alignment, so treat this as indicative.` })
  out.push({ topic: 'Politics', text: `Across all ${countries.length} countries, the median left share of seats went from ${r1(avgOf(t.left.all, 1995, 2005))}% (1995–2004) to ${r1(avgOf(t.left.all, 2020, 2030))}% since 2020, while the median right share moved from ${r1(avgOf(t.right.all, 1995, 2005))}% to ${r1(avgOf(t.right.all, 2020, 2030))}%.` })

  // Size
  const size = [...countries].sort((a, b) => b.summary.latest.seats - a.summary.latest.seats)
  out.push({ topic: 'Size', text: `Chambers range from ${size[size.length - 1].summary.latest.seats} seats (${size[size.length - 1].name}) to ${size[0].summary.latest.seats} (${size[0].name}); the median is ${Math.round(median(size.map((c) => c.summary.latest.seats)))}.` })
  return out
}
