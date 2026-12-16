# Election Lapser

Animated histories of every election and government, country by country: 50 countries from Israel and Hungary to Japan, South Africa and Jamaica, each from 1945 or its first free election to the latest. Live at https://israel-elections.vercel.app.

For each government it shows the year, parliament and government, the prime minister, a hemicycle of the whole chamber, seats by bloc against the majority line, a bar race of seats by party, and a chart of every bloc's or party's share over the whole period, as lines or 100% stacked. It plays automatically. The Global analysis page (`/compare`) sets the countries side by side: fragmentation, volatility, time between elections, leader tenure, left–right balance and more, with insights computed from the data. You can scrub the timeline, change the speed, switch between English and the country's language (right-to-left for Hebrew), and link straight to a term (for example `/israel#2026`). The speaker icon in the top menu plays Bob Dylan's "The Times They Are A-Changin'" from `public/music/times-they-are-a-changin.mp3` (the file is added by hand; without it the icon stays disabled). Sound is off by default.

## Develop

```sh
npm install
npm run dev     # local dev server
npm test        # data integrity and unit/component tests
npm run test:coverage   # the same, enforcing 100% coverage of src/ and scripts/
npm run build   # production build in dist/
```

Stack: Vite, React 19 and TypeScript, with hand-drawn SVG and CSS charts and no runtime dependencies beyond React.

## Countries

Each country is a folder in `src/countries/`, found automatically. Israel's data is hand-curated; the others are built from Wikipedia and Wikidata by scripts. To add a country, see [docs/adding-a-country.md](docs/adding-a-country.md). To refresh every country's data, run `npm run data:update`.

## Hosting

Vercel deploys every push to `master`; `vercel.json` sets the security headers, including a strict Content Security Policy, and serves the app for every country path.
