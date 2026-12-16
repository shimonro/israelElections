// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import CountryView from '../../src/CountryView'
import type { Country } from '../../src/data'
import { makeCountry, withoutGovernments } from './fixtures-country'
import deData from '../../src/countries/de/data.json'

const setMedia = (fn: (query: string) => boolean) => ((globalThis as unknown as { __matchMedia: typeof fn }).__matchMedia = fn)
const reducedMotion = () => setMedia((q) => q.includes('reduced-motion'))
const browserLanguage = (language: string) => vi.spyOn(navigator, 'language', 'get').mockReturnValue(language)

let container: HTMLElement
const show = (country: Country = makeCountry()) => {
  ;({ container } = render(<CountryView country={country} />))
}
const year = () => container.querySelector('.year')!.textContent
const slider = () => screen.getByRole('slider') as HTMLInputElement
const playButton = () => screen.getByRole('button', { name: /Pause|Play|▶|❚❚|הפעל|עצור/ })
const ticks = () => [...container.querySelectorAll<HTMLButtonElement>('.ticks button')]
const key = (k: string, target: Element | Window = window) => fireEvent.keyDown(target, { key: k })
const tap = (target: Element, pointerType = 'touch') => fireEvent.pointerUp(target, { pointerType })
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const termValue = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling!.textContent

afterEach(() => {
  setMedia(() => false)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('dir')
  document.documentElement.removeAttribute('lang')
})

describe('page content', () => {
  test('shows the country, chamber, span of years and the first term', () => {
    reducedMotion()
    show()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Xland')
    expect(screen.getByText('Parliament elections · Every government, 2000–2012')).toBeTruthy()
    expect(year()).toBe('2000')
    expect(termValue('Term')).toBe('1')
    expect(screen.getByRole('heading', { level: 2, name: 'Seats by bloc' })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: 'Seats by party' })).toBeTruthy()
  })

  test('sets the document title and language', () => {
    reducedMotion()
    show()
    expect(document.title).toBe('Xland · Parliament elections, 2000–2012')
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
  })

  test('draws the parliament for the current term', () => {
    reducedMotion()
    show()
    expect(screen.getByRole('img', { name: 'Reds 12, Blues 8' })).toBeTruthy()
    key('End')
    expect(screen.getByRole('img', { name: 'Greens 20' })).toBeTruthy()
  })

  test('shows the emblem and flag only when the country has them', () => {
    reducedMotion()
    const bare = render(<CountryView country={makeCountry()} />)
    expect(bare.container.querySelector('.brand img')).toBeNull()
    bare.unmount()

    const country = makeCountry()
    country.meta = { ...country.meta, emblem: '/countries/xx/emblem.svg', flag: '/countries/xx/flag.svg' }
    const full = render(<CountryView country={country} />)
    const emblem = full.container.querySelector('.brand > img')!
    expect(emblem.getAttribute('src')).toBe('/countries/xx/emblem.svg')
    const flag = full.container.querySelector('h1 img.flag')!
    expect(flag.getAttribute('src')).toBe('/countries/xx/flag.svg')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Xland')
  })

  test('has a disabled sound button, since no music track exists in a default context', () => {
    reducedMotion()
    show()
    if (__HAS_MUSIC__) return
    const sound = screen.getByRole('button', { name: 'No music track added yet' }) as HTMLButtonElement
    expect(sound.disabled).toBe(true)
  })

  test('links back to all countries without a page load', () => {
    reducedMotion()
    show()
    const link = screen.getByRole('link', { name: /All countries/ })
    expect(link.getAttribute('href')).toBe('/')
    fireEvent.click(link)
    expect(location.pathname).toBe('/')
  })

  test('renders a real country from its data file', () => {
    reducedMotion()
    const de = deData as unknown as Country
    show(de)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBeTruthy()
    expect(slider().max).toBe(String(de.terms.length - 1))
    expect(Number(year())).toBe(de.terms[0].year)
    key('End')
    expect(Number(year())).toBe(de.terms[de.terms.length - 1].year)
    expect(ticks().length).toBeGreaterThan(1)
  })
})

describe('the term panel', () => {
  test('shows government as a number, a string, a text in the current language, and "None formed"', () => {
    reducedMotion()
    show()
    expect(termValue('Government')).toBe('1')
    key('ArrowRight')
    expect(termValue('Government')).toBe('Cabinet Two')
    key('ArrowRight')
    expect(termValue('Government')).toBe('Coalition')
    key('ArrowRight')
    expect(year()).toBe('2006')
    expect(termValue('Government')).toBe('None formed')
  })

  test('shows a government given as text in the other language', () => {
    reducedMotion()
    show()
    key('End')
    fireEvent.click(screen.getByRole('button', { name: 'עברית' }))
    key('Home')
    key('ArrowLeft') // RTL: ArrowLeft goes forward
    key('ArrowLeft')
    expect(screen.getByText('קואליציה', { selector: 'dd' })).toBeTruthy()
  })

  test('leaves out the government row when the country does not name governments', () => {
    reducedMotion()
    show(withoutGovernments(makeCountry()))
    expect(screen.queryByText('Government')).toBeNull()
    expect(screen.queryByText('None formed')).toBeNull()
    expect(termValue('Term')).toBe('1')
  })

  test('shows the leader photo with the name as alt text when there is one', () => {
    reducedMotion()
    show()
    const photo = screen.getByRole('img', { name: 'Anna Maria Baker' })
    expect(photo.getAttribute('src')).toBe('/countries/xx/anna.jpg')
    expect(container.querySelector('.initials')).toBeNull()
    expect(within(container.querySelector('figure')!).getByText('Prime Minister')).toBeTruthy()
    expect(within(container.querySelector('figure')!).getByText('Anna Maria Baker', { selector: 'strong' })).toBeTruthy()
  })

  test('shows initials of the first and last capitalised name words when there is no photo', () => {
    reducedMotion()
    show()
    key('ArrowRight')
    const figure = container.querySelector('figure')!
    expect(figure.querySelector('img')).toBeNull()
    const initials = figure.querySelector('.initials')!
    expect(initials.textContent).toBe('LB') // "van" is not capitalised
    expect(initials.getAttribute('aria-hidden')).toBe('true')
    expect(within(figure).getByText('Ludwig van Beethoven')).toBeTruthy()
    key('ArrowRight')
    expect(container.querySelector('.initials')!.textContent).toBe('C') // a single word gives one letter
  })

  test('uses the country leader title instead of "Prime Minister", in the current language', () => {
    reducedMotion()
    show(makeCountry({ leaderTitle: { en: 'Chancellor', he: 'קנצלר' } }))
    expect(screen.getByText('Chancellor', { selector: 'small' })).toBeTruthy()
    expect(screen.queryByText('Prime Minister')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'עברית' }))
    expect(screen.getByText('קנצלר', { selector: 'small' })).toBeTruthy()
  })

  test('shows the note of a term only when it has one', () => {
    reducedMotion()
    show()
    expect(container.querySelector('.note')).toBeNull()
    key('ArrowRight')
    key('ArrowRight')
    expect(container.querySelector('.note')!.textContent).toBe('Snap election')
    key('ArrowRight')
    expect(container.querySelector('.note')).toBeNull()
  })

  test('the term panel is a polite live region', () => {
    reducedMotion()
    show()
    expect(container.querySelector('.term')!.getAttribute('aria-live')).toBe('polite')
  })
})

describe('footer', () => {
  test('lists every source as an external link and the photo credits', () => {
    reducedMotion()
    show()
    const footer = container.querySelector('footer')!
    const links = within(footer).getAllByRole('link')
    expect(links.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')])).toEqual([
      ['Wikipedia', 'https://example.org/wiki', '_blank', 'noopener noreferrer'],
      ['Official', 'https://example.org/official', '_blank', 'noopener noreferrer'],
    ])
    expect(footer.textContent).toContain('Sources: Wikipedia · Official')
    expect(within(footer).getByText('Photos', { selector: 'summary' })).toBeTruthy()
    expect(within(footer).getByText('Photo of Anna by Someone (CC BY)')).toBeTruthy()
  })

  test('has no credits section when there are no credits', () => {
    reducedMotion()
    show(makeCountry({ credits: [], sources: [{ label: 'Only', url: 'https://example.org/only' }] }))
    const footer = container.querySelector('footer')!
    expect(footer.querySelector('details')).toBeNull()
    expect(footer.textContent).toBe('Sources: Only')
  })
})

describe('timeline', () => {
  test('the slider spans every term and moves the view', () => {
    reducedMotion()
    show()
    expect(slider().min).toBe('0')
    expect(slider().max).toBe('6')
    expect(slider().value).toBe('0')
    expect(slider().getAttribute('aria-valuetext')).toBe('2000, Term 1')
    fireEvent.change(slider(), { target: { value: '3' } })
    expect(year()).toBe('2006')
    expect(slider().value).toBe('3')
    expect(slider().getAttribute('aria-valuetext')).toBe('2006, Term 3')
    expect(screen.getByRole('region', { name: 'Timeline' })).toBeTruthy()
  })

  test('shows a year button for the first term of a parliament, spaced out for the 800px width', () => {
    reducedMotion()
    show()
    expect(ticks().map((b) => b.textContent)).toEqual(['2000', '2006', '2012'])
    expect(ticks().map((b) => b.className)).toEqual(['on', '', ''])
    expect(ticks().every((b) => b.tabIndex === -1)).toBe(true)
  })

  test('clicking a year button jumps there and marks it', () => {
    reducedMotion()
    show()
    fireEvent.click(ticks()[1])
    expect(year()).toBe('2006')
    expect(slider().value).toBe('3')
    expect(ticks().map((b) => b.className)).toEqual(['', 'on', ''])
    fireEvent.click(ticks()[2])
    expect(year()).toBe('2012')
  })

  test('shows fewer year buttons on a narrower timeline', () => {
    reducedMotion()
    class Narrow {
      constructor(private cb: ResizeObserverCallback) {}
      observe(target: Element) {
        this.cb([{ target, contentRect: { width: 50, height: 10 } } as ResizeObserverEntry], this as unknown as ResizeObserver)
      }
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', Narrow)
    show()
    expect(ticks().map((b) => b.textContent)).toEqual(['2000', '2012'])
  })

  test('marks one position per parliament, those up to the current term as past', () => {
    reducedMotion()
    show()
    const markers = () => [...container.querySelectorAll('.markers span')].map((m) => m.className)
    expect(markers()).toEqual(['past', '', '', '', '', ''])
    fireEvent.change(slider(), { target: { value: '3' } })
    expect(markers()).toEqual(['past', 'past', 'past', '', '', ''])
    fireEvent.change(slider(), { target: { value: '6' } })
    expect(markers()).toEqual(Array(6).fill('past'))
  })

  test('disconnects its resize observer when the page goes away', () => {
    reducedMotion()
    const disconnect = vi.fn()
    class Watching {
      observe() {}
      unobserve() {}
      disconnect = disconnect
    }
    vi.stubGlobal('ResizeObserver', Watching)
    const view = render(<CountryView country={makeCountry()} />)
    expect(disconnect).not.toHaveBeenCalled()
    view.unmount()
    expect(disconnect).toHaveBeenCalled()
  })
})

describe('playback', () => {
  test('starts playing and advances a term every 2.4 seconds', () => {
    vi.useFakeTimers()
    show()
    expect(playButton().textContent).toBe('❚❚ Pause')
    expect(playButton().getAttribute('aria-pressed')).toBe('true')
    expect(year()).toBe('2000')
    advance(2399)
    expect(year()).toBe('2000')
    advance(1)
    expect(year()).toBe('2002')
    advance(2400)
    expect(year()).toBe('2002')
    expect(slider().value).toBe('2')
  })

  test('does not start playing when the visitor prefers reduced motion', () => {
    vi.useFakeTimers()
    reducedMotion()
    show()
    expect(playButton().textContent).toBe('▶ Play')
    expect(playButton().getAttribute('aria-pressed')).toBe('false')
    advance(20000)
    expect(year()).toBe('2000')
  })

  test('the play/pause button toggles playback', () => {
    vi.useFakeTimers()
    show()
    fireEvent.click(playButton())
    expect(playButton().textContent).toBe('▶ Play')
    advance(10000)
    expect(year()).toBe('2000')
    fireEvent.click(playButton())
    expect(playButton().textContent).toBe('❚❚ Pause')
    advance(2400)
    expect(year()).toBe('2002')
  })

  test('the speed select changes the step interval', () => {
    vi.useFakeTimers()
    show()
    const select = screen.getByRole('combobox', { name: 'Speed' }) as HTMLSelectElement
    expect([...select.options].map((o) => o.textContent)).toEqual(['0.5×', '1×', '2×', '4×'])
    expect(select.value).toBe('1')

    fireEvent.change(select, { target: { value: '4' } })
    advance(599)
    expect(year()).toBe('2000')
    advance(1)
    expect(year()).toBe('2002')

    fireEvent.change(select, { target: { value: '0.5' } })
    advance(4799)
    expect(year()).toBe('2002')
    advance(1)
    expect(slider().value).toBe('2')

    fireEvent.change(select, { target: { value: '2' } })
    advance(1200)
    expect(slider().value).toBe('3')
  })

  test('lingers three steps on the latest term, then starts over', () => {
    vi.useFakeTimers()
    show()
    key('End')
    expect(year()).toBe('2012')
    advance(7199)
    expect(year()).toBe('2012')
    advance(1)
    expect(year()).toBe('2000')
    advance(2400)
    expect(year()).toBe('2002')
  })

  test('the linger shortens with the speed', () => {
    vi.useFakeTimers()
    show()
    fireEvent.change(screen.getByRole('combobox', { name: 'Speed' }), { target: { value: '2' } })
    key('End')
    advance(3599)
    expect(year()).toBe('2012')
    advance(1)
    expect(year()).toBe('2000')
  })

  test('wraps from the first term backwards to the latest', () => {
    reducedMotion()
    show()
    key('ArrowLeft')
    expect(year()).toBe('2012')
    key('ArrowRight')
    expect(year()).toBe('2000')
  })

  test('the bar race animates between terms while playing: new order first held, then settled', () => {
    vi.useFakeTimers()
    show()
    const order = () => [...container.querySelectorAll('.race-name')].map((n) => n.textContent)
    const ranks = () => Object.fromEntries([...container.querySelectorAll('.race > li')].map((li) => [li.querySelector('.race-name')!.textContent, (li as HTMLElement).style.transform]))
    // 2000: Reds 12 lead Blues 8.
    expect(ranks()).toEqual({ Blues: 'translateY(30px)', Reds: 'translateY(0px)' })
    key('End') // Greens replace everyone; 2012
    // Previous order is kept while bars resize, and the leavers are still shown shrinking.
    expect(order().sort()).toEqual(['Blues', 'Greens', 'Reds'])
    expect(container.querySelectorAll('.race > li.leaving').length).toBe(2)
    advance(700)
    expect(order()).toEqual(['Greens'])
    expect(container.querySelector('.race > li.leaving')).toBeNull()
  })

  test('the bar race phase is 30% of the step, at most 700ms', () => {
    vi.useFakeTimers()
    show()
    const phase = () => (container.querySelector('.race') as HTMLElement).style.getPropertyValue('--phase')
    expect(phase()).toBe('700ms')
    const select = screen.getByRole('combobox', { name: 'Speed' })
    fireEvent.change(select, { target: { value: '2' } })
    expect(phase()).toBe('360ms')
    fireEvent.change(select, { target: { value: '4' } })
    expect(phase()).toBe('180ms')
    fireEvent.change(select, { target: { value: '0.5' } })
    expect(phase()).toBe('700ms')
  })
})

describe('keyboard shortcuts', () => {
  test('space toggles playback', () => {
    vi.useFakeTimers()
    show()
    expect(key(' ')).toBe(false) // default prevented, so the page does not scroll
    expect(playButton().textContent).toBe('▶ Play')
    advance(10000)
    expect(year()).toBe('2000')
    key(' ')
    expect(playButton().textContent).toBe('❚❚ Pause')
  })

  test('keys pressed in the speed select are left to the select', () => {
    reducedMotion()
    show()
    const select = screen.getByRole('combobox', { name: 'Speed' })
    expect(key('ArrowRight', select)).toBe(true)
    expect(key(' ', select)).toBe(true)
    expect(slider().value).toBe('0')
    expect(playButton().textContent).toBe('▶ Play')
  })

  test('arrow keys step; Home and End jump', () => {
    reducedMotion()
    show()
    expect(key('ArrowRight')).toBe(false)
    expect(year()).toBe('2002')
    expect(slider().value).toBe('1')
    key('ArrowRight')
    expect(slider().value).toBe('2')
    expect(key('ArrowLeft')).toBe(false)
    expect(slider().value).toBe('1')
    key('End')
    expect(slider().value).toBe('6')
    key('Home')
    expect(slider().value).toBe('0')
  })

  test('arrows are reversed for a right-to-left language', () => {
    reducedMotion()
    browserLanguage('he-IL')
    show()
    expect(document.documentElement.dir).toBe('rtl')
    key('ArrowLeft')
    expect(slider().value).toBe('1')
    key('ArrowLeft')
    expect(slider().value).toBe('2')
    key('ArrowRight')
    expect(slider().value).toBe('1')
  })

  test('other keys are left alone', () => {
    reducedMotion()
    show()
    expect(key('a')).toBe(true)
    expect(key('Enter')).toBe(true)
    expect(key('ArrowUp')).toBe(true)
    expect(year()).toBe('2000')
    expect(playButton().textContent).toBe('▶ Play')
  })

  test('is ignored while the focus is in the range input', () => {
    reducedMotion()
    show()
    expect(key(' ', slider())).toBe(true)
    expect(key('ArrowRight', slider())).toBe(true)
    expect(key('End', slider())).toBe(true)
    expect(year()).toBe('2000')
    expect(playButton().textContent).toBe('▶ Play')
  })

  test('is ignored while a button has the focus, so space and enter press the button', () => {
    reducedMotion()
    show()
    expect(key(' ', playButton())).toBe(true)
    expect(key('ArrowRight', screen.getByRole('button', { name: 'עברית' }))).toBe(true)
    expect(key('End', ticks()[0])).toBe(true)
    expect(year()).toBe('2000')
    expect(playButton().textContent).toBe('▶ Play')
  })

  test('stops listening once the page is gone', () => {
    reducedMotion()
    const view = render(<CountryView country={makeCountry()} />)
    view.unmount()
    expect(key('ArrowRight')).toBe(true)
  })
})

describe('URL hash', () => {
  test('starts on the term named in the hash', () => {
    reducedMotion()
    history.replaceState(null, '', '#2006')
    show()
    expect(year()).toBe('2006')
    expect(slider().value).toBe('3')
  })

  test('tells apart several terms in one year', () => {
    reducedMotion()
    history.replaceState(null, '', '#2002-2')
    show()
    expect(slider().value).toBe('2')
    expect(termValue('Government')).toBe('Coalition')
  })

  test('starts at the first term for an unknown hash or none', () => {
    reducedMotion()
    history.replaceState(null, '', '#1850')
    show()
    expect(slider().value).toBe('0')
    expect(location.hash).toBe('#2000')
  })

  test('writes the current term to the hash without adding history entries', () => {
    reducedMotion()
    show()
    const entries = history.length
    expect(location.hash).toBe('#2000')
    key('ArrowRight')
    expect(location.hash).toBe('#2002')
    key('ArrowRight')
    expect(location.hash).toBe('#2002-2')
    fireEvent.change(slider(), { target: { value: '3' } })
    expect(location.hash).toBe('#2006')
    expect(history.length).toBe(entries)
  })

  test('follows hash changes made after load', () => {
    reducedMotion()
    show()
    history.replaceState(null, '', '#2010')
    act(() => void window.dispatchEvent(new HashChangeEvent('hashchange')))
    expect(year()).toBe('2010')
    history.replaceState(null, '', '#nonsense')
    act(() => void window.dispatchEvent(new HashChangeEvent('hashchange')))
    expect(year()).toBe('2000')
  })

  test('stops following hash changes once the page is gone', () => {
    reducedMotion()
    const view = render(<CountryView country={makeCountry()} />)
    view.unmount()
    history.replaceState(null, '', '#2010')
    expect(() => window.dispatchEvent(new HashChangeEvent('hashchange'))).not.toThrow()
  })
})

describe('language', () => {
  test('picks the browser language when the country has it, else English', () => {
    reducedMotion()
    browserLanguage('he-IL')
    show()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('איקסלנד')
  })

  test('falls back to English for a language the country lacks', () => {
    reducedMotion()
    browserLanguage('fr-FR')
    show()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Xland')
    expect(document.documentElement.lang).toBe('en')
  })

  test('the toggle offers the other language and switches page text, title, lang and direction', () => {
    reducedMotion()
    show()
    const toggle = screen.getByRole('button', { name: 'עברית' })
    expect(toggle.getAttribute('lang')).toBe('he')
    fireEvent.click(toggle)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('איקסלנד')
    expect(document.documentElement.lang).toBe('he')
    expect(document.documentElement.dir).toBe('rtl')
    expect(document.title).toContain('איקסלנד')
    expect(document.title).toContain('2000–2012')
    expect(screen.getByRole('button', { name: /הפעל/ })).toBeTruthy()
    expect(screen.getByText('מושבים לפי גוש')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'אדומים 12, כחולים 8' })).toBeTruthy()
    expect(termValue('קדנציה')).toBe('1')

    const back = screen.getByRole('button', { name: 'English' })
    expect(back.getAttribute('lang')).toBe('en')
    fireEvent.click(back)
    expect(document.documentElement.dir).toBe('ltr')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Xland')
  })

  test('cycles through three languages', () => {
    reducedMotion()
    const country = makeCountry()
    country.meta = { ...country.meta, languages: ['en', 'he', 'hu'] }
    show(country)
    fireEvent.click(screen.getByRole('button', { name: 'עברית' }))
    fireEvent.click(screen.getByRole('button', { name: 'Magyar' }))
    expect(document.documentElement.lang).toBe('hu')
    expect(document.documentElement.dir).toBe('ltr')
    expect(screen.getByRole('button', { name: /Lejátszás/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(document.documentElement.lang).toBe('en')
  })

  test('a single-language country has no language toggle', () => {
    reducedMotion()
    const country = makeCountry()
    country.meta = { ...country.meta, languages: ['en'] }
    show(country)
    const controls = screen.getByRole('navigation', { name: 'Playback' })
    // all countries link, play/pause, speed select, sound button
    expect(within(controls).getAllByRole('button').length).toBe(2)
    expect(screen.queryByRole('button', { name: 'עברית' })).toBeNull()
  })

  test('a multi-language country shows the toggle in the controls', () => {
    reducedMotion()
    show()
    expect(within(screen.getByRole('navigation', { name: 'Playback' })).getAllByRole('button').length).toBe(3)
  })

  test('the sound button label follows the language', () => {
    reducedMotion()
    if (__HAS_MUSIC__) return
    show()
    fireEvent.click(screen.getByRole('button', { name: 'עברית' }))
    expect(screen.getByRole('button', { name: 'עדיין לא נוסף קובץ מוזיקה' })).toBeTruthy()
  })
})

describe('tap to pause on touch screens', () => {
  const touchScreen = () => setMedia((q) => q.includes('coarse'))

  test('shows the tap hint on a touch screen and the keyboard hint otherwise', () => {
    touchScreen()
    show()
    expect(screen.getByText('Tap anywhere to pause or resume')).toBeTruthy()
    expect(screen.queryByText(/Space: play\/pause/)).toBeNull()
  })

  test('shows the keyboard hint with a mouse', () => {
    show()
    expect(screen.getByText('Space: play/pause · ← →: step')).toBeTruthy()
    expect(screen.queryByText(/Tap anywhere/)).toBeNull()
  })

  test('a touch tap on the page pauses, then resumes, and flashes the new state', () => {
    vi.useFakeTimers()
    touchScreen()
    show()
    expect(container.querySelector('.tap-flash')).toBeNull()
    tap(container.querySelector('.year')!)
    expect(playButton().textContent).toBe('▶ Play')
    expect(container.querySelector('.tap-flash')!.textContent).toBe('❚❚')
    advance(5000)
    expect(year()).toBe('2000')

    tap(container.querySelector('h1')!)
    expect(playButton().textContent).toBe('❚❚ Pause')
    expect(container.querySelector('.tap-flash')!.textContent).toBe('▶')
  })

  test('the flash goes away after 800ms and a second tap restarts it', () => {
    vi.useFakeTimers()
    touchScreen()
    show()
    tap(container.querySelector('.year')!)
    const first = container.querySelector('.tap-flash')!
    advance(799)
    expect(container.querySelector('.tap-flash')).toBe(first)
    tap(container.querySelector('.year')!)
    const second = container.querySelector('.tap-flash')!
    expect(second).not.toBe(first) // remounted so the CSS animation restarts
    advance(799)
    expect(container.querySelector('.tap-flash')).toBe(second)
    advance(1)
    expect(container.querySelector('.tap-flash')).toBeNull()
    tap(container.querySelector('.year')!)
    expect(container.querySelector('.tap-flash')).not.toBeNull()
  })

  test('taps on controls are not taps on the page', () => {
    touchScreen()
    show()
    const controls: Element[] = [
      screen.getByRole('link', { name: /All countries/ }),
      screen.getByRole('combobox', { name: 'Speed' }),
      screen.getByText('Speed'), // the label
      slider(),
      screen.getByRole('button', { name: 'עברית' }),
      ticks()[0],
      container.querySelector('summary')!,
    ]
    for (const control of controls) tap(control)
    expect(container.querySelector('.tap-flash')).toBeNull()
    expect(playButton().textContent).toBe('❚❚ Pause')
  })

  test('taps on the play button itself only toggle once, through its click', () => {
    touchScreen()
    show()
    tap(playButton())
    expect(container.querySelector('.tap-flash')).toBeNull()
    expect(playButton().textContent).toBe('❚❚ Pause')
  })

  test('mouse and pen pointers do not toggle playback', () => {
    touchScreen()
    show()
    tap(container.querySelector('.year')!, 'mouse')
    tap(container.querySelector('.year')!, 'pen')
    expect(container.querySelector('.tap-flash')).toBeNull()
    expect(playButton().textContent).toBe('❚❚ Pause')
  })

  test('a touch tap works anywhere outside the controls, such as the charts', () => {
    touchScreen()
    show()
    tap(screen.getByRole('img', { name: 'Reds 12, Blues 8' }))
    expect(playButton().textContent).toBe('▶ Play')
  })
})
