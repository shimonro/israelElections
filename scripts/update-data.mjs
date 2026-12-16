#!/usr/bin/env node
// Refreshes the data of every country built from Wikipedia and Wikidata: finds elections held since
// the last run, re-reads the results, rebuilds data.json and meta.json, and stamps the date shown
// on the landing page (src/updated.json).
//
//   npm run data:update              all countries
//   npm run data:update -- de nl     only these
//
// Prints what changed and what needs a human look (new parties without a bloc, build problems).
// Countries without countries/<code>/source.json (Israel's hand-curated data), or with "autoUpdate": false
// in it (Hungary's, written before the Wikidata scripts), are skipped.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const run = (script, ...args) => spawnSync('node', [`scripts/${script}`, ...args], { encoding: 'utf8' })
const summary = (code) => {
  const file = `src/countries/${code}/data.json`
  if (!existsSync(file)) return { terms: 0, year: null }
  const { terms } = JSON.parse(readFileSync(file, 'utf8'))
  return { terms: terms.length, year: terms[terms.length - 1].year }
}

const wanted = process.argv.slice(2)
const codes = readdirSync('countries')
  .filter((c) => existsSync(`countries/${c}/source.json`) && JSON.parse(readFileSync(`countries/${c}/source.json`, 'utf8')).autoUpdate !== false)
  .filter((c) => !wanted.length || wanted.includes(c))
const skipped = readdirSync('src/countries').filter((c) => !codes.includes(c) && (!wanted.length || wanted.includes(c)))

const review = []
let failed = 0
for (const code of codes) {
  const before = summary(code)
  const source = JSON.parse(readFileSync(`countries/${code}/source.json`, 'utf8'))
  const latest = source.elections[source.elections.length - 1].wiki
  const fetched = run('fetch-country.mjs', code, latest)
  const built = fetched.status === 0 ? run('build-country.mjs', code) : fetched
  const after = summary(code)
  const warnings = [...fetched.stdout.matchAll(/^⚠ (.*)$/gm)].map((m) => m[1])
  const problems = built.status === 0 ? [] : (built.stdout + built.stderr).split('\n').filter((l) => /^- |rror/.test(l))
  if (built.status !== 0) failed++
  const news = after.year !== before.year ? `new election ${after.year}` : 'no new election'
  console.log(`${built.status === 0 ? '✓' : '✗'} ${code}: ${news}, ${after.terms} terms (was ${before.terms})`)
  for (const w of warnings) review.push(`${code}: ${w}`)
  for (const p of problems) review.push(`${code}: ${p.replace(/^- /, '')}`)
}
for (const code of skipped) console.log(`- ${code}: hand-curated, update by hand`)

run('write-compare.mjs')
if (!wanted.length) {
  writeFileSync('src/updated.json', `${JSON.stringify({ date: new Date().toISOString().slice(0, 10) })}\n`)
  console.log('Stamped src/updated.json')
}
if (review.length) console.log(`\nNeeds a look (${review.length}):\n${review.map((r) => `  ${r}`).join('\n')}`)
process.exit(failed ? 1 : 0)
