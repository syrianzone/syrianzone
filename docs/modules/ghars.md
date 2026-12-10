# Ghars — Syrian plants & home-planting guide (`/ghars`)

An educational reference to home-growable plants of Syria (herbs, fragrant
flowers, fruiting trees, climbers, indoor ornamentals, succulents and balcony
vegetables) paired with a deterministic **Home Planting Advisor**
(`/ghars/advisor`) that ranks plants from best to worst for a user's
governorate, climate zone, growing space, sunlight, goals, lifestyle, water
supply and household safety needs.

## Where things live

| Piece | Path |
|---|---|
| The plants (one row per plant: published `record`, optional `draft`, `is_hidden`, `version`) | table `ghars_plants`, model `App\Models\GharsPlant` |
| The seed a fresh database starts from, and the reviewable snapshot of what is published | `resources/data/ghars.json` (`php artisan ghars:export` rewrites it) |
| Machine-checkable sourcing, horticultural and attribution rules | `app/Services/Ghars/GharsRules.php` |
| Page props (compact cards for `/ghars`, scoring slice for `/ghars/advisor`, full record + related for `/ghars/{slug}`, highlights for governorates) | `app/Services/Ghars/GharsData.php` |
| Seed import and snapshot export | `app/Services/Ghars/GharsImporter.php` |
| Types, labels, Syrian governorate climate defaults, image helpers | `resources/js/Domain/ghars/ghars.ts` |
| Deterministic scoring & ranking engine (plus URL query state) | `resources/js/Domain/ghars/engine.ts` (`engine.test.ts`) |
| Hub, advisor and plant pages | `resources/js/Pages/Ghars/Index.tsx`, `Advisor.tsx`, `Show.tsx`, `_components/` |
| Routes (404 on unknown slug; `advisor` reserved) | `GharsController` (`/ghars`, `/ghars/advisor`, `/ghars/{slug}`) |
| Share preview, JSON-LD (`Taxon`, `ItemList`) and record card | `app/Support/Seo/Preview/Resolvers/GharsPlantPreview.php` |
| Sitemap and image-sitemap entries | `SitemapBuilder::gharsUrls()`, `ImageSitemapBuilder::gharsImages()` |
| Governorate page cross-links | `GovernorateDataService` (`ghars` prop) |
| Data & route contract tests | `tests/Feature/GharsDataTest.php`, `tests/Feature/GharsRoutesTest.php` |
| Cross-check against GBIF and Wikimedia Commons | `scripts/ghars/verify.py` |
| Copy photos to R2 | `php artisan ghars:mirror-images` |

## Open-data sources & attribution rules

1. **Primary open botanical & horticultural sources only.** Every plant carries
   at least two open/partner sources and every statement (`summaryAr`,
   `careTipsAr`, `commonMistakesAr`) cites them by index. Wikipedia is never
   cited as a source.
   - **POWO / WCVP (Royal Botanic Gardens, Kew)** — accepted scientific name and
     IPNI/POWO identifier (`powoId`).
   - **GBIF Backbone Taxonomy** — accepted Plantae `gbifKey`, family and Syrian
     occurrence cross-checks (`scripts/ghars/verify.py`).
   - **FAO EcoCrop** (`EcoCrop_DB.csv`, OpenCLIM/CGIAR mirror) — temperature
     thresholds, frost tolerance and light ranges where recorded.
   - **Plants For A Future (PFAF)** & **World Flora Online (WFO)** — additional
     open taxonomic and cultivation references.
2. **Photos & copyright.** Photos come from Wikimedia Commons under `CC0 1.0`,
   `Public domain`, `CC BY` or `CC BY-SA`, with the author and license copied
   from the file page and always displayed below the image: a compact credit
   line (`_components/PhotoCredit.tsx`) on grid cards and advisor results, and
   the full linked credit on the plant page. `ghars:mirror-images`
   mirrors them to R2 at 500, 960 and 1280 px while preserving credits.
3. **Partner data attribution (e.g. `florasyria.com`).** Every plant uses its
   canonical accepted `scientific` name and `powoId` as a stable join key. When
   partner data is contributed under a copyright-preserving agreement:
   - register the partner under `meta.partners` in `resources/data/ghars.json`,
   - tag contributed references in `sources[]` with `"partner": "<partner-id>"`.
   Both `/ghars` and `/ghars/{slug}` automatically render explicit partner
   attribution with links back to the partner's pages.
4. **Household safety.** Any plant with `care.petAndChildSafe: false` must carry
   a non-empty `care.toxicityNoteAr` (enforced by `GharsRules`), which is shown
   prominently on its detail page and surfaced as a warning when the user checks
   "children or pets at home" in `/ghars/advisor`.

## Vegetation condition levels (`/ghars/vegetation`)

`resources/data/ghars-vegetation.json` → `currentCondition.governorates.<id>`
stores the FAO GIEWS ASIS indicators of the latest dekad (`vhi`, `mvhi`, `asi`,
`ndvi`) and the `level` that colours the condition map. The level is derived
from `asi` (Agricultural Stress Index, % of cropland under drought stress) and
`vhi` (Vegetation Health Index, 0–1), checked in this order; the first match wins:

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
skipped; with both missing the level is `normal`. The rule
lives in `vegetationConditionLevel()` (`resources/js/Domain/ghars/ghars.ts`) and
`vegetation.test.ts` fails if a stored `level` disagrees with it, so when you
paste a new dekad, recompute each `level` with that function.
