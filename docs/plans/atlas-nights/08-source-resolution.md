# 8 · Recover the detail already in the source

**Highest visual payoff after fitting the map.** Keep the compact grid for time travel. Let «تفاصيل أدق» reveal a single paused month on the original sampling grid. This requires a new offline build and optional static assets. It does not require a new sensor.

![Aleppo and surroundings, January 2026. The current roughly 0.04 degree grid on the right and the original 15 arcsecond sampling on the left use the same extent and colour lookup.](figures/aleppo.png)

Both plots come from actual January 2026 measurements. The small clusters in the finer view were lost when the generator averaged about 92 contributing samples per inside display cell. Upscaling the packed bytes cannot recover them. The original sampling interval is 15 arcseconds according to the [NASA product guide, table 11](https://ladsweb.modaps.eosdis.nasa.gov/api/v2/content/archives/Document%20Archive/Science%20Data%20Product%20Documentation/Black-Marble_v2.0_UG_2024.pdf#page=24). It does not establish street-level accuracy.

![National detail study for January 2026 using the source grid and the same six geographic anchors.](figures/source-grid.png)

## Measured pilot

Read the January pair identified in [packet 9](09-quality-and-precision.md). The national window on the source coordinate vectors is 2,661 × 1,814 samples. A single row-major uint8 plane encoded with the current LUT, masked by the parent cells and compressed with zlib level 9 took **131,952 bytes**. The decoded plane takes 4,827,054 bytes. This is one experiment. Measure busier months before choosing a storage budget.

The plots use the source positions returned by the files, nearest sample lookup, the existing coarse national mask and the proposed warm ramp. The Aleppo plot spans 0.84° of longitude around the packet 6 anchor. The single-month picture is a feasibility study. Validate pixel registration and replace the coarse mask before shipping.

## Offline build

1. Add an opt-in detail output to `scripts/atlas/build-nightlights.py` during source extraction. Use staged output as specified in [packet 10](10-source-continuity.md). Do not reconstruct from cached monthly bytes. Preserve the existing national products unchanged. Read only the required fields and window per tile.
2. Check the coordinate arrays for orientation, spacing and the 40°E seam. Confirm whether values locate cell corners or centres against grid metadata and a trusted HDF reader. Test independently projected landmarks. Resolve any half-cell offset once in the builder. Do not shift the legacy statistics without a versioned correction.
3. Build a static inside mask at the finer resolution from the same boundary source, including polygon holes. Keep exterior transparent, inside missing hatched and real zero valid. Encode by the current LUT after masking. Record dimensions, sample origin, coordinate steps, row order, mask version, product, month, encoding, full digest and bytes. Use immutable content-addressed asset paths.
4. Start with January 2026 for reproduction and the newest accepted month for the actual demo. Add January 2016, June 2025 and October 2012 for contrast and transfer measurements. Publish the availability list in a compact optional manifest. Set a provisional 600 KiB packed budget per month. If large months exceed it, measure geographic chunking before adopting it. Report median, maximum, total storage and build duration before filling the whole archive.

## Interaction

- Show the detail action only where available, with the transfer size. A single request on explicit activation freezes playback and keeps the selected location. While waiting leave the overview visible, labelled as such. Switch atomically to the fine raster, keep borders registered, and show «تفاصيل شبكة المصدر». On error, retain the overview, offer retry and preserve B.
- The most important movement is a deliberate zoom toward the selected place. Use the same fitted camera for both grids. Give readers zoom in, zoom out, reset and keyboard pan. Keep page scrolling available outside explicit zoom controls. Cap enlargement when one source sample reaches about 4 CSS px. Under reduced motion switch immediately. Render only the visible source window to a bounded output canvas. Avoid a full DPR-scaled RGBA copy of the country.
- Keep the headline and time series explicitly labelled as the original overview statistics. The fine layer is visual context. Starting cell inspection returns to the overview, outlines the coarse cell and labels its size. Switching month, playing, comparing, entering recurrence or exporting returns to the overview with a visible explanation. Never put two resolutions on opposite sides of the comparison grip.
- Cache at most two decoded planes. Abort stale requests, reject mismatched hashes and release buffers on navigation. A link can preserve the place and date. Require explicit download on the recipient's device. No source requests on first paint.

## Acceptance

Check the Aleppo crop at both resolutions, the coast, the tile junction, border holes, an artificial missing block and a high-radiance cell. Project the same known coordinates through both cameras with less than one displayed source-cell registration error. Verify identical national stats before and after the switch. Rapidly change dates on a throttled connection and confirm no stale image is ever labelled as the new month. Show transfer and memory traces on mobile before rolling out more dates.
