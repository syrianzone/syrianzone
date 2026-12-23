# Syria at night · implementation plan

**December 23, 2026** — The page now opens on a dark-sky view for photographers, and the share cards in packet 4 were removed. [The Atlas module](../../modules/atlas.md) describes what ships; these packets are the history.

**Status** — Proposed changes to the working-tree prototype at `/atlas/nights`. Start with [AGENTS.md](../../../AGENTS.md) and [the Atlas module](../../modules/atlas.md). Keep the existing prototype files, including untracked files. A clean checkout of HEAD alone may lack the page, generator, tests and data. Check those inputs before coding.

**Start with [the complete reader experience](00-experience.md).** It sets the order for the visual, interaction and data work. The numbers identify documents. Build 1 and 5 together. Run the data experiments separately from the first UI release.

![January 2026 measurements around Aleppo. The source grid on the left preserves structures lost from the current overview on the right.](figures/aleppo.png)

The five reference figures in these plans are static data studies, separate from the application. They use NASA Black Marble VNP46A3.002 measurements, the Atlas frame and a proposed colour ramp. See [the fine-grid experiment](08-source-resolution.md) for the sampling and masking limits.

## The question that earns the interaction

**هل أضاءت الأماكن نفسها؟** In October 2012 the national mean was 0.6235. In October 2026 it was 0.6157 nW/cm²/sr. The current page shows **0.62 for both**. A reader who tries these dates should be able to see what the rounded number hides.

Give the reader one invitation beside the timeline, «قارن تشرين الأول 2012 بتشرين الأول 2026». On activation, the same outline holds two aligned months. Slide a fine dividing line across Syria, then choose «أين تغيّرت الإضاءة؟». In this pair, 717 grid cells went from clearly above the chosen threshold to below, and 598 crossed the other way. Let the reader select a governorate, look across every October and send someone the exact view. [The comparison rules](02-comparison.md) explain the threshold, uncertainty and counts.

Keep the newest month as the default. The invitation is a shortcut into ordinary controls. No automatic tour, forced sequence or claims about causes. Put the most interesting question within one action of arrival.

## Work packets

| Order | Work packet | Demonstrate before moving on |
|---|---|---|
| 1 | [Stage and timeline](01-stage-and-time.md) | Scrub a national trend with the map and month in view. Read the figures even if the grid fails. |
| 2 | [Compare two months](02-comparison.md) | Reproduce the October comparison using touch, keyboard and text. Copy a stable link. |
| 3 | [Explore a governorate](03-places-and-years.md) | Pick Aleppo, follow each October, return to Syria with the same dates. |
| 4 | [Share, export and verify](04-share-and-release.md) | Reopen the link, check the exported evidence and pass the release checks. |
| 5 | [Map composition and light](05-map-and-light.md) | Fit the whole country on a phone, locate six places on desktop and read a stable brightness scale. |
| 6 | [A place through time](06-place-history.md) | Touch a cell near Aleppo and inspect its entire calendar. |
| 7 | [Recurring light](07-recurring-light.md) | Locate the 397 cells that reached the threshold in all 15 Octobers. |
| 8 | [Source resolution](08-source-resolution.md) | Inspect finer measurements on demand without slowing the overview. |
| 9 | [Quality and precision](09-quality-and-precision.md) | Reproduce January 2026, retain threshold decisions and explain observation quality. |
| 10 | [Source continuity](10-source-continuity.md) | Stage a safe refresh and evaluate a separate NOAA-20 series. |

**First release target** — Packets 1, 5 and 2, plus the applicable checks in 4. For each packet, update [the module](../../modules/atlas.md) to describe shipped behaviour and attach test results and screenshots to the handoff.

## What exists today

- The diff adds the controller, route, Atlas link, SEO, OG, discovery and axe registration. The actual page is `resources/js/Pages/Atlas/Nights.tsx`. Its sibling `_components/NightsCanvas.tsx` draws a raster between two SVGs. `_lib/nights.ts` owns the decoder and colour lookup. Extend those seams.
- The current `resources/data/atlas-nights.json` has 178 months from January 2012 through October 2026. `public/assets/atlas/nights/grid.bin` is 876,426 bytes packed, 9,352,476 decoded. Its SHA-256 starts with `5cd6395f3fbb`. The measurements in these plans apply to that snapshot. Recompute them if the inputs change.
- `scripts/atlas/build-nightlights.py` computes national statistics **before** logarithmic quantisation. Keep those values for national totals. Any new analysis of the byte grid is approximate. Packets 1–7 retain a single static overview grid fetch, fixed scale and server-rendered summary. Packets 8–10 add offline source processing and optional data assets. Only the offline fetcher needs NASA credentials.
- Product copy is Arabic with Western digits. Keep a plain interpretation beside the numbers, «يقيس القمر الصناعي الضوء ليلًا. لا تُظهر الخريطة عدد ساعات وصول الكهرباء إلى المنازل.» Preserve the DOI, quality caveat, source resolution and displayed grid size.

## Shared state contract

Keep one selection in the page and pure operations under `Pages/Atlas/_lib/`. Add fields in the packet that uses them. The map, text, table, URL and exports read the same selection.

| Field | Meaning and default |
|---|---|
| `month` | Available `YYYY-MM` for the current month B, initially the latest. Resolve to a grid offset through the manifest. |
| `base` | Optional different month A. Absence means single month. A and B have roles, independent of chronological order. |
| `view` | `single` by default, `swipe` or `change` with A, and `recurrence` without A from packet 7. |
| `series` | `vnp46a3` for the historical record. Add `vj146a3` only after packet 10 validation. |
| `split` | Integer 0–100, percentage of the map width occupied by A from RTL start. Default 50. |
| `gov` | Canonical governorate slug or null for Syria. |
| `playing` | Local only. Always false on entry, during comparison and while exporting. |

Treat map loading, hover, open disclosures and transient drags as local UI state. Derive dates, statistics and deltas. Avoid a second selection inside the renderer or share dialog.
