# Atlas of Syria

Canonical route: `/atlas` (`/population` 301-redirects; deep links `?m=&l=&u=&f=&c=`) · Page: `Pages/Atlas` · Controllers: `App\Http\Controllers\AtlasController`, `Api\AtlasController` · Data: `App\Services\Atlas\AtlasData`, `AtlasLive`

The 14 governorates and the 70 official districts (المناطق, plus Damascus) on a
drawn map, coloured by one measure at a time: population, displacement and
return, rainfall and the weather now, and the official administrative units.
Every figure on the page names its source, its date and its licence.

The night-lights map at `/atlas/nights` lets readers browse and compare months
in the NASA Black Marble radiance record (2012-01 .. 2026-10), and see where the
lights came back. The vegetation cover observatory at
[`/atlas/vegetation`](atlas-vegetation.md) puts FAO 2024 land cover, NASA MODIS
NDVI (2012–2026), FAO GIEWS / ASIS crop conditions, and 2001–2025 historical
trends on the same drawing.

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
- **The most returned-to towns**: a card lists five, from
  `resources/data/atlas-top-towns.json`, each opening
  [`/atlas/my-town`](atlas-my-town.md). They come before the figures when the
  active measure counts returns.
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

## Nights (`/atlas/nights`)

Four tabs on one dark stage. «السماء المظلمة» (the bare address) estimates where
the sky is dark enough to photograph and when the Moon is down. «الضوء عبر الزمن»
shows the measured monthly lights. «مقارنة شهرين» compares two months. «أضواء عادت»
shows the towns whose light came back. A link that names a month, base, view,
split or series opens the lights tabs; `?view=returned` opens the last one.

| Part | Where |
|---|---|
| Page and tab routing | `Pages/Atlas/Nights.tsx`, `_lib/nightsMode.ts` |
| Shared stage: tabs, governorate picker, map/answer/controls order | `Pages/Atlas/_components/NightsStage.tsx` |
| Dark-sky view, its map and the chosen night | `Pages/Atlas/_components/NightsSky.tsx`, `NightsSkyMap.tsx`, `NightsMoon.tsx` |
| Dark-sky data, links and contour bands; dark hours without the Moon | `Pages/Atlas/_lib/nightsSky.ts`, `_lib/nightsTonight.ts` (ephemeris in `Lib/astronomy.ts`, shared with Roznama) |
| Dark-sky estimate, class limits and named cities | `resources/data/atlas-nights-sky.json`, `atlas-nights-sky-settings.json`, `public/assets/atlas/nights/sky-<sha256>.bin` |
| Dark-sky generator | `scripts/atlas/build-nights-sky.py`, `nightlights_sky.py` |
| Lights and comparison tabs: selection, playback and readout | `Pages/Atlas/_components/NightsLights.tsx` |
| «أضواء عادت»: the towns whose light came back, their lists and months | `Pages/Atlas/_components/NightsReturned.tsx`, `_lib/nightsReturned.ts`, `_lib/useReturnedLights.ts`, `_lib/returnsDirector.ts` |
| «بيانات أكثر»: recurrence entry, gallery, quality, monthly table, source | `Pages/Atlas/_components/NightsMore.tsx` |
| Reader-facing copy (single source) and methodology disclosure | `Pages/Atlas/_lib/nightsCopy.ts`, `_lib/nightsMethodology.ts` |
| Hover/tap readout helpers, top governorates | `Pages/Atlas/_components/NightsReadout.tsx`, `_lib/nightsHover.ts`, `_lib/nightsTop.ts` |
| National trend, month range, stepping and year picker | `Pages/Atlas/_components/NightsTimeline.tsx` |
| Comparison controls and text summary | `Pages/Atlas/_components/NightsComparison.tsx` |
| Threshold classifier and share URLs | `Pages/Atlas/_lib/nightsComparison.ts` |
| Canvas drawing, clipped to the Syria outline | `Pages/Atlas/_components/NightsCanvas.tsx`, `Pages/Atlas/_lib/nightsRaster.ts` |
| Cell inspection and calendar | `Pages/Atlas/_components/NightsCellMarker.tsx`, `NightsHistory.tsx`, `_lib/nightsHistory.ts` |
| Recurrence analysis and frequency legend | `Pages/Atlas/_lib/nightsRecurrence.ts`, `Pages/Atlas/_components/NightsRecurrence.tsx` |
| Same-month gallery and shared thumbnail painter | `Pages/Atlas/_components/NightsYears.tsx` |
| Governorate cells and regional statistics | `resources/data/atlas-nights-places.json`, `Pages/Atlas/_lib/nightsPlaces.ts` |
| Offline governorate lookup builder | `scripts/atlas/build-nights-places.mjs` |
| Manifest types, grid decode, LUT, colour ramp | `Pages/Atlas/_lib/nights.ts` |
| Monthly CSV export | `Pages/Atlas/_lib/nightsCsv.ts` |
| Dataset generator | `scripts/atlas/build-nightlights.py` |
| Manifest + monthly statistics (SSR) | `resources/data/atlas-nights.json` |
| Packed uint8 grids and release reports | `public/assets/atlas/nights/grid-<series>-<sha256>.bin` and `report-<sha256>.json` |
| Optional native grid catalog and content-addressed planes | `resources/data/atlas-nights-detail.json`, `public/assets/atlas/nights/detail/` |

**Dark sky.** The estimate is the all-sky light pollution ratio (ALR) of
[Duriscoe et al. 2018](https://doi.org/10.1016/j.jqsrt.2018.04.028): the
artificial brightness averaged over the whole sky, over the natural 250 µcd/m².
Every 15 arcsecond source within 300 km adds `radiance × d^-α`, with
`α = 2.3 (d/350)^0.28`, divided by the paper's calibration constant 562.72. As in
the paper, radiance below 0.5 nW/cm²/sr counts as noise, and samples are
weighted by area. We scale to its 450 m cell, an inference: the paper states that
size for its maps, not for the regression behind the constant. The input is the per-sample median of the latest 12 published months, read for
32.25–45.75°E and 30–40°N so that neighbouring countries' lights count. The
ratio is averaged over the overview's 0.04° cells.

The class limits 0.33, 2 and 10 come from the paper's table 3; at 10 the Milky
Way is no longer visible. The 0.1 limit is ours: it splits the best class so the
map can separate the deep Badiya. The page gives no Bortle number and calls the
result an estimate, because nothing here is checked against ground readings in
Syria. Known limits: a clear, low-dust sky is assumed; terrain, and lamps beside
the observer, are ignored; the paper calibrated on another VIIRS composite than
Black Marble; and lights south of 30°N are missing, which only the far south
could notice.

The 17 KB asset is one zlib stream of four row-major uint8 planes: log ratio,
class, the strongest source, and its share in percent. Sources are the listed
cities, which own the light within 25 km, then `unnamed_sources`: the remaining
light gathered around its brightest spots, mostly oil fields and small towns. The
page points at a source from a 15% share, and says so when it has no name. The map interpolates the log ratio between cell
centres and then classes it, so classes read as contours. A point just outside
the border takes the nearest inside cell within two. The view does not download
the monthly grid.

`?at=<lat>,<lng>` and `?gov=` restore the view. A position found by the device is
never written to the address, which reaches the server; only «نسخ الرابط» puts
it in a link. The places are the approved
Mishwar ones (historical, natural, viewpoint) from `GET /api/v1/places/map`,
sorted from darkest. The page never proposes a bare coordinate. It always shows
the landmine and access warning, and every answer links to it. The night panel samples Sun and Moon
altitude every five minutes from noon to noon (before 07:00 it opens on the night
that began the evening before): dark means the Sun below −18°,
and moonless means the Moon's upper limb below the horizon.

```bash
python scripts/atlas/build-nights-sky.py --output /tmp/nights-sky
python scripts/atlas/build-nights-sky.py --publish /tmp/nights-sky
python -m unittest discover -s scripts/atlas -p 'test_nightlights_sky.py'
```

Rebuild it with every overview refresh: `nightsSky.test.ts` fails when the two
releases differ.

**Data.** NASA Black Marble VNP46A3 Collection 2.0 (DOI
`10.5067/VIIRS/VNP46A3.002`), monthly `AllAngle_Composite_Snow_Free`
(nW/cm²/sr) and its quality layer, tiles `h21v05` and `h22v05` (30–50E,
30–40N), quality flags 0, 1 and 2 (good, poor, gap-filled); fill (`255` /
`-999.9`) is excluded. The generator reads the HDF5 windows needed for the Atlas frame and
averages them into a 278 × 189 grid of ~0.04° cells (52,542 cells; 11,633
inside Syria). Each month uses uint8 logarithmic codes (0.002–3000 nW/cm²/sr,
with 0 for zero and 255 for missing data). The published Suomi NPP archive
contains 178 months from January 2012 to October 2026. Its grid bytes and
monthly statistics match the original release. The legacy `grid.bin` remains
available for cached pages and historical checks.

Suomi NPP science data delivery ended on November 2, 2026 at 15:40 UTC. The
available western November granule opens successfully and contains no good
pixels in its whole-tile quality field. The release report records an
incomplete observation period. The January 2012 acquisition edge is flagged
for review on rebuild. NOAA-20 VJ146A3.002 is a candidate continuation with
a separate instrument record, a January 2018 start and a separate DOI.

**Known data review points.** The published record keeps every delivered month
unchanged. Three national summaries stand far above their neighbours and are
documented for review rather than clipped: June 2025 has a 0.8162 lit share and
1.1096 nW/cm²/sr mean (May 2025: 0.2605 / 0.5073; July 2025: 0.3351 /
0.5813), November 2023 has a 0.3661 lit share (October 2023: 0.1863), and
January 2012 has a 0.3664 lit share (February 2012: 0.1603). Both source tiles
and adjacent months reproduce the June 2025 figures; the figures alone do not
establish the cause, so the page shows them as published. See the quality
review in `docs/plans/atlas-nights/09-quality-and-precision.md`.
[NOAA delivery notice](https://www.nesdis.noaa.gov/news/update-3-cessation-of-suomi-national-polar-orbiting-partnership-s-npp-data-users-november-02-2026-1540-utc-and-decommissioning-issued-october-30-2026-1400-utc) ·
[NASA NOAA-20 product](https://ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/products/VJ146A3)

The source disclosure names the active satellite and instrument. Old date links continue to open the Suomi NPP archive.
New links carry an explicit `series` and CSV rows include product, collection,
satellite, instrument, DOI and the full grid digest. When two releases are
available, the switch keeps the selected month where available and reports
when it falls back to the latest month. Comparisons and recurrence use the
active record. The browser requests one active grid and aborts its request
when leaving the record.

**Returned lights.** «أضواء عادت» counts the towns of
[«بلدتي اليوم»](atlas-my-town.md) that have a `relit` month, and uses its rule,
its data and its map (`openTownMap()`, `TownMapPane`, `TownTimeline`). The months
run from `TOWNS_PAGE.since` to the newest one. Each gold light appears in its own
month; the lights around it fade from the last night before that date to the
newest night and are not a reading of every month, which the method says. No town
can come back in the last two months yet: `relight()` asks for three lit months of
the last six. The figures, the lists and the choice of a month do not need the
map. The address keeps `gov` and `month`; the newest month is left out of it.

**Render.** Every tab uses `NightsStage`: tabs and governorate picker, then map,
answer and controls. On phones they read in that order; from `lg` the answer sits
at logical start beside the other two. The brightness legend is under the map,
where its labels have room. The comparison puts its two dates above the map.
Recurring light has no tab: it opens from «بيانات أكثر», with the gallery,
quality, monthly table and methodology. The server renders the dark-sky view,
with its class shares, warning and method; the lights record mounts, and fetches
its grid, only when opened. The browser fetches the packed
grid once, decompresses it with `fflate.unzlibSync`, and paints the selected
month's 52,542 codes into an reusable ImageData at grid resolution. Generated
outline bounds set the padded national crop in the original 1000 × 831 Atlas
frame. The sea, raster and outlines fit uniformly, with letterboxing in short
panes. The divider clips the aligned frames after fitting. Up to six city locators on wide panes and three on phones use short
leaders and keep their positions through playback. The full governorate picker
remains available. Pointer and touch picks resolve the cell under the pointer
or tap and show its place, value and comparison delta without blocking the map.

The renderer uses nearest-neighbour sampling and the source cell mask. Only
missing cells in the active scope show a hatch. Zero and values up to the
display floor use the first colour of the seven-stop ramp. The map,
thumbnails and legend share the same scoped colours and fixed
logarithmic endpoints (currently ≤ 0.05 and ≥ 150 nW/cm²/sr). The legend marks
0.5 and adds 5 and 50 as space permits. `nightsPalette.test.ts` checks the ramp
monotonicity, neighbouring-class separation and class contrast; the change
classes use distinct `--nights-aonly`, `--nights-bonly`, `--nights-both`,
`--nights-neither` and `--nights-uncertain` tokens.

All reader-facing wording lives in `_lib/nightsCopy.ts`; `nightsCopy.test.ts`
scans it for misleading electricity/data terms. The methodology disclosure is
the only reader-facing text that names the source grid and radiance fields
directly.

**Controls and a11y.** The RTL range scrubs the national mean on a zero-based
trend. Gaps keep their calendar width and break the line. Arrow keys and the
month buttons step between available dates. The year picker preserves the
calendar month where possible and otherwise selects the nearest available month
of that year. Playback starts on request, advances every 360 ms and stops at
the newest reading. Manual selection, a hidden tab or a map failure pauses it.
The summary and all four measures remain available when the grid fails, and
retry keeps the selected dates. The monthly table can select a date directly.

**Cell history.** In the single national view, «سجل مكان محدد» pauses playback
and opens a local cell selection near Aleppo. Readers can choose any of the six
named anchors, tap inside the national grid, drag the marked handle with a
magnified view, or nudge the cell in four directions. The readout shows the
approximate radiance for that cell and month alongside the national figures.
The calendar reads one byte per month from the grid already in memory. Zero,
below-scale readings, missing cell samples, unavailable months and dates
outside the record have distinct readings or markers. The timeline and calendar
move the same date. A reference year can open a national comparison for the same
calendar month. Escape returns focus to the inspection button and keeps the
selected date. Governorate selection, comparisons and recurring light close inspection.
Shared links contain the map selection.

**Compare two months.** Start against the same month a year earlier when available
or use the October 2012 and October 2026 invitation. The reference stays on the
right of the fitted map, and the selected month stays on the left. A divider
reveals more of either of the two aligned frames. The change view counts cells
that cross the 0.5 nW/cm²/sr threshold and can outline either direction. When both
months have verified threshold bits, classification uses their pre-quantisation
means. The approximate comparison uses logarithmic storage intervals for both
months and marks bins spanning the threshold with a dotted texture. Counts
use the common valid footprint, including uncertain cells. National readings
use each month's valid cells and show share changes in percentage points.
The generator and the browser read the threshold from
`resources/data/atlas-nights-settings.json`.

A copied link includes the selected month and governorate and, when comparing,
the reference, view and reveal split. A shared URL restores those choices after the newest
national month hydrates. The route retains its fixed canonical URL and OG card.

The national mean and lit share come from the original statistics before
quantisation. Lit share is the fraction of valid cells reaching 0.5
nW/cm²/sr. Coverage is the fraction of cells inside Syria with accepted samples,
including poor and gap-filled measurements. The methodology disclosure records
the licence, DOI, source resolution and displayed grid size.

**Governorates and years.** Choose a governorate using the map or the labelled
picker. The map highlights the governorate and zooms up to 3×. The timeline,
readings, table and change counts use that governorate's cells. Changing place
pauses playback and keeps both dates and the comparison view. Atlas links carry
the governorate in both directions. Damascus covers six cells in this release.

The browser loads the geographic lookup alongside the packed grid and validates
it against the active frame. The lookup supplies the national sampling mask and
the governorate cells. The browser caches the monthly readings per decoded grid
and governorate. The timeline, month table, readout and CSV use pre-quantisation
cell means, maxima and threshold counts wherever the separate regional series
has a verified month. CSV rows identify these readings with
`prequantized_grid`. Other rows use `decoded_grid`, with lit-share intervals
from the definitely lit cells through the cells with uncertain bins. Comparison
deltas subtract those intervals in percentage points. True zeros count as
valid observations. National readings come from the manifest.

Open the gallery below the stage to see the selected calendar month across
years. Years share a crop and a fixed radiance legend. The gallery paints
thumbnails on demand from the existing grid and leaves a labelled gap for a
missing date. Choosing a year sets the selected month and pauses playback.

**Recurring light.** Choose «أين يتكرّر الضوء؟» under «بيانات أكثر» to map
how often each cell reached 0.5 nW/cm²/sr for the same calendar month. The map
keeps the selected territory. Change the calendar month with the native selector,
highlight a class from the count table, or open a year thumbnail to resume the
monthly map at that date. Exiting through the time controls restores the month
selected on entry. Links store the selected month, recurrence view and
governorate.

The view uses the active Black Marble product's published span, with at least two
expected observations. The October 2012–2026 fixture has 397 cells reaching the
threshold in all 15 years out of 11,633 inside cells. December ends in 2025 on
this release. A gap in a required year or sample gives the cell a diagonal hatch.
A dotted class marks cells whose possible counts, derived from the comparison
classifier's threshold bins, span two classes. Counts use the displayed
footprint. Exact categories require verified threshold bits for every year in
the selected group. Other groups use the approximate overview classifier.
Monthly composites cannot establish continuous lighting or hours of service.

**Quality and precision.** The version 2 overview manifest binds optional
evidence to the full SHA-256 of the existing packed grid. Threshold decisions
use one least-significant-bit-first bit per row-major cell, cleared for
missing and exterior cells and zero-padded to 6,568 bytes per month. Each
compressed record begins with its seven-byte date. The browser checks the
asset digest, date order, padding and valid and lit-share counts, and checks
each bit against the radiance bin when that bin lies entirely above or below
the threshold. The threshold is an editorial definition of light. The raster
colour keeps using the radiance codes.

Open «ما جودة الصورة؟» in a single-month view to load the selected month’s
quality asset. It holds source-pixel counts by parent cell and quality class,
the observation-count distribution, and the median temporal radiance standard
deviation. Each companion median gives its own eligible denominator. Valid
zero observations count, and fill values do not. The table totals exact
source-pixel counts by governorate. A dashed outline identifies overview cells
that have accepted inputs but no good ones. An unavailable month gives a
separate message. This layer preserves the headline series and includes
historically filled inputs. Region statistics describe equal-weight display
cells of about 0.04°, each averaging its accepted NASA pixels.

Run the offline audit against the shipped grid and the original NASA granules.
Provide a directory outside the repository for raw inputs and the report.
Omit `--hdf-dir` to read NASA granules with authenticated range requests. The
range run defaults to every published month. Use `--month YYYY-MM` for selected
dates and `--resume` after an interrupted run. `--publish` installs the
selected set only after every requested month reconciles. It writes the
content-addressed evidence before replacing the manifest. Each month’s
report includes the source granule IDs, good-only loss and matched-cell
change by territory, national quantisation checks and outlier distributions.

```bash
python3 scripts/atlas/build-nights-precision.py \
  --hdf-dir /tmp/source-hdf --output /tmp/atlas-nights-evidence
python3 scripts/atlas/build-nights-precision.py \
  --hdf-dir /tmp/source-hdf --output /tmp/atlas-nights-evidence --resume --publish
python3 -m unittest discover -s scripts/atlas -p 'test_nightlights_precision.py'
```

**Source resolution.** On five pilot dates, «عرض أدق» shows the download
size and opens the paused month on the original 15 arcsecond NASA Black Marble
VNP46A3.002 grid. The overview stays visible while the detail downloads and
after a failed load. Readers can retry, zoom toward the selected governorate,
reset the zoom and pan with the arrow keys when the map has focus. Both
resolutions use the Atlas projection. The detail is visual context. Headline
readings and the timeline use the overview grid. Stepping through dates,
starting playback, comparing, entering recurrence, inspecting a cell or
exporting returns to that grid. Shared links restore the date and governorate
and leave the download to the recipient.

The 2,662 × 1,815 source window starts just outside the Atlas frame. Both HDF-EOS
coordinate vectors start at the outer pixel edge. The generator records the
centre origin with a half-cell shift and validates the 40°E junction. Its
centre-based Syria mask includes polygon holes. Each zlib asset holds one
row-major uint8 radiance plane followed by a row-major, least-significant-bit
first mask. Exterior samples are clear, missing samples inside the mask are
hatched, and observed zeros use the low end of the colour scale. The browser
validates each content hash, retains at most two decoded planes in memory, and
paints the visible window into a canvas capped at 1,440 pixels per side.

| Pilot month | Packed bytes |
|---|---:|
| October 2012 | 272,380 |
| January 2016 | 69,157 |
| June 2025 | 498,810 |
| January 2026 | 138,630 |
| October 2026 | 249,399 |

The median is 249,399 bytes, the maximum 498,810 bytes and total storage
1,228,376 bytes. Each decoded plane uses 5,435,472 bytes. The local HDF5 build
took 0.71 seconds for the five dates, excluding source downloads. The 600 KiB
monthly budget leaves June 2025 as the largest pilot. A 390 CSS pixel wide
Chromium test throttled to 125,000 bytes/s and 250 ms observed a 2.25-second
October transfer and about 5.4 MB of additional retained buffer storage.
Independent full-field HDF5 reads reproduced January's codes, and the January
mask matched a Shapely check at every source sample centre. The overview and
detail projections agreed within 0.00005 source cells at four check points.

Stage the pilot using the dependencies and Earthdata configuration documented
by the generator. Supply `--detail-hdf-dir /tmp/source-hdf` to use local
originals and repeat `--detail-month YYYY-MM` for selected accepted dates. The
staged manifest describes the complete availability list for that release.

```bash
python3 scripts/atlas/build-nightlights.py --detail-output /tmp/nightlights-detail-stage
python3 scripts/atlas/build-nightlights.py --publish-detail /tmp/nightlights-detail-stage
python3 -m unittest discover -s scripts/atlas -p test_nightlights_detail.py
```

Promotion validates the files and writes the optional catalog after the
immutable assets. Keep earlier assets available for cached pages. The catalog
is linked to the published overview digest. Rebuild and review it alongside any
overview change. Both detail commands leave the national grid and statistics
files untouched.

**Exports.** Copy the selection link under the map. The page has no share card.

The monthly table downloads a UTF-8 CSV with a BOM. It includes all available
months for the chosen scope in chronological order, with radiance in nW/cm²/sr
and lit share and coverage as fractions. National rows retain manifest precision
and a point lit share, and are available without the grid. Governorate rows
use decoded estimates and lit share bounds once the regional series is ready.
Missing measurements are empty, and observed zeros remain numeric. Each row
carries the source DOI, generation timestamp and packed grid digest.

**Refresh.** Follow [the continuity refresh workflow](#stage-and-review-a-continuity-refresh)
to publish the manifest and its matching packed grid. Run
`node scripts/atlas/build-nights-places.mjs` against the release grid and local
Atlas boundaries. Review any gap or overlap reported by coordinate, then run
`npm run test:js -- scripts/atlas/build-nights-places.test.ts resources/js/Pages/Atlas`
before shipping. Check the packed asset length and digest, revisit the reviewed
last month and exclusion, and open the exported CSV against the matching table. The latest available date and trend scale follow the manifest.


### Stage and review a continuity refresh

Use a Python environment with `numpy`, `h5py`, and `httpx[http2]`. Install
`matplotlib` for the overlap figure. The screen and data export use the
published release manifests. All acquisition and checks happen offline from
the browser. Set `EARTHDATA_TOKEN` or store it in
`~/.config/syrianzone/earthdata.token` for downloads. For local granules,
repeat `--hdf-dir` to read several directories without credentials.

```bash
python scripts/atlas/build-nightlights.py --product vnp46a3 --start 2024-01 --end 2026-10 --pilot --output /tmp/nights-suomi-pilot
python scripts/atlas/build-nightlights.py --product vj146a3 --start 2024-01 --end 2026-10 --pilot --output /tmp/nights-noaa20-pilot
python scripts/atlas/build-nightlights.py --compare /tmp/nights-suomi-pilot /tmp/nights-noaa20-pilot --holdout 2026 --review /tmp/nights-pilot.json
python scripts/atlas/build-nightlights.py --validate /tmp/nights-noaa20-pilot
```

The audit checks the calendar, both tiles, granule dates, collection, satellite,
instrument, coordinates and field units. The reader uses each field's HDF5
encoding and verifies the returned HTTP range before passing bytes to h5py.
It reads the window intersecting Syria's overview cells.
A tile needs usable good observations over its Syrian footprint. National
coverage must reach 90%. The report records regional coverage, quality counts,
chosen files and other candidate revisions. Source-read failures and missing
tiles appear as gaps with their causes. Each cache entry identifies its inputs,
including source revisions, frame, mask, method and processor version.

After the pilot, stage Suomi NPP from `2018-01` to `2026-10` with monthly
sampling. Stage NOAA-20 over its full calendar by omitting `--start`, `--end`
and `--pilot`. Then compare those two stages with the same held-out year.
The report and PNG use the original unadjusted cell means on common dates and
cells. The report groups absolute differences, coverage, threshold crossings
and quality mix by governorate, season and brightness band. It also includes
the coast, the 40°E junction, and separate held-out-year measurements.

NOAA-20 publication requires a complete overlap report generated from the
same staged release. Review its figures, gap reasons and held-out year, then use
`--product vj146a3 --promote /tmp/nights-noaa20-full --review /tmp/nights-overlap.json`.
Promotion checks the current baseline, writes and verifies each digest-named
asset, saves the previous manifest to the stage and atomically replaces the
published manifest. Keep old assets available. To roll back, restore the saved
manifest atomically and leave the assets in place for pages that used the newer
release. The public route currently defaults to the Suomi NPP archive.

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
