# 7 · Where did light recur?

Implement after [the threshold classifier](02-comparison.md). At the entrance to [the same-month gallery](03-places-and-years.md), add «أين تكرّر الضوء؟». Turn the entire stack of October maps into one reading. The 397 gold cells below reached the threshold in every available October from 2012 through 2026. A bright cell on just one date cannot dominate this map.

![Frequency of reaching 0.5 in the 15 October composites. The gold class marks all 15, with intermediate classes in blue and cyan.](figures/octobers.png)

## Reader flow

1. Enter from single month. Pause, keep the territory and selected month B. Replace the radiance map, legend and headline together. Swap the playback row for a labelled month-of-year selector and the full year span. Leaving returns to the previous B. «افتح هذا الشهر» on a year in the gallery leaves this view with that date selected.
2. Start the reading with a question and a complete sentence, «في 397 خلية، بلغ الإشعاع العتبة في كل شهر تشرين الأول من 2012 إلى 2026.» Include the threshold, product, available-year count and quality note. State that successive monthly composites cannot establish continuous lighting or hours of service.
3. Give each legend row its count and an isolate button, reusing packet 2's filtering behaviour. Choosing «كل السنوات» outlines qualifying cells and quiets the other categories. Repeat activation resets it. Selecting a year thumbnail below opens the ordinary month at the same extent. No autoplay.
4. Keep a labelled native control for month choice and a semantic table with every class and count. Show the difference between «بين فئتين» for a threshold ambiguity and «بيانات ناقصة» for missing observations. Distinguish their textures at 1×. On phones place class names and counts below the map, never over the country.

## Computation

Use the active product series only. Group records by the calendar month of B. List all years inside that product's published time range for which this month could occur. A year after the current data ends is outside the range. A missing interior record counts as missing. Require at least two expected dates. Use the same footprint and the same threshold classifier as the comparison map.

For each inside cell count definitely at or above threshold as `L` and ambiguous bins as `U`. The possible count is the inclusive interval `[L, L + U]`. Assign missing first if any required date or code is absent. Otherwise classify both interval endpoints. If the classes disagree, use the uncertainty texture. If they agree, show that class. For N expected years use zero, positive below one third, at least one third but below two thirds, at least two thirds but below all, and all. Use integer comparisons with `3 × count` against N and 2N. Generate actual count labels and drop empty ranges. Keep all counts in whole cells.

| October 2012–2026 | Cells on the prototype grid |
|---|---:|
| 0 | 7,786 |
| 1–4 | 1,761 |
| 5–9 | 867 |
| 10–14 | 542 |
| 15 | 397 |
| Uncertain class | 280 |
| Missing | 0 |

The table reconciles to 11,633. A cell can have a near-threshold reading and still belong unambiguously to a wide class. Mark uncertainty only when the two endpoints fall in different classes. When [exact bits](09-quality-and-precision.md) are ready, recompute the fixture for that method and keep this one for legacy links.

## Integration and checks

- Extend the shared view union with `recurrence` and no A. Encode `view=recurrence&month=2026-10` and optional `gov`. Preserve the usual rule for dates outside the product range. When switching month-of-year choose the same year if present, otherwise the closest available year with that month. State the actual span. Clear filters on any data or group change.
- Compute on demand after grid load. Cache the resulting class bytes by product, digest, method and calendar month. Apply the territory mask for counts and highlighting. No additional full-size canvases per year. Use the same categories in the share image. Keep the CSV labelled as the monthly series unless exporting a separate class-count table.
- Test records in February and December, missing interior years, N = 2, interval endpoints crossing each class boundary, and zero inside cells. December on the current record ends in 2025. Verify the October table programmatically. Check the class labels on monochrome displays and confirm the exact counts remain available in text.
