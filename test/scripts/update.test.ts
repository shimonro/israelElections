import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runScript, sampleData, type Files } from './helpers'

vi.mock('node:child_process', () => ({ spawnSync: vi.fn() }))

type Result = { status: number; stdout?: string; stderr?: string }
type Handler = (script: string, args: string[]) => Result | void
const spawn = vi.mocked(spawnSync)

/** Scripts what the child processes do: the handler gets the script name and arguments, and may write files into the folder. */
function children(handler: Handler) {
  spawn.mockImplementation(((_cmd: string, argv: string[]) => {
    const [script, ...args] = argv
    const res = handler(script.replace('scripts/', ''), args)
    return { status: 0, stdout: '', stderr: '', ...res }
  }) as unknown as typeof spawnSync)
}

const source = (latest: string, extra: object = {}) => ({ elections: [{ wiki: 'Earlier' }, { wiki: latest }], ...extra })
const dataWith = (code: string, last: number) => sampleData(code, code.toUpperCase(), [last - 4, last])
const update = (args: string[], files: Files) => runScript('update-data.mjs', args, files, (dir) => mkdirSync(join(dir, 'src/countries'), { recursive: true }))
const calls = () => spawn.mock.calls.map(([cmd, argv]) => [cmd, ...(argv as string[])])

/** A build that writes data.json for `last` into the current folder, as build-country.mjs would. */
const writesData = (code: string, last: number) => {
  mkdirSync(join(process.cwd(), `src/countries/${code}`), { recursive: true })
  writeFileSync(join(process.cwd(), `src/countries/${code}/data.json`), JSON.stringify(dataWith(code, last)))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-03-05T23:30:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  spawn.mockReset()
})

describe('update-data', () => {
  it('fetches and builds every country with a source.json, then rebuilds the comparison and stamps the date', async () => {
    children((script, args) => {
      if (script === 'build-country.mjs' && args[0] === 'aa') writesData('aa', 2025)
    })
    const run = await update([], {
      'countries/aa/source.json': source('2025 Aa election'),
      'src/countries/aa/data.json': dataWith('aa', 2021),
      'countries/bb/source.json': source('2024 Bb election'),
      'src/countries/bb/data.json': dataWith('bb', 2024),
    })
    expect(run.exitCode).toBe(0)
    expect(calls()).toEqual([
      ['node', 'scripts/fetch-country.mjs', 'aa', '2025 Aa election'],
      ['node', 'scripts/build-country.mjs', 'aa'],
      ['node', 'scripts/fetch-country.mjs', 'bb', '2024 Bb election'],
      ['node', 'scripts/build-country.mjs', 'bb'],
      ['node', 'scripts/write-compare.mjs'],
    ])
    expect(spawn.mock.calls.every(([, , opts]) => (opts as { encoding: string }).encoding === 'utf8')).toBe(true)
    expect(run.logs).toEqual([
      '✓ aa: new election 2025, 2 terms (was 2)',
      '✓ bb: no new election, 2 terms (was 2)',
      'Stamped src/updated.json',
    ])
    expect(run.read('src/updated.json')).toBe('{"date":"2026-03-05"}\n')
  })

  it('counts the terms before and after, and treats a country with no data yet as 0 terms', async () => {
    children((script) => {
      if (script === 'build-country.mjs') {
        mkdirSync(join(process.cwd(), 'src/countries/aa'), { recursive: true })
        writeFileSync(join(process.cwd(), 'src/countries/aa/data.json'), JSON.stringify({ ...dataWith('aa', 2025), terms: [...dataWith('aa', 2025).terms, ...dataWith('aa', 2030).terms] }))
      }
    })
    const run = await update(['aa'], { 'countries/aa/source.json': source('2030 Aa election') })
    expect(run.logs[0]).toBe('✓ aa: new election 2030, 4 terms (was 0)')
  })

  it('shows the warnings of fetch-country and the problems of a failed build under "Needs a look", and exits 1', async () => {
    children((script, args) => {
      if (script === 'fetch-country.mjs') {
        return { status: 0, stdout: `reading ${args[0]}\n⚠ Party "X" has no alignment\nnot a ⚠ warning\n⚠ No free photo for Y\n` }
      }
      if (script === 'build-country.mjs' && args[0] === 'bb') {
        return {
          status: 1,
          stdout: 'nothing here\n',
          stderr: '2 problem(s) in countries/bb/source.json:\n- 2024: party "Z" is not in parties\n- Government 2: leader "q" is not in pms\n',
        }
      }
    })
    const run = await update([], {
      'countries/aa/source.json': source('A'),
      'countries/bb/source.json': source('B'),
      'src/countries/bb/data.json': dataWith('bb', 2020),
    })
    expect(run.exitCode).toBe(1)
    expect(run.logs).toEqual([
      '✓ aa: no new election, 0 terms (was 0)',
      '✗ bb: no new election, 2 terms (was 2)',
      'Stamped src/updated.json',
      [
        '',
        'Needs a look (6):',
        '  aa: Party "X" has no alignment',
        '  aa: No free photo for Y',
        '  bb: Party "X" has no alignment',
        '  bb: No free photo for Y',
        '  bb: 2024: party "Z" is not in parties',
        '  bb: Government 2: leader "q" is not in pms',
      ].join('\n'),
    ])
    // The comparison is still rebuilt and the date stamped after a failure.
    expect(calls().at(-1)).toEqual(['node', 'scripts/write-compare.mjs'])
    expect(run.exists('src/updated.json')).toBe(true)
  })

  it('does not run the build when the fetch fails, and reports the fetch\'s errors', async () => {
    children((script) => {
      if (script === 'fetch-country.mjs') {
        return { status: 1, stdout: 'Fetching\nError: Wikipedia answered 500\n⚠ a warning\n', stderr: 'node: some error occurred\n- indented problem\nplain line\n' }
      }
    })
    const run = await update([], { 'countries/aa/source.json': source('A') })
    expect(run.exitCode).toBe(1)
    expect(calls().map((c) => c[1])).toEqual(['scripts/fetch-country.mjs', 'scripts/write-compare.mjs'])
    expect(run.logs[0]).toBe('✗ aa: no new election, 0 terms (was 0)')
    expect(run.logs[2]).toBe(
      ['', 'Needs a look (4):', '  aa: a warning', '  aa: Error: Wikipedia answered 500', '  aa: node: some error occurred', '  aa: indented problem'].join('\n'),
    )
  })

  it('exits 0 and prints no review list when everything is fine', async () => {
    children(() => ({ status: 0, stdout: 'ok\n' }))
    const run = await update([], { 'countries/aa/source.json': source('A') })
    expect(run.exitCode).toBe(0)
    expect(run.stdout).not.toContain('Needs a look')
  })

  it('skips countries with autoUpdate false and countries without a source.json, and lists those with data', async () => {
    children(() => undefined)
    const run = await update([], {
      'countries/aa/source.json': source('A'),
      'countries/hu/source.json': source('H', { autoUpdate: false }),
      'countries/il/note.txt': 'no source.json here',
      'countries/zz/source.json': source('Z', { autoUpdate: true }),
      'src/countries/aa/data.json': dataWith('aa', 2020),
      'src/countries/hu/data.json': dataWith('hu', 2020),
      'src/countries/il/data.json': dataWith('il', 2020),
    })
    expect(calls().filter((c) => c[1] === 'scripts/fetch-country.mjs').map((c) => c[2])).toEqual(['aa', 'zz'])
    expect(run.logs).toEqual([
      '✓ aa: no new election, 2 terms (was 2)',
      '✓ zz: no new election, 0 terms (was 0)',
      '- hu: hand-curated, update by hand',
      '- il: hand-curated, update by hand',
      'Stamped src/updated.json',
    ])
  })

  it('updates only the countries named, does not stamp the date, and still rebuilds the comparison', async () => {
    children(() => undefined)
    const run = await update(['bb'], {
      'countries/aa/source.json': source('A'),
      'countries/bb/source.json': source('B'),
      'src/countries/aa/data.json': dataWith('aa', 2020),
      'src/countries/bb/data.json': dataWith('bb', 2020),
    })
    expect(run.exitCode).toBe(0)
    expect(calls()).toEqual([
      ['node', 'scripts/fetch-country.mjs', 'bb', 'B'],
      ['node', 'scripts/build-country.mjs', 'bb'],
      ['node', 'scripts/write-compare.mjs'],
    ])
    expect(run.logs).toEqual(['✓ bb: no new election, 2 terms (was 2)'])
    expect(run.exists('src/updated.json')).toBe(false)
  })

  it('names a hand-curated or skipped country that was asked for, and runs no fetch for it', async () => {
    children(() => undefined)
    const run = await update(['il', 'hu', 'nowhere'], {
      'countries/hu/source.json': source('H', { autoUpdate: false }),
      'countries/aa/source.json': source('A'),
      'src/countries/il/data.json': dataWith('il', 2020),
      'src/countries/hu/data.json': dataWith('hu', 2020),
      'src/countries/aa/data.json': dataWith('aa', 2020),
    })
    expect(run.exitCode).toBe(0)
    expect(calls()).toEqual([['node', 'scripts/write-compare.mjs']])
    expect(run.logs).toEqual(['- hu: hand-curated, update by hand', '- il: hand-curated, update by hand'])
  })

  it('stamps the UTC date as a single line of JSON', async () => {
    children(() => undefined)
    vi.setSystemTime(new Date('2027-01-09T00:00:00Z'))
    const run = await update([], { 'countries/aa/source.json': source('A'), 'src/updated.json': '{"date":"1999-01-01"}\n' })
    expect(JSON.parse(run.read('src/updated.json'))).toEqual({ date: '2027-01-09' })
  })
})
