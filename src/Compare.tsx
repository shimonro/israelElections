import { useEffect, useMemo, useState } from 'react'
import raw from './compare.json'
import { GlobeIcon } from './icons'
import { Link } from './nav'
import { SoundButton } from './sound'

interface Election {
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
interface CountryStats {
  code: string
  name: string
  slug: string
  flag: string | null
  first: number
  last: number
  elections: Election[]
  summary: {
    elections: number
    governments: number
    leaders: number
    avgCycle: number
    avgTenure: number | null
    longestLeader: { name: string; years: number } | null
    latest: Election
  }
}
type Metric = 'enp' | 'largest' | 'parties' | 'volatility' | 'left' | 'right' | 'farRight' | 'seats'
interface CompareData {
  countries: CountryStats[]
  panels: { long: string[]; all: string[] }
  trends: Record<Metric, { long: { x: number; v: number; n: number }[]; all: { x: number; v: number; n: number }[] }>
  decades: { decade: number; electionGap: number | null; leaderChanges: number | null; majorityShare: number | null; elections: number }[]
  insights: { topic: string; text: string }[]
}
const data = raw as unknown as CompareData
type Panel = 'long' | 'all'

const ACCENT = '#f5b942'
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10))

/** Round `max` up to a tick step that gives about four even gridlines. */
function niceMax(max: number) {
  const step = [1, 2, 2.5, 5, 10].map((m) => m * 10 ** Math.floor(Math.log10(max / 4))).find((s) => max / s <= 4.2) ?? max / 4
  return { step, max: Math.ceil(max / step) * step }
}

function Flag({ c }: { c: { flag: string | null } }) {
  return c.flag ? <img className="flag small" src={c.flag} alt="" height="14" /> : null
}

/** Median line (or mean, for the far-right chart) of a panel over five-year periods, with every country faintly behind it. */
function TrendChart({ title, note, metric, unit, panel, highlight, aggLabel = 'Median' }: {
  title: string
  note: string
  metric: Metric
  unit: string
  panel: Panel
  highlight: string
  aggLabel?: string
}) {
  const W = 560, H = 270, m = { l: 38, r: 12, t: 12, b: 26 }
  const x0 = panel === 'long' ? 1945 : 1992, x1 = 2027
  const codes = new Set(data.panels[panel])
  const countries = data.countries.filter((c) => codes.has(c.code) || c.code === highlight)
  const line = data.trends[metric][panel]
  const pointsOf = (c: CountryStats) => c.elections.filter((e) => e.year >= x0 && e[metric as keyof Election] != null).map((e) => [e.year, e[metric as keyof Election] as number] as const)
  const all = countries.flatMap((c) => pointsOf(c).map((p) => p[1])).sort((a, b) => a - b)
  // Cap the axis near the 97th percentile so one extreme country does not flatten the rest.
  const cap = Math.max(all[Math.floor(all.length * 0.97)] ?? 1, ...line.map((p) => p.v)) * 1.05
  const { step, max } = niceMax(cap)
  const X = (v: number) => m.l + ((v - x0) / (x1 - x0)) * (W - m.l - m.r)
  const Y = (v: number) => H - m.b - (Math.min(v, max) / max) * (H - m.t - m.b)
  const path = (pts: readonly (readonly [number, number])[]) => pts.map((p) => `${X(p[0])},${Y(p[1])}`).join(' ')
  const clip = `clip-${metric}-${panel}`
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step)
  const selected = countries.find((c) => c.code === highlight)
  return (
    <figure className="card chart">
      <figcaption>
        <h3>{title}</h3>
        <p>{note}</p>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        <defs>
          <clipPath id={clip}>
            <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} />
          </clipPath>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={m.l} x2={W - m.r} y1={Y(t)} y2={Y(t)} />
            <text className="tick" x={m.l - 6} y={Y(t) + 3} textAnchor="end">
              {fmt(t)}
              {t === max ? unit : ''}
            </text>
          </g>
        ))}
        {[1950, 1975, 2000, 2025].filter((y) => y >= x0).map((y) => (
          <text key={y} className="tick" x={X(y)} y={H - 8} textAnchor="middle">
            {y}
          </text>
        ))}
        <g clipPath={`url(#${clip})`}>
          {countries.filter((c) => c.code !== highlight).map((c) => (
            <polyline key={c.code} className="country-line" points={path(pointsOf(c))}>
              <title>{c.name}</title>
            </polyline>
          ))}
          {selected && (
            <g>
              <polyline className="selected-line" points={path(pointsOf(selected))} />
              {pointsOf(selected).map(([x, v]) => (
                <circle key={x} cx={X(x)} cy={Y(v)} r="3" fill={ACCENT}>
                  <title>{`${selected.name} ${x}: ${fmt(v)}${unit}`}</title>
                </circle>
              ))}
            </g>
          )}
          <polyline className="agg-line" points={path(line.map((p) => [p.x + 2, p.v] as const))} />
          {line.map((p) => (
            <circle key={p.x} className="agg-dot" cx={X(p.x + 2)} cy={Y(p.v)} r="3.4">
              <title>{`${aggLabel} ${p.x}–${p.x + 4}: ${fmt(p.v)}${unit} (${p.n} countries)`}</title>
            </circle>
          ))}
        </g>
      </svg>
    </figure>
  )
}

function BarList({ title, note, rows, unit, highlight, digits = 1 }: {
  title: string
  note: string
  rows: { c: CountryStats; value: number }[]
  unit: string
  highlight: string
  digits?: number
}) {
  const sorted = [...rows].sort((a, b) => b.value - a.value)
  const max = Math.max(...sorted.map((r) => r.value), 1)
  return (
    <figure className="card chart">
      <figcaption>
        <h3>{title}</h3>
        <p>{note}</p>
      </figcaption>
      <ol className="bars">
        {sorted.map(({ c, value }) => (
          <li key={c.code} className={c.code === highlight ? 'on' : ''}>
            <span className="who">
              <Flag c={c} />
              {c.name}
            </span>
            <span className="bar">
              <i style={{ width: `${(value / max) * 100}%` }} />
            </span>
            <b>
              {value.toFixed(digits).replace(/\.0+$/, '')}
              {unit}
            </b>
          </li>
        ))}
      </ol>
    </figure>
  )
}

function Columns({ title, note, rows, unit }: { title: string; note: string; rows: { label: string; value: number | null }[]; unit: string }) {
  const values = rows.map((r) => r.value ?? 0)
  const { max } = niceMax(Math.max(...values, 1))
  return (
    <figure className="card chart">
      <figcaption>
        <h3>{title}</h3>
        <p>{note}</p>
      </figcaption>
      <div className="columns" role="img" aria-label={title}>
        {rows.map((r) => (
          <div key={r.label} className="col" title={`${r.label}: ${r.value == null ? 'not enough data' : r.value + unit}`}>
            <div className="track">
              <i style={{ height: `${((r.value ?? 0) / max) * 100}%` }}>
                <b>{r.value == null ? '–' : `${fmt(r.value)}${unit}`}</b>
              </i>
            </div>
            <span>{r.label}</span>
          </div>
        ))}
      </div>
    </figure>
  )
}

function Scatter({ title, note, points, xLabel, yLabel, highlight }: {
  title: string
  note: string
  points: { c: CountryStats; x: number; y: number }[]
  xLabel: string
  yLabel: string
  highlight: string
}) {
  const W = 560, H = 300, m = { l: 40, r: 16, t: 12, b: 36 }
  const xs = niceMax(Math.max(...points.map((p) => p.x)) * 1.05)
  const ys = niceMax(Math.max(...points.map((p) => p.y)) * 1.05)
  const X = (v: number) => m.l + (v / xs.max) * (W - m.l - m.r)
  const Y = (v: number) => H - m.b - (v / ys.max) * (H - m.t - m.b)
  const ticks = (s: { step: number; max: number }) => Array.from({ length: Math.round(s.max / s.step) + 1 }, (_, i) => i * s.step)
  return (
    <figure className="card chart">
      <figcaption>
        <h3>{title}</h3>
        <p>{note}</p>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {ticks(ys).map((t) => (
          <g key={`y${t}`}>
            <line className="grid" x1={m.l} x2={W - m.r} y1={Y(t)} y2={Y(t)} />
            <text className="tick" x={m.l - 6} y={Y(t) + 3} textAnchor="end">
              {fmt(t)}
            </text>
          </g>
        ))}
        {ticks(xs).map((t) => (
          <text key={`x${t}`} className="tick" x={X(t)} y={H - m.b + 14} textAnchor="middle">
            {fmt(t)}
          </text>
        ))}
        <text className="tick" x={(W + m.l) / 2} y={H - 4} textAnchor="middle">
          {xLabel}
        </text>
        <text className="tick" transform={`translate(10 ${(H - m.b) / 2}) rotate(-90)`} textAnchor="middle">
          {yLabel}
        </text>
        {points.map(({ c, x, y }) => (
          <g key={c.code} className={c.code === highlight ? 'dot on' : 'dot'}>
            <circle cx={X(x)} cy={Y(y)} r={c.code === highlight ? 6 : 4.5}>
              <title>{`${c.name}: ${fmt(x)} effective parties, ${fmt(y)} years`}</title>
            </circle>
            <text x={X(x) + 7} y={Y(y) + 3}>
              {c.code.toUpperCase()}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  )
}

/** Right minus left, by country and five-year period. */
function Heatmap({ highlight }: { highlight: string }) {
  const periods = Array.from({ length: 16 }, (_, i) => 1950 + i * 5)
  const colour = (v: number | null) => {
    if (v == null) return 'transparent'
    const a = 0.2 + 0.8 * Math.min(1, Math.abs(v) / 60)
    return v > 0 ? `rgba(61,123,255,${a})` : `rgba(239,68,68,${a})`
  }
  return (
    <figure className="card chart wide heat">
      <figcaption>
        <h3>Left–right balance by country</h3>
        <p>Share of seats held by right-of-centre blocs minus left blocs, in points, at each country's last election in the period. Dark cells: no election.</p>
      </figcaption>
      <div className="scroll">
      <table>
        <thead>
          <tr>
            <th />
            {periods.map((p) => (
              <th key={p}>{String(p).slice(2)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.countries.map((c) => (
            <tr key={c.code} className={c.code === highlight ? 'on' : ''}>
              <th>
                <Flag c={c} /> {c.name}
              </th>
              {periods.map((p) => {
                const e = c.elections.filter((x) => x.year >= p && x.year < p + 5).pop()
                const v = e ? Math.round((e.right - e.left) * 10) / 10 : null
                return <td key={p} style={{ background: colour(v) }} title={`${c.name} ${p}–${p + 4}: ${v == null ? 'no election' : (v > 0 ? '+' : '') + v}`} />
              })}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className="legend">
        <span className="l">Left ahead</span>
        <span className="r">Right ahead</span>
      </div>
    </figure>
  )
}

const COLUMNS: { key: string; label: string; get: (c: CountryStats) => number | string; text?: (c: CountryStats) => string }[] = [
  { key: 'name', label: 'Country', get: (c) => c.name },
  { key: 'latest', label: 'Latest', get: (c) => c.last },
  { key: 'seats', label: 'Seats', get: (c) => c.summary.latest.seats },
  { key: 'parties', label: 'Parties', get: (c) => c.summary.latest.parties },
  { key: 'enp', label: 'Effective parties', get: (c) => c.summary.latest.enp },
  { key: 'largest', label: 'Largest party %', get: (c) => c.summary.latest.largest },
  { key: 'left', label: 'Left %', get: (c) => c.summary.latest.left },
  { key: 'right', label: 'Right %', get: (c) => c.summary.latest.right },
  { key: 'far', label: 'Far-right %', get: (c) => c.summary.latest.farRight },
  { key: 'cycle', label: 'Years between elections', get: (c) => c.summary.avgCycle },
  { key: 'tenure', label: 'Leader tenure (years)', get: (c) => c.summary.avgTenure ?? -1, text: (c) => (c.summary.avgTenure == null ? '–' : String(c.summary.avgTenure)) },
  { key: 'elections', label: 'Elections', get: (c) => c.summary.elections },
]

function Table({ highlight }: { highlight: string }) {
  const [sort, setSort] = useState({ key: 'name', dir: 1 })
  const col = COLUMNS.find((c) => c.key === sort.key)!
  const rows = [...data.countries].sort((a, b) => {
    const x = col.get(a), y = col.get(b)
    return (typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number)) * sort.dir
  })
  return (
    <div className="table-scroll card">
      <table className="stats">
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th key={c.key} aria-sort={sort.key === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
                <button onClick={() => setSort({ key: c.key, dir: sort.key === c.key ? -sort.dir : c.key === 'name' ? 1 : -1 })}>
                  {c.label} {sort.key === c.key ? (sort.dir > 0 ? '▲' : '▼') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.code} className={c.code === highlight ? 'on' : ''}>
              {COLUMNS.map((k) =>
                k.key === 'name' ? (
                  <th key={k.key}>
                    <Link href={`/${c.slug}`}>
                      <Flag c={c} /> {c.name}
                    </Link>
                  </th>
                ) : (
                  <td key={k.key}>{k.text ? k.text(c) : fmt(k.get(c) as number)}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Compare() {
  const [panel, setPanel] = useState<Panel>('long')
  const [highlight, setHighlight] = useState('')
  useEffect(() => {
    document.documentElement.lang = 'en'
    document.documentElement.dir = 'ltr'
    document.title = 'Global analysis · Election Lapser'
  }, [])
  const C = data.countries
  const totalElections = C.reduce((a, c) => a + c.summary.elections, 0)
  const rows = (f: (c: CountryStats) => number | null) => C.flatMap((c) => (f(c) == null ? [] : [{ c, value: f(c) as number }]))
  const decade = (k: 'electionGap' | 'leaderChanges' | 'majorityShare') => data.decades.map((d) => ({ label: `${d.decade}s`, value: d[k] }))
  const topics = useMemo(() => [...new Set(data.insights.map((i) => i.topic))], [])
  const panelNote = panel === 'long' ? `${data.panels.long.length} countries with elections since 1950` : `all ${C.length} countries, from 1995`
  const common = { panel, highlight }

  return (
    <div className="app compare">
      <header className="top">
        <div className="brand">
          <div>
            <h1>
              <GlobeIcon size={26} /> Global analysis
            </h1>
            <p>
              {C.length} countries, {totalElections} elections, {Math.min(...C.map((c) => c.first))}–{Math.max(...C.map((c) => c.last))}
            </p>
          </div>
        </div>
        <nav className="controls" aria-label="Menu">
          <Link className="button" href="/">
            ← All countries
          </Link>
          <SoundButton lang="en" />
        </nav>
      </header>

      <nav className="jump" aria-label="Sections">
        {['insights', 'fragmentation', 'stability', 'politics', 'size', 'table', 'method'].map((id) => (
          <a key={id} href={`#${id}`}>
            {id[0].toUpperCase() + id.slice(1)}
          </a>
        ))}
      </nav>

      <div className="toolbar card">
        <div className="segmented" role="group" aria-label="Countries in the trend charts">
          <button aria-pressed={panel === 'long'} onClick={() => setPanel('long')}>
            Since 1950 ({data.panels.long.length})
          </button>
          <button aria-pressed={panel === 'all'} onClick={() => setPanel('all')}>
            All, from 1995 ({C.length})
          </button>
        </div>
        <label>
          Highlight{' '}
          <select value={highlight} onChange={(e) => setHighlight(e.target.value)}>
            <option value="">no country</option>
            {C.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <p>
          Trend charts show the median country of {panelNote}, over five-year periods, with every country faintly behind it. A fixed group keeps a trend from moving just because countries join.
        </p>
      </div>

      <section id="insights">
        <h2>Insights</h2>
        <p className="lede">Computed from the data, so they update with it.</p>
        <div className="insights">
          {topics.map((t) => (
            <div key={t} className="card insight">
              <h3>{t}</h3>
              {data.insights.filter((i) => i.topic === t).map((i) => (
                <p key={i.text}>{i.text}</p>
              ))}
            </div>
          ))}
        </div>
      </section>

      <section id="fragmentation">
        <h2>Fragmentation</h2>
        <div className="charts">
          <TrendChart {...common} metric="enp" title="Effective number of parties" note="Higher means a more fragmented parliament." unit="" />
          <TrendChart {...common} metric="largest" title="Largest party" note="Its share of seats, in %." unit="%" />
          <TrendChart {...common} metric="parties" title="Parties in parliament" note="Parties holding at least one seat." unit="" />
          <Columns title="Single-party majorities" note="Share of elections, by decade, where one party won over half the seats." unit="%" rows={decade('majorityShare')} />
          <BarList title="Effective parties now" note="At each country's latest election." unit="" highlight={highlight} rows={rows((c) => c.summary.latest.enp)} digits={2} />
          <BarList title="Largest party now" note="Share of seats at the latest election." unit="%" highlight={highlight} rows={rows((c) => c.summary.latest.largest)} />
        </div>
      </section>

      <section id="stability">
        <h2>Stability and timeframes</h2>
        <div className="charts">
          <TrendChart {...common} metric="volatility" title="Seat volatility" note="Half the seat share that changed hands between parties since the previous election, in %." unit="%" />
          <Columns title="Time between elections" note="Average years between one election and the next, by decade, all countries." unit=" yrs" rows={decade('electionGap')} />
          <BarList title="Average parliament length" note="Years between elections, over each country's whole history." unit=" yrs" highlight={highlight} rows={rows((c) => c.summary.avgCycle)} />
          <BarList title="Average leader tenure" note="Years a head of government stays in office; the current one is not counted." unit=" yrs" highlight={highlight} rows={rows((c) => c.summary.avgTenure)} />
          <Columns title="Changes of leader per decade" note="Average across countries covered for the whole decade." unit="" rows={decade('leaderChanges')} />
          <Scatter
            title="Fragmentation and leader tenure"
            note="Does a parliament with more parties get through leaders faster?"
            xLabel="Effective parties at the latest election"
            yLabel="Average leader tenure (years)"
            highlight={highlight}
            points={C.filter((c) => c.summary.avgTenure != null).map((c) => ({ c, x: c.summary.latest.enp, y: c.summary.avgTenure as number }))}
          />
        </div>
      </section>

      <section id="politics">
        <h2>Politics</h2>
        <div className="charts">
          <TrendChart {...common} metric="left" title="Left blocs" note="Share of seats held by far-left, left and centre-left parties." unit="%" />
          <TrendChart {...common} metric="right" title="Right blocs" note="Share of seats held by centre-right, right and far-right parties." unit="%" />
          <TrendChart {...common} metric="farRight" aggLabel="Mean" title="Far-right bloc" note="Mean share of seats across countries; the median is zero for most periods." unit="%" />
          <BarList title="Far-right share now" note="Seats held by parties in the far-right bloc at the latest election." unit="%" highlight={highlight} rows={rows((c) => c.summary.latest.farRight)} />
          <Heatmap highlight={highlight} />
        </div>
      </section>

      <section id="size">
        <h2>Size</h2>
        <div className="charts">
          <BarList title="Chamber size" note="Seats at the latest election." unit="" highlight={highlight} digits={0} rows={rows((c) => c.summary.latest.seats)} />
          <BarList title="Elections on record" note="Elections in the data, per country." unit="" highlight={highlight} digits={0} rows={rows((c) => c.summary.elections)} />
        </div>
      </section>

      <section id="table">
        <h2>All countries</h2>
        <Table highlight={highlight} />
      </section>

      <section id="method">
        <h2>How to read this</h2>
        <ul className="method">
          <li>Everything comes from the seat results already on each country's page. There is no vote data, so turnout and vote share are out of scope.</li>
          <li>Effective parties = 1 ÷ Σ(seat share²). Seat volatility = half the sum of each party's change in seat share since the previous election. Renamed or merged parties count as changes.</li>
          <li>Left, centre and right use the blocs on each country page: Israel's religious bloc counts as right, and Arab and sectoral parties as neither. Blocs come from Wikidata alignments plus hand-set calls, so compare shares with care.</li>
          <li>Time between elections uses election years; two elections in one year count as half a year. Leader tenure runs from the year a head of government's first government began to the year the next began.</li>
          <li>The countries are mostly European democracies with parliaments that come from a single election, so these are not world averages.</li>
        </ul>
      </section>
    </div>
  )
}
