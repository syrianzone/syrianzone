# 0 · The complete reader experience

Use this brief to integrate the [implementation packets](README.md). The central interaction is **hold one thing still while changing another**. Keep the map in place and move through time. Keep a place selected and read its history. Hold the calendar month fixed and see which lights recur. Every route into the feature should lead back to the same map.

## The first minute

| Reader action | What changes | What stays put |
|---|---|---|
| Open «سوريا في الليل» | The newest published reading appears immediately. The measured map fills its reserved space. | Fixed exposure, north up, present month label and data source |
| Drag the line to a peak | The map, headline and tick answer together. On release the reading remains on that date. | Territory and map extent |
| Choose «هل أضاءت الأماكن نفسها؟» | The October pair opens at 50%. Move the divider, then see the two directions of change. | Geography, exposure and one clear way to exit |
| Choose «كل سوريا» or a governorate | The territory and all its summaries change together. | The two selected dates |
| Return to a single date and choose «استكشف خلية» | A small square on the map opens a 178-month calendar for that cell. | The named territory and national colour scale |
| Choose «أين تكرّر الضوء؟» | A count over the same month across years replaces one month's brightness. | Geographic frame and access to individual years |

The reader decides the order. The first interaction needs no tutorial. Keep the October invitation conditional on the verified pair and its product. Use the same actions for any other dates a reader picks.

## Protect the map from its own controls

**Always visible** — Active place and date, map, appropriate legend and one row of time controls. Show one leading number with its unit and denominator. For comparison, give the two directions equal weight. For recurrence, lead with the count reaching the threshold every year. Keep the interpretation about electricity near the reading.

**On request** — A single «استكشف» disclosure offers cell history, recurring light and source detail when available. Put the ordinary comparison action next to the date. Use the existing share action for the link and image. Put table, CSV, quality and methodology below the stage. Do not start with a grid of mode cards.

**On a phone** — In the normal page flow, place the map between the date and scrubber. Keep the legend in sight as the reader moves the timeline. Use a single expandable area below the controls for the active task. When switching tasks, replace its contents and return focus predictably. At 320px let text wrap and drop secondary labels. Keep touch targets usable. Never require rotating the device, horizontal page scrolling or pinching to understand a reading.

## State transitions for the implementing agent

Extend the [existing state contract](README.md#shared-state-contract) incrementally. Prefer a discriminated union for the active view and pure transition functions. The renderer consumes a single derived description containing the current extent, legend, summary, units, data identity and loading state.

| View | Allowed data | Exit rule |
|---|---|---|
| Single | B, territory, optional local inspection or source detail | Manual action pauses. Playback leaves detail and inspection. |
| Swipe or change | A and B on one product, same grid and method | Exit retains B and territory. A swap updates all directional language. |
| Recurrence | One product, same calendar month across years | Exit restores B or opens a chosen year. |
| Share preview | Snapshot of the ordinary shareable view | Close returns focus to the opener and keeps playback paused. |

Starting a new task clears incompatible temporary state. Treat inspection and fine detail as mutually exclusive in the first version. Keep one map root mounted. A focused governorate remains selected until explicitly cleared. If an inspected cell is outside that governorate, offer «عرض كل سوريا» before starting a national probe. A request result can update the map only when its product, date, method and viewport inputs still match. No comparison should ever combine a new headline with stale pixels.

## Build the smallest convincing demonstration

1. **First milestone** — Use the existing grid. Deliver [1](01-stage-and-time.md) with [5](05-map-and-light.md) and [2](02-comparison.md). Screen-record a phone going from latest month to the October reveal and back. Check that the year stays legible while the finger is on the map.
2. **Personal exploration** — Add [3](03-places-and-years.md), [6](06-place-history.md) and [7](07-recurring-light.md). Demonstrate the Aleppo cell, the governorate and the national total in one continuous session. A reader must be able to tell which area each number describes. Add [4](04-share-and-release.md) exports for settled views.
3. **Richer data** — Prototype [8](08-source-resolution.md) using the January pair while hardening [9](09-quality-and-precision.md) and [10](10-source-continuity.md). Only publish new data assets through the staged release path. The historical experience remains useful independently.

## Usability check

Give a reader the map without a walkthrough. Ask them to find their governorate, compare the same month across two years, explain what a gold cell means in each legend, and send the comparison. Record where they hesitate or interpret radiance as electricity availability. A failure to distinguish a cell from a governorate, a single month from recurrence, or missing data from darkness is a reason to revise the label or encoding. Verify the same journey by keyboard and at 200% zoom. Report observed results separately from design targets.
