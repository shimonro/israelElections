#!/usr/bin/env node
// Regenerates src/compare.json, the statistics behind the Compare page, from every country's data.json.
// Run after adding a country or changing data (npm run data:update does it).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { compareOf } from './lib/compare.mjs'

const datas = readdirSync('src/countries').map((c) => JSON.parse(readFileSync(`src/countries/${c}/data.json`, 'utf8')))
const out = compareOf(datas)
writeFileSync('src/compare.json', JSON.stringify(out) + '\n')
console.log(`Wrote src/compare.json: ${out.countries.length} countries, ${out.insights.length} insights`)
