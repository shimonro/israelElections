// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { BarRace, BlocBar, Hemicycle } from '../../src/charts'
import type { Bloc } from '../../src/data'
import { party } from './fixtures-country'

const blocs: Bloc[] = [
  { key: 'left', name: { en: 'Left', he: 'שמאל' }, color: '#d33' },
  { key: 'right', name: { en: 'Right', he: 'ימין' }, color: '#33d' },
  { key: 'centre', name: { en: 'Centre' }, color: '#3d3' },
]

describe('Hemicycle', () => {
  const coloured = (p: ReturnType<typeof party>, color: string) => ({ ...p, color })
  const results = [
    coloured(party('c', 'Centrists', 3, 'centre'), '#00ff00'),
    coloured(party('r', 'Rights', 5, 'right'), '#3366ff'),
    coloured(party('l', 'Lefts', 2, 'left'), '#ff0000'),
    coloured(party('l2', 'More Lefts', 4, 'left'), '#ff8800'),
  ]
  const seatCircles = (c: HTMLElement) => [...c.querySelectorAll('circle')]
  const fills = (c: HTMLElement) => seatCircles(c).map((x) => x.style.fill)

  test('describes the parliament in spectrum order, biggest party first within a bloc', () => {
    render(<Hemicycle results={results} blocs={blocs} lang="en" seats={14} />)
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('More Lefts 4, Lefts 2, Rights 5, Centrists 3')
  })

  test('uses the language for party names', () => {
    render(<Hemicycle results={[party('l', 'Lefts', 2, 'left', 'שמאליים')]} blocs={blocs} lang="he" seats={2} />)
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('שמאליים 2')
  })

  test('draws one dot per seat, coloured by party from left to right', () => {
    const { container } = render(<Hemicycle results={results} blocs={blocs} lang="en" seats={14} />)
    expect(seatCircles(container).length).toBe(14)
    const colours = fills(container)
    // Seats are laid out left to right by angle; each party's seats form a block of its colour in spectrum order.
    expect(colours.map((c) => c.replace(/ /g, ''))).toEqual([
      ...Array(4).fill('rgb(255,136,0)'),
      ...Array(2).fill('rgb(255,0,0)'),
      ...Array(5).fill('rgb(51,102,255)'),
      ...Array(3).fill('rgb(0,255,0)'),
    ])
  })

  test('leaves seats without a party transparent', () => {
    const { container } = render(<Hemicycle results={[party('l', 'Lefts', 3, 'left')]} blocs={blocs} lang="en" seats={10} />)
    const colours = fills(container)
    expect(colours.length).toBe(10)
    expect(colours.filter((c) => c === 'transparent').length).toBe(7)
  })

  test('shows the seat total, and the label under it only when given', () => {
    const { container, rerender } = render(<Hemicycle results={results} blocs={blocs} lang="en" seats={14} />)
    expect(container.querySelector('.hemicycle-total')!.textContent).toBe('14')
    expect(container.querySelector('.hemicycle-sub')).toBeNull()
    rerender(<Hemicycle results={results} blocs={blocs} lang="en" seats={14} label="seats" />)
    expect(container.querySelector('.hemicycle-sub')!.textContent).toBe('seats')
  })

  test.each([1, 5, 29, 120, 349])('lays out exactly %i seats, however the rows divide', (seats) => {
    const { container } = render(<Hemicycle results={[]} blocs={blocs} lang="en" seats={seats} />)
    expect(container.querySelectorAll('circle').length).toBe(seats)
    for (const c of container.querySelectorAll('circle')) {
      expect(Math.hypot(Number(c.getAttribute('cx')), Number(c.getAttribute('cy')))).toBeLessThanOrEqual(100.0001)
      expect(Number(c.getAttribute('cy'))).toBeLessThanOrEqual(0.0001) // upper half only
      expect(Number(c.getAttribute('r'))).toBeGreaterThan(0)
    }
  })

  test.each([1, 5, 25, 30, 31, 63, 150, 630])('keeps every dot of a %i-seat chamber inside the picture', (seats) => {
    const { container } = render(<Hemicycle results={[]} blocs={blocs} lang="en" seats={seats} />)
    const [x, y, w, h] = container.querySelector('svg')!.getAttribute('viewBox')!.split(' ').map(Number)
    for (const c of container.querySelectorAll('circle')) {
      const cx = Number(c.getAttribute('cx')), cy = Number(c.getAttribute('cy')), r = Number(c.getAttribute('r'))
      expect(cx - r).toBeGreaterThanOrEqual(x)
      expect(cx + r).toBeLessThanOrEqual(x + w)
      expect(cy - r).toBeGreaterThanOrEqual(y)
      expect(cy + r).toBeLessThanOrEqual(y + h)
    }
  })

  test('draws the same layout again for the same seat total', () => {
    const a = render(<Hemicycle results={[]} blocs={blocs} lang="en" seats={60} />)
    const first = a.container.innerHTML
    a.unmount()
    const b = render(<Hemicycle results={[]} blocs={blocs} lang="en" seats={60} />)
    expect(b.container.innerHTML).toBe(first)
  })
})

describe('BlocBar', () => {
  const results = [party('l', 'Lefts', 6, 'left'), party('l2', 'More Lefts', 3, 'left'), party('r', 'Rights', 10, 'right'), party('c', 'Centrists', 1, 'centre')]

  test('sums seats per bloc in a segment and in the legend', () => {
    const { container } = render(<BlocBar results={results} blocs={blocs} lang="en" seats={20} />)
    const segments = [...container.querySelectorAll<HTMLElement>('.bloc-segment')]
    expect(segments.map((s) => s.title)).toEqual(['Left: 9', 'Right: 10', 'Centre: 1'])
    expect(segments.map((s) => s.style.flexGrow)).toEqual(['9', '10', '1'])
    expect(segments.map((s) => s.style.background)).toEqual(['rgb(221, 51, 51)', 'rgb(51, 51, 221)', 'rgb(51, 221, 51)'])
    expect([...container.querySelectorAll('.legend li')].map((li) => li.textContent)).toEqual(['Left 9', 'Right 10', 'Centre 1'])
  })

  test('prints a bloc seat count in its segment only when it is at least 5% of the seats', () => {
    const { container } = render(<BlocBar results={results} blocs={blocs} lang="en" seats={21} />)
    const labels = [...container.querySelectorAll('.bloc-segment')].map((s) => s.textContent)
    expect(labels).toEqual(['9', '10', '']) // 1 of 21 is below 5%
  })

  test('a segment with exactly 5% of the seats shows its count', () => {
    const { container } = render(<BlocBar results={[party('c', 'Centrists', 1, 'centre')]} blocs={blocs} lang="en" seats={20} />)
    expect([...container.querySelectorAll('.bloc-segment')].map((s) => s.textContent)).toEqual(['', '', '1'])
  })

  test('marks the majority threshold at its share of the seats', () => {
    const { container } = render(<BlocBar results={results} blocs={blocs} lang="en" seats={20} />)
    const line = container.querySelector<HTMLElement>('.majority-line')!
    expect(line.textContent).toBe('11')
    expect(line.style.left).toBe('55%')
    const odd = render(<BlocBar results={results} blocs={blocs} lang="en" seats={151} />)
    expect(odd.container.querySelector('.majority-line')!.textContent).toBe('76')
  })

  test('names blocs in the current language and is always left to right', () => {
    const { container } = render(<BlocBar results={results} blocs={blocs} lang="he" seats={20} />)
    expect(container.querySelector('.bloc-bar')!.getAttribute('dir')).toBe('ltr')
    expect([...container.querySelectorAll('.legend li')].map((li) => li.textContent)).toEqual(['שמאל 9', 'ימין 10', 'Centre 1'])
  })

  test('copes with a bloc without a name', () => {
    const { container } = render(<BlocBar results={[party('x', 'X', 4, 'k')]} blocs={[{ key: 'k', hue: 100 }]} lang="en" seats={4} />)
    expect(container.querySelector('.bloc-segment')!.getAttribute('title')).toBe(': 4')
    expect((container.querySelector('.bloc-segment') as HTMLElement).style.background).not.toBe('')
  })
})

describe('BarRace', () => {
  const pa = party('a', 'Alphas', 10, 'left')
  const pb = party('b', 'Betas', 6, 'right')
  const pc = party('c', 'Gammas', 3, 'centre')
  const pd = party('d', 'Deltas', 8, 'right')

  const items = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.race > li')]
  const name = (li: HTMLElement) => li.querySelector('.race-name')!.textContent
  /** Party names from the top of the chart down, by their vertical position. */
  const ranking = (c: HTMLElement) =>
    items(c)
      .map((li) => ({ n: name(li), y: Number(/translateY\((\d+)px\)/.exec(li.style.transform)![1]) }))
      .sort((x, y) => x.y - y.y)
      .map((x) => x.n)
  const bar = (c: HTMLElement, n: string) => items(c).find((li) => name(li) === n)!
  const width = (c: HTMLElement, n: string) => bar(c, n).querySelector<HTMLElement>('.race-bar')!.style.width
  const seatsOf = (c: HTMLElement, n: string) => bar(c, n).querySelector('.race-seats')!.textContent
  const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

  test('ranks parties by seats, scales bars to the biggest and prints seats', () => {
    const { container } = render(<BarRace results={[pb, pc, pa]} blocs={blocs} lang="en" />)
    expect(ranking(container)).toEqual(['Alphas', 'Betas', 'Gammas'])
    expect(items(container).map(name)).toEqual(['Alphas', 'Betas', 'Gammas']) // DOM order is stable (by id), not by rank
    expect(width(container, 'Alphas')).toBe('100%')
    expect(width(container, 'Betas')).toBe('60%')
    expect(width(container, 'Gammas')).toBe('30%')
    expect(seatsOf(container, 'Betas')).toBe('6')
    expect(bar(container, 'Betas').style.transform).toBe('translateY(30px)')
    expect(container.querySelector('.race')!.getAttribute('style')).toContain('height: 90px')
  })

  test('colours each bar by party and describes it with its bloc in the title', () => {
    const { container } = render(<BarRace results={[pa, pb]} blocs={blocs} lang="en" />)
    expect(bar(container, 'Alphas').querySelector<HTMLElement>('.race-bar')!.style.background).toBe('rgb(221, 51, 51)')
    expect(bar(container, 'Alphas').querySelector('.race-name')!.getAttribute('title')).toBe('Alphas · Left')
  })

  test('names parties and blocs in the current language', () => {
    const { container } = render(<BarRace results={[party('l', 'Lefts', 2, 'left', 'שמאליים')]} blocs={blocs} lang="he" />)
    expect(container.querySelector('.race-name')!.getAttribute('title')).toBe('שמאליים · שמאל')
  })

  test('shows an empty bloc name for a party whose bloc is unknown', () => {
    const { container } = render(<BarRace results={[party('z', 'Zs', 2, 'nowhere')]} blocs={blocs} lang="en" />)
    expect(container.querySelector('.race-name')!.getAttribute('title')).toBe('Zs · ')
  })

  test('phaseMs sets the --phase style, 600ms by default', () => {
    const phase = (c: HTMLElement) => (c.querySelector('.race') as HTMLElement).style.getPropertyValue('--phase')
    const def = render(<BarRace results={[pa]} blocs={blocs} lang="en" />)
    expect(phase(def.container)).toBe('600ms')
    const custom = render(<BarRace results={[pa]} blocs={blocs} lang="en" phaseMs={250} />)
    expect(phase(custom.container)).toBe('250ms')
  })

  test('on a change, bars first resize in their old order, then slide to the new ranking after phaseMs', () => {
    vi.useFakeTimers()
    const before = [pa, pb, pc] // Alphas 10, Betas 6, Gammas 3
    const after = [{ ...pa, seats: 4 }, { ...pb, seats: 12 }, { ...pc, seats: 8 }] // Betas, Gammas, Alphas
    const { container, rerender } = render(<BarRace results={before} blocs={blocs} lang="en" phaseMs={500} />)
    rerender(<BarRace results={after} blocs={blocs} lang="en" phaseMs={500} />)

    // Phase one: new sizes, previous order.
    expect(ranking(container)).toEqual(['Alphas', 'Betas', 'Gammas'])
    expect(width(container, 'Betas')).toBe('100%')
    expect(parseFloat(width(container, 'Alphas'))).toBeCloseTo(33.3333, 3)
    expect(seatsOf(container, 'Gammas')).toBe('8')
    advance(499)
    expect(ranking(container)).toEqual(['Alphas', 'Betas', 'Gammas'])
    advance(1)
    // Phase two: sorted.
    expect(ranking(container)).toEqual(['Betas', 'Gammas', 'Alphas'])
    expect(bar(container, 'Betas').style.transform).toBe('translateY(0px)')
  })

  test('parties that left shrink to nothing in place and are removed after the first phase', () => {
    vi.useFakeTimers()
    const { container, rerender } = render(<BarRace results={[pa, pb, pc]} blocs={blocs} lang="en" phaseMs={400} />)
    rerender(<BarRace results={[pb, pc]} blocs={blocs} lang="en" phaseMs={400} />)
    const alphas = bar(container, 'Alphas')
    expect(alphas.className).toBe('leaving')
    expect(width(container, 'Alphas')).toBe('0px')
    expect(seatsOf(container, 'Alphas')).toBe('0')
    // They keep their slot while the others resize, and the chart keeps its height.
    expect(ranking(container)).toEqual(['Alphas', 'Betas', 'Gammas'])
    expect(container.querySelector('.race')!.getAttribute('style')).toContain('height: 90px')
    expect(bar(container, 'Betas').className).toBe('')
    expect(width(container, 'Betas')).toBe('100%')
    advance(400)
    expect(items(container).map(name)).toEqual(['Betas', 'Gammas'])
    expect(ranking(container)).toEqual(['Betas', 'Gammas'])
    expect(container.querySelector('.race')!.getAttribute('style')).toContain('height: 60px')
  })

  test('new parties grow in at the bottom, then take their rank', () => {
    vi.useFakeTimers()
    const { container, rerender } = render(<BarRace results={[pa, pb]} blocs={blocs} lang="en" phaseMs={300} />)
    rerender(<BarRace results={[pa, pb, pd]} blocs={blocs} lang="en" phaseMs={300} />)
    expect(ranking(container)).toEqual(['Alphas', 'Betas', 'Deltas'])
    expect(width(container, 'Deltas')).toBe('80%')
    expect(container.querySelector('.race')!.getAttribute('style')).toContain('height: 90px')
    advance(300)
    expect(ranking(container)).toEqual(['Alphas', 'Deltas', 'Betas'])
  })

  test('a party leaving while another enters in one change', () => {
    vi.useFakeTimers()
    const { container, rerender } = render(<BarRace results={[pa, pb]} blocs={blocs} lang="en" phaseMs={300} />)
    rerender(<BarRace results={[pb, pd]} blocs={blocs} lang="en" phaseMs={300} />)
    expect(ranking(container)).toEqual(['Alphas', 'Betas', 'Deltas'])
    expect(bar(container, 'Alphas').className).toBe('leaving')
    advance(300)
    expect(ranking(container)).toEqual(['Deltas', 'Betas'])
  })

  test('a newer change restarts the first phase', () => {
    vi.useFakeTimers()
    const { container, rerender } = render(<BarRace results={[pa, pb]} blocs={blocs} lang="en" phaseMs={300} />)
    rerender(<BarRace results={[{ ...pa, seats: 1 }, pb]} blocs={blocs} lang="en" phaseMs={300} />)
    advance(200)
    rerender(<BarRace results={[{ ...pa, seats: 2 }, pb]} blocs={blocs} lang="en" phaseMs={300} />)
    advance(200) // 400ms after the first change, but only 200 after the second
    expect(ranking(container)).toEqual(['Alphas', 'Betas']) // still the old order, not yet sorted
    advance(100)
    expect(ranking(container)).toEqual(['Betas', 'Alphas'])
    expect(seatsOf(container, 'Alphas')).toBe('2')
  })

  test('rerendering with the very same results starts no animation', () => {
    vi.useFakeTimers()
    const results = [pa, pb]
    const { container, rerender } = render(<BarRace results={results} blocs={blocs} lang="en" phaseMs={300} />)
    rerender(<BarRace results={results} blocs={blocs} lang="de" phaseMs={300} />)
    expect(vi.getTimerCount()).toBe(0)
    expect(container.querySelector('.leaving')).toBeNull()
  })

  test('cancels the pending slide when it is removed', () => {
    vi.useFakeTimers()
    const { rerender, unmount } = render(<BarRace results={[pa, pb]} blocs={blocs} lang="en" phaseMs={300} />)
    rerender(<BarRace results={[pb]} blocs={blocs} lang="en" phaseMs={300} />)
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
