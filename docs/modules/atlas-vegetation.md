# Atlas vegetation cover

Canonical route: `/atlas/vegetation` (`/ghars/vegetation` 301-redirects; deep links `?v=&m=&u=&f=&c=&cls=`) · Page: `Pages/Atlas/Vegetation.tsx` · Controller: `App\Http\Controllers\AtlasController::vegetation`

Syria's vegetation cover, dekadal crop/drought monitoring, and 2001–2025
historical trends on the [atlas](atlas.md)'s drawing. It moved from
`/ghars/vegetation` so all spatial maps of Syria share one drawing, one
governorate focus zoom, one comparison tray and one navigation hub, while
`/ghars` links directly into it.

The page has no props, no database table and no API: every figure is a
committed file (`resources/data/atlas-vegetation.json`) and its raster assets
live under `public/assets/atlas/vegetation/`.

## What it shows

| Part | Data | Where |
|---|---|---|
| Land cover raster, governorate areas, GIEWS indicators, historical trends | FAO Land Cover Syria 2024 (CC BY 4.0), FAO GIEWS ASIS, GFW / FAO FRA, World Bank / Dynamic World / MODIS | `resources/data/atlas-vegetation.json` |
| Static overview PNG & grayscale class-ID grid (`1178 × 871`) | Derived from FAO Land Cover Syria 2024 | `public/assets/atlas/vegetation/syria-landcover-2024{,-grid}.png` |
| Types, condition classification rules, presets, URL class filter | | `Domain/atlas/vegetation/data.ts` |
| Measures, breaks, values, ranking (`AtlasIndicator` compatible) | | `Domain/atlas/vegetation/measures.ts` |
| UTF-8 BOM CSV export | | `Domain/atlas/vegetation/csv.ts` |
| Page, raster underlay hook, legend, unit card, compare tray, sections | | `Pages/Atlas/Vegetation.tsx`, `_components/vegetation/*` |

The drawing is the atlas's own `AtlasMap`. In **الغطاء الأرضي (2024)** mode,
the FAO raster is projected into the `1000 × 831` Atlas frame via `project()`,
clipped to Syria's `outline` as `underlay`, and stays aligned through focus
zooms and scale-bar updates. Clicking any point on the map selects the
governorate and inspects the underlying pixel class via `unproject()`. In
**توزيع المحافظات** and **الحالة الراهنة** modes, the map renders native
Atlas choropleths with `AtlasLegend`, `UnitList`, `VegetationUnitCard`, and a
three-governorate `VegetationCompareTray`.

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
  14 governorates, ranking, legend labels, URL filter round-trip, CSV export.
- `Lib/atlasPalette.test.ts`: `--atlas-veg-1…5` across all 14 themes.
- `Pages/serverRendering.test.ts`: SSR renders one `<h1>`, one `<main>`, the
  map, table, historical figures and sources.
- `tests/Feature/Atlas/AtlasVegetationPageTest.php`: `/atlas/vegetation`,
  `Dataset` JSON-LD with CC BY 4.0 licence, Atlas breadcrumb, 301 redirect from
  `/ghars/vegetation`, and navigation migration parity.
