# Neuman Building Insights

Upload the 92101 MLS export (active + closed, last six months) and get, for every building:

- a mailer-ready **"Decoding the data"** headline and two-sentence insight, in the voice of the approved Grande mailer
- the **Active** and **Sold** tables in the mailer's column layout
- the brokerage disclaimer with the data window filled in
- a **review list** of anything that could make the mailer wrong

Runs entirely in the browser. The MLS file is never uploaded anywhere, so it is safe to host on Vercel or GitHub Pages. Keep the repo **private** and never commit exports (`data/` is git-ignored).

## Monthly workflow

1. In the MLS, export 92101 listings, **Active** and **Closed**, closed in the last 6 months. One CSV, one row per listing.
2. Open the app (`npm start`, or your Vercel URL) and drop the file in.
3. For each building card: read the flags, pick a different **Angle** if you prefer, edit the text, untick any row with bad data.
4. **Copy full block** into the mailer, or **Download insights CSV** for all buildings at once.

Same thing from the terminal: `node cli/generate.mjs data/92101.csv --out out`

## MLS columns to include

Status, MLS #, Building/Project/Subdivision name, Address, Unit #, ZIP, Beds, Baths, Sq Ft, List Price, Close Price, List Date, Close Date, DOM, HOA Fee (optional). Header names are auto-detected; anything missed can be mapped under *Settings and column mapping*.

## Insight angles

| Angle | Fires when |
|---|---|
| Buyers are negotiating / Sellers are holding firm / Pricing is meeting the market | 3+ comparable sales |
| Homes are moving quickly / Patience is part of the process | median days on market |
| Above / below / in line with the downtown median | $/SF vs. all of 92101 in the same file |
| Supply is tight / balanced / Choices are plentiful | active listings vs. sales pace |
| The range of values | spread of sold prices |
| A quiet stretch | fewer than 3 sales |

The highest-scoring angle is chosen (negotiation wins ties, since it is the approved angle). Every angle is selectable. Thresholds live in `config/settings.json`.

## Safety checks

- Text that names a different building than the card (the "Bayside" on the Grande page)
- "Seven of the eight" claims that don't match the data, or an active-listing count that doesn't match the upload
- Sold price more than 15% above or 30% below list (likely a typo)
- Missing prices, duplicates, sales outside the window, pending/contingent rows ignored

## Setup

- `config/buildings.json`: the building list and tower splits (Grande North/South). Unlisted buildings still get a card.
- `config/settings.json`: ZIP, window, MLS name, thresholds, disclaimer text. **The disclaimer was reconstructed from the Grande mailer. Replace it with the compliance-approved wording.**
- `npm test` runs the checks against `sample/grande-fixture.csv` (the Grande figures from the February mailer).

## Deploy

Static site, no build step. Vercel: import the repo, framework "Other", no build command, output directory `.`.
