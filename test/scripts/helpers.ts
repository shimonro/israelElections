// Runs a command-line script (scripts/*.mjs) the way `node scripts/x.mjs args` would, against a temporary folder.
// The scripts do their work when imported and read paths relative to process.cwd(), so each run changes into a
// fresh temp directory holding the fixture files, imports the script under a unique query (so it runs again) and
// records what it printed and how it exited.
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, vi } from 'vitest'

const REPO = resolve(import.meta.dirname, '../..')
let runs = 0
const dirs: string[] = []

class ExitSignal extends Error {
  constructor(readonly code: number | undefined) {
    super(`process.exit(${code})`)
  }
}

/** File contents: objects are written as JSON, strings and buffers as they are. */
export type Files = Record<string, unknown>

export interface Run {
  /** The code passed to process.exit, or undefined when the script ended without calling it. */
  exitCode: number | undefined
  /** console.log lines (one per call). */
  logs: string[]
  /** console.error lines (one per call). */
  errors: string[]
  stdout: string
  stderr: string
  /** The temp folder the script ran in. */
  dir: string
  exists: (path: string) => boolean
  read: (path: string) => string
  json: <T = any>(path: string) => T
  /** Names in a folder, sorted. */
  list: (path: string) => string[]
}

export function tempDir(files: Files = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'lapser-'))
  dirs.push(dir)
  writeFiles(dir, files)
  return dir
}

export function writeFiles(dir: string, files: Files) {
  for (const [path, content] of Object.entries(files)) {
    const file = join(dir, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, typeof content === 'string' || content instanceof Uint8Array ? content : JSON.stringify(content, null, 1) + '\n')
  }
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/**
 * Runs `scripts/<script>` with `args` inside a temp folder containing `files`. A script that calls
 * process.exit stops there (its code is returned); any other error it throws is passed on.
 * `before` runs inside the folder before the script starts (to set up mocks that need the folder).
 */
export async function runScript(script: string, args: string[], files: Files, before?: (dir: string) => void): Promise<Run> {
  const dir = tempDir(files)
  const cwd = process.cwd()
  const argv = process.argv
  const logs: string[] = []
  const errors: string[] = []
  const format = (list: string[]) => (...parts: unknown[]) => void list.push(parts.join(' '))
  vi.spyOn(console, 'log').mockImplementation(format(logs))
  vi.spyOn(console, 'error').mockImplementation(format(errors))
  vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
    throw new ExitSignal(code)
  }) as typeof process.exit)
  let exitCode: number | undefined
  try {
    process.chdir(dir)
    process.argv = ['node', script, ...args]
    before?.(dir)
    await import(/* @vite-ignore */ `${REPO}/scripts/${script}?run=${++runs}`)
  } catch (e) {
    if (!(e instanceof ExitSignal)) throw e
    exitCode = e.code
  } finally {
    process.chdir(cwd)
    process.argv = argv
    vi.mocked(console.log).mockRestore()
    vi.mocked(console.error).mockRestore()
    vi.mocked(process.exit).mockRestore()
  }
  return {
    exitCode,
    logs,
    errors,
    stdout: logs.join('\n'),
    stderr: errors.join('\n'),
    dir,
    exists: (path) => existsSync(join(dir, path)),
    read: (path) => readFileSync(join(dir, path), 'utf8'),
    json: (path) => JSON.parse(readFileSync(join(dir, path), 'utf8')),
    list: (path) => readdirSync(join(dir, path)).sort(),
  }
}

/** A small valid source.json (two elections, two parties, two leaders); tests change what they need. */
export function sampleSource(): any {
  return {
    slug: 'xland',
    name: { en: 'Xland', de: 'Xlandia' },
    languages: ['en', 'de'],
    chamber: { en: 'Parliament', de: 'Parlament' },
    termLabel: 'Parliament',
    blocs: [],
    parties: {
      Alpha: { key: 'alpha', name: { en: 'Alpha', de: 'Alpha DE' }, bloc: 'left', wikidata: 'Q1', color: '#ff0000' },
      Beta: { key: 'beta', name: { en: 'Beta', de: 'Beta DE' }, bloc: 'right', wikidata: 'Q2' },
    },
    pms: { anne: { name: { en: 'Ann Doe' }, wiki: 'Ann Doe' }, bobby: { name: { en: 'Bob Roe' }, wiki: 'Bob Roe' } },
    elections: [
      { year: 2000, wiki: '2000 Xland election' },
      { year: 2004, wiki: '2004 Xland election' },
    ],
    governments: [
      { election: '2000', year: 2000, pm: 'anne' },
      { election: '2004', year: 2004, pm: 'bobby' },
    ],
    sources: [{ name: 'Wikipedia', url: 'https://en.wikipedia.org' }],
  }
}

/** The raw.json that goes with sampleSource(). */
export function sampleRaw(): any {
  return {
    results: {
      '2000': { wiki: '2000 Xland election', seats: 100, rows: [{ link: 'Alpha', seats: 60 }, { link: 'Beta', seats: 40 }] },
      '2004': { wiki: '2004 Xland election', seats: 100, rows: [{ link: 'Alpha', seats: 30 }, { link: 'Beta', seats: 70 }] },
    },
    credits: { anne: { author: 'A. Photographer', license: 'CC BY 4.0' } },
  }
}

/** A small data.json (two elections of two parties) for a country called `name`. */
export function sampleData(code: string, name: string, years: [number, number] = [2000, 2004]): any {
  return {
    meta: { code, slug: name.toLowerCase(), name: { en: name }, languages: ['en'], emblem: null, flag: `/countries/${code}/flag.png` },
    chamber: { en: 'Parliament' },
    termLabel: 'Parliament',
    blocs: [
      { key: 'left', name: { en: 'Left' }, hue: 0, color: '#dc2626' },
      { key: 'right', name: { en: 'Right' }, hue: 222, color: '#2563eb' },
    ],
    pms: { anne: { name: { en: 'Anne' } }, bobby: { name: { en: 'Bobby' } } },
    terms: [
      {
        term: `${years[0]}–${years[1]}`,
        year: years[0],
        pm: 'anne',
        seats: 100,
        results: [
          { id: 'alpha', name: { en: 'Alpha' }, seats: 60, bloc: 'left', color: '#ff0000' },
          { id: 'beta', name: { en: 'Beta' }, seats: 40, bloc: 'right' },
        ],
      },
      {
        term: `${years[1]}–`,
        year: years[1],
        pm: 'bobby',
        seats: 100,
        results: [
          { id: 'beta', name: { en: 'Beta' }, seats: 70, bloc: 'right' },
          { id: 'alpha', name: { en: 'Alpha' }, seats: 30, bloc: 'left', color: '#ff0000' },
        ],
      },
    ],
    sources: [],
    credits: [],
  }
}
