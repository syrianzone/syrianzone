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
| WFP rainfall (CHIRPS) | `rainfall/<newest dekad>/` | Every 2 weeks from October to May; monthly otherwise | `node scripts/atlas/fetch-rainfall.mjs` |
| ERA5 climate (Open-Meteo) | `climate/<month>/` | Monthly | `node scripts/atlas/fetch-climate.mjs` (≈ 5 minutes: it waits for Open-Meteo's rate limit) |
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
   php artisan atlas:import dtm          # or rainfall, climate, all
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
   docker exec "$(cat /opt/syrianzone/active-container)" php artisan atlas:import dtm
   ```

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
| `App\Services\Atlas\AtlasData` | `summary()` (the atlas page and API), `population()` / `populations()` (the governorate pages, their API and OG/FAQ text), `unit()`, `history()` | until the next import (`AtlasCache`) |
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
OCHA district take WFP's admin-2 figure. The 22 others take the figure of the
OCHA district they are mostly made of, recorded in `atlas_values.estimated_from`
and shown as «تقدير من بيانات المنطقة الأم (تقسيم 2020)». WFP has no figure for
OCHA's Banyas (`SY1002`), so Banyas takes Tartus governorate's. Preliminary
CHIRPS dekads are used, and the dataset's caveat says from which dekad.
