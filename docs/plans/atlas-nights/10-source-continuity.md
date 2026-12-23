# 10 · Keep the record usable after Suomi NPP

**Priority for any refresh.** Keep the published VNP46A3 baseline through October 2026. Evaluate NOAA-20 as a separately identified continuation. A permanent exception for one month cannot resolve an instrument transition.

## What changed

[NOAA's October 19 notice](https://www.nesdis.noaa.gov/news/update-2-cessation-of-suomi-national-polar-orbiting-partnership-s-npp-data-users-november-02-2026-1300-utc-and-decommissioning-issued-october-19-2026-1400-utc) announced the end of Suomi NPP delivery on November 2, 2026. [NOAA’s October 30 update](https://www.nesdis.noaa.gov/news/update-3-cessation-of-suomi-national-polar-orbiting-partnership-s-npp-data-users-november-02-2026-1540-utc-and-decommissioning-issued-october-30-2026-1400-utc) revised the cutoff to 15:40 UTC. [NASA LAADS](https://ladsweb.modaps.eosdis.nasa.gov/alerts-and-issues/199913) recommended transitioning to other platforms. Check notices again when publishing a refresh.

The generator currently calls November 2026 incomplete or corrupt. The available western tile `VNP46A3.A2026305.h21v05.002.2026317182821.h5` opens successfully. Its entire snow-free all-angle quality field had 2,887,407 poor, 62,405 gap-filled and 2,810,188 fill pixels. No quality-0 pixels were present. The observation counts ranged from 0 to 2. This is a whole-tile check covering one of two required files. Record an incomplete observation period and avoid claiming file corruption without a failed integrity check.

[NASA's NOAA-20 VJ146A3.002 product page](https://ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/products/VJ146A3) lists a monthly record from 2018, archive set 5200 and DOI `10.5067/VIIRS/VJ146A3.002`. That provides overlap for testing. Availability and quality of any particular Syria month must be verified before publication.

## Make the existing builder safe to refresh first

| Current behaviour in `scripts/atlas/build-nightlights.py` | Implementation task |
|---|---|
| Token read at module import | Resolve credentials only in the network command. Allow offline tests, validation and packing without a token. |
| First matching link wins. Missing tiles and some missing statistics disappear from the result. | Build an expected calendar per product. Parse acquisition date, tile, collection and production revision. Choose the latest verified revision deterministically. Record duplicates, omissions and rejection reasons. |
| Metadata keyed by filename, aggregates by month | Include platform, collection, source revisions, frame, mask, algorithm and method version in cache identity. Record the chosen inputs. Reject stale entries. |
| Chunk shape shared across fields and manual zlib decode | Track dtype, endianness, chunk layout, fill, scale and HDF filter pipeline per field. Compare each returned range with the expected offset and length. Use a standard reader for unsupported layouts. Unread values must remain missing. |
| Short date runs overwrite the canonical grid. The manifest is replaced separately. | Require a staging directory for subsets. Emit immutable digest-named assets first. Verify all bytes, then promote the complete manifest atomically. Retain the previous assets for cached HTML and rollback. |

Generate a compact release report with product, DOI, file IDs, coverage dates, accepted months, gaps, full digests, quality counts and before/after differences. Generate method copy from this report. `EXCLUDED_MONTHS` currently removes records before `skipped_months` is populated. Preserve the reason even if a listing is absent. Treat incomplete edge months, including the first acquisition month, as a specific review case.

## Qualify the successor on common dates

1. Parameterise the current provider for `VNP46A3` and `VJ146A3`. Reuse geometry, variable definitions, QA checks, threshold and packing. Verify filenames, instrument attributes, required tiles, coordinates and units from the files. Never infer platform solely from year.
2. Pilot matching January, April, July and October records in multiple years, then evaluate every available overlap month. Include low-signal areas, Damascus, the coast and the 40°E junction. Run [quality checks](09-quality-and-precision.md) first. Reject an absent tile, failed field read, incomplete time window, no good observations across a required tile's Syrian footprint or coverage below the existing national 90% rule. Report weaker regions even when the national test passes.
3. Match valid cells and calendar dates. Report common coverage, mean and median paired differences, lit-share percentage-point difference, threshold disagreement and quality mix by governorate, season and brightness band. Include absolute units near zero. Plot both records over the overlap and flag persistent offsets. Validate results on a held-out year. Keep unadjusted values. Any proposed calibration needs a documented method, review and independent validation.
4. Ship two labelled records if the successor passes its own data checks. Put «القمر الصناعي» in the source disclosure and the active instrument beside the month. When switching, retain the same month if available or explain the replacement. Restrict automated comparisons, recurrence and change headlines to one product at a time. Never fill gaps silently from a different satellite. If the pilot fails, keep the current archive readable with its actual last date and explain the gap.


## Quarterly pilot results

The January, April, July and October pairs from 2024–2026 passed the two-tile
checks. There were 11,633 common Syrian cells in each pair. The 2024–2025
pilot and the held-out 2026 dates both flagged lower NOAA-20 mean radiance and
lit share. July 2025 had the largest paired mean difference
(−0.2775 nW/cm²/sr) and lit-share difference (−25.28 percentage points).
October 2026 differed by −0.09383 nW/cm²/sr and −4.72 percentage points.
The separately staged NOAA-20 November 2026 also passed, with no Suomi NPP
pair.

![Unadjusted VIIRS radiance from NOAA-20 and Suomi NPP on the same Syrian grid cells for the 12 quarterly pilot dates](figures/continuity-pilot.png)

The complete monthly overlap is the remaining qualification step for NOAA-20
publication. The public page uses the Suomi NPP archive through October 2026.

## Integrate and verify

- Default legacy URLs without `series` and with explicit dates to the Suomi NPP archive. New shared URLs carry `series=vnp46a3` or `series=vj146a3`. The bare route may default to the newest approved record once its full data and UI are ready. Keep a direct route back to the historical comparison. SSR must use the selected default's own summary. Fetch only one active grid. Cancel older loads when switching.
- Update the manifest types, controller, SSR fixture, static SEO description, source note, disclosures, export provenance and [module](../../modules/atlas.md) together. Preserve the canonical route and a single page card. Keep historical fixtures tied to their specific product and digest. No browser NASA requests.
- Simulate a revised granule, a partial run, an empty listing, a broken range, token absence offline, a cache hit for the wrong product, a month in only one record and a failed promotion. Confirm the old manifest still resolves after rollback. Run the [release checklist](04-share-and-release.md#release-checks) on both records and demonstrate an old October comparison link.
