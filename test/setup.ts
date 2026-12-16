// Shared test setup. Component tests opt in to jsdom with `// @vitest-environment jsdom`;
// here jsdom gets the browser APIs the app uses and it lacks.
import { afterEach, vi } from 'vitest'

if (typeof window !== 'undefined') {
  const { cleanup } = await import('@testing-library/react')

  /** Tests change this to simulate a touch screen, reduced motion and so on: (query) => matches. */
  ;(globalThis as { __matchMedia: (query: string) => boolean }).__matchMedia = () => false
  window.matchMedia = ((query: string) => ({
    matches: (globalThis as unknown as { __matchMedia: (q: string) => boolean }).__matchMedia(query),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia

  /** Reports a fixed 800px width as soon as an element is observed. */
  class FakeResizeObserver {
    constructor(private callback: ResizeObserverCallback) {}
    observe(target: Element) {
      this.callback([{ target, contentRect: { width: 800, height: 400 } } as ResizeObserverEntry], this as unknown as ResizeObserver)
    }
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver

  window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve())
  window.HTMLMediaElement.prototype.pause = vi.fn()
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    vi.useRealTimers()
    history.replaceState(null, '', '/')
  })
}
