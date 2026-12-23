# Atlas of Syria

Canonical route: `/atlas` (`/population` 301-redirects; deep links `?m=&l=&u=&f=&c=`) · Page: `Pages/Atlas` · Controllers: `App\Http\Controllers\AtlasController`, `Api\AtlasController` · Data: `App\Services\Atlas\AtlasData`, `AtlasLive`

The 14 governorates and the 70 official districts (المناطق, plus Damascus) on a
drawn map, coloured by one measure at a time: population, displacement and
return, rainfall and the weather now, and the official administrative units.
Every figure on the page names its source, its date and its licence.

The plan it was built from, with the decisions and the measurements behind
them, is [plans/atlas-revamp/](../plans/atlas-revamp/README.md).

## The page

| Part | Where |
|---|---|
| Page state, URL, layout | `Pages/Atlas/Index.tsx` |
| The drawing | `_components/AtlasMap.tsx`, `_lib/geometry.ts` |
| The legend | `_components/AtlasLegend.tsx` |
| Grouped measure picker, level switch | `_components/MeasurePicker.tsx` |
| The ranked list | `_components/UnitList.tsx` |
| The card, its live weather and its DTM rounds | `_components/UnitDetail.tsx`, `_components/LiveStrip.tsx`, `_components/HistoryChart.tsx` |
| The compare tray, under the map | `_components/CompareTray.tsx`, `Domain/atlas/compare.ts` |
| The table and the sources, under the app | `_components/DataTable.tsx`, `_components/SourcesSection.tsx` |
| Types, classes, formatting, citations, the live and history calls | `Domain/atlas/{units,indicators,datasets,api}.ts` |

The title, grouped measure picker and level switch precede the map and results.
From `lg` the results dock on the start side with the map beside them. Only
the results panel scrolls internally. On smaller screens the map, legend and
results follow the page flow, with a shortcut from the map controls to the
results. The legend and the active measure's source sit below the drawing.
The full table (governorates, each followed by its districts) and
«المصادر والمنهجية» remain server-rendered below the explorer.

State lives in `Index.tsx`: `measure`, `level`, `selectedId`, `hoveredId`,
`focused` (a governorate id), `query`, `sort`, `compared` (up to three unit
ids). The URL carries
`?m=<measure>&l=district&u=<unit id>&f=<governorate>&c=<unit id>,<unit id>`, read once after mount
and then written with `history.replaceState` only when it changes. `u` also
restores that unit's level and governorate, so a district link such as
`/atlas?u=dist:aleppo/dayr-hafir` opens alone. Governorate pages link in with
`/atlas?u=gov:{id}&f={id}`. `f=all` keeps the whole country on screen while a
unit is picked (`_lib/focusParam.ts`, shared with `/atlas/telecom`).

- **Selecting** a unit, from the list or the map, opens its card and focuses
  its governorate: the drawing moves to the governorate's focus box (a CSS
  transform on the wrapper around the SVG, `motion-reduce:` off) and its
  district lines and names appear. Focus moves to the details heading so it is
  visible even when the map and results are stacked. Returning to the list or
  pressing Escape restores focus to the originating row or map heading.
  «كل سوريا» and a click on the sea or the neighbours reset the map focus.
- **The level** (governorates or districts) decides what is filled and listed.
  Focusing a governorate scopes the district list until the user types a search,
  which matches districts nationwide. Live measures are governorate-only.
- **Hover** previews (an outline on the map, the row's hover) only on
  `(hover: hover)` devices, through the one `preview()` handler, as `/crossings`
  does.
- **Details** replace the list in the results panel. The search and sort
  settings are ready to use again when the user returns to the list.
- **The DTM rounds**: a unit's card draws its population (or the active DTM
  measure) across each available round from round 2, fetched from
  `/api/v1/atlas/units/{unit}/history` when the card opens. The line is
  decoration; a sentence gives the first and newest figure and a disclosure
  lists every round.
- **Comparing**: «أضف إلى المقارنة» on a card puts the unit in the tray (three
  at most), which sits under the map, above the table: one column per unit,
  one row per stored figure, the highest of each row marked. The atlas header
  and the selected unit’s actions link to the comparison.

## The drawing

Generated, not rendered, like `/crossings`: `scripts/atlas/build-geometry.mjs`
(`npm run map:atlas`) regroups OCHA COD-AB admin 3 into the official districts
through the reviewed crosswalk `storage/app/seed_data/atlas/districts.json`,
and writes `resources/data/atlas-map.json` (the governorates, the sea, the
outline, labels, focus boxes; imported by the page, so it is in the SSR HTML)
and `resources/data/atlas-districts.json` (the 71 district units; loaded with
`import()`, its own chunk, the first time a view needs it). The frame is the
/crossings frame. See [plans/atlas-revamp/02](../plans/atlas-revamp/02-geometry-and-svg-map.md)
for the generator, its tests and budgets.

Layers, bottom to top: the neighbours (`fill-muted`), the sea
(`fill-background`), the unit fills, the district lines (`stroke-card`, drawn
once per governorate), the governorate lines, the outline, the hover and
selection outlines (the selection is `stroke-foreground` over a `stroke-card`
halo, so it shows on every class), the names. Lines use
`vector-effect="non-scaling-stroke"`. The SVG is `aria-hidden` with no
focusable parts: the list is the keyboard and screen-reader route to every unit.

While the districts chunk loads, the governorates stand in uncoloured and a
`role="status"` line says so; a failed load shows an `Alert` with a retry
button. Leaflet is no longer loaded on `/atlas`.

## Data

All figures come from the `atlas_*` tables through `AtlasData::summary()`, the
page's one Inertia prop (`atlas`, about 16 KB gzipped) and the body of
`GET /api/v1/atlas`. Each release of each source is a row of `atlas_datasets`;
only the current one is read. The importers, the snapshots and the refresh
cadence are in [runbooks/atlas-data-refresh.md](../runbooks/atlas-data-refresh.md).

| Source | Measures | Level |
|---|---|---|
| IOM DTM Baseline Assessment (`dtm-baseline`) | population (estimate), density, IDPs, IDP returnees, arrivals from abroad, share of IDPs | both; rounds 2–19 kept as earlier releases for the card's chart |
| WorldPop R2025A (`worldpop`) | modelled population and density, an independent check on DTM | both |
| WFP rainfall, CHIRPS (`wfp-rainfall`) | season rainfall, rainfall against normal | both (the 22 changed districts from CHIRPS over their official polygons, scaled to WFP through their parent) |
| Open-Meteo ERA5 (`era5-climate`) | 12-month temperature and rainfall against 1991–2020 | governorates (card and table only) |
| The official administrative-divisions report (`admin-divisions`) | administrative units, sub-districts, area | both |
| Open-Meteo forecast and air quality, live (`AtlasLive`) | the temperature now, US AQI, PM2.5, dust | governorates; a district on request |

**One band table.** Each measure's class breaks are in `atlas_indicators.breaks`
(written by the importers; fixed for rainfall against normal, the temperature
now and the AQI categories). The map fills, the legend and the list's bars all
call `Domain/atlas/indicators.ts` on those breaks (`classOf`, `swatchFor`,
`legendOf`), so they cannot disagree, and nothing is recomputed in the browser.
A missing value is no data (hatched, «لا بيانات»), never zero.

`atlas:import` writes the measure definitions (`AtlasIndicators`) on every run,
so a measure added in code reaches a database whose releases are already
imported. A release that is already imported is skipped, though, so its values
and class breaks are not written: re-import the sources that hold the new
measure with `--force` (for example `php artisan atlas:import dtm --force`),
or the measure stays empty.

### The live layer

`GET /api/v1/atlas/environment` (`AtlasLive`): weather cached 10 minutes, air
quality an hour, the last good answer served marked `stale` when Open-Meteo
fails, and `503` when neither part has an answer. An answer whose points are
all null is no answer: it never replaces the kept reading. Nothing is invented
and nothing is stored. The page asks for it only when a live measure is shown
or a governorate's card opens (one call serves all 14); a district's reading
waits for a click. Loading, failure and staleness all stay inside the strip
that asked: no toast, and each source's age sits beside its own figure.

## Colour

The ramps are tokens in `resources/css/app.css` (`--atlas-seq-1…5`,
`--atlas-div-*`, `--atlas-aqi-1…6`, `--atlas-none`), `color-mix(in oklab, …)`
of each theme's own colours, mapped to `fill-atlas-*` / `bg-atlas-*` in
`@theme`:

- sequential: the maps family hue (`--sz-maps`, or `--info` in themes without
  one) over the card colour;
- diverging: dry (`--warning`) to wet (`--info`) for rainfall against normal,
  read the other way for the temperature now (cold is the wet end);
- AQI: success, warning, then destructive and deeper.

`Lib/atlasPalette.test.ts` resolves them in all 14 themes and checks that
neighbouring classes differ (ΔE in OKLab ≥ 0.04), that the strongest classes
reach 3:1 against the card, and that the selection outline shows on every class.

## API

| Endpoint | Returns | Cache |
|---|---|---|
| `GET /api/v1/atlas` | `{ data: { as_of, datasets, indicators, units, values, estimated } }`; `?level=governorate\|district` keeps one level | `CachedJson::share`, 1 h, ETag |
| `GET /api/v1/atlas/units/{unit}` | one unit, every current figure, the datasets they cite; `404` for an unknown id | 1 h |
| `GET /api/v1/atlas/units/{unit}/history` | `{ data: { unit_id, indicators, releases } }`: the unit's population, IDPs, IDP returnees and arrivals in every DTM round, oldest first | 1 h |
| `GET /api/v1/atlas/environment` | `{ data: { observed_at, stale, sources, units } }`; `?unit=dist:…` for one district; `503` when Open-Meteo has nothing | 10 min (1 min when stale) |

All are `throttle:public-api`. The shapes are documented from `AtlasData`'s
`@return` types and checked against real answers in
`tests/Feature/Tooling/ApiContractTest.php`.

The iOS app's `Features/Atlas/AtlasFeature.swift` (paused) still reads the
shape this API had before the revamp; it needs updating before iOS ships again.

## SEO

`resources/data/seo.json` (`schema: Dataset`, card `atlas`).
`App\Support\Seo\Preview\Resolvers\AtlasPreview` describes the `Dataset` from
the current releases: `temporalCoverage`, `spatialCoverage`, `isBasedOn` (each
release's page, licence and publisher), and `distribution` (`/api/v1/atlas`,
JSON). `/llms.txt` points to the API.

A link to one unit (`/atlas?u=gov:aleppo`, what «نسخ الرابط» copies) is
shared as that unit: its own title and description (name, governorate, DTM
population and IDPs) and a record card, `/og/r/atlas-unit/{key}.png` (key
`gov_aleppo`, `dist_aleppo_dayr-hafir`), showing the map of Syria with its
governorate filled and, for a district, its most populous community marked.
The canonical stays `/atlas`.

## Tests

| Test | Covers |
|---|---|
| `tests/Feature/Atlas/AtlasApiTest.php` | the page's prop, the four endpoints (envelope, level filter, ETag/304, 404, 422, 503), the JSON-LD, a unit's shared link and card, the measures synced on re-import |
| `tests/Feature/Atlas/AtlasDataTest.php`, `AtlasLiveTest.php`, `Atlas*ImportTest.php`, `AtlasImportSnapshotsTest.php` | the readers, the live layer, the importers, the real snapshots |
| `tests/Feature/Tooling/ApiContractTest.php` (`Atlas`) | real answers against the documented schema |
| `resources/js/Pages/atlasMishwarSsr.test.ts` | SSR: one `h1`, one `main`, fills, legend, list, table, sources, 14 governorate links, no loading screen |
| `resources/js/Domain/atlas/indicators.test.ts`, `compare.test.ts`, `Pages/Atlas/_components/HistoryChart.test.ts` | classes, the legend and the fills from one set of breaks, figures, ranks, periods, citation numbers; the compare tray; the rounds chart |
| `resources/js/Lib/atlasPalette.test.ts` | the ramps in all 14 themes |
| `scripts/atlas/*.test.ts` | the drawing, the datasets, the DTM history reader, the WorldPop sums, the CHIRPS reader |

## The old population tables

The old population tables, their services, their seeder and the hourly climate
job were dropped in `2026_12_13_100000_drop_population_atlas_tables`, one
release after the new atlas went live, so the release still serving traffic
during the deploy never needed them
([ADR-0003](../adr/0003-zero-downtime-deploys.md)). Git history holds them.
