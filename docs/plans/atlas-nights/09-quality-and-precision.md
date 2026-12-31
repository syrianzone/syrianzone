# 9 · Preserve the evidence behind each colour

Run this data track alongside the design work. The current generator averages accepted observations and packs each mean into one byte. Its `valid_share` is 1.0 in all 178 months. That only proves each inside display cell had at least one accepted source sample. Readers need to know how much of a month rests on poor or historical inputs.

## Reproduce the January pilot

Use [NASA VNP46A3 Collection 2](https://doi.org/10.5067/VIIRS/VNP46A3.002) and the [Black Marble v2 guide, tables 11–12 and Appendix C](https://ladsweb.modaps.eosdis.nasa.gov/api/v2/content/archives/Document%20Archive/Science%20Data%20Product%20Documentation/Black-Marble_v2.0_UG_2024.pdf#page=29). The two locally available January files used for the reference studies were `VNP46A3.A2026001.h21v05.002.2026041165425.h5` and `VNP46A3.A2026001.h22v05.002.2026041165459.h5`. Use these IDs for reproduction. Keep HDF5 downloads and credentials outside the repository. CI should use a tiny synthetic tile pair.

Read the full fields through h5py as a reference independent of the range reader. Reuse the current frame, rounded coordinate vectors, national centre mask and accepted values. Map to the same parent cell by flooring each fractional row and column. Recompute each cell's arithmetic mean and then apply the generator's log rounding. Results from these two files follow.

| January 2026 check | Measured result |
|---|---:|
| Accepted source pixels in the coarse national footprint | 1,068,284 |
| Good / poor / historical gap fill | 1,066,148 / 1,208 / 928 |
| Display cells with at least one poor input / at least one gap-filled input | 139 / 37 |
| Display cells with no good inputs | 7 |
| Mean across 11,633 accepted cell means | 0.2935813 |
| Mean using good inputs only across 11,626 remaining cells | 0.2940875 |
| Differences from the shipped January frame under the existing method | 0 codes |
| Cells reaching 0.5 before encoding | 1,137 |
| Cells in ambiguous bin 99 / actually reaching 0.5 within that bin | 47 / 9 |

The two means have different denominators. A sensitivity report should also compare methods on their common footprint. Reproduce this sample before changing geography, source policy or rounding. It cannot certify the other months.

## First improvement · keep the exact threshold outcome

1. In `process_month_bytes` store `valid_cells & (mean >= threshold)` **before** quantisation. Pack one bit per row-major cell using a documented bit order, zero padding and the existing valid mask. 52,542 cells require 6,568 bytes per month before compression. The threshold is an editorial definition, never a NASA quality flag. Store its value and units in the manifest.
2. Version the data contract. Keep the existing grid for radiance colour. Publish an optional compressed bit plane with ordered dates, dimensions, method, matching grid digest and its own full SHA-256. Fetch it only for an analysis that uses it. Older manifests or failed validation fall back to the [interval classifier](02-comparison.md) with an explicit approximate label. Never mix an exact month with an approximate one within a comparison.
3. Reconcile one-bit counts against each national `lit_share` at its original rounding precision. For valid codes outside the ambiguous bin require agreement with the bin classifier. In the January example all 47 ambiguous decisions become known. This resolves storage loss only. Observation quality remains a separate property.
4. Calculate governorate means, maxima, valid counts and threshold counts from the pre-quantisation cell grid using [the same footprint](03-places-and-years.md). Store a compact regional series separately. On success use it consistently in the table, timeline and CSV. Add a `prequantized_grid` method label. Preserve the decoded fallback. Qualify precision by the grid size and aggregation rule.

## Second improvement · show how well the month was observed

For the selected `AllAngle_Composite_Snow_Free` read its matching fields, verifying the actual file attributes. The guide defines quality 0 as more than three observations, 1 as three or fewer, 2 as filled using historical data, and 255 as fill. Keep the monthly semantics separate from daily quality flags.

| Field | Keep | Reader benefit |
|---|---|---|
| `_Quality` | Counts per parent cell for each class and missing. Among accepted inputs report good, poor and gap-filled shares. | «ما جودة الرصد؟» shows where to be cautious. |
| `_Num` | Distribution of observation counts among eligible source pixels, excluding fill 65535. Preserve zero. | Show the median and its denominator. Summing counts across space would count the same nights many times. |
| `_Std` | Median of valid per-pixel temporal standard deviations, excluding fill and recording eligible count. | A method note about variability within the composite. Do not call it a confidence interval. |

- Keep the headline series on its existing method. Add one expandable evidence row with percentages and a concrete Arabic explanation, «استُكملت بعض القيم من رصد سابق». On demand, mark cells with no good input using an outline pattern over the selected month. Offer a table by governorate with exact counts. Distinguish an unavailable quality layer from zero affected cells.
- Trial good-only readings in the offline report first. Report matched-cell change and lost coverage for all months and territories. Only add a reader-facing quality filter once all linked surfaces can switch together, including the scale description, series, pair, URL and export. Never count unavailable cells as dark.
- For outliers run a review table with median, upper percentiles, maximum, top 1% share of the sum, fraction of zero cells and quality composition. Check June 2025's 81.62% lit share and April 2017's maximum of 1,297.505 against both tile inputs and surrounding months. Keep authentic peaks. Exclude only documented source or processing failures. The figures alone cannot identify causes.

## Acceptance

Test a real zero, unknown quality, missing companion chunk, all gap-filled, mixed-quality parent, no valid inputs, exactly 0.5, byte-boundary padding, truncated assets and swapped dates. Require every source pixel to have exactly one accounting category. Recreate both pilot tables, compare methods by month, record the data version and run [release checks](04-share-and-release.md#release-checks).

## Verification record

The version 2 snapshot publishes evidence for 10 months. All 10 reproduced every
shipped radiance code and reconciled with the original national lit shares.
The overview still covers 178 months. The other 168 retain the decoded
fallback, and their quality reports await a full source backfill.

| January 2026 source check | Reproduced |
|---|---:|
| Accepted source pixels | 1,068,284 |
| Good / poor / historical | 1,066,148 / 1,208 / 928 |
| Missing / unknown | 2 / 0 |
| Cells with poor inputs / historical inputs | 139 / 37 |
| Accepted cells with no good inputs | 7 |
| Median observation count / eligible pixels | 20 / 1,068,286 |
| Median temporal standard deviation / eligible pixels | 0.2302641 / 1,067,356 |

| January 2026 cell precision check | Reproduced |
|---|---:|
| Mean across 11,633 accepted cells | 0.2935813 |
| Mean using good inputs across 11,626 cells | 0.2940875 |
| All-input mean on the same 11,626 cells | 0.2937249 |
| Matched good-only change | +0.0003626 |
| Lost coverage in the good-only trial | 7 cells (0.0602%) |
| Differences from the shipped frame | 0 codes |
| Cells at or above 0.5 | 1,137 |
| Ambiguous bin cells / at or above 0.5 | 47 / 9 |

Means and temporal standard deviation use nW/cm²/sr. The offline JSON
records matched-cell comparisons and lost coverage for Syria and all
governorates for each audited date.

| Month | Cells at threshold | Ambiguous / above threshold within bin | Matched good-only change (nW/cm²/sr) | Cells lost |
|---|---:|---:|---:|---:|
| 2012-10 | 2,616 | 94 / 26 | +0.0006818 | 0 |
| 2016-01 | 451 | 10 / 5 | -0.0046555 | 0 |
| 2017-03 | 673 | 28 / 9 | -0.1249920 | 0 |
| 2017-04 | 751 | 27 / 10 | -0.1224701 | 0 |
| 2017-05 | 734 | 19 / 6 | -0.0361853 | 0 |
| 2025-05 | 3,030 | 142 / 49 | +0.0003872 | 0 |
| 2025-06 | 9,495 | 95 / 36 | +0.0023110 | 0 |
| 2025-07 | 3,898 | 178 / 56 | +0.0002335 | 0 |
| 2026-01 | 1,137 | 47 / 9 | +0.0003626 | 7 |
| 2026-10 | 2,497 | 79 / 23 | +0.0010117 | 0 |

| Reviewed month | Lit share | Median | P95 | P99 | Max | Top 1% share of sum | Zero cells | Good / poor / historical source pixels |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2017-03 | 5.79% | 0.000 | 0.632 | 3.718 | 1239.054 | 86.27% | 78.98% | 1,067,959 / 303 / 5 |
| 2017-04 | 6.46% | 0.000 | 0.743 | 4.304 | 1297.505 | 79.16% | 78.90% | 1,068,067 / 209 / 0 |
| 2017-05 | 6.31% | 0.000 | 0.707 | 3.782 | 667.388 | 70.74% | 76.45% | 1,068,128 / 149 / 3 |
| 2025-05 | 26.05% | 0.046 | 1.565 | 5.999 | 283.497 | 33.83% | 38.30% | 1,067,718 / 556 / 5 |
| 2025-06 | 81.62% | 0.940 | 2.107 | 6.895 | 223.028 | 16.51% | 5.36% | 1,063,319 / 4,932 / 7 |
| 2025-07 | 33.51% | 0.134 | 1.672 | 6.542 | 227.105 | 30.35% | 37.59% | 1,067,834 / 380 / 13 |

Both tile inputs reproduced the reported outliers and the adjacent months on
the same footprint. The accepted source maxima in April were 32,310.027 and
738.036 nW/cm²/sr in h21v05 and h22v05, respectively. June's two tiles
contributed 690,110 and 229,452 accepted pixels at or above 0.5 before
parent aggregation. The national figures retain both peaks. The records give
the granule IDs and tile-level quality composition for further review.

The optional threshold and regional downloads are 5,798 and
3,462 bytes packed, respectively. January's quality download is
1,969 bytes packed. The initial national view makes none of these requests.

The verified October comparison counts 751 downward crossings and 632 upward
crossings. The approximate interval comparison still applies if either
month's bit plane fails validation.

The release gate passed with 1,211 JavaScript tests and 3,246 PHP tests.
The five Python source tests passed locally, including the synthetic tile
pair. Chrome checks covered the lazy quality download, seven outlined
January cells, exact October comparison, regional CSV and fallback after a
truncated threshold asset. The page fit at 320, 390, 768, 1024 and 1440 pixels.
Axe reported zero violations on Atlas Nights, the open mobile quality panel
and the exact desktop comparison. The public sweep audited 77 of 89 routes,
reported three violations elsewhere and could not load 12 routes.
