---
name: updating-election-data
description: Refreshes Election Lapser's data from Wikipedia and Wikidata, so new elections, corrected results and new governments reach the site. Use when asked to update, refresh or re-check the election data, or to add the latest election to any country.
---

# Updating election data

Run `npm run data:update` (or `npm run data:update -- de nl` for some countries). For each country built from Wikipedia it follows the infobox's "next election" links to the newest election that has results, re-reads every result, adds the governments that began since, rebuilds `src/countries/<code>/`, regenerates `src/compare.json` (the Global analysis page's statistics and insights), and stamps `src/updated.json` (the "Data updated" date on the landing page). Israel and Hungary are hand-curated and skipped (Hungary's `source.json` has `"autoUpdate": false`); add their elections by hand, Israel in `src/countries/il/data.json` then `npm run country:meta -- il`, Hungary in `countries/hu/source.json` then `npm run country:build -- hu`.

## Steps

1. Run `npm run data:update`. It takes a few minutes; Wikipedia throttles bursts and the scripts retry.
2. Read the "Needs a look" list at the end and fix each item in `countries/<code>/source.json`:
   - a new party with no alignment: set its `bloc` (judge from the party's platform; keep it consistent with the country's other parties);
   - a build problem such as seats that do not add up: add a `fixes` entry, or raise `maxGap` for undecided seats;
   - a leader with no photo: shown with initials; add `public/countries/<code>/pm/<key>.jpg` if a free photo exists.
   Then run `npm run country:build -- <code>`.
3. A new government is added without a `label`, so the page leaves the Government row out for that country. Names added by hand are kept.
4. Read the insights in `src/compare.json` (or on `/compare`) for anything that reads wrong after the update. `npm test && npm run build`, open one updated country in `npm run dev`, then commit and push to `master` (Vercel deploys it).

An election that Wikipedia has an article for but no results table yet is ignored until its seats appear; run the update again after they do.

The details of the scripts and `source.json` are in `docs/adding-a-country.md`.
