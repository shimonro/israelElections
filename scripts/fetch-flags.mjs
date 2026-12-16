#!/usr/bin/env node
// Downloads each country's flag (Wikidata P41) to public/countries/<code>/flag.png, for countries
// that lack one. fetch-country does this for new countries; this fills in the older ones.
//
//   node scripts/fetch-flags.mjs [code ...] [--qid <Wikidata id>]     (--qid for hand-curated countries)
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { commonsUrl, downloadImage } from './lib/wiki.mjs'
import { claimIds, entities } from './lib/wikidata.mjs'

const args = process.argv.slice(2)
const q = args.indexOf('--qid')
const qidArg = q < 0 ? undefined : args.splice(q, 2)[1]
const has = (code) => ['png', 'jpg', 'webp', 'gif'].some((e) => existsSync(`public/countries/${code}/flag.${e}`))
const codes = args.length ? args : readdirSync('countries').filter((c) => existsSync(`countries/${c}/source.json`))
for (const code of codes) {
  if (has(code)) continue
  const qid = qidArg ?? JSON.parse(readFileSync(`countries/${code}/source.json`, 'utf8')).wikidata
  const [flag] = claimIds((await entities([qid]))[qid], 'P41')
  if (!flag) console.log(`⚠ ${code}: no flag on Wikidata ${qid}`)
  else console.log(`${code}: ${flag} ${(await downloadImage(commonsUrl(flag, 160), `public/countries/${code}/flag`)) ? 'ok' : 'FAILED'}`)
}
