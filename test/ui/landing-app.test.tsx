// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import type { Country } from '../../src/data'
import { fixtureCountries } from './fixtures'

// The page shows the date in the viewer's time zone; pin it so the expected text is the same everywhere.
beforeAll(() => {
  process.env.TZ = 'UTC'
})

const loads = vi.hoisted(() => ({ calls: [] as { code: string; resolve: (c: unknown) => void }[] }))

vi.mock('../../src/data', async (original) => ({
  ...(await original<typeof import('../../src/data')>()),
  countries: (await import('./fixtures')).fixtureCountries,
  loadCountry: vi.fn(
    (code: string) =>
      new Promise((resolve) => {
        loads.calls.push({ code, resolve })
      }),
  ),
}))
vi.mock('../../src/updated.json', () => ({ default: { date: '2024-03-05' } }))
vi.mock('../../src/Compare', () => ({ default: () => <h1>Compare page</h1> }))
vi.mock('../../src/CountryView', () => ({
  default: ({ country }: { country: Country }) => <h1 data-testid="country-view">{country.meta.code} view</h1>,
}))

const countryData = (code: string) => ({ meta: { code } }) as Country

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
  loads.calls.length = 0
  document.documentElement.removeAttribute('lang')
  document.documentElement.removeAttribute('dir')
  document.title = ''
})

const loadLanding = async () => (await import('../../src/Landing')).default
const withSound = async (ui: React.ReactElement) => {
  const { SoundProvider } = await import('../../src/sound')
  return render(<SoundProvider>{ui}</SoundProvider>)
}
const browserLanguage = (language: string) => vi.spyOn(navigator, 'language', 'get').mockReturnValue(language)

describe('Landing', () => {
  const picker = () => screen.getByRole('combobox', { name: 'Go to a country' }) as HTMLSelectElement
  const optionLabels = (select: HTMLElement) => within(select).getAllByRole('option').map((o) => o.textContent)

  test('shows the data date as written, whatever the time zone of the viewer', async () => {
    process.env.TZ = 'America/Los_Angeles'
    try {
      const { default: Landing } = await import('../../src/Landing')
      render(<Landing />)
      expect(screen.getByText('Data updated Mar 5, 2024')).toBeTruthy()
    } finally {
      process.env.TZ = 'UTC'
    }
  })

  test('introduces the site in the browser language, English by default', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Election Lapser')
    expect(screen.getByText('Watch parliaments reshape, election by election. Pick a country.')).toBeTruthy()
    expect(screen.getByText('Data updated Mar 5, 2024')).toBeTruthy()
    expect(document.title).toBe('Election Lapser')
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
  })

  test('shows a card per country, in the order of the country list, linking to it', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    const cards = screen.getAllByRole('heading', { level: 2 }).map((h) => h.closest('a')!)
    expect(cards.map((a) => a.getAttribute('href'))).toEqual(['/alpha', '/beta', '/gamma', '/israel'])
    expect(cards.map((a) => within(a).getByRole('heading').textContent)).toEqual(['Alpha', 'Beta', 'Gamma', 'Israel'])
    expect(cards[0].textContent).toContain('Senate · 1950–2020')
    expect(cards[1].textContent).toContain('Assembly · 1990–2022')
    expect(cards[0].textContent).toContain('Latest: 2020 →')
    expect(within(cards[0]).getByRole('img', { name: 'Reds 6, Blues 4' })).toBeTruthy()
  })

  test('shows a flag and an emblem only for countries that have them', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    const imgs = (slug: string) => [...document.querySelector(`a[href="/${slug}"]`)!.querySelectorAll('img')].map((i) => [i.className, i.getAttribute('src'), i.getAttribute('alt'), i.getAttribute('height')])
    expect(imgs('alpha')).toEqual([['flag', '/f/aa.png', '', '22'], ['', '/e/aa.png', '', '56']])
    expect(imgs('beta')).toEqual([])
    expect(imgs('gamma')).toEqual([['flag', '/f/cc.png', '', '22']])
  })

  test('clicking a card goes to the country without reloading', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    const click = vi.fn((e: Event) => e.preventDefault())
    document.addEventListener('click', click)
    await userEvent.click(screen.getByRole('heading', { name: 'Beta' }))
    document.removeEventListener('click', click)
    expect(location.pathname).toBe('/beta')
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  test('the dropdown lists the countries by name with chamber and years', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    expect(optionLabels(picker())).toEqual([
      'Go to a country',
      'Alpha (Senate · 1950–2020)',
      'Beta (Assembly · 1990–2022)',
      'Gamma (House · 1948–2018)',
      'Israel (Knesset · 1949–2022)',
    ])
    expect(picker().value).toBe('')
  })

  test('choosing a country in the dropdown navigates to it', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    await userEvent.selectOptions(picker(), 'gamma')
    expect(location.pathname).toBe('/gamma')
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    expect(picker().value).toBe('')
  })

  test('choosing the placeholder does not navigate', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    const heard = vi.fn()
    addEventListener('navigate', heard)
    const before = history.length
    fireEvent.change(picker(), { target: { value: '' } })
    removeEventListener('navigate', heard)
    expect(heard).not.toHaveBeenCalled()
    expect(history.length).toBe(before)
    expect(scrollTo).not.toHaveBeenCalled()
  })

  test('has a Global analysis link with a globe', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    const link = within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('link', { name: /Global analysis/ })
    expect(link.getAttribute('href')).toBe('/compare')
    expect(link.querySelector('svg.globe')).not.toBeNull()
    await userEvent.click(link)
    expect(location.pathname).toBe('/compare')
  })

  test('lists English first, then each other language of the countries once, named in itself', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    const languages = screen.getByRole('combobox', { name: 'Language' }) as HTMLSelectElement
    expect(within(languages).getAllByRole('option').map((o) => [(o as HTMLOptionElement).value, o.textContent])).toEqual([
      ['en', 'English'],
      ['he', 'עברית'],
      ['hu', 'Magyar'],
      ['fr', 'Français'],
    ])
    expect(languages.value).toBe('en')
  })

  test('switching to Hebrew translates the page, sorts the dropdown by Hebrew names and goes right to left', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'he')
    expect(document.documentElement.lang).toBe('he')
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByText('צפו בפרלמנטים משתנים, בחירות אחר בחירות. בחרו מדינה.')).toBeTruthy()
    expect(screen.getByText('הנתונים עודכנו ב-5 במרץ 2024')).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'מעבר למדינה' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /ניתוח גלובלי/ }).getAttribute('href')).toBe('/compare')
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe('הפעל מוזיקה')
    // Alpha is "ב" and Gamma is "א" in Hebrew, so Gamma now comes first; names without Hebrew keep their English text.
    expect(optionLabels(screen.getByRole('combobox', { name: 'מעבר למדינה' }))).toEqual([
      'מעבר למדינה',
      'א (הבית · 1948–2018)',
      'ב (הסנאט · 1950–2020)',
      'Beta (Assembly · 1990–2022)',
      'Israel (Knesset · 1949–2022)',
    ])
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['ב', 'Beta', 'א', 'Israel'])
    expect(screen.getAllByText(/אחרונות: 2020/, { selector: '.country-cta' })).toHaveLength(4)
  })

  test('switching back to English restores left to right', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    const languages = screen.getByRole('combobox', { name: 'Language' })
    await userEvent.selectOptions(languages, 'he')
    await userEvent.selectOptions(languages, 'hu')
    expect(document.documentElement.dir).toBe('ltr')
    expect(document.documentElement.lang).toBe('hu')
    expect(screen.getByText(/^Adatok frissítve: /)).toBeTruthy()
    await userEvent.selectOptions(languages, 'fr')
    expect(document.documentElement.lang).toBe('fr')
    expect(screen.getByText('Data updated 5 mars 2024')).toBeTruthy()
  })

  test('starts in the browser language when the site has it', async () => {
    browserLanguage('he-IL')
    const Landing = await loadLanding()
    await withSound(<Landing />)
    expect((screen.getByRole('combobox', { name: 'Language' }) as HTMLSelectElement).value).toBe('he')
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByText('הנתונים עודכנו ב-5 במרץ 2024')).toBeTruthy()
  })

  test('starts in English when the browser language is not offered', async () => {
    browserLanguage('ja-JP')
    const Landing = await loadLanding()
    await withSound(<Landing />)
    expect((screen.getByRole('combobox', { name: 'Language' }) as HTMLSelectElement).value).toBe('en')
  })

  test('a language without translated text shows English text', async () => {
    browserLanguage('fr-FR')
    const Landing = await loadLanding()
    await withSound(<Landing />)
    expect((screen.getByRole('combobox', { name: 'Language' }) as HTMLSelectElement).value).toBe('fr')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Election Lapser')
    expect(screen.getByRole('combobox', { name: 'Go to a country' })).toBeTruthy()
  })

  test('the sound button is in the menu and off', async () => {
    const Landing = await loadLanding()
    await withSound(<Landing />)
    const button = within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('button')
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(button.getAttribute('aria-label')).toBe('Turn music on')
  })

  describe('footer', () => {
    const footer = () => document.querySelector('footer')!

    test('shows the version, the commit and a link to GitHub', async () => {
      vi.stubGlobal('__APP_VERSION__', '9.8.7')
      vi.stubGlobal('__APP_COMMIT__', 'abc1234')
      const Landing = await loadLanding()
      await withSound(<Landing />)
      expect(footer().textContent).toBe('v9.8.7 · abc1234 · GitHub')
      const links = [...footer().querySelectorAll('a')]
      expect(links.map((a) => a.getAttribute('href'))).toEqual([
        'https://github.com/shimonro/election-lapser/commit/abc1234',
        'https://github.com/shimonro/election-lapser',
      ])
      for (const a of links) {
        expect(a.getAttribute('target')).toBe('_blank')
        expect(a.getAttribute('rel')).toBe('noopener noreferrer')
      }
    })

    test('without a commit only the version and GitHub show', async () => {
      vi.stubGlobal('__APP_VERSION__', '9.8.7')
      vi.stubGlobal('__APP_COMMIT__', '')
      const Landing = await loadLanding()
      await withSound(<Landing />)
      expect(footer().textContent).toBe('v9.8.7 · GitHub')
      expect(footer().querySelectorAll('a')).toHaveLength(1)
      expect(footer().querySelector('a')!.getAttribute('href')).toBe('https://github.com/shimonro/election-lapser')
    })

    test('uses the version of package.json', async () => {
      const Landing = await loadLanding()
      await withSound(<Landing />)
      const { version } = (await import('../../package.json')).default
      expect(footer().textContent!.startsWith(`v${version}`)).toBe(true)
    })
  })
})

describe('App', () => {
  const loadApp = async (url = '/') => {
    history.replaceState(null, '', url)
    vi.resetModules()
    const App = (await import('../../src/App')).default
    const { navigate } = await import('../../src/nav')
    const data = await import('../../src/data')
    return { App, navigate, loadCountry: vi.mocked(data.loadCountry) }
  }
  const landing = () => screen.queryByRole('heading', { level: 1, name: 'Election Lapser' })
  const countryView = () => screen.queryByTestId('country-view')
  const finish = (code: string) => act(async () => loads.calls.filter((c) => c.code === code).forEach((c) => c.resolve(countryData(code))))

  test('shows the landing page at /', async () => {
    const { App } = await loadApp('/')
    render(<App />)
    expect(landing()).not.toBeNull()
    expect(countryView()).toBeNull()
    expect(loads.calls).toEqual([])
  })

  test('shows the landing page for an unknown path', async () => {
    const { App } = await loadApp('/atlantis')
    render(<App />)
    expect(landing()).not.toBeNull()
    expect(loads.calls).toEqual([])
  })

  test('shows the landing page for a path that only starts like a country', async () => {
    const { App } = await loadApp('/alpha/extra')
    render(<App />)
    expect(landing()).not.toBeNull()
  })

  test('shows the lazily loaded Global analysis page at /compare', async () => {
    const { App } = await loadApp('/compare')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Compare page' })).toBeTruthy()
    expect(landing()).toBeNull()
    expect(loads.calls).toEqual([])
  })

  test('ignores a trailing slash at /compare/', async () => {
    const { App } = await loadApp('/compare/')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Compare page' })).toBeTruthy()
  })

  test('loads a country by its slug and shows nothing until it arrives', async () => {
    const { App, loadCountry } = await loadApp('/alpha')
    render(<App />)
    expect(loadCountry).toHaveBeenCalledTimes(1)
    expect(loadCountry).toHaveBeenCalledWith('aa')
    expect(landing()).toBeNull()
    expect(countryView()).toBeNull()
    await finish('aa')
    expect(countryView()?.textContent).toBe('aa view')
    expect(landing()).toBeNull()
  })

  test('ignores a trailing slash at /alpha/', async () => {
    const { App, loadCountry } = await loadApp('/alpha/')
    render(<App />)
    expect(loadCountry).toHaveBeenCalledWith('aa')
    await finish('aa')
    expect(countryView()?.textContent).toBe('aa view')
  })

  test('the sound provider wraps every page', async () => {
    const { App } = await loadApp('/')
    render(<App />)
    expect(document.querySelectorAll('audio')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Turn music on' })).toBeTruthy()
  })

  test('opening a country from the landing page loads it', async () => {
    const { App, loadCountry } = await loadApp('/')
    render(<App />)
    await userEvent.click(screen.getByRole('heading', { name: 'Gamma' }))
    expect(location.pathname).toBe('/gamma')
    expect(landing()).toBeNull()
    expect(loadCountry).toHaveBeenCalledWith('cc')
    await finish('cc')
    expect(countryView()?.textContent).toBe('cc view')
  })

  test('switching country shows nothing until the new one has loaded', async () => {
    const { App, navigate } = await loadApp('/alpha')
    render(<App />)
    await finish('aa')
    expect(countryView()?.textContent).toBe('aa view')
    act(() => navigate('/beta'))
    expect(countryView()).toBeNull()
    expect(landing()).toBeNull()
    await finish('bb')
    expect(countryView()?.textContent).toBe('bb view')
  })

  test('a slow load of a country already left does not replace the one opened since', async () => {
    const { App, navigate } = await loadApp('/alpha')
    render(<App />)
    act(() => navigate('/beta'))
    await finish('bb')
    expect(countryView()?.textContent).toBe('bb view')
    await finish('aa')
    expect(countryView()?.textContent).toBe('bb view')
  })

  test('the back button returns to the landing page', async () => {
    const { App, navigate } = await loadApp('/')
    render(<App />)
    act(() => navigate('/alpha'))
    await finish('aa')
    expect(countryView()).not.toBeNull()
    act(() => history.back())
    await waitFor(() => expect(landing()).not.toBeNull())
    expect(countryView()).toBeNull()
  })

  test('the Global analysis link opens the lazy page', async () => {
    const { App } = await loadApp('/')
    render(<App />)
    await userEvent.click(screen.getByRole('link', { name: /Global analysis/ }))
    expect(await screen.findByRole('heading', { name: 'Compare page' })).toBeTruthy()
    expect(landing()).toBeNull()
  })

  describe('legacy "/#<term>" links', () => {
    test.each([
      ['/#2026', '/israel', '#2026'],
      ['/#2022-k25', '/israel', '#2022'],
      ['/#1969-2', '/israel', '#1969-2'],
    ])('%s moves to %s%s', async (from, path, hash) => {
      await loadApp(from)
      expect(location.pathname).toBe(path)
      expect(location.hash).toBe(hash)
    })

    test('replaces the history entry instead of adding one', async () => {
      const before = history.length
      await loadApp('/#2026')
      expect(history.length).toBe(before)
    })

    test('opens the Israel page', async () => {
      const { App, loadCountry } = await loadApp('/#2026')
      render(<App />)
      expect(loadCountry).toHaveBeenCalledWith('il')
      await finish('il')
      expect(countryView()?.textContent).toBe('il view')
    })

    test.each(['/', '/#abc', '/#202', '/#x2026', '/?a=1', '/alpha#2026', '/beta#2022-k25'])('%s is left alone', async (url) => {
      await loadApp(url)
      expect(location.pathname + location.search + location.hash).toBe(url)
    })
  })
})
