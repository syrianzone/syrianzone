# Martyrs memorial (`/martyrs`)

A memorial for the martyrs of the Syrian revolution (2011–2024), modelled on the
martyrs' corner of the 2025 military exhibition in Damascus. In page order:

1. **ركن الشهداء**: the leaders, as lit blocks on one straight wall, by year.
2. **شهداء معركة ردع العدوان**: the names of the battle that freed the country, on
   eighteen slabs on a second wall. A search walks to the name and marks it.
3. **وجوه في ذاكرة الثورة**: civilians, media workers, medics and detainees, and the
   people visitors added. No leader is repeated here.
4. **الأرقام تقديرية**: estimates of the dead and the missing, and the archives
   that hold the other names.

## Data

| What | Where |
|---|---|
| Leaders, faces (`register`), the 432 names | `resources/data/martyrs.json` |
| Portraits and their credits | `public/images/martyrs/*.webp`, `credits.json` |
| Figures and archive links | `resources/js/Domain/martyrs/references.ts` |
| People visitors added | the `martyrs` table |

- **A record states only what its sources state.** Each has at least one source.
  A person whose death could not be confirmed is left out. A family shares one card,
  and its `note` says there, in small print, what is not confirmed.
- **The 432 names stay as received.** Equal names may be different people, so none
  is removed. The defence ministry announced 434; two names are missing.
- **Figures are never merged.** Each source counts different people over a
  different period, so each figure states who counted, whom and until when.

### Adding or replacing a portrait

Use a clear photo with the face visible. Every file has one frame, so the faces
line up across the panels: a transparent 480×540 WebP (under about 40 KB) with the
person cut out, in a warm grey, the head about 40% of the frame's height, the
middle of the face at 46% of it, and the shoulders fading out at the bottom. Name
it after the person's `slug`, set `portrait` in `martyrs.json` and add its line to
`credits.json`. A photo handed over without an address has `"source": null` and a
credit that says so. A record without a portrait shows the given name in a star.

`shahid.svg` is «الشهيد بإذن الله» in calligraphy, supplied by the page's
contributor and used as a mask, so it takes the colour of the text around it. Other
wordings («الشهيدة») are set as text in the same space.

## The hall

`Pages/Martyrs/_components/Hall.tsx`, `Domain/martyrs/hall.ts` and `martyrs.css`.
Equal blocks face the visitor on one straight wall, as in the exhibition. Three of
them, leaders or slabs of names, exactly fill the page's column. A phone shows one: it
stands out of the wall and its neighbours sit back in it (`blockStand`), and a tap on
a neighbour brings it out.

- **The row is a native scroller**, so touch and trackpad need no script. The
  perspective is on the scroller, so the sides of the blocks open and close by
  themselves as it moves. The script adds the mouse drag, the arrow keys and the
  automatic walk, all through one spring (`glide`) that keeps its speed when a new
  goal arrives midway.
- **There are no buttons.** The left and right arrow keys move the wall nearest the
  middle of the screen, without a click on it first.
- **Few graphics layers.** Fronts are flat page content. A 3D side is a layer of its
  own, so only the blocks around the view have one, and only the side that faces the
  middle (`data-side`), while the wall is near the screen.
- **It walks by itself**, one block at a time, only while on screen, and stops at the
  last block; there is no loop. It waits while a finger or the mouse holds it, while
  the Tab key is inside it, while a record is open and while a search is on, and walks
  on once the visitor lets go. With reduced motion it never moves by itself.
- **It follows the page's theme.** In light schemes the blocks are white stone in open
  light, with shades mixed from the page's own colours; in dark ones a dark hall that the
  blocks light. The blocks are always `limestone`, so the portraits keep one look.
- **The floor is polished.** `HallBlock` renders its content a second time, upside down,
  hidden from assistive technology and only once the wall comes near the screen. The
  reflections reach a little into the next section (`--spill`), which lies above them.
- **The leaders' blocks are printed like the ones in Damascus**: a pale square behind the
  start of the honorific, of the text and of the year (`.martyr-patch`), and the first
  word of the role drawn out (`drawnOut`).

## Additions and corrections

Both use the directory suggestions system with the module `martyrs`
(`DirectorySuggestionDialog`, `/admin/martyrs`, capability `martyrs.edit`).

- **Accepting an addition publishes it**: `DirectorySuggestionService::review()`
  calls `MartyrService::publishSuggestion()` in the same transaction. The visitor's
  `details` are notes for the editors and are never published.
- **A correction or removal request** changes nothing by itself. An editor changes
  `martyrs.json`, or for a person a visitor added, edits or hides the entry in
  `/admin/martyrs`.
