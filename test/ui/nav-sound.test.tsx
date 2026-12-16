// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { GlobeIcon } from '../../src/icons'
import { Link, navigate, usePath } from '../../src/nav'
import { SoundButton, SoundProvider } from '../../src/sound'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('navigate', () => {
  test('pushes a history entry, announces it and scrolls to the top', () => {
    const before = history.length
    const heard = vi.fn()
    addEventListener('navigate', heard)
    navigate('/germany')
    removeEventListener('navigate', heard)
    expect(location.pathname).toBe('/germany')
    expect(history.length).toBe(before + 1)
    expect(heard).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  test('the back button returns to the previous page', async () => {
    navigate('/a')
    navigate('/b')
    history.back()
    await waitFor(() => expect(location.pathname).toBe('/a'))
  })

  test('keeps the query string and hash of the target', () => {
    navigate('/israel?x=1#2022')
    expect(location.pathname).toBe('/israel')
    expect(location.search).toBe('?x=1')
    expect(location.hash).toBe('#2022')
  })
})

describe('usePath', () => {
  test('starts at the current path', () => {
    history.replaceState(null, '', '/hungary')
    expect(renderHook(() => usePath()).result.current).toBe('/hungary')
  })

  test('follows navigate()', () => {
    const { result } = renderHook(() => usePath())
    expect(result.current).toBe('/')
    act(() => navigate('/israel'))
    expect(result.current).toBe('/israel')
  })

  test('follows the back button (popstate)', () => {
    const { result } = renderHook(() => usePath())
    history.pushState(null, '', '/spain')
    expect(result.current).toBe('/')
    act(() => {
      dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(result.current).toBe('/spain')
  })

  test('stops listening when unmounted', () => {
    const { result, unmount } = renderHook(() => usePath())
    const removed = vi.spyOn(window, 'removeEventListener')
    unmount()
    expect(removed.mock.calls.map((c) => c[0]).sort()).toEqual(['navigate', 'popstate'])
    removed.mockRestore()
    navigate('/after')
    dispatchEvent(new PopStateEvent('popstate'))
    expect(result.current).toBe('/')
  })
})

describe('Link', () => {
  /** What the browser would do with each click: records whether the page's own handler cancelled it, and cancels it so jsdom does not try to load the page. */
  function watchClicks() {
    const prevented: boolean[] = []
    const watcher = (e: Event) => {
      prevented.push(e.defaultPrevented)
      e.preventDefault()
    }
    document.addEventListener('click', watcher)
    return { prevented, stop: () => document.removeEventListener('click', watcher) }
  }

  test('renders an anchor with its href and other props', () => {
    render(
      <Link href="/germany" className="card" aria-label="Germany">
        Germany
      </Link>,
    )
    const a = screen.getByRole('link', { name: 'Germany' })
    expect(a.getAttribute('href')).toBe('/germany')
    expect(a.className).toBe('card')
  })

  test('a plain click navigates inside the page, without reloading', async () => {
    const clicks = watchClicks()
    const heard = vi.fn()
    addEventListener('navigate', heard)
    render(<Link href="/germany">Germany</Link>)
    await userEvent.click(screen.getByRole('link'))
    removeEventListener('navigate', heard)
    clicks.stop()
    expect(clicks.prevented).toEqual([true])
    expect(location.pathname).toBe('/germany')
    expect(heard).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  test.each([
    ['ctrl', { ctrlKey: true }],
    ['meta', { metaKey: true }],
    ['shift', { shiftKey: true }],
    ['alt', { altKey: true }],
    ['middle button', { button: 1 }],
    ['right button', { button: 2 }],
  ])('a %s click is left to the browser', (_name, init) => {
    const clicks = watchClicks()
    render(<Link href="/germany">Germany</Link>)
    fireEvent.click(screen.getByRole('link'), init)
    clicks.stop()
    expect(clicks.prevented).toEqual([false])
    expect(location.pathname).toBe('/')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  test('calls onClick, then still navigates', async () => {
    const clicks = watchClicks()
    const onClick = vi.fn()
    render(
      <Link href="/israel" onClick={onClick}>
        Israel
      </Link>,
    )
    await userEvent.click(screen.getByRole('link'))
    clicks.stop()
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(location.pathname).toBe('/israel')
  })

  test('does not navigate when onClick already prevented the click', async () => {
    const clicks = watchClicks()
    const onClick = vi.fn((e: React.MouseEvent) => e.preventDefault())
    render(
      <Link href="/israel" onClick={onClick}>
        Israel
      </Link>,
    )
    await userEvent.click(screen.getByRole('link'))
    clicks.stop()
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(location.pathname).toBe('/')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  test('calls onClick for modified clicks too', () => {
    const clicks = watchClicks()
    const onClick = vi.fn()
    render(
      <Link href="/israel" onClick={onClick}>
        Israel
      </Link>,
    )
    fireEvent.click(screen.getByRole('link'), { ctrlKey: true })
    clicks.stop()
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(location.pathname).toBe('/')
  })
})

describe('GlobeIcon', () => {
  test('is 18px by default and takes a size', () => {
    const { container, rerender } = render(<GlobeIcon />)
    const svg = () => container.querySelector('svg.globe')!
    expect(svg().getAttribute('width')).toBe('18')
    expect(svg().getAttribute('height')).toBe('18')
    expect(svg().getAttribute('aria-hidden')).toBe('true')
    rerender(<GlobeIcon size={40} />)
    expect(svg().getAttribute('width')).toBe('40')
    expect(svg().getAttribute('height')).toBe('40')
  })
})

describe('sound', () => {
  const setup = (lang = 'en') => {
    render(
      <SoundProvider>
        <SoundButton lang={lang} />
      </SoundProvider>,
    )
    return { button: screen.getByRole('button'), audio: document.querySelector('audio')! }
  }
  const play = HTMLMediaElement.prototype.play as unknown as ReturnType<typeof vi.fn>
  const pause = HTMLMediaElement.prototype.pause as unknown as ReturnType<typeof vi.fn>

  test('the music track is there in this checkout', () => {
    expect(__HAS_MUSIC__).toBe(true)
  })

  test('is off by default and does not play on its own', () => {
    const { button, audio } = setup()
    expect(audio.getAttribute('src')).toBe('/music/times-they-are-a-changin.mp3')
    expect(audio.loop).toBe(true)
    expect(audio.getAttribute('preload')).toBe('none')
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect((button as HTMLButtonElement).disabled).toBe(false)
    expect(button.getAttribute('aria-label')).toBe('Turn music on')
    expect(button.getAttribute('title')).toBe('Turn music on')
    expect(play).not.toHaveBeenCalled()
  })

  test('a click turns the music on, another turns it off', async () => {
    const { button, audio } = setup()
    const icon = () => button.querySelector('svg path:nth-of-type(2)')!.getAttribute('d')
    const offIcon = icon()

    await userEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(button.getAttribute('aria-label')).toBe('Turn music off')
    expect(play).toHaveBeenCalledTimes(1)
    expect(play.mock.contexts[0]).toBe(audio)
    expect(icon()).not.toBe(offIcon)
    pause.mockClear()

    await userEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(button.getAttribute('aria-label')).toBe('Turn music on')
    expect(pause).toHaveBeenCalledTimes(1)
    expect(pause.mock.contexts[0]).toBe(audio)
    expect(play).toHaveBeenCalledTimes(1)
    expect(icon()).toBe(offIcon)

    await userEvent.click(button)
    expect(play).toHaveBeenCalledTimes(2)
  })

  test('turns back off when the browser refuses to play', async () => {
    play.mockImplementationOnce(() => Promise.reject(new DOMException('blocked', 'NotAllowedError')))
    const { button } = setup()
    await userEvent.click(button)
    await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('false'))
    expect(button.getAttribute('aria-label')).toBe('Turn music on')
    expect((button as HTMLButtonElement).disabled).toBe(false)
    expect(play).toHaveBeenCalledTimes(1)
  })

  test('a track that fails to load disables the button', async () => {
    const { button, audio } = setup()
    await userEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    fireEvent.error(audio)
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(true))
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(button.getAttribute('aria-label')).toBe('No music track added yet')
    expect(button.getAttribute('title')).toBe('No music track added yet')
    expect(pause).toHaveBeenCalled()
  })

  test('the label follows the language, falling back to English', () => {
    const { unmount } = render(
      <SoundProvider>
        <SoundButton lang="he" />
      </SoundProvider>,
    )
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe('הפעל מוזיקה')
    unmount()
    expect(setup('xx').button.getAttribute('aria-label')).toBe('Turn music on')
  })

  test('without a provider the button is disabled and does nothing', async () => {
    render(<SoundButton lang="en" />)
    const button = screen.getByRole('button') as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-label')).toBe('No music track added yet')
    await userEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(play).not.toHaveBeenCalled()
  })

  test('without a music track there is no audio and the button is disabled', async () => {
    vi.stubGlobal('__HAS_MUSIC__', false)
    vi.resetModules()
    const sound = await import('../../src/sound')
    render(
      <sound.SoundProvider>
        <p>page</p>
        <sound.SoundButton lang="en" />
      </sound.SoundProvider>,
    )
    const button = screen.getByRole('button') as HTMLButtonElement
    expect(screen.getByText('page')).toBeTruthy()
    expect(document.querySelector('audio')).toBeNull()
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(button.getAttribute('aria-label')).toBe('No music track added yet')
    await userEvent.click(button)
    expect(play).not.toHaveBeenCalled()
  })
})
