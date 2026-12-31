# 2 · Two dates on one map

Requires [packet 1](01-stage-and-time.md). Implement the [October example](README.md#the-question-that-earns-the-interaction) first, then make every available pair work through the same controls. Use the existing grid and colour table for both dates.

## Let readers reveal the difference

1. Add «قارن بشهر آخر» beside the current date B. Start A at the same calendar month one year earlier if available, otherwise the nearest earlier available month, otherwise the next available one. Disable comparison with fewer than two months. Offer the October 2012 / October 2026 invitation when both records exist. Generate its figures from the manifest and show it only for Syria. Do not equate rounded values with identical measurements.
2. Pause playback and keep B selected. Show two named date controls, «الشهر المرجعي» for A and «الشهر المختار» for B. Reuse the month/year lookup. The trend still controls B. Give A a hollow marker and B a solid one. On B reaching A, return to single view with an inline explanation. Disable choosing B in the reference picker. «تبديل الشهرين» swaps roles and recomputes direction. «إنهاء المقارنة» keeps B and the place.
3. Default to the reveal view. Anchor A to logical start and B to logical end. Put both date labels **outside** the clip so neither vanishes at the extremes. Use one thin vertical divider, a short grip with opposing arrows, a contrasting halo and a 44px touch target. Keep the two images perfectly registered. Only their visible widths change.
4. Provide a labelled native RTL range for the divider with 0–100 steps and descriptive `aria-valuetext`. Offer «المرجعي فقط», «بالتساوي» and «المختار فقط» at 100, 50 and 0. Keep vertical scrolling available with `touch-action: pan-y` on the grip. If using a custom pointer surface, capture only grip drags, handle cancellation, and route input through the same setter as the range. Leave map taps available for packet 3.
5. The reader can switch between «مقارنة الشهرين» and «أين تغيّرت الإضاءة؟». Use `Lib/useTabList.ts` for tab panels. Preserve the divider position across views. Keep the A and B readings, their units and B minus A in text. Compute before formatting, express changes of shares in percentage points, suppress negative zero and show a small nonzero delta with extra precision when needed. For the October example show −0.0078 nW/cm²/sr. If the valid footprints differ, explain that the two summaries each cover that month's valid cells.

## Drawing contract

- Factor the current paint loop in `NightsCanvas.tsx` into a reusable frame painter. Keep one SVG base, one border overlay and the same projection. In reveal mode prepaint A and B once per date change. Stack full-size frames and clip the top one from logical end. In SVG/map coordinates the divider is at `width × (1 − split / 100)` from the western edge. RTL applies to the control, never to geography. A divider drag changes clipping only.
- Put the divider in the actual fitted map rectangle. Keep borders and labels stationary when it moves. Do not scale one half, crossfade the maps, smooth between months or issue further fetches. Keep the DPR cap. Release inactive backing buffers on exit.
- In change view, replace the radiance legend with categorical swatches and counts. Use distinct new HSL tokens under `--nights-*` for A-only (cool) and B-only (warm). Use a quiet neutral for both above and a dim ground for both below. Give the uncertain class a dotted texture and missing data the existing hatch. Paint discrete cells with smoothing off. Add buttons to isolate either direction with an outline and count so colour is never the only cue. Reset isolation on pair, view or place change. Keep the full summary readable while filtering.
- Without the grid, show both national readings and their arithmetic difference. State why spatial counts are unavailable. Keep date editing, exit and retry available. Never show a previous pair under new labels.

## Count only changes the grid can distinguish

Implement a pure classifier in `_lib/nightsComparison.ts`. This is a threshold crossing, not a test of statistical significance or a map of power service. Use «تجاوز عتبة الإضاءة» and «انخفض دون العتبة» with the rule **≥ 0.5 nW/cm²/sr** in view. Share one threshold definition with packet 1. Keep the generator and client in agreement with a test.

The generator rounds positive values to the nearest log code. Split adjacent positive codes at the geometric mean of their LUT values. For each positive bin, take the lower and upper boundaries, extending the first down to zero and the last to infinity because of clipping. Precompute this once. Code 0 is valid below threshold. Check 255 separately before looking up values.

| Pair condition, in priority order | Outcome | October 2012 → October 2026 |
|---|---|---:|
| Outside the selected footprint | Exclude | — |
| Either code missing | No comparison | 0 inside Syria |
| Either bin straddles the threshold | Uncertain | 173 |
| A above or at threshold, B below | A only | 717 |
| A below, B above or at threshold | B only | 598 |
| Both above or at threshold | Both | 1,842 |
| Both below | Neither | 8,303 |

For the current LUT, code 99 covers roughly 0.480–0.508. Codes 0–98 are below and 100–254 are above. Check these values in tests and derive them in production. Never silently assign 99 to a side. Explain the textured cells in Arabic, «بعض القيم قريبة من العتبة ولا تسمح دقّة التخزين بتصنيفها». The crossing counts cannot reconstruct the pre-quantisation national shares.

For the national view before packet 3, iterate the whole frame and skip pairs containing 255. Count the common valid footprint and subtract it from the fixed `inside_cells` to obtain missing cells. Assert that both months have the same footprint size. For packet 3 iterate only the selected governorate's indices. Display common versus total, including the uncertain class in common. If common is zero, show an unavailable comparison. National totals above sum to 11,633.

## Restore and share the selection

Follow the mount guard in `Pages/Atlas/Index.tsx`. Keep the initial SSR and hydration tree on the newest national month. After mount parse a whitelisted URL once, then replace only changed values with `history.replaceState`, preserving Inertia history state. Write on settled input, pause or playback completion. Build the copy URL from current state even during a pending write. Use `copyText` from `Lib/copy.ts`.

- Example — `/atlas/nights?month=2026-10&base=2012-10&view=swipe&split=40`. Always include B in a shared link so it survives a future refresh. Keep the bare landing URL until the reader interacts.
- Drop unknown dates, identical A, invalid modes and unknown place slugs. If an explicitly requested B is unavailable, fall back to newest single and tell the reader. Clamp finite integer splits, otherwise use 50. Omit comparison fields in single mode and split in change mode. Packet 3 adds `gov=aleppo`. Never restore play, hover or a temporary category filter.
- Copy only the canonical path and supported parameters. Preserve unrelated parameters and fragments in the live address bar. Keep the page canonical and fixed OG card unchanged. Check navigation back from Atlas, reload and a link opened in a new tab.

## Acceptance

- Unit-test every classification, bin boundaries, valid zero, missing, reversed A/B, equal codes, missing dates and URL round trips. Read the actual binary with the real manifest for the table above. A swap exchanges 717 and 598 and leaves all other counts intact.
- Confirm 0, 50 and 100 by comparing screenshots with the single frames. Test pointer cancel, keyboard, touch scroll, focus visibility and a reduced-motion session. A drag must cause no extra decode, raster repaint or history entry.
- Complete [the release checks](04-share-and-release.md#release-checks) for the national version. Then add [places](03-places-and-years.md).
