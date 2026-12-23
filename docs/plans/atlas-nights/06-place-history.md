# 6 · Pick a place and read its history

Build after [map fitting](05-map-and-light.md). The reader chooses «كيف تغيّر الضوء هنا؟», touches a familiar part of Syria and gets a calendar of every month at that location. Keeping a finger still while moving through time should feel like looking through an archive. This works from the current binary without a new download.

![A 15-year by 12-month calendar from the grid cell near Aleppo. The highlighted October row reads 19.1 in 2012, 0.9 in 2016 and 28.2 in 2026.](figures/calendar.png)

## One deliberate inspection mode

- Keep normal map taps for [governorates](03-places-and-years.md). In single view, «استكشف خلية» pauses playback and changes taps to inspection. Begin at a named anchor chosen from the same labelled control available to keyboard users. Offer the six reviewed anchors from packet 5. Show a square around the whole cell and an open centre. The reading says «خلية قرب حلب» with «نحو 4 كم» and the month. A cell average carries no claim about a specific building or the whole city.
- Invert the shared camera transform on the pointer's CSS coordinates. Reject letterbox space and positions outside the national mask. Use `col = floor(x × cols / frame_width)`, `row = floor(y × rows / frame_height)` and `offset = row × cols + col`. Check ranges before indexing. A missing value at an inside location keeps the selection valid. Determine membership via packet 3's mask or a static national mask generated with the grid. Avoid selecting by brightness.
- On touch, use tap to place and optional drag starting on the marked handle. Show a small offset magnifier using the same raster and real cell outlines so the finger cannot hide the target. Clamp it to the pane. Hide it on release. Always support taps and four named nudge buttons. Preserve page scroll outside the handle. Arrows move by geography with north up, east toward increasing longitude. Follow the focus conventions in [accessibility](../../guidelines/accessibility.md). No hidden SVG focus targets.
- Keep the existing national or regional reading explicitly labelled. Add a separate cell readout directly under the map on phones and beside it on wide screens. Do not silently substitute cell values for regional statistics. Display the cell's actual code-derived value as approximate, including a special below-floor label, and its position on the fixed key. Only announce settled choices.
- «إنهاء الاستكشاف» or Escape removes the mark and returns focus to the trigger. Keep the latest chosen date. Choosing a governorate, opening comparison, activating fine detail or switching to the recurrence map ends inspection. Never request device location. Keep pointer coordinates out of analytics.

## The calendar is also navigation

1. Build a memoised series by reading one byte per month at that offset. Use the existing LUT. Key by the data digest and offset. One pass over 178 codes is enough. Never allocate a full monthly image for this chart.
2. Make a calendar matrix with years increasing from RTL start and January through December running downward. Draw one sample per square using the same colour domain. Show a single outlined active square and highlight the matching calendar month across years. Use a slash for dates outside the record, a gap marker for missing months and the map hatch for missing inside values. Show explicit text for all three.
3. Provide a real data table with row and column headers and readable values. The figure can be decorative if the same date choice is available through the table and existing timeline. On desktop selecting a calendar square moves B and the map. Give the numeric row an opaque backing wherever the text would fail contrast. On phones show a 12-row overview and a touch-sized list of the selected month's years. Keep the year picker and step controls operable without precise taps. Avoid 178 sequential tab stops.
4. Offer «قارن هذا الشهر بسنة أخرى» on a year's reading. Keep B and set that other year as A, leave inspection and focus the comparison controls. Explain that comparison counts cover the named territory. Disable the current year and absent data. Keep the initial version's cell selection local. Label share actions as sharing the map or close the probe before opening export. An exact shared probe can follow only with a versioned grid identifier.

## Test with the real Aleppo example

Use longitude 37.1343 and latitude 36.2021 from the existing lookup. On the current frame the zero-based column is 102, row 62 and flat offset 17,338. October 2012, 2016 and 2026 decode to about 19.058677, 0.865893 and 28.247027 nW/cm²/sr. Check these against `codesForMonth` and the displayed rounding. These are approximate **cell** readings, separate from [Aleppo governorate's means](03-places-and-years.md#acceptance).

Test a coastal tap outside the mask, a valid zero, a missing month, a data gap at the selected location, the last column edge and DPR 2. Keyboard users must be able to reproduce the named example, change years and exit. On a slow device drag the mark continuously and verify that calendar updates are coalesced to animation frames with no network traffic.
