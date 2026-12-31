# 3 · Follow a governorate through the years

Build on [the comparison view](02-comparison.md). A reader should be able to pick Aleppo on the map, see the figures change to Aleppo, and scan all 15 Octobers in this record without dragging through 178 months. Keep the selected dates through every change of place.

## 1. Make a small index from local files

Add an offline builder beside `scripts/atlas/build-geometry.mjs` with a deterministic test. It should work with the existing packed grid and manifest, including on a machine without NASA access.

1. Read the grid bounds, rows and columns. For row `r`, column `c`, look up the centre at `[west + (c + 0.5) × cell_lon, north − (r + 0.5) × cell_lat]`. Check frame size against `resources/data/atlas-map.json`. Use `polygonIndex` from `scripts/atlas/lib/geometry.mjs` for both `public/assets/population/syria_border.geojson` and `storage/app/seed_data/atlas/districts.geojson`.
2. Intersect with the national border. Collapse district hits by `properties.governorate`. Require one unique known slug for every inside centre. Report coordinates for gaps or overlaps and fail the build so the boundary mismatch can be reviewed. Use row-major offsets. Keep no-data codes independent from geography.
3. Emit a versioned, compact lookup under `resources/data/`, for example row runs of `[startOffset, length, governorateIndex]` with the ordered slug list and grid signature. Load it via a dynamic import on first place selection. Avoid shipping raw polygons, 178 masks or an enlarged Inertia prop. Validate the signature against the active frame before use. Cache successful loads and allow retry after failure.
4. Regenerate in a test and compare with the committed output. Check non-overlap, bounds, round-trip expansion, holes, multi-polygons and all 14 governorates. The current frame produced the following counts using the repository lookup. Compare the union with the national mask and every month's valid codes.

| Governorate | Cells | Governorate | Cells |
|---|---:|---|---:|
| Aleppo | 1,260 | Homs | 2,632 |
| Damascus | 6 | Idlib | 346 |
| Daraa | 232 | Latakia | 150 |
| Deir ez-Zor | 1,531 | Quneitra | 108 |
| Hama | 697 | Raqqa | 1,100 |
| Hasakah | 1,464 | Rural Damascus | 1,601 |
| Sweida | 391 | Tartus | 115 |

The current total is 11,633, with no gaps or duplicate governorate assignments. Keep a test for this frame. If boundaries or resolution change, review the new report before updating the fixture.

## 2. Scope the whole reading

- Read Arabic names and slugs from `Domain/geography/governorates.ts`. Add one labelled picker with «كل سوريا» and all 14 choices using the shared select or the Atlas list pattern. Route it and pointer hits on `ATLAS_MAP.governorates` through one selection handler. Keep SVG paths hidden from assistive technology and unfocusable. The picker is the full keyboard equivalent and lets a reader select tiny Damascus.
- Outline the selected shape with two contrasting strokes. Keep its Arabic name in the reading column. For a closer view apply the same bounded transform to the SVGs and raster layers, with the reveal clip outside the transformed group. Use the existing focus boxes. The Atlas helpers assume `xMidYMid slice` and Nights uses `meet`. Map through the actual fitted rectangle and test alignment before reusing transforms. Cap enlargement at 3× and retain context. A brief 180ms position transition is enough. Under reduced motion switch instantly.
- Pause on selection. A local loading state should name the requested place while withholding national numbers from regional labels. Discard stale responses after a rapid change. On failure keep retry and «كل سوريا». Escape clears the place when no picker or dialog is open. Preserve A, B and view. Link back to `/atlas?u=gov:aleppo&f=aleppo` using the active slug. Have the existing Atlas Nights link carry `gov` when a governorate is focused.
- For each month iterate the selected offsets against `codesForMonth`. Exclude 255, include zero, read radiance from `lut.values` and calculate the approximate unweighted mean and maximum. Show valid / total cells. For lit share show a lower and upper bound using the [uncertain bin rule](02-comparison.md#count-only-changes-the-grid-can-distinguish). The lower bound counts definitely lit cells, the upper adds uncertain cells. Divide each by the valid count. Use «تقدير من الشبكة» beside regional figures. Leave missing values blank with an Arabic explanation. Keep national summary values from the original manifest.
- Cache the series per active grid and slug. The slider indexes it without rescanning all months. Update trend, labelled scale, comparison counts, summary, table, URL and export together. If reporting a change between regional share intervals, use `[B.low − A.high, B.high − A.low]` in percentage points. Suppress directional claims if the interval contains zero.
- For Damascus print «تمثّل دمشق 6 خلايا فقط في هذه الشبكة. لا يمكن تمييز الأحياء.» using the actual count. Keep the cell count visible for every place. Avoid neighborhood labels, rankings and inferences about households.

## 3. Show the same month across years

Add a native disclosure below the stage, «تشرين الأول عبر السنوات», using B's month name. Its contents are a contact sheet of actual measurements. Comparing the same calendar month makes seasonal context easier to inspect.

- Use one compact map per year, oldest at RTL start. Use 5 columns on wide screens, 3 on tablets and 2 on phones. Reuse the same extent, outline and radiance scale for every image. For a governorate use its same crop every year. Give the thumbnails a common dark ground, the year and mean as text, and a visible shape plus text for A and B. Keep missing years as labelled gaps.
- Render only when opened. Reuse the frame painter at thumbnail resolution and one shared decode. Cache by year-month, focus and grid version. Cancel pending work on close or change. Keep one shared legend. Avoid full-resolution canvas instances for every year.
- Make the year a single named button that sets B and pauses. With A active it remains pinned unless the reader chooses A, following packet 2. Use a visible «العودة إلى الخريطة» link. Keep focus on the chosen year and announce the new reading once. If a thumbnail fails, leave its text and button operable.

## Acceptance

Open `/atlas/nights?month=2026-10&base=2012-10&view=change&gov=aleppo` on the current snapshot. These are regression expectations calculated from the packed grid. Compute them at runtime.

| Aleppo governorate | Expected result |
|---|---|
| Approximate mean in A and B | 0.8647 and 0.9564 nW/cm²/sr |
| Below to above, above to below | 194 and 92 cells |
| Above in both, below in both | 362 and 581 cells |
| Uncertain, missing | 31 and 0 cells |
| Sum | 1,260 cells |

Use the two directions in a single sentence beside the map, for example «في محافظة حلب، ارتفعت الإضاءة فوق العتبة في 194 خلية وانخفضت دونها في 92 خلية.» Show the uncertainty count on the next line. Generate the sentence from the selected pair, with a separate zero-crossings case. A swapped pair should reverse the sentence as well as the map.

Select Aleppo by pointer and keyboard, switch to Damascus, then return to Syria mid-comparison. Check the URL, crop, masked cell counts, figures and timeline at each step. Sum the regional crossing counts for the October pair and reconcile each class to packet 2. Verify a missing October, an all-missing region, a rejected lookup import, a deep link with a stale slug and 15 rendered October choices on this snapshot. Run [the release checks](04-share-and-release.md#release-checks).
