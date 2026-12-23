# 5 · Make the map the main event

Build with [packet 1](01-stage-and-time.md). This is the visual specification for `NightsCanvas.tsx`, its SVG layers and legend. The reference plots use measurements from the prototype. They illustrate the data composition. Keep the actual page header, controls and notes in HTML.

![October 2026 on the existing grid. Six Arabic labels identify places, a reading column gives the national mean and lit share, and a single trend runs beneath both.](figures/national.png)

## Frame the country, then the light

In the current 1000 × 831 Atlas frame, the occupied cells span columns 64–232 of 278 and rows 34–158 of 189. At 340 CSS px the country uses only about 207 px of width. **Recover that space before increasing resolution.** This fixes the smallest screens even on a slow connection.

1. Compute the bounds of the static national outline at build time or derive them from the static mask. Pad on all sides for strokes and labels. Test a starting crop of `[195, 110, 675, 620]` in Atlas drawing units. Fit it with uniform scale and centred letterboxing. Keep every extremity visible with at least 8 CSS px of clearance. Target at least 80% of the available width on a square phone map. In short landscape panes fit height first.
2. Keep the source projection, grid origin and row order unchanged. Give the SVG base, raster, outlines and picking one shared transform and inverse. In drawing coordinates a cell spans `1000 / cols` by `831 / rows`. The viewport changes what is visible. Never stretch the grid to the crop. Apply packet 2's reveal clip in viewport space after fitting. Retain the full original frame for «كل سوريا» if a future data boundary fails a crop check.
3. Draw in this order — muted sea and surrounding ground, missing-cell texture, measured light clipped to Syria, fine boundaries, selected outline, place leaders, labels and probe. Start with 0.6px internal and 1px external strokes in screen space. Keep the highest contrast for the readings and active mark. Only draw a missing texture where an inside cell is missing. Mask exterior cells independently of the smoother vector coastline.
4. Give the reader «إخفاء الأسماء» to see uninterrupted light. In single view use six orientation labels at desktop size, then try three on phones. Place names outside bright clusters with short leaders. Try candidates in deterministic order against the screen edges, other labels, active grip and selected mark. Compute placement on resize and focus changes. Keep labels stationary through playback. Drop low-priority labels before shrinking text below 13px. Keep the accessible place picker complete.
5. The reference uses anchors near Aleppo, Damascus, Homs, Raqqa, Hasakah and Deir ez-Zor from `Domain/geography/governorates.ts`. Check their locations before shipping. Damascus and Rural Damascus share coordinates in the table. Use one locator there. A locator names a place. A governorate selection always says «محافظة» and outlines the full area.

## Let brightness carry the scale

Across all 178 frames, 65.94% of valid codes are zero and another 9.49% decode to positive values at or below 0.05. Compressing the top end with the fixed logarithmic scale is useful. Shifting exposure to make each month equally bright would erase what readers came to see.

Try this warmer ramp in the existing seven `--nights-ramp-*` tokens. These are proposed HSL triplets for the figures, rounded for CSS. Keep one ramp shared by the canvas, export, thumbnails, calendar and legend. Preserve `manifest.display` and the existing 256-entry interpolation. Read the actual token values for tests.

| Stop | HSL channels | Reading |
|---|---|---|
| 0 | `212 52% 15.5%` | Deep blue floor, distinct from surrounding ground |
| 1 | `210 47% 26.5%` | Faint light |
| 2 | `264 14% 44.7%` | Transition to warmer light |
| 3 | `13 46% 57.6%` | Copper |
| 4 | `27 82% 64.3%` | Amber |
| 5 | `38 100% 74.7%` | Gold |
| 6 | `49 100% 90.6%` | Pale highlights |

- Put **≤ 0.05** and **≥ 150** at the ends. Mark 0.5, 5 and 50 at their actual log positions where space permits. Prioritise 0.5 on phones. Distinguish zero, under-range positive and missing in the probe. Retain measured numbers above the display ceiling.
- Zoomed cells have hard edges. In the compact overview, evaluate the current smoothing against nearest-neighbour rendering. Reject any option that paints light into an empty neighbour or interpolates across missing cells. For a fine source grid reduced to screen size, aggregate valid linear values before colour lookup. Keep classification layers discrete.
- Use one short transition when a place is selected. Move the outline and labels together. On month changes replace the frame immediately. No time interpolation, invented street lights, moving stars or glow added to readings. Respect reduced motion.

## Acceptance

Compare January 2016, June 2025 and October 2026 at 320, 390, 768 and 1440px with text zoom. They exercise a very dark frame, widespread light and isolated highlights. Verify increasing ramp luminance, marker contrast, five sampled legend values versus pixels, the outline near the northeast tip and the southern edge. Check that the [probe](06-place-history.md) round-trips the same cell before and after focus, resize and divider movement. Hand off unlabelled and labelled captures with the old and new occupied-width ratios.
