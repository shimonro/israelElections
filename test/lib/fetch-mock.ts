import { afterEach, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
})

export const jsonResponse = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init })

/** Replaces the global fetch. The handler gets the parsed URL; every call is recorded on the returned mock. */
export function mockFetch(handler: (url: URL, init?: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn(async (url: string | URL, init?: RequestInit) => handler(new URL(String(url)), init))
  vi.stubGlobal('fetch', fn)
  return fn
}

/** Replaces setTimeout so waits finish at once; returns the delays (ms) that were asked for. */
export function instantTimers() {
  const delays: number[] = []
  vi.stubGlobal('setTimeout', (fn: () => void, ms?: number) => {
    delays.push(ms ?? 0)
    fn()
    return 0
  })
  return delays
}

/** A MediaWiki `action=query&prop=revisions` answer for pages given as title -> wikitext (null = missing). */
export function revisionsAnswer(pages: Record<string, string | null>, titles: string, extra: Record<string, unknown> = {}) {
  return {
    query: {
      ...extra,
      pages: titles.split('|').map((title) =>
        pages[title] == null ? { title, missing: true } : { title, revisions: [{ slots: { main: { content: pages[title] } } }] },
      ),
    },
  }
}
