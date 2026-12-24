# Atlas vegetation cover

Canonical route: `/atlas/vegetation` (`/ghars/vegetation` 301-redirects; deep links `?v=&style=&m=&u=&f=&c=&cls=&ym=&b=&a=&cm=&sp=`) · Page: `Pages/Atlas/Vegetation.tsx` · Controller: `App\Http\Controllers\AtlasController::vegetation`

Syria's vegetation cover, NASA MODIS NDVI time series (2012–2026), before/after
satellite comparison, dekadal crop/drought monitoring, and 2001–2025 historical
trends on the [atlas](atlas.md)'s drawing. It moved from `/ghars/vegetation` so
all spatial maps of Syria share one drawing, one governorate focus zoom, one
comparison tray and one navigation hub, while `/ghars` links directly into it.

The page has no props, no database table and no API: every figure is a
committed file (`resources/data/atlas-vegetation.json`,
`resources/data/atlas-vegetation-ndvi.json`) and its raster assets live under
`public/assets/atlas/vegetation/`.

## What it shows

| Part | Data | Where |
|---|---|---|
| Land cover raster, governorate areas, GIEWS indicators & 2012–2025 annual history, historical trends | FAO Land Cover Syria 2024 (CC BY 4.0), FAO GIEWS ASIS, GFW / FAO FRA, World Bank / Dynamic World / MODIS | `resources/data/atlas-vegetation.json` |
| Static overview PNG & grayscale class-ID grid (`1178 × 871`) | Derived from FAO Land Cover Syria 2024 | `public/assets/atlas/vegetation/syria-landcover-2024{,-grid}.png` |
| Dynamic NDVI time series (`2012–2026`, 32 frames) | NASA Terra MODIS `MOD13A1` v061 (`500 m` 16-day NDVI, filtered by `500m_16_days_pixel_reliability` codes `0`/`1`, via Planetary Computer STAC) | `resources/data/atlas-vegetation-ndvi.json`, `public/assets/atlas/vegetation/ndvi-*.bin` |
| Refresh scripts & QA tests | FAO GIEWS CSV pull, MODIS COG grid builder & pixel-reliability unit test | `scripts/atlas/fetch-vegetation-giews.py`, `scripts/atlas/build-vegetation-ndvi.py`, `scripts/atlas/test_build_vegetation_ndvi.py` |
| Types, condition classification rules, presets, URL class filter | | `Domain/atlas/vegetation/data.ts` |
| MODIS NDVI manifest, decoder, cartographic & diverging palettes, compare presets | | `Domain/atlas/vegetation/ndvi.ts` |
| Measures, breaks, values, ranking (`AtlasIndicator` compatible) | | `Domain/atlas/vegetation/measures.ts` |
| UTF-8 BOM CSV export | | `Domain/atlas/vegetation/csv.ts` |
| Page, raster/NDVI hooks, swipe divider, timeline/compare controls, legend, unit card, compare tray, sections | | `Pages/Atlas/Vegetation.tsx`, `_components/vegetation/*` |

The drawing is the atlas's own `AtlasMap`, with `underlay` supporting a render
callback (`({ splitX }) => ReactNode`) so before/after swipe splits stay locked
to the active focus zoom. Four top-level views share the same stage and sidebar:

1. **الغطاء الأرضي (2024)** (`v=landcover`): toggles inline between the 10m FAO
   satellite raster (`style=raster`, with click-to-inspect pixel class via
   `unproject()`) and governorate choropleths (`style=choropleth`).
2. **الاخضرار عبر الزمن** (`v=ndvi`): animates NASA MODIS `MOD13A1` NDVI across
   peak spring frames (`2012–2026`) and recent monthly frames (`2025–2026`),
   updating the governorate ranking and pixel readout as you scrub (`?ym=`).
3. **مقارنة قبل وبعد** (`v=compare`): compares any two MODIS dates with either
   a zoom-locked draggable swipe curtain (`cm=swipe`, `?b=&a=&sp=`) or a
   diverging `Δ NDVI` change map (`cm=delta`), plus four curated presets and
   governorate change rankings.
4. **الحالة الراهنة** (`v=condition`): FAO GIEWS / ASIS dekadal vegetation
   health choropleth with a 2012–2025 annual `MVHI` sparkline per governorate.

All four views share `UnitList`, `VegetationUnitCard`, and the three-governorate
`VegetationCompareTray`.

## Condition levels

`resources/data/atlas-vegetation.json` → `currentCondition.governorates.<id>`
stores the FAO GIEWS ASIS indicators of the latest dekad (`vhi`, `mvhi`, `asi`,
`ndvi`) and the derived `level`. The level is determined from `asi`
(Agricultural Stress Index, % of cropland under drought stress) and `vhi`
(Vegetation Health Index, 0–1), checked in this order; the first match wins:

| Level | Rule |
|---|---|
| `severe-decline` | `asi ≥ 50` or `vhi < 0.35` |
| `notable-decline` | `asi ≥ 10` or `vhi < 0.45` |
| `major-improvement` | `vhi ≥ 0.65` |
| `above-normal` | `vhi ≥ 0.55` |
| `normal` | anything else |

Decline outranks improvement. In FAO ASIS, `vhi` is scaled against historical
minima and maxima (`0–1`, higher values indicate healthier vegetation); `mvhi`
(seasonal mean VHI) and `ndvi` are shown for context only. A `null` indicator is
skipped; with both missing the level is `normal`. The rule lives in
`vegetationConditionLevel()` (`Domain/atlas/vegetation/data.ts`) and
`vegetation.test.ts` fails if any stored `level` disagrees with it.

## Colour

`--atlas-veg-1…5` in `resources/css/app.css` represent the five condition
levels from severe decline (`--destructive` mixed with `--foreground`) through
warning and neutral to major improvement (`--success` mixed with
`--foreground`). `Lib/atlasPalette.test.ts` checks neighbouring class separation
(ΔE ≥ 0.04), 3:1 contrast of both ends against `--card`, and selection outline
visibility across all 14 themes.

## Tests

- `Domain/atlas/vegetation/vegetation.test.ts`: condition-level parity for all
  14 governorates, annual history bounds, ranking, legend labels, URL filter
  round-trip, CSV export, MODIS NDVI manifest & binary grid integrity, decoder,
  colour ramps, and compare presets.
- `Lib/atlasPalette.test.ts`: `--atlas-veg-1…5` across all 14 themes.
- `Pages/serverRendering.test.ts`: SSR renders one `<h1>`, one `<main>`, the
  map, table, historical figures and sources.
- `tests/Feature/Atlas/AtlasVegetationPageTest.php`: `/atlas/vegetation`,
  `Dataset` JSON-LD with CC BY 4.0 licence, Atlas breadcrumb, 301 redirect from
  `/ghars/vegetation`, and navigation migration parity.
