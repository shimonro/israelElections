// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Country, Party, Term } from '../../src/data'
import HistoryChart from '../../src/HistoryChart'

const party = (id: string | number, name: string, bloc: string, seats: number, color?: string): Party => ({ id, name: { en: name }, bloc, seats, color })

const term = (year: number, pm: string, results: Party[], seats = 100): Term => ({ term: year, year, pm, seats, results })

const country = (terms: Term[], extra: Partial<Country> = {}): Country => ({
  meta: { code: 'xx', slug: 'xx', name: { en: 'Xland' }, languages: ['en'], emblem: null },
  chamber: { en: 'Parliament' },
  termLabel: { en: 'Parliament' },
  blocs: [
    { key: 'left', name: { en: 'Left', he: 'שמאל' }, color: '#ff0000' },
    { key: 'right', name: { en: 'Right' }, hue: 220 },
  ],
  pms: { p1: { name: { en: 'Ann' } }, p2: { name: { en: 'Bob' } } },
  terms,
  sources: [],
  credits: [],
  ...extra,
})

// Terms at x = 2000, 2004, 2004.4 (two terms in 2004 share the year), 2010.
// Bloc shares (left/right): 41/57, 38/62, 45/55, 50/50. Small parties (peak under 3%) are t1 and t2.
const sample = () =>
  country([
    term(2000, 'p1', [party(1, 'Red Party', 'left', 40), party('b', 'Blue Party', 'right', 50), party('t1', 'Tiny One', 'right', 2), party('t2', 'Tiny Two', 'left', 1), party('g', 'Gap Party', 'right', 5)]),
    term(2004, 'p2', [party(1, 'Red Party', 'left', 30), party('b', 'Blue Party', 'right', 60), party('t1', 'Tiny One', 'right', 2), party(3, 'Green Party', 'left', 8)]),
    term(2004, 'missing', [party(1, 'Red Party', 'left', 35), party('b', 'Blue Party', 'right', 50), party(3, 'Green Party', 'left', 10), party('g', 'Gap Party', 'right', 5)]),
    term(2010, 'p1', [party(1, 'Red Party', 'left', 50), party('b', 'Blue Party', 'right', 50)]),
  ])

// Chart geometry at the 800px width the test setup reports: PAD left 36, right 12, so the plot is 752 wide; x runs from the first term to the last plus one year.
const PLOT = 752
const X = (v: number, x0 = 2000, x1 = 2011) => 36 + ((v - x0) / (x1 - x0)) * PLOT
const sampleX = [2000, 2004, 2004.4, 2010]

const setup = (c: Country = sample(), props: { index?: number; lang?: string } = {}) => {
  const onSelect = vi.fn()
  const utils = render(<HistoryChart country={c} index={props.index ?? 1} lang={props.lang ?? 'en'} onSelect={onSelect} />)
  return { onSelect, ...utils }
}
const plot = () => document.querySelector('.history-plot') as HTMLElement
const paths = () => [...document.querySelectorAll('svg path')] as SVGPathElement[]
const legend = () => [...document.querySelectorAll('.history-legend li')].map((li) => li.textContent)
const legendItem = (name: string) => screen.getByText(name).closest('li') as HTMLElement
const axisLabels = () => [...document.querySelectorAll('svg text.axis')].map((t) => t.textContent!)
const yLabels = () => axisLabels().filter((t) => t.endsWith('%'))
const tip = () => document.querySelector('.history-tip') as HTMLElement | null
const tipRows = () => [...tip()!.querySelectorAll('span')].map((s) => s.textContent)
const num = (el: Element, attr: string) => Number(el.getAttribute(attr))
/** The y coordinates in a path (every M/L command). */
const ys = (d: string) => [...d.matchAll(/[ML][\d.]+,([\d.]+)/g)].map((m) => Number(m[1]))
const hoverAt = (x: number) => fireEvent.pointerMove(plot(), { clientX: X(x) + 1 })
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')

describe('toggles', () => {
  test('start on bloc and 100% stacked', () => {
    setup()
    expect(pressed('By bloc')).toBe('true')
    expect(pressed('By party')).toBe('false')
    expect(pressed('100% stacked')).toBe('true')
    expect(pressed('Lines')).toBe('false')
    expect(legend()).toEqual(['Left', 'Right'])
    expect(paths().map((p) => p.getAttribute('class'))).toEqual(['area', 'area'])
  })

  test('by party shows the larger parties in bloc order, then the small ones as one "Other parties" entry', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'By party' }))
    expect(pressed('By party')).toBe('true')
    expect(pressed('By bloc')).toBe('false')
    expect(legend()).toEqual(['Red Party', 'Green Party', 'Blue Party', 'Gap Party', 'Other parties'])
    await userEvent.click(screen.getByRole('button', { name: 'By bloc' }))
    expect(legend()).toEqual(['Left', 'Right'])
  })

  test('there is no "Other parties" entry when every party is large enough', async () => {
    setup(country([term(2000, 'p1', [party(1, 'Red Party', 'left', 50), party('b', 'Blue Party', 'right', 50)]), term(2010, 'p2', [party(1, 'Red Party', 'left', 40), party('b', 'Blue Party', 'right', 60)])]))
    await userEvent.click(screen.getByRole('button', { name: 'By party' }))
    expect(legend()).toEqual(['Red Party', 'Blue Party'])
  })

  test('a party that only ever has under 3% of the chamber is grouped, however large its peak is relative to others', async () => {
    // 2.9% stays in "Other parties"; exactly 3% gets its own entry.
    setup(country([term(2000, 'p1', [party(1, 'Big', 'left', 94), party('a', 'Under', 'right', 2.9), party('b', 'Exactly', 'right', 3)]), term(2010, 'p2', [party(1, 'Big', 'left', 94), party('a', 'Under', 'right', 2.9), party('b', 'Exactly', 'right', 3)])]))
    await userEvent.click(screen.getByRole('button', { name: 'By party' }))
    expect(legend()).toEqual(['Big', 'Exactly', 'Other parties'])
  })

  test('uses a party\'s latest name and its own colour (made readable) or a colour from its bloc', async () => {
    const terms = [
      term(2000, 'p1', [party(1, 'Old Name', 'left', 50, '#ff0000'), party('b', 'Blue Party', 'right', 50)]),
      term(2010, 'p2', [party(1, 'New Name', 'left', 50, '#ff0000'), party('b', 'Blue Party', 'right', 50)]),
    ]
    setup(country(terms))
    await userEvent.click(screen.getByRole('button', { name: 'By party' }))
    expect(legend()).toEqual(['New Name', 'Blue Party'])
    const swatch = (i: number) => (document.querySelectorAll('.history-legend i')[i] as HTMLElement).style.background
    expect(swatch(0)).toBe('rgb(255, 0, 0)')
    expect(swatch(1)).toMatch(/^rgb\(/)
    expect(swatch(1)).not.toBe('rgb(255, 0, 0)')
  })

  test('bloc swatches use the bloc colour and, lacking one, a colour from its hue', () => {
    setup()
    const swatches = [...document.querySelectorAll('.history-legend i')].map((i) => (i as HTMLElement).style.background)
    expect(swatches[0]).toBe('rgb(255, 0, 0)')
    // jsdom turns hsl(220 70% 52%) into rgb.
    expect(swatches[1]).toBe('rgb(47, 104, 218)')
  })

  test('lines draw strokes with no fill; stacked draws filled areas with no stroke', async () => {
    setup()
    const style = (p: SVGPathElement) => [p.getAttribute('class'), p.style.fill, p.style.stroke]
    expect(paths().map(style)).toEqual([['area', 'rgb(255, 0, 0)', 'none'], ['area', 'rgb(47, 104, 218)', 'none']])
    await userEvent.click(screen.getByRole('button', { name: 'Lines' }))
    expect(pressed('Lines')).toBe('true')
    expect(pressed('100% stacked')).toBe('false')
    expect(paths().map(style)).toEqual([['line', 'none', 'rgb(255, 0, 0)'], ['line', 'none', 'rgb(47, 104, 218)']])
    await userEvent.click(screen.getByRole('button', { name: '100% stacked' }))
    expect(paths().map((p) => p.getAttribute('class'))).toEqual(['area', 'area'])
  })

  test('the toggles are labelled with the chart title and described in the chosen language', () => {
    setup(sample(), { lang: 'he' })
    expect(screen.getByRole('heading', { name: 'לאורך השנים' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'לאורך השנים' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'לאורך השנים: אחוז מהמושבים' })).toBeTruthy()
    for (const name of ['לפי גוש', 'לפי מפלגה', 'קווים', '100% מוערם']) expect(screen.getByRole('button', { name })).toBeTruthy()
    // Bloc names fall back to English when a bloc has no Hebrew name.
    expect(legend()).toEqual(['שמאל', 'Right'])
  })

  test('the party view names the small parties in the chosen language', async () => {
    setup(sample(), { lang: 'he' })
    await userEvent.click(screen.getByRole('button', { name: 'לפי מפלגה' }))
    expect(legend().at(-1)).toBe('מפלגות אחרות')
  })
})

describe('axes', () => {
  test('stacked shows 0–100% and a halfway line', () => {
    setup()
    expect(yLabels()).toEqual(['0%', '25%', '50%', '75%', '100%'])
    expect(document.querySelectorAll('line.grid.half')).toHaveLength(1)
  })

  test('lines scale the y axis to the largest share, rounded up to ten', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Lines' }))
    // The biggest share is 62%, so the axis runs to 70%: gridlines at 0, 25 and 50 only.
    expect(yLabels()).toEqual(['0%', '25%', '50%'])
    expect(document.querySelectorAll('line.grid.half')).toHaveLength(1)
    // 62% of the way up a 298px plot that starts at y=12, on a 70% axis.
    const right = paths()[1]
    expect(Math.min(...ys(right.getAttribute('d')!))).toBeCloseTo(12 + 298 * (1 - 62 / 70), 1)
  })

  test('a chart whose parties are all small has a short axis and no halfway line', async () => {
    const results = (a: number, b: number, c: number) => [party(1, 'A', 'left', a), party(2, 'B', 'right', b), party(3, 'C', 'right', c)]
    setup(country([term(2000, 'p1', results(38, 33, 29)), term(2010, 'p2', results(36, 34, 30))]))
    await userEvent.click(screen.getByRole('button', { name: 'By party' }))
    await userEvent.click(screen.getByRole('button', { name: 'Lines' }))
    expect(yLabels()).toEqual(['0%', '25%'])
    expect(document.querySelectorAll('line.grid.half')).toHaveLength(0)
    // 38% on a 40% axis is near the top of the plot.
    expect(Math.min(...ys(paths()[0].getAttribute('d')!))).toBeCloseTo(12 + 298 * (1 - 38 / 40), 1)
  })

  test('with no seats at all the lines axis still has a scale', async () => {
    setup(country([term(2000, 'p1', []), term(2010, 'p2', [])]))
    await userEvent.click(screen.getByRole('button', { name: 'Lines' }))
    expect(yLabels()).toEqual(['0%'])
  })

  test('x axis shows six evenly spaced years from the first term to the last, the last right-aligned', () => {
    setup()
    expect(axisLabels().filter((t) => !t.endsWith('%'))).toEqual(['2000', '2002', '2004', '2006', '2008', '2010'])
    const years = [...document.querySelectorAll('svg text.axis')].filter((t) => !t.textContent!.endsWith('%'))
    expect(years.map((t) => t.getAttribute('text-anchor'))).toEqual(['middle', 'middle', 'middle', 'middle', 'middle', 'end'])
    expect(num(years[0], 'x')).toBeCloseTo(36, 3)
    expect(num(years[1], 'x')).toBeCloseTo(X(2002), 3)
  })
})

describe('shapes', () => {
  test('stacked areas close up and the top series reaches the top when the chamber is full', () => {
    setup()
    const [left, right] = paths().map((p) => p.getAttribute('d')!)
    expect(left.startsWith('M36,')).toBe(true)
    expect(left.endsWith('Z')).toBe(true)
    // Left sits on the baseline: its lower edge is y = 310 (0%).
    expect(left).toContain(',310H')
    // Left (41%) + Right (57%) = 98% in 2000 but 100% in 2004: the top edge reaches the plot top (12).
    expect(right).toContain(',12H')
    expect(Math.min(...ys(left))).toBeGreaterThan(12)
  })

  test('a line starts at the first term on the left edge, at its share', async () => {
    setup(country([term(2000, 'p1', [party(1, 'A', 'left', 100)]), term(2010, 'p2', [party(1, 'A', 'left', 100)])]))
    await userEvent.click(screen.getByRole('button', { name: 'Lines' }))
    // 100% is the top of the plot (y = 12).
    expect(paths()[0].getAttribute('d')!.startsWith('M36,12H')).toBe(true)
  })

  test('a party with no seats in some term has a broken line', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'By party' }))
    await userEvent.click(screen.getByRole('button', { name: 'Lines' }))
    const d = (name: string) => paths()[legend().indexOf(name)].getAttribute('d')!
    const starts = (name: string) => d(name).match(/M/g)!.length
    // Gap Party has seats in the first and third terms only; Red Party in every term.
    expect(starts('Gap Party')).toBe(2)
    expect(starts('Red Party')).toBe(1)
    // Green Party sits in the middle two terms: one run.
    expect(starts('Green Party')).toBe(1)
  })
})

describe('current term and cursor', () => {
  test('highlights the current term as a band and puts the cursor on its start', () => {
    setup(sample(), { index: 1 })
    const current = document.querySelector('rect.current')!
    expect(num(current, 'x')).toBeCloseTo(X(2004), 3)
    expect(num(current, 'width')).toBeCloseTo(X(2004.4) - X(2004), 3)
    expect(num(document.querySelector('line.cursor')!, 'x1')).toBeCloseTo(X(2004), 3)
  })

  test('the last term runs to the end of the axis', () => {
    setup(sample(), { index: 3 })
    const current = document.querySelector('rect.current')!
    expect(num(current, 'x')).toBeCloseTo(X(2010), 3)
    expect(num(current, 'width')).toBeCloseTo(X(2011) - X(2010), 3)
  })

  test('follows the selected term when the page changes it', () => {
    const c = sample()
    const { rerender } = setup(c, { index: 0 })
    expect(num(document.querySelector('rect.current')!, 'x')).toBeCloseTo(X(2000), 3)
    rerender(<HistoryChart country={c} index={3} lang="en" onSelect={() => {}} />)
    expect(num(document.querySelector('rect.current')!, 'x')).toBeCloseTo(X(2010), 3)
  })

  test('a term squeezed into a very long axis is still at least 2px wide', () => {
    setup(country([term(1800, 'p1', [party(1, 'A', 'left', 100)]), term(2000, 'p1', [party(1, 'A', 'left', 100)]), term(2000, 'p1', [party(1, 'A', 'left', 100)])]), { index: 1 })
    expect(num(document.querySelector('rect.current')!, 'width')).toBe(2)
  })
})

describe('hover and click', () => {
  test('there is no tooltip until the pointer is over the chart', () => {
    setup()
    expect(tip()).toBeNull()
  })

  test('hovering shows the term year, leader and each bloc\'s share, largest first', () => {
    setup()
    hoverAt(2004)
    expect(tip()!.querySelector('strong')!.textContent).toBe('2004 · Bob')
    expect(tipRows()).toEqual(['Right 62.0%', 'Left 38.0%'])
  })

  test('the pointer picks the term whose span it is over, including terms in the same year', () => {
    setup()
    const title = () => tip()!.querySelector('strong')!.textContent
    hoverAt(2000)
    expect(title()).toBe('2000 · Ann')
    hoverAt(2003.9)
    expect(title()).toBe('2000 · Ann')
    hoverAt(2004.2)
    expect(title()).toBe('2004 · Bob')
    // The second 2004 term has a leader that is not in the list: just the year.
    hoverAt(2005)
    expect(title()).toBe('2004 · ')
    hoverAt(2009.9)
    expect(title()).toBe('2004 · ')
    hoverAt(2010.5)
    expect(title()).toBe('2010 · Ann')
  })

  test('the cursor line follows the pointer while the current-term band stays, and both reset on leave', () => {
    setup(sample(), { index: 1 })
    hoverAt(2010.5)
    expect(num(document.querySelector('line.cursor')!, 'x1')).toBeCloseTo(X(2010), 3)
    expect(num(document.querySelector('rect.current')!, 'x')).toBeCloseTo(X(2004), 3)
    fireEvent.pointerLeave(plot())
    expect(tip()).toBeNull()
    expect(num(document.querySelector('line.cursor')!, 'x1')).toBeCloseTo(X(2004), 3)
  })

  test('the tooltip lists parties in party view, leaving out those without seats in that term', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'By party' }))
    hoverAt(2004.4)
    expect(tipRows()).toEqual(['Blue Party 50.0%', 'Red Party 35.0%', 'Green Party 10.0%', 'Gap Party 5.0%'])
    hoverAt(2000)
    expect(tipRows()).toEqual(['Blue Party 50.0%', 'Red Party 40.0%', 'Gap Party 5.0%', 'Other parties 3.0%'])
  })

  test('the tooltip shows at most the eight biggest series', async () => {
    const parties = () => Array.from({ length: 10 }, (_, i) => party(`p${i}`, `P${i}`, i % 2 ? 'left' : 'right', 12 - i))
    setup(country([term(2000, 'p1', parties()), term(2010, 'p2', parties())]))
    await userEvent.click(screen.getByRole('button', { name: 'By party' }))
    expect(legend()).toHaveLength(10)
    hoverAt(2000)
    expect(tipRows()).toEqual(['P0 12.0%', 'P1 11.0%', 'P2 10.0%', 'P3 9.0%', 'P4 8.0%', 'P5 7.0%', 'P6 6.0%', 'P7 5.0%'])
  })

  test('the tooltip sits just right of the cursor, but is held inside the chart at the right edge', () => {
    setup()
    hoverAt(2000)
    expect(tip()!.style.left).toBe(`${X(2000) + 12}px`)
    hoverAt(2010)
    expect(tip()!.style.left).toBe('610px')
  })

  test('clicking selects the term under the pointer; hovering does not', () => {
    const { onSelect } = setup()
    hoverAt(2004)
    expect(onSelect).not.toHaveBeenCalled()
    fireEvent.click(plot(), { clientX: X(2000) + 1 })
    expect(onSelect).toHaveBeenLastCalledWith(0)
    fireEvent.click(plot(), { clientX: X(2004.4) + 1 })
    expect(onSelect).toHaveBeenLastCalledWith(2)
    fireEvent.click(plot(), { clientX: X(2010.8) })
    expect(onSelect).toHaveBeenLastCalledWith(3)
    expect(onSelect).toHaveBeenCalledTimes(3)
  })

  test('a click left of the first term still selects the first term', () => {
    const { onSelect } = setup()
    fireEvent.click(plot(), { clientX: 0 })
    expect(onSelect).toHaveBeenCalledWith(0)
  })
})

describe('legend', () => {
  const opacities = () => paths().map((p) => p.style.opacity)

  test('hovering an entry fades the other series, and leaving restores them', () => {
    setup()
    expect(opacities()).toEqual(['1', '1'])
    fireEvent.pointerEnter(legendItem('Right'))
    expect(opacities()).toEqual(['0.15', '1'])
    fireEvent.pointerLeave(legendItem('Right'))
    expect(opacities()).toEqual(['1', '1'])
    fireEvent.pointerEnter(legendItem('Left'))
    expect(opacities()).toEqual(['1', '0.15'])
  })

  test('works for a party entry, including "Other parties"', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'By party' }))
    fireEvent.pointerEnter(legendItem('Other parties'))
    expect(opacities()).toEqual(['0.15', '0.15', '0.15', '0.15', '1'])
    fireEvent.pointerEnter(legendItem('Green Party'))
    expect(opacities()).toEqual(['0.15', '1', '0.15', '0.15', '0.15'])
  })
})

describe('width', () => {
  const realRO = globalThis.ResizeObserver
  afterEach(() => {
    globalThis.ResizeObserver = realRO
  })
  const withWidth = (width: number) => {
    const disconnect = vi.fn()
    globalThis.ResizeObserver = class {
      constructor(private cb: ResizeObserverCallback) {}
      observe(target: Element) {
        this.cb([{ target, contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver)
      }
      disconnect = disconnect
    } as unknown as typeof ResizeObserver
    return disconnect
  }
  const svg = () => document.querySelector('.history-plot svg')!

  test('uses the width the observer reports, with a height of about 42% of it', () => {
    setup()
    expect([svg().getAttribute('width'), svg().getAttribute('height')]).toEqual(['800', '336'])
  })

  test.each([
    [300, 220],
    [600, 252],
    [1000, 340],
  ])('a %ipx container gives a %ipx high chart, kept between 220 and 340', (width, height) => {
    withWidth(width)
    setup()
    expect([svg().getAttribute('width'), svg().getAttribute('height')]).toEqual([String(width), String(height)])
    expect(num(document.querySelector('line.grid')!, 'x2')).toBe(width - 12)
  })

  test('stops observing when the chart goes away', () => {
    const disconnect = withWidth(800)
    const { unmount } = setup()
    expect(disconnect).not.toHaveBeenCalled()
    unmount()
    expect(disconnect).toHaveBeenCalledTimes(1)
  })
})
