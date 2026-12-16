// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import Compare from '../../src/Compare'
import { election, makeCompareData } from './fixtures-compare'

// The page reads this big generated file; every test gets the same small synthetic dataset instead.
const live = vi.hoisted(() => ({}) as Record<string, any>)
vi.mock('../../src/compare.json', () => ({ default: live }))

beforeEach(() => {
  for (const k of Object.keys(live)) delete live[k]
  Object.assign(live, makeCompareData())
})

const figure = (title: string) => screen.getByRole('heading', { level: 3, name: title }).closest('figure') as HTMLElement
const texts = (els: Iterable<Element>) => [...els].map((e) => e.textContent!.trim())
const titles = (root: ParentNode, selector: string) => texts(root.querySelectorAll(`${selector} title`))
const barRows = (title: string) =>
  [...figure(title).querySelectorAll('li')].map((li) => ({
    who: li.querySelector('.who')!.textContent!.trim(),
    value: li.querySelector('b')!.textContent,
    width: Math.round(parseFloat((li.querySelector('.bar i') as HTMLElement).style.width) * 100) / 100,
    on: li.className === 'on',
  }))
const tableRows = () => [...document.querySelectorAll('table.stats tbody tr')] as HTMLElement[]
const rowCells = (tr: Element) => texts(tr.children)
const order = () => tableRows().map((tr) => tr.querySelector('th')!.textContent!.trim())
const header = (label: RegExp) => screen.getByRole('button', { name: label })
const highlight = (name: string) => userEvent.selectOptions(screen.getByRole('combobox', { name: /Highlight/ }), name)

describe('page frame', () => {
  test('sets the document title, language and direction, and shows the totals', () => {
    document.documentElement.lang = 'he'
    document.documentElement.dir = 'rtl'
    render(<Compare />)
    expect(document.title).toBe('Global analysis · Election Lapser')
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Global analysis')
    expect(screen.getByText('3 countries, 10 elections, 1950–2022')).toBeTruthy()
  })

  test('has a way back to all countries and a sound button in the menu', async () => {
    history.pushState(null, '', '/compare')
    render(<Compare />)
    const menu = screen.getByRole('navigation', { name: 'Menu' })
    expect(within(menu).getByRole('button', { name: 'No music track added yet' })).toBeTruthy()
    await userEvent.click(within(menu).getByRole('link', { name: '← All countries' }))
    expect(location.pathname).toBe('/')
  })

  test('jump links point at the sections, which all exist', () => {
    render(<Compare />)
    const links = within(screen.getByRole('navigation', { name: 'Sections' })).getAllByRole('link')
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Insights', '#insights'],
      ['Fragmentation', '#fragmentation'],
      ['Stability', '#stability'],
      ['Politics', '#politics'],
      ['Size', '#size'],
      ['Table', '#table'],
      ['Method', '#method'],
    ])
    for (const a of links) expect(document.querySelector(a.getAttribute('href')!)).not.toBeNull()
  })

  test('groups insights into one card per topic, in order of first appearance', () => {
    render(<Compare />)
    const cards = [...document.querySelectorAll('#insights .insight')]
    expect(cards.map((c) => [c.querySelector('h3')!.textContent, texts(c.querySelectorAll('p'))])).toEqual([
      ['Fragmentation', ['Parliaments split more over time.', 'Single-party majorities are rare.']],
      ['Stability', ['Leaders last about six years.']],
    ])
  })
})

describe('panel toggle', () => {
  test('starts on the since-1950 panel and switches to all countries and back', async () => {
    render(<Compare />)
    const long = screen.getByRole('button', { name: 'Since 1950 (2)' })
    const all = screen.getByRole('button', { name: 'All, from 1995 (3)' })
    expect(long.getAttribute('aria-pressed')).toBe('true')
    expect(all.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText(/median country of 2 countries with elections since 1950/)).toBeTruthy()
    const chart = figure('Effective number of parties')
    expect(titles(chart, '.country-line').sort()).toEqual(['Alpha', 'Gamma'])
    expect(titles(chart, '.agg-dot')).toEqual(['Median 1950–1954: 3 (2 countries)', 'Median 1975–1979: 4 (3 countries)', 'Median 2000–2004: 5 (4 countries)'])

    await userEvent.click(all)
    expect(all.getAttribute('aria-pressed')).toBe('true')
    expect(long.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText(/median country of all 3 countries, from 1995/)).toBeTruthy()
    expect(titles(chart, '.country-line').sort()).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(titles(chart, '.agg-dot')).toEqual(['Median 1995–1999: 3.5 (2 countries)', 'Median 2020–2024: 4.5 (3 countries)'])

    await userEvent.click(long)
    expect(long.getAttribute('aria-pressed')).toBe('true')
    expect(titles(chart, '.country-line').sort()).toEqual(['Alpha', 'Gamma'])
  })
})

describe('trend charts', () => {
  const pointCount = (el: Element) => el.getAttribute('points')!.split(' ').length
  const lineOf = (chart: HTMLElement, name: string) => [...chart.querySelectorAll('.country-line')].find((l) => l.querySelector('title')!.textContent === name)!

  test('draw each country in the panel faintly, with no selected line when nothing is highlighted', () => {
    render(<Compare />)
    const chart = figure('Effective number of parties')
    expect(chart.querySelector('svg')!.getAttribute('aria-label')).toBe('Effective number of parties')
    expect(chart.querySelector('.selected-line')).toBeNull()
    expect(chart.querySelectorAll('circle[fill]')).toHaveLength(0)
    expect(pointCount(lineOf(chart, 'Alpha'))).toBe(4)
    expect(pointCount(lineOf(chart, 'Gamma'))).toBe(4)
  })

  test('leave out elections before the panel starts and elections without a value', async () => {
    render(<Compare />)
    // Seat volatility is empty for each country's first election.
    const volatility = figure('Seat volatility')
    expect(pointCount(lineOf(volatility, 'Alpha'))).toBe(3)
    await userEvent.click(screen.getByRole('button', { name: /All, from 1995/ }))
    // The all-countries panel starts in 1992: Alpha has 1999 and 2020, Beta 2022 only (1996 has no volatility), Gamma 2000, 2003, 2018.
    expect(pointCount(lineOf(volatility, 'Alpha'))).toBe(2)
    expect(pointCount(lineOf(volatility, 'Beta'))).toBe(1)
    expect(pointCount(lineOf(volatility, 'Gamma'))).toBe(3)
    expect(pointCount(lineOf(figure('Effective number of parties'), 'Beta'))).toBe(2)
  })

  test('label the x axis with the years the panel covers', async () => {
    render(<Compare />)
    const years = () => texts(figure('Largest party').querySelectorAll('text.tick')).filter((t) => /^\d{4}$/.test(t))
    expect(years()).toEqual(['1950', '1975', '2000', '2025'])
    await userEvent.click(screen.getByRole('button', { name: /All, from 1995/ }))
    expect(years()).toEqual(['2000', '2025'])
  })

  test('put the unit on the top y tick only, and a value tooltip on every aggregate dot', () => {
    render(<Compare />)
    const ticks = (title: string) => texts(figure(title).querySelectorAll('text.tick')).filter((t) => !/^\d{4}$/.test(t))
    const largest = ticks('Largest party')
    expect(largest[0]).toBe('0')
    expect(largest.slice(1, -1).some((t) => t.endsWith('%'))).toBe(false)
    expect(largest.at(-1)).toMatch(/^\d+(\.\d)?%$/)
    // The enp chart has no unit.
    expect(ticks('Effective number of parties').some((t) => t.endsWith('%'))).toBe(false)
    expect(titles(figure('Largest party'), '.agg-dot')[0]).toBe('Median 1950–1954: 40% (2 countries)')
  })

  test('call the far-right line a mean, the others a median', () => {
    render(<Compare />)
    expect(titles(figure('Far-right bloc'), '.agg-dot')[0]).toBe('Mean 1950–1954: 2% (2 countries)')
    expect(titles(figure('Left blocs'), '.agg-dot')[0]).toBe('Median 1950–1954: 30% (2 countries)')
  })

  test('highlighting a country in the panel draws it as the selected line with a dot per election', async () => {
    render(<Compare />)
    await highlight('Alpha')
    const chart = figure('Effective number of parties')
    expect(titles(chart, '.country-line')).toEqual(['Gamma'])
    expect(chart.querySelectorAll('.selected-line')).toHaveLength(1)
    expect(pointCount(chart.querySelector('.selected-line')!)).toBe(4)
    expect(titles(chart, 'circle[fill]')).toEqual(['Alpha 1950: 2.5', 'Alpha 1975: 3', 'Alpha 1999: 3.2', 'Alpha 2020: 3.5'])
    // Units follow the metric, and elections without a value get no dot.
    expect(titles(figure('Largest party'), 'circle[fill]')[0]).toBe('Alpha 1950: 55%')
    expect(titles(figure('Seat volatility'), 'circle[fill]')).toEqual(['Alpha 1975: 8%', 'Alpha 1999: 7%', 'Alpha 2020: 6%'])
  })

  test('highlighting a country outside the panel adds it to the chart; choosing no country removes it', async () => {
    render(<Compare />)
    await highlight('Beta')
    const chart = figure('Effective number of parties')
    expect(titles(chart, '.country-line').sort()).toEqual(['Alpha', 'Gamma'])
    expect(titles(chart, 'circle[fill]')).toEqual(['Beta 1996: 2', 'Beta 2022: 2.3'])
    await highlight('no country')
    expect(chart.querySelector('.selected-line')).toBeNull()
    expect(titles(chart, '.country-line').sort()).toEqual(['Alpha', 'Gamma'])
  })

  test('cap the y axis below one extreme point, which is drawn clamped to the top', async () => {
    live.panels.long = ['aa']
    live.countries[0].elections = [...Array.from({ length: 39 }, (_, i) => election(1946 + i, { enp: 2 })), election(1990, { enp: 50 })]
    live.trends.enp.long = [{ x: 1950, v: 2, n: 1 }]
    render(<Compare />)
    await highlight('Alpha')
    const chart = figure('Effective number of parties')
    const yTicks = texts(chart.querySelectorAll('text.tick')).filter((t) => !/^\d{4}$/.test(t))
    expect(yTicks).toEqual(['0', '0.5', '1', '1.5', '2', '2.5'])
    const dot = (title: string) => [...chart.querySelectorAll('circle[fill]')].find((c) => c.querySelector('title')!.textContent === title)!
    // 12 is the plot's top edge: the 50 is clamped there; an ordinary 2 sits well below.
    expect(dot('Alpha 1990: 50').getAttribute('cy')).toBe('12')
    expect(Number(dot('Alpha 1946: 2').getAttribute('cy'))).toBeGreaterThan(40)
  })

  test('still draw the aggregate line when no country is in the panel', () => {
    live.panels.long = []
    render(<Compare />)
    const chart = figure('Effective number of parties')
    expect(chart.querySelectorAll('.country-line')).toHaveLength(0)
    expect(chart.querySelectorAll('.agg-dot')).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Since 1950 (0)' })).toBeTruthy()
  })
})

describe('bar lists', () => {
  test('rank countries by value, scale bars to the largest and format the numbers', () => {
    render(<Compare />)
    expect(barRows('Effective parties now')).toEqual([
      { who: 'Gamma', value: '6', width: 100, on: false },
      { who: 'Alpha', value: '3.50', width: 58.33, on: false },
      { who: 'Beta', value: '2.25', width: 37.5, on: false },
    ])
    expect(barRows('Largest party now').map((r) => [r.who, r.value])).toEqual([['Beta', '52%'], ['Alpha', '38.5%'], ['Gamma', '25%']])
    expect(barRows('Chamber size').map((r) => [r.who, r.value])).toEqual([['Gamma', '200'], ['Alpha', '150'], ['Beta', '60']])
    expect(barRows('Elections on record').map((r) => [r.who, r.value])).toEqual([['Alpha', '4'], ['Gamma', '4'], ['Beta', '2']])
    expect(barRows('Far-right share now').map((r) => [r.who, r.value])).toEqual([['Gamma', '20%'], ['Alpha', '12%'], ['Beta', '0%']])
    expect(barRows('Average parliament length').map((r) => [r.who, r.value])).toEqual([['Beta', '26 yrs'], ['Gamma', '19.3 yrs'], ['Alpha', '17.5 yrs']])
  })

  test('leave out countries without a value', () => {
    render(<Compare />)
    expect(barRows('Average leader tenure')).toEqual([
      { who: 'Alpha', value: '8 yrs', width: 100, on: false },
      { who: 'Gamma', value: '3.5 yrs', width: 43.75, on: false },
    ])
  })

  test('show each country with its flag when it has one', () => {
    render(<Compare />)
    const flags = (title: string) => [...figure(title).querySelectorAll('li')].map((li) => [li.querySelector('.who')!.textContent, li.querySelector('img')?.getAttribute('src') ?? null])
    expect(flags('Effective parties now')).toEqual([['Gamma', '/flags/cc.svg'], ['Alpha', '/flags/aa.svg'], ['Beta', null]])
  })

  test('mark only the highlighted country', async () => {
    render(<Compare />)
    await highlight('Alpha')
    expect(barRows('Effective parties now').filter((r) => r.on).map((r) => r.who)).toEqual(['Alpha'])
    expect(barRows('Chamber size').filter((r) => r.on).map((r) => r.who)).toEqual(['Alpha'])
    await highlight('Beta')
    expect(barRows('Chamber size').filter((r) => r.on).map((r) => r.who)).toEqual(['Beta'])
    // Beta has no tenure figure, so nothing is marked there.
    expect(barRows('Average leader tenure').some((r) => r.on)).toBe(false)
  })
})

describe('decade columns', () => {
  const cols = (title: string) =>
    [...figure(title).querySelectorAll('.col')].map((c) => ({
      label: c.querySelector('span')!.textContent,
      value: c.querySelector('b')!.textContent,
      title: c.getAttribute('title'),
      height: parseFloat((c.querySelector('.track i') as HTMLElement).style.height),
    }))

  test('label each decade and show "–" where there is not enough data', () => {
    render(<Compare />)
    expect(cols('Single-party majorities').map(({ height: _h, ...c }) => c)).toEqual([
      { label: '1950s', value: '50%', title: '1950s: 50%' },
      { label: '1960s', value: '0%', title: '1960s: 0%' },
      { label: '1970s', value: '–', title: '1970s: not enough data' },
    ])
    expect(cols('Time between elections').map((c) => [c.label, c.value, c.title])).toEqual([
      ['1950s', '5.5 yrs', '1950s: 5.5 yrs'],
      ['1960s', '4 yrs', '1960s: 4 yrs'],
      ['1970s', '–', '1970s: not enough data'],
    ])
    expect(cols('Changes of leader per decade').map((c) => [c.label, c.value])).toEqual([['1950s', '–'], ['1960s', '2.5'], ['1970s', '3']])
  })

  test('scale column heights to the axis, with missing and zero values flat', () => {
    render(<Compare />)
    const [a, b, c] = cols('Single-party majorities')
    expect(a.height).toBeGreaterThan(50)
    expect(a.height).toBeLessThan(100)
    expect(b.height).toBe(0)
    expect(c.height).toBe(0)
    const leaders = cols('Changes of leader per decade')
    expect(leaders[0].height).toBe(0)
    expect(leaders[2].height).toBeGreaterThan(leaders[1].height)
  })
})

describe('scatter', () => {
  const dots = () => [...figure('Fragmentation and leader tenure').querySelectorAll('g.dot')]

  test('plots one labelled dot per country with a tenure, effective parties across and tenure up', () => {
    render(<Compare />)
    const chart = figure('Fragmentation and leader tenure')
    expect(dots().map((d) => [d.querySelector('title')!.textContent, d.querySelector('text')!.textContent])).toEqual([
      ['Alpha: 3.5 effective parties, 8 years', 'AA'],
      ['Gamma: 6 effective parties, 3.5 years', 'CC'],
    ])
    const at = (i: number) => dots()[i].querySelector('circle')!
    expect(Number(at(1).getAttribute('cx'))).toBeGreaterThan(Number(at(0).getAttribute('cx')))
    expect(Number(at(0).getAttribute('cy'))).toBeLessThan(Number(at(1).getAttribute('cy')))
    expect(texts(chart.querySelectorAll('text.tick'))).toEqual(expect.arrayContaining(['Effective parties at the latest election', 'Average leader tenure (years)']))
  })

  test('enlarges and marks the highlighted dot', async () => {
    render(<Compare />)
    expect(dots().map((d) => d.getAttribute('class'))).toEqual(['dot', 'dot'])
    await highlight('Gamma')
    expect(dots().map((d) => [d.getAttribute('class'), d.querySelector('circle')!.getAttribute('r')])).toEqual([['dot', '4.5'], ['dot on', '6']])
    // Beta has no tenure so it has no dot to mark.
    await highlight('Beta')
    expect(dots().map((d) => d.getAttribute('class'))).toEqual(['dot', 'dot'])
  })

  test('draws an empty chart when no country has a tenure', () => {
    for (const c of live.countries) c.summary.avgTenure = null
    render(<Compare />)
    expect(within(figure('Fragmentation and leader tenure')).getByRole('img', { name: 'Fragmentation and leader tenure' })).toBeTruthy()
    expect(dots()).toHaveLength(0)
    expect(barRows('Average leader tenure')).toEqual([])
  })
})

describe('heat map', () => {
  const heat = () => figure('Left–right balance by country')
  const rowOf = (name: string) => [...heat().querySelectorAll('tbody tr')].find((tr) => tr.querySelector('th')!.textContent!.trim() === name) as HTMLElement
  const cell = (name: string, title: string) => within(rowOf(name)).getByTitle(title) as HTMLElement
  // jsdom writes an opaque colour as rgb(...) without the alpha.
  const alpha = (el: HTMLElement) => (el.style.background.startsWith('rgba') ? parseFloat(el.style.background.split(',').at(-1)!) : 1)

  test('has a column per five-year period and a row per country', () => {
    render(<Compare />)
    const heads = texts(heat().querySelectorAll('thead th'))
    expect(heads).toHaveLength(17)
    expect(heads.slice(1)).toEqual(['50', '55', '60', '65', '70', '75', '80', '85', '90', '95', '00', '05', '10', '15', '20', '25'])
    expect([...heat().querySelectorAll('tbody tr')].map((tr) => tr.querySelectorAll('td').length)).toEqual([16, 16, 16])
    expect(texts(heat().querySelectorAll('tbody th'))).toEqual(['Alpha', 'Beta', 'Gamma'])
  })

  test('shows right minus left for the period, using the last election in it', () => {
    render(<Compare />)
    expect(cell('Alpha', 'Alpha 1950–1954: +20')).toBeTruthy()
    expect(cell('Alpha', 'Alpha 1975–1979: -30')).toBeTruthy()
    expect(cell('Alpha', 'Alpha 2020–2024: +17.2')).toBeTruthy()
    // Gamma voted in 2000 (0) and 2003 (+60): the later one counts.
    expect(cell('Gamma', 'Gamma 2000–2004: +60')).toBeTruthy()
    expect(cell('Gamma', 'Gamma 2015–2019: 0')).toBeTruthy()
    expect(within(rowOf('Gamma')).queryByTitle('Gamma 2000–2004: 0')).toBeNull()
  })

  test('colours right-ahead blue, left-ahead red, stronger with the margin, and periods without an election transparent', () => {
    render(<Compare />)
    const plus20 = cell('Alpha', 'Alpha 1950–1954: +20')
    const minus30 = cell('Alpha', 'Alpha 1975–1979: -30')
    const plus60 = cell('Alpha', 'Alpha 1995–1999: +60')
    expect(plus20.style.background).toMatch(/^rgba\(61, ?123, ?255/)
    expect(alpha(plus20)).toBeCloseTo(0.2 + 0.8 / 3, 3)
    expect(minus30.style.background).toMatch(/^rgba\(239, ?68, ?68/)
    expect(alpha(minus30)).toBeCloseTo(0.6, 3)
    expect(alpha(plus60)).toBeCloseTo(1, 3)
    const none = cell('Alpha', 'Alpha 1955–1959: no election')
    // jsdom normalises `transparent` to `none`; either way, no blue or red.
    expect(none.style.background).not.toMatch(/rgb/)
  })

  test('caps the colour strength at a 60-point margin', () => {
    live.countries[0].elections[0] = election(1950, { left: 90, right: 5 })
    render(<Compare />)
    const strong = cell('Alpha', 'Alpha 1950–1954: -85')
    expect(strong.style.background).toBe('rgb(239, 68, 68)')
    // 60 points already gives full strength, so 85 looks the same.
    expect(strong.style.background).toBe(cell('Alpha', 'Alpha 1995–1999: +60').style.background.replace('61, 123, 255', '239, 68, 68'))
  })

  test('marks the highlighted country row and has a legend', async () => {
    render(<Compare />)
    expect([...heat().querySelectorAll('tr.on')]).toHaveLength(0)
    await highlight('Beta')
    expect([...heat().querySelectorAll('tr.on')].map((tr) => tr.querySelector('th')!.textContent!.trim())).toEqual(['Beta'])
    expect(texts(heat().querySelectorAll('.legend span'))).toEqual(['Left ahead', 'Right ahead'])
  })
})

describe('country table', () => {
  test('lists every country with its latest figures, rounded to one decimal', () => {
    render(<Compare />)
    expect(tableRows().map(rowCells)).toEqual([
      ['Alpha', '2020', '150', '5', '3.5', '38.5', '30.1', '47.3', '12', '17.5', '8', '4'],
      ['Beta', '2022', '60', '3', '2.3', '52', '55', '30', '0', '26', '–', '2'],
      ['Gamma', '2018', '200', '7', '6', '25', '35', '35', '20', '19.3', '3.5', '4'],
    ])
  })

  test('links each country name to its page without reloading, and shows its flag', async () => {
    render(<Compare />)
    const link = within(tableRows()[0]).getByRole('link', { name: 'Alpha' })
    expect(link.getAttribute('href')).toBe('/alpha')
    expect(link.querySelector('img')!.getAttribute('src')).toBe('/flags/aa.svg')
    expect(within(tableRows()[1]).getByRole('link', { name: 'Beta' }).querySelector('img')).toBeNull()
    await userEvent.click(link)
    expect(location.pathname).toBe('/alpha')
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  test('starts sorted by name ascending', () => {
    render(<Compare />)
    expect(order()).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(header(/^Country/).textContent).toBe('Country ▲')
    expect(header(/^Country/).closest('th')!.getAttribute('aria-sort')).toBe('ascending')
    const others = [...document.querySelectorAll('table.stats thead th')].slice(1)
    expect(others.map((th) => th.getAttribute('aria-sort'))).toEqual(Array(11).fill('none'))
    expect(others.some((th) => /[▲▼]/.test(th.textContent!))).toBe(false)
  })

  test('clicking the sorted name column reverses it', async () => {
    render(<Compare />)
    await userEvent.click(header(/^Country/))
    expect(order()).toEqual(['Gamma', 'Beta', 'Alpha'])
    expect(header(/^Country/).textContent).toBe('Country ▼')
    expect(header(/^Country/).closest('th')!.getAttribute('aria-sort')).toBe('descending')
    await userEvent.click(header(/^Country/))
    expect(order()).toEqual(['Alpha', 'Beta', 'Gamma'])
  })

  test('a number column sorts highest first, then toggles', async () => {
    render(<Compare />)
    await userEvent.click(header(/^Seats/))
    expect(order()).toEqual(['Gamma', 'Alpha', 'Beta'])
    expect(header(/^Seats/).closest('th')!.getAttribute('aria-sort')).toBe('descending')
    expect(header(/^Seats/).textContent).toBe('Seats ▼')
    expect(header(/^Country/).closest('th')!.getAttribute('aria-sort')).toBe('none')
    await userEvent.click(header(/^Seats/))
    expect(order()).toEqual(['Beta', 'Alpha', 'Gamma'])
    expect(header(/^Seats/).closest('th')!.getAttribute('aria-sort')).toBe('ascending')
    expect(header(/^Seats/).textContent).toBe('Seats ▲')
  })

  test.each([
    ['Latest', ['Beta', 'Alpha', 'Gamma']],
    ['Parties', ['Gamma', 'Alpha', 'Beta']],
    ['Effective parties', ['Gamma', 'Alpha', 'Beta']],
    ['Largest party %', ['Beta', 'Alpha', 'Gamma']],
    ['Left %', ['Beta', 'Gamma', 'Alpha']],
    ['Right %', ['Alpha', 'Gamma', 'Beta']],
    ['Far-right %', ['Gamma', 'Alpha', 'Beta']],
    ['Years between elections', ['Beta', 'Gamma', 'Alpha']],
    ['Elections', ['Alpha', 'Gamma', 'Beta']],
  ])('sorting by "%s" puts the biggest first', async (label, expected) => {
    render(<Compare />)
    await userEvent.click(header(new RegExp(`^${label}`)))
    expect(order()).toEqual(expected)
  })

  test('a column with a missing tenure sorts it last when descending and first when ascending', async () => {
    render(<Compare />)
    await userEvent.click(header(/^Leader tenure/))
    expect(order()).toEqual(['Alpha', 'Gamma', 'Beta'])
    expect(tableRows().map((tr) => rowCells(tr)[10])).toEqual(['8', '3.5', '–'])
    await userEvent.click(header(/^Leader tenure/))
    expect(order()).toEqual(['Beta', 'Gamma', 'Alpha'])
  })

  test('returning to the name column starts ascending again', async () => {
    render(<Compare />)
    await userEvent.click(header(/^Seats/))
    await userEvent.click(header(/^Country/))
    expect(order()).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(header(/^Country/).closest('th')!.getAttribute('aria-sort')).toBe('ascending')
  })

  test('switching to another column starts descending even after an ascending sort', async () => {
    render(<Compare />)
    await userEvent.click(header(/^Seats/))
    await userEvent.click(header(/^Seats/))
    await userEvent.click(header(/^Parties/))
    expect(order()).toEqual(['Gamma', 'Alpha', 'Beta'])
  })

  test('marks the highlighted row and keeps the mark through a re-sort', async () => {
    render(<Compare />)
    await highlight('Gamma')
    expect(tableRows().map((tr) => tr.className)).toEqual(['', '', 'on'])
    await userEvent.click(header(/^Seats/))
    expect(tableRows().map((tr) => [tr.querySelector('th')!.textContent!.trim(), tr.className])).toEqual([['Gamma', 'on'], ['Alpha', ''], ['Beta', '']])
  })
})

describe('highlight select', () => {
  test('lists no country first, then every country, and starts on no country', () => {
    render(<Compare />)
    const select = screen.getByRole('combobox', { name: /Highlight/ }) as HTMLSelectElement
    expect([...select.options].map((o) => [o.value, o.textContent])).toEqual([['', 'no country'], ['aa', 'Alpha'], ['bb', 'Beta'], ['cc', 'Gamma']])
    expect(select.value).toBe('')
    expect(document.querySelectorAll('tr.on, li.on, g.on, .selected-line')).toHaveLength(0)
  })

  test('one choice marks the country in the charts, heat map, table and scatter at once', async () => {
    render(<Compare />)
    await highlight('Gamma')
    expect((screen.getByRole('combobox', { name: /Highlight/ }) as HTMLSelectElement).value).toBe('cc')
    expect(document.querySelectorAll('.selected-line')).toHaveLength(7)
    expect(document.querySelectorAll('li.on').length).toBeGreaterThan(0)
    for (const li of document.querySelectorAll('li.on')) expect(li.querySelector('.who')!.textContent!.trim()).toBe('Gamma')
    expect(document.querySelectorAll('tr.on')).toHaveLength(2)
    expect(document.querySelectorAll('g.dot.on')).toHaveLength(1)
  })
})
