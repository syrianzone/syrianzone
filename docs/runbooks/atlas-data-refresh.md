# Atlas data refresh

How to bring the atlas's figures up to date: find what is stale, fetch a new
snapshot, import it locally, open a PR, and import it on production after the
deploy. The fetchers are in `scripts/atlas/`, the importers in
`app/Services/Atlas/Import/`, the measure definitions in
`App\Services\Atlas\AtlasIndicators`, and the tables in
[reference/database-schema.md](../reference/database-schema.md).

Two steps are kept apart on purpose. **Fetching** needs the internet and is
run by a person; it writes a dated snapshot under `storage/app/seed_data/atlas/`
that is committed. **Importing** reads only committed files, so it also runs
in tests, in CI and on a fresh database.

## When

| Source | Snapshot folder | When | Fetcher |
|---|---|---|---|
| IOM DTM Baseline Assessment | `dtm/round-N/` | Monthly, when a new round appears on HDX (6–10 weeks after the round's month) | `node scripts/atlas/fetch-dtm.mjs` |
| IOM DTM, earlier rounds | `dtm-history/round-N/` | When a new round replaces the current one: the old current round becomes history | `node scripts/atlas/fetch-dtm-history.mjs` |
| WFP rainfall (CHIRPS) | `rainfall/<newest dekad>/` | Every 2 weeks from October to May; monthly otherwise | `node scripts/atlas/fetch-rainfall.mjs`, then `node scripts/atlas/fetch-chirps.mjs` (the changed districts; the first run takes an hour or more, see below) |
| WorldPop (modelled population) | `worldpop/<year>/` | Once a year, in January (the grid is modelled to 2030; a new WorldPop release also calls for a re-run) | `node scripts/atlas/fetch-worldpop.mjs <year>` |
| ERA5 climate (Open-Meteo) | `climate/<month>/` | Monthly | `node scripts/atlas/fetch-climate.mjs` (≈ 5 minutes: it waits for Open-Meteo's rate limit) |
| Ookla speed tests (`/atlas/telecom`) | `telecom/ookla/<quarter>/` | Quarterly, if the new quarter covers Syria (see § Telecom) | `python3 scripts/atlas/fetch-ookla.py <year> <quarter>`, then `npm run map:telecom -- --snapshot <year>-q<n>` |
| OCHA populated places (Arabic town names, `/atlas/my-town`) | `place-names/` | When OCHA publishes a new list (rare) | `node scripts/atlas/fetch-place-names.mjs`, then `npm run map:towns` |
| Official administrative divisions | `admin-divisions/<date>/`, `districts.json` | When `check-admin-divisions` reports a change | `node scripts/atlas/fetch-admin-divisions.mjs`, then a review of `districts.json` |

## Steps

1. **See what is stale.**

   ```bash
   node scripts/atlas/check-freshness.mjs      # exits 1 when a source has a newer release
   node scripts/atlas/check-admin-divisions.mjs
   ```

2. **Fetch.** Run the fetcher of each stale source. It writes a new folder next
   to the old one; keep the old one (the importer reads the newest, and the
   folder history is the record of what was published when). A fetcher fails
   loudly, and writes nothing, when the source changed shape:

   - **DTM**: a header no longer matches `scripts/atlas/lib/dtm.mjs` `COLUMNS`;
     a row's parts do not add up to its Total Population; or a location cannot
     be placed in a district. Read the new file before changing the patterns.
   - **Rainfall**: the header or the `version` values changed (CHIRPS v2 ends
     after December 2026, so expect this); a unit lacks a dekad; or the season
     has no final dekad yet (early September: wait for the next release).
   - **Climate**: a day is missing.

3. **Import locally and read the change report.**

   ```bash
   php artisan atlas:import dtm          # or dtm-history, worldpop, rainfall, climate, all
   ```

   It prints each governorate's value against the current release. A DTM
   governorate moving more than 15 % stops the import. Find the reason in the
   round's own summary (the HDX dataset description), put one sentence on it in
   the PR, and re-run with `--accept-large-changes`. A release that is already
   imported is a no-op; `--force` re-imports it.

4. **Check and open the PR.**

   ```bash
   npx vitest run scripts/atlas/          # re-checks the committed snapshots
   bash scripts/gate.sh
   ```

   Title it `data(atlas): DTM round N` (or `rainfall to <dekad>`, `climate to <month>`).
   `AtlasImportSnapshotsTest` pins DTM Round 20's national totals: when the
   round changes, update those figures from the round's own HDX description.

5. **After the deploy, import on production** in the active container (there
   is no `syrianzone-app` container):

   ```bash
   docker exec "$(cat /opt/syrianzone/active-container)" php artisan atlas:import <source>
   ```

   Use the source (and flags) you imported in step 3 — `admin-divisions`,
   `dtm`, `dtm-history`, `worldpop`, `rainfall`, `climate`, or `all` (which
   includes `admin-divisions`). A run never imports another source, so a
   rainfall refresh needs `rainfall`, not `dtm`.

   The import is idempotent and only adds rows, so it is safe while the
   previous release is still serving traffic (blue/green,
   [ADR-0003](../adr/0003-zero-downtime-deploys.md)). It clears the atlas cache
   (`AtlasCache`), so the atlas and the governorate pages (`/governorates`,
   `/governorates/{id}`, whose population is the current DTM round through
   `AtlasData::population()`) show the new release at once. Until a DTM round
   is imported, those pages show no population figure rather than an error.

## Who reads the data

| Reader | What | Cached |
|---|---|---|
| `App\Services\Atlas\AtlasData` | `summary()` (the atlas page and API), `population()` / `populations()` (the governorate pages, their API and OG/FAQ text), `unit()`, `history()`, `unitHistory()` (the card's DTM rounds) | `summary()` and the populations until the next import (`AtlasCache`); the rest per request, behind the API's 1 h HTTP cache |
| `App\Services\Atlas\AtlasLive` | weather now and tomorrow (`WeatherService::currentMany`) and air quality (`AirQualityService`, CAMS) at the 14 capitals, or at a district's most populous DTM community; never stored | weather 10 min, air 1 h; on an upstream failure the last answer (kept a day) is served marked `stale` |

## How a DTM location gets its district

`fetch-dtm.mjs` adds `district_id` and `district_match` to every location, so
PHP never does geometry. The rule (`locateDistrict` in `scripts/atlas/lib/dtm.mjs`),
always among the districts of the governorate DTM codes the location in:

| `district_match` | How |
|---|---|
| `inside` | its coordinates are inside exactly one district of `districts.geojson` |
| `nearest` | inside none, but within 2 km of one (a border or a simplified coast) |
| `swapped` | longitude and latitude are reversed in the source and the swapped point is inside one |
| `admin3` | no usable coordinates: the district the crosswalk (`districts.json`) gives its OCHA sub-district, unless that sub-district is split |

Round 20: 8,344 inside, 1 nearest, 18 swapped (Menbij's neighbourhoods and two
communities), 30 by sub-district (Qamishli's neighbourhoods have `0, 0`, four
city centres have none, and one community lies 2.7 km outside its governorate's
districts). `scripts/atlas/datasets.test.ts` re-runs the rule on the committed
snapshot, so a change to `districts.geojson` that moves a location fails there
until the snapshot is re-fetched.

## How rainfall reaches the official districts

Governorates are WFP's admin-1 figures, and the 48 districts that map 1:1 to an
OCHA district take WFP's admin-2 figure. The 22 others (new, reconstituted,
reduced or grown) take their own figure from the snapshot's
`chirps-districts.csv`, written by `fetch-chirps.mjs`:

- It reads each dekad's CHIRPS v2.0 cells (0.05°) over Syria straight from the
  Climate Hazards Center: final dekads from `global_dekad_EWX/data/`,
  preliminary ones (from the snapshot's `prelim_from`) from
  `prelim/global_dekad/tifs/`. The files are uncompressed, so one HTTP request
  of byte ranges fetches Syria's rows, about 60 KB a dekad.
- For every official district, OCHA district and governorate it takes the
  mean of the cells whose centres fall inside, summed over the season's
  dekads, over the same dekads of 1989–2018 (WFP's baseline: the normal), and
  the last nine dekads against their normal.
- **CHIRPS gives the shape, WFP the level.** A changed district's figure is
  its own CHIRPS figure times WFP's figure over our CHIRPS figure for its
  parent (the OCHA district it is mostly made of; Tartus governorate for
  Banyas). So it reads like its neighbours, which come from WFP, and keeps
  the rain that falls on it. The scaling matters for rainfall against normal:
  WFP's `r3q` is not the ratio of its own published means (Menbij, 21
  November 2026: 148.5 % against 143.2 %), and a plain ratio of ours reads up
  to 20 points wetter than WFP's in the dry east.
- **The check**, on the unscaled figures: the 48 1:1 districts must be within
  5 % (or 2 mm) of WFP's season total and normal for that district, or the run
  fails. To 21 November 2026 the worst season total is Tall Kalakh's, 3.0 %
  (15 cells on the coast), and the worst normal al-Mayadin's, 4.4 %.
- The file also keeps the unscaled figures (`chirps_*` columns) and each
  district's `parent`, so a reviewer can see both.
- It needs the OCHA boundaries under `sources/cod-ab/` (gitignored): run
  `node scripts/atlas/fetch-cod-ab.mjs` first on a fresh checkout.
- **It is slow the first time.** The normals need 30 years of each dekad, and
  the CHC answers bursts with HTTP 429, which the reader waits out: the first
  run takes an hour or more. Final dekads are cached under
  `storage/app/seed_data/atlas/sources/chirps/` (gitignored), so a two-weekly
  refresh reads only the new dekads and their 30 normal years.

A snapshot without `chirps-districts.csv` still imports: the 22 then take the
figure of the OCHA district they are mostly made of, recorded in
`atlas_values.estimated_from` and shown as «تقدير من بيانات المنطقة الأم
(تقسيم 2020)» (Banyas, `SY1002`, which WFP lacks, takes Tartus governorate's).
`chirps.json` records the WFP input's `sha256` and version; when it is present
and readable, the importer ignores the district file if either differs from the
snapshot's `provenance.json`, so a corrected WFP release cannot be mixed with
figures calculated from the old one. Verify `chirps.json` is present (or re-run
`fetch-chirps.mjs`) before importing a refreshed rainfall snapshot. Preliminary
CHIRPS dekads are used, and the dataset's caveat says from which dekad.

## The DTM history

`fetch-dtm-history.mjs` reads every earlier Baseline Assessment round on HDX
from round 2 to the one before the current snapshot, and commits only per-unit
sums (`units.csv`: residents, IDPs, IDP returnees, both kinds of arrival and
the round's total, per governorate and district). The workbooks changed layout
from round to round, so `scripts/atlas/lib/dtm-history.mjs` accepts a few
spellings of each column and records what it had to work around in each
`provenance.json` (rows whose groups do not add up to the published total,
which are kept as published; a duplicate row; a shifted code). Each location
goes to the district the current round placed the same code in, else by the
rule above. Round 1 (February 2025) is left out: a different questionnaire.

`atlas:import dtm-history` loads them as releases of `dtm-baseline` that are
never current, so the map keeps the newest round. When a new round arrives,
fetch it with `fetch-dtm.mjs`, then re-run `fetch-dtm-history.mjs` (the old
current round is already in the database as a release; the history folder is
for a fresh database).

## WorldPop

`fetch-worldpop.mjs <year>` downloads WorldPop's constrained 100 m grid for
Syria (Global2 R2025A, about 18 MB, cached under `sources/worldpop/`), places
each populated cell by its centre with the same point rule as DTM, and commits
the sum per district and governorate. 2026: 26.07 million people, 16 outside
every district. It is a model (building footprints and census-based totals),
not a count, and does not see recent displacement: the page shows it beside
DTM's estimate, never instead of it.

## My town

`/atlas/my-town` reads committed JSON built from the newest DTM round, the
place names and the monthly night lights, so nothing is imported on production.

After a new DTM round or a new night-lights month, run `npm run map:towns` and
commit what it writes. Until then `scripts/atlas/build-towns.test.ts` fails,
because the page's figures no longer match their sources. That test also pins
the totals and a few towns: update them from the new round. In a new year the
«في 2026» figures follow the round's own year by themselves.

The rules are in [modules/atlas-my-town.md](../modules/atlas-my-town.md).

## Telecom

`/atlas/telecom` reads committed JSON, so nothing is imported on production.

1. `python3 scripts/atlas/fetch-ookla.py 2026 4` (needs `duckdb`) downloads the
   tiles around Syria to the gitignored `storage/app/seed_data/atlas/sources/ookla/`.
2. **Check the coverage first.** 2025 Q4 has about 8,000 mobile tiles in Syria;
   the 2026 quarters have fewer than 100. Keep the old quarter if the new one is
   that thin.
3. `npm run map:telecom -- --snapshot 2026-q4` cuts them to Syria and commits the
   snapshot; `npm run map:telecom` rebuilds the page's data from it.
4. Update the period in `Domain/atlas/telecom/sources.ts` (`DATASETS`) and the
   page's text, then `npx vitest run scripts/atlas/build-telecom.test.ts`.

The cables and operators are reviewed by hand:
[modules/atlas-telecom.md](../modules/atlas-telecom.md) § Cables.
