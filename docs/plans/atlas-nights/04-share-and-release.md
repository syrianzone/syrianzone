# 4 · Share the evidence and verify the release

> The share card was built and then removed on December 23, 2026. Copying the link and the CSV download remain.

The copy link in [packet 2](02-comparison.md#restore-and-share-the-selection) is the default sharing action. Add the image for social sharing and the monthly series for readers who want to check the figures. Apply the release checks to each delivered packet.

## An image that makes sense away from the site

1. Reuse `Components/share/ShareImageDialog` and `BrandShareFrame`. Pause and freeze the selection when the dialog opens. Pass a `cardRevision` derived from the data version, selection and any display setting that changes the picture. Use the existing readiness, retry and error props. Wait for required fonts and a completed paint. Let the reader copy a link if rendering fails.
2. Start with a square. Use the frame header for «سوريا في الليل» and place. Give the map most of the square. In single view show one date and mean. In reveal view show the same split with A and B labels outside the clipped map. In change view show the categories, both crossing counts and the uncertain count. Include the relevant scale or threshold, unit, date or dates, source product, DOI and site address. Mark estimates, including the small Damascus sample. The reader should understand a screenshot without seeing the controls.
3. Draw from the same frame painter and derived numbers as the page. Composite background, raster, clip and linework into a local image for the DOM card. Check actual downloaded pixels for missing layers. Keep the map's ramp fixed when the frame theme changes. Exclude hover, dialogs, loading messages, drag handles and temporary category isolation. Label the preview as the complete comparison when isolation was active.
4. Offer a story format only if both layouts pass phone-size inspection. Send the exact [selection URL](02-comparison.md#restore-and-share-the-selection) in share text. Keep the existing route-level OG image as the page preview. No per-selection server rendering or uploads.

## A reproducible download

Offer «تنزيل بيانات الأشهر» by the table. Use the same records as the table. Produce UTF-8 CSV with a BOM, conventional quoting, Western digits, decimal points, ISO months and explicit units. Include only known slugs, generated values and trusted metadata. Keep filenames deterministic, e.g. `atlas-nights-aleppo-2012-01-2026-10.csv`. Revoke the object URL after download.

| Fields | Contract |
|---|---|
| `scope,ym,method` | `syria` or governorate slug, one row per available month in chronological order, `manifest` or `decoded_grid` |
| `mean_nw_cm2_sr,max_nw_cm2_sr` | Original manifest precision nationally, clearly identified estimates regionally |
| `lit_share,lit_share_low,lit_share_high,threshold_nw_cm2_sr` | Fractions from 0 to 1. National point estimate or regional bounds, unused fields empty. Threshold 0.5. |
| `inside_cells,valid_share,source_doi,generated_at,grid_digest` | Footprint, coverage fraction, provenance and manifest version evidence |

Keep missing values empty and true zeros numeric. If the grid fails, national CSV remains available. Disable regional download until its series is ready. Test reading the file back and compare the selected month's row with the displayed values before formatting.

## Release checks

### Automated

Run from the repository root with the usual PHP and Node toolchains. Use a running local app for axe and a real Vite manifest for the feature tests. Run the focused suite during development and the repository gate before handoff.

```bash
npx tsc --noEmit
npm run test:js -- resources/js/Pages/Atlas resources/js/Pages/atlasNightsSsr.test.ts scripts/atlas
vendor/bin/pest tests/Feature/Atlas/AtlasNightsTest.php tests/Feature/Tooling/DocsIndexCoverageTest.php
bash scripts/gate.sh
python3 scripts/a11y_axe_audit.py --base http://localhost:8000
```

- Extend `tests/Feature/Atlas/AtlasNightsTest.php` for the bare URL and a shared query. Confirm the same component, public canonical, source and OG card. In `atlasNightsSsr.test.ts` retain one main, one h1, the newest reading, labels, quality note and a usable zero-month case. Verify a shared URL hydrates cleanly before restoring selection.
- In Vitest read the shipped asset as well as tiny synthetic fixtures. Match `packed_bytes` and the **first 12 hex characters** of SHA-256 to `packed_sha256`. Assert decoded length equals rows × columns × months. Verify each inside count, the fixed display scale, monotonic positive LUT, sorted unique dates, missing-month behaviour and the [October counts](02-comparison.md#count-only-changes-the-grid-can-distinguish).
- On a future refresh review the existing last-date assertions in PHP and Vitest, the generator's explicit November 2026 exclusion and its Arabic method text. Preserve a reviewed snapshot check. Derive the newest UI date from the manifest. Do not run a partial generator invocation over the release files, since it repacks only the selected entries.

### Browser evidence

| Check | Passing result |
|---|---|
| 320, 390, 768, 1024 and 1440px widths, phone landscape, 200% zoom | No page overflow, clipped dates, unreadable labels or offscreen focus. Map and borders align at DPR 1 and 2. |
| Keyboard, touch, reduced motion and a screen reader | Choose both dates, move the divider, read counts, pick a place and copy a link without map gestures. No announcements on every frame. Focus returns after dialog close. |
| Light, dark and high-contrast shells | The same code paints the same map colour. Check focus, the dark stage, textured legend and table contrast. Run axe on opened comparison, picker and export states in addition to the public sweep. Zero violations. |
| Slow network, blocked grid, malformed bytes, retry and back navigation | The SSR figures survive. Recovery paints the selected month. No stale labels, duplicate downloads after success, unhandled rejection or runaway timer. |
| Performance trace | On a normal load one grid transfer and decode. No month requests, NASA calls or grid copies per tick. Drag for 10 seconds, run one playback, open and close the yearly sheet twice. Check for detached canvases and recurring main-thread tasks over 50ms. Profile before adding a worker. |
| Shared result | Open a copied link in a fresh tab. Compare dates, place, split, legend, figures and source with the original. Inspect the exported PNG at phone width and parse the CSV. Test clipboard rejection and cancelled sharing. |

Attach screenshots for latest month, half reveal, change map, Damascus and failed grid on phone and desktop as applicable. Report commands, actual failures, measured transfers and any unchecked states. Update [the module](../../modules/atlas.md) with the delivered controls, data methods and refresh steps. Keep the public axe registration and static card in place.
