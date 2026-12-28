# «هكذا تحررت» (`/liberation`)

The battle of «ردع العدوان» told on the land itself: a relief map of Syria that
changes hands hour by hour from 27 November to 8 December 2024, then the months
until the north-east joined the state and one map was left. In page order:

1. **The stage**: the film on the map (about four minutes), with its clock, its
   caption, the timeline and the search «متى تحررت بلدتك؟». It closes with a verse.
2. **فصول الحكاية**: the ten chapters as pictures of the map. Each opens the film there.
3. **المعركة بالأرقام**: four figures. The martyrs' number opens their names
   on `/martyrs`, but only while `site-modules.json` lists that section.
4. **The record**: the same story in words, every line with its source, then all the
   sources and what the map cannot say.

## Data

| What | Where |
|---|---|
| Chapters, captions, camera path, routes, landmarks, figures, sources | `resources/data/liberation.json` |
| The story's clock and the map's frame | `resources/data/liberation-calendar.json` |
| When each place was freed or joined, by hand from the sources | `storage/app/seed_data/liberation/freed-places.csv`, `joined-places.csv` |
| Who held each place on the eve, at the end of 2025 and in March 2026 | `storage/app/seed_data/liberation/control-map.csv` |
| The occupied Golan and the buffer zone | `storage/app/seed_data/liberation/golan.geojson` |
| **Generated:** relief, hours of every point, names on the map | `public/assets/liberation/land.webp`, `hours.bin`, `resources/data/liberation-places.json` |
| **Generated:** the still picture of the opening | `public/assets/liberation/opening-light.webp`, `opening-dark.webp` |

- **Every caption names its source** by a key in `sources`, and says no more than
  that source says. Where a day would claim too much, `when` gives the wording shown.
  The arrows of the Aleppo battle follow the 3D map in «العبور إلى دمشق» (`jazeera-road`).
- **Times are local (UTC+3)** as announced. An hour is an hour during the twelve
  days, and the months before and after pass faster (`marks` in the calendar).
- **The lines are approximate.** About 190 places have a documented hour. The points
  between them take theirs from the nearest ones, so advances and retreats within a
  battle do not show. The page says so, and «متى تحررت بلدتك؟» answers «تقريباً».
- **Land outside the state is drawn apart**: the Golan (occupied since 1967), the
  buffer zone (since 8 December 2024) and parts of Suwayda (since July 2025).
- The martyrs' figure is the defence minister's 434, as in `martyrs.json`. A test keeps
  the two equal.

### Changing the story

Edit `liberation.json` for words, camera and routes; nothing needs rebuilding. After
a change to the calendar or to the tables of places, rebuild the land, and raise `?v=` in
`Domain/liberation/clock.ts` so browsers fetch it again:

```sh
python3 -m venv .venv && .venv/bin/pip install numpy scipy pillow certifi
.venv/bin/python scripts/liberation/build_land.py --cache /tmp/terrain
```

After a change to the opening view, the land or its colours, photograph the
opening again with the site built and running:

```sh
.venv/bin/pip install playwright
.venv/bin/python scripts/liberation/build_poster.py --channel chrome
```

## The scene

WebGL2 without a library, in a chunk of its own (`Pages/Liberation/_lib/player.ts`).

| File | Holds |
|---|---|
| `Domain/liberation/clock.ts` | the story's clock and real time |
| `Domain/liberation/hours.ts` | the packed grids, who held a point and when, shares over time |
| `Domain/liberation/story.ts` | the data of `liberation.json` and its wording |
| `_lib/film.ts` | seconds of the film to the hour and the camera |
| `_lib/camera.ts` | the view matrix and what a visitor's hand does to it |
| `_lib/scene.ts`, `shaders.ts`, `landmarks.ts`, `names.ts` | the drawing |
| `_lib/player.ts` | the loop that moves them all, and the state the page shows |

- **The map is there at once.** The page opens with a still picture of the scene,
  exactly where the scene draws it (`--opening-x`, `--opening-y`), and the scene fades in
  over it. The canvas is transparent, so one picture serves every light theme and one
  every dark theme.
- **The land follows the hand.** A drag turns, tilts and slides it together, so no part
  goes against the finger (`dragged`). A tap on a town opens its answer. Vertical
  swipes on a phone still scroll the page.
- **Colours come from CSS** (`--land-*` in `liberation.css`), so the land follows the theme.
- **It adapts.** Weak devices draw fewer pixels (`lighten`), nothing is drawn off screen,
  no picture is wider or taller than 2,048 pixels, the least every WebGL2 device holds,
  and without WebGL2 the page offers the written story.
- **With reduced motion** the camera cuts from view to view and nothing sways.

The verse is `Components/GlowingVerse.tsx`, shared with `/martyrs`. Its light is painted
once and only its opacity moves: animating a text shadow repaints every letter on
each frame and made the page stiff to scroll.
