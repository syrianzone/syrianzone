# Border Crossings

Canonical route: `/crossings` (one crossing: `/crossings/{slug}`, shared links `/crossings?c={n}`) · Page: `Pages/Crossings` · Data: the `crossings` table, through `Crossing::publicDataset()`

The public list of Syria's land border crossings and maritime ports: name,
neighbouring country, working hours, contact number, and a live open/closed
state computed from the Syrian wall clock.

## Where the rows come from

Everything the public sees reads the active rows of the table through
`Crossing::publicDataset()` (cached five minutes, cleared by an admin's save):
both pages (`initialCrossings`, `crossing`, `related`), the API, the MCP tools,
the share preview, the sitemap and the governorate pages. An edit in
`/admin/crossings` therefore reaches all of them.

The form edits the hours and the traffic as text (`hours_ar`, `notes_ar`), while
the status is worked out from `meta.windows` and `meta.opType`. Saving new text
updates the two (`Crossing::booted()`): `08:00 - 18:00`, `يومياً 08:00 - 18:00`,
`على مدار الساعة`, or `مسافرين: 08:00 - 17:00 | تجاري: 08:00 - 20:00`. Any other
wording is shown as written and the status becomes `unknown`, unless the same
save sends the windows (the admin API or the MCP tools). A row whose windows
cannot be read is treated the same way.

`resources/data/crossings.json` gives the first rows (`datasets:seed-once`), the
source's name, and the whole answer only while the table cannot be read. Editing
it does not change a site that is already seeded: correct a live row in the
admin, or with a migration that checks the old value first. The site search
finds crossings by name in the same file, so it shows no open or closed state.

`asOf` dates each row: its last edit, or the file's date (the row's own `asOf`,
else `meta.asOf`) while the row is still as it was seeded. A seeded row whose
facts differ from the file is older than it, so it gets `meta.asOf`. The
crossing's page prints the date.

## Status

`statusOf()` in `Domain/crossings/crossings.ts`, first match wins:

| Status | When |
|---|---|
| `opening` | The admin's status is `opening_soon` |
| `closed` | The admin's status is `closed`, or an `override` says so |
| `unknown` | The admin's status is `unknown`, or the row has no working windows |
| `goods` | Working, for trade alone (`مفتوح للشحن فقط`): the row's traffic type says so, or the label of every window open now does |
| `open` / `closed` | By the working windows, on the Damascus clock |

`goods` exists because green means a traveller can cross: al-Tanf carries only
trade, and Semalka's trade hours outlast its passenger hours.

## The page

| Part | Where |
|---|---|
| Sidebar: search, status counts (also the drawing's colour key), grouped list, source note | `Pages/Crossings/Index.tsx`, `_components/CrossingsTable.tsx` |
| The map pane | `_components/CrossingsIllustration.tsx` + `_lib/map.ts` |
| The card over the map | `_components/CrossingDetail.tsx` |
| Status vocabulary, clock, windows, sharing | `Domain/crossings/crossings.ts` |

State lives in `Index.tsx`: `query`, `selectedId`, `hoveredId`, `nowMin`
(refreshed every 30s, `null` until mount so SSR and hydration agree). `?c={n}`
selects one crossing on load. `shownId = hoveredId ?? selectedId`, so hovering a
row previews its card without selecting it. Both the list and the drawing report
hover through one handler, `preview()`, which ignores it on devices that cannot
hover (`(hover: hover)`).

## The illustration is drawn, not rendered

The page used to mount MapLibre for twenty dots, which cost the route the
`vendor-maplibre` chunk (270 KB at gzip -9), the basemap style, a WebGL context and
a set of third-party tile requests — and left the pane empty until all of it
arrived. Everything the drawing shows is deterministic, so it is now **one SVG
with no network and no map engine**:

- `scripts/export-crossings-map.mjs` projects `public/assets/population/syria_border.geojson`
  (the same boundary the basemap's `syria_fill` / `syria_border` layers paint)
  into a fixed 1000-wide viewBox and writes `resources/data/crossings-map.json`
  (~3.7 KB of path text, gzipped inside the route chunk).
- The projection is the site's standard equirectangular one
  (`scripts/lib/geo.mjs`, shared with `scripts/og/export-map.mjs`):
  `x = (lon − minLon) × kx × scale`, `y = (maxLat − lat) × scale`. It travels in
  the JSON, so `projectPoint()` in `Pages/Crossings/_lib/map.ts` puts any lat/lng on
  the drawing — a crossing added to the table lands correctly without
  regenerating anything.
- The Mediterranean is derived, not hand-drawn: the traced coastline is one
  contiguous run of the boundary ring, closed across the frame's open edges by
  two approximate coasts (İskenderun bay and the Cilician shore to the north,
  Tripoli–Beirut–Tyre–Haifa to the south). The generator fails loudly if that
  run stops being contiguous.
- The frame, the sea, the neighbours' names, the label search and the scale bar
  live in `scripts/lib/syria-drawing.mjs`, shared with the `/atlas` drawing
  (`scripts/atlas/build-geometry.mjs`), so both put the sea, the names and a
  lat/lng in the same place.
- **One line is drawn**: Syria's own outline, which includes its coastline.
  Nothing in the neighbouring land gets a border the repo has no data for.
- Neighbouring countries are one flat tone with their names beside the border
  they name — no claims about their shapes. The names are read from the
  `country` of the crossings on each border; only their positions live in the
  generator.
- The fourteen governorates are named, not drawn: no internal boundaries, just
  each name (from `governorates.json`) set inside Syria. The generator places
  them by searching `syr_admin1_opt.geojson`'s polygons for the spot where each
  name's box sits deepest in its own governorate — clear of every marker, of
  the other names and of the border line, inside `safe` — smallest governorate
  first. Names are measured in the site font with the share cards' renderer
  (`scripts/og/lib/engine.mjs`), so the boxes are real widths, not guesses.

### The frame and the crop

The pane is `h-[45vh]` on phones and `h-[calc(100vh−navbar)]` with
`flex-1` from `lg`, beside a 320–440px sidebar. Measured with the browser's
chrome, its aspect runs from about 1.0 (a phone) through 1.1 (a 1024×768 screen)
to about 1.7 (a 1920×1080 screen, or a portrait tablet). The drawing is 1.2 and
the page covers with it (`preserveAspectRatio="xMidYMid slice"`), so a pane of
another aspect crops the drawing's margins rather than the country.
`PANE_ASPECT` in the generator (1.0–1.75) is that range, and `safe` in the JSON
is computed from it: the rectangle every aspect in the range shows. The tests
hold every label and every marker inside it. A pane outside the range (an
ultra-wide window) still works, cropped further. That is what lets the sea run
off the left edge and the land off the top, right and bottom without a bordered
plate around the pane.

Regenerate after changing a boundary file, the frame, the labels, a
governorate's name or a crossing's `country` or position:

```bash
bun run map:crossings         # or: node scripts/export-crossings-map.mjs
```

The file is committed, not built. Its freshness is a test (below), so the gate
catches a stale file through `npm run test:js`.

`scripts/export-crossings-map.test.ts` holds the committed drawing — the file the
page imports — to the data:

- the committed file is fresh;
- Syria leaves a margin inside the frame;
- every crossing is within 6 px of the drawn border, so no pin stands in the
  wrong place;
- the sea never covers land (a grid of points inside the mainland is sampled and
  must fall outside the water);
- the ports sit on the shoreline and no land crossing sits out at sea (Arida,
  the coastal crossing, straddles it by design);
- each governorate is named once, in `governorates.json`'s words, centred
  inside its own governorate, with its box inside Syria and `safe`, clear of
  every marker and of the other names;
- each country name is on its own side of Syria, not in Syria and not in the
  water, and inside `safe` (there is no data for the neighbours' borders, so
  which country's land it is in cannot be checked);
- every marker is inside `safe`, and no two are closer than 10 drawing units —
  Arida and Dabbousieh, 13 km apart on the Lebanese border, are the tight pair;
- the scale bar matches the projection.

### Visual rules

- Colours are token classes only: `fill-muted` for the neighbouring land,
  `fill-card` for Syria, `fill-background` for the sea, `stroke-foreground/65`
  for the one border line, `fill-muted-foreground` for the names. All fourteen
  themes work without extra state; the water reads as the page itself, so the
  drawing has no visible edge on the sea side.
- Marker fills are the status hues the list's dots use (`MARKER_FILLS`:
  emerald, sky for goods only, red, amber, and `fill-muted-foreground` while the
  clock is pending or the status is unknown),
  one step deeper on light schemes.
- Crossings are circles on the border line; ports are diamonds. Both carry a
  `stroke-card` ring, which separates them from the line they sit on.
- No labels on markers: twenty names on a border this dense cannot be placed
  without collisions. The sidebar list is the key; a hovered or selected marker
  is the only one that grows, and only a selected one gets a ring.
- Governorate names are the second level: the site font at 10 units, weight
  500, `fill-muted-foreground/80` — smaller and quieter than the neighbours'
  12/600. They are hidden below `sm`, where a phone-width pane would draw
  them under 5px.
- Country names, governorate names, the sea and the scale bar are set horizontally — rotated Arabic
  is unreadable.

### Accessibility and interaction

The SVG is `aria-hidden` and holds no focusable elements: it is a visual aid, and
the list is the keyboard and screen-reader route to every crossing, so the map
adds no duplicate tab stops. Pointer users can click a marker (it selects and
opens the card); hovering a list row grows its marker. Selecting from either
surface scrolls the list, and only the list, to bring the row into view below its
sticky group heading. Below `lg` the list is part of the page rather than a
scroller, so nothing scrolls there: moving the page would carry the map and its
card off screen. Hover only previews — it never moves the selection — and
`select()` clears it. A tap on a phone fires `mouseenter` with no `mouseleave`,
so `preview()` drops hover on devices that cannot hover, and a tap on a row or
its WhatsApp link cannot leave a card latched open.

## Adding a crossing

Add the row in the admin console: every public surface reads the table. A row
saved without a border goes to a last group, and one without coordinates has no
marker. Its `n`, which shared links carry, is 1000 plus its id. Once it has coordinates, add the row
to `resources/data/crossings.json` too, with the same `n`, so a new install and
the site search have it: the search links by `n`, and the map tests place every
row of the file. Usually nothing in the drawing needs regenerating: the marker is projected
from `lat`/`lon` at render time. Two cases do: a row that changes which country a
border's crossings name (it renames that label), and a marker that lands where a
governorate name sat (the generator keeps names clear of markers, so the name
moves). The freshness test fails in both, and `bun run map:crossings` fixes it.
The geometry test also catches a row whose coordinates fall outside the drawing
or too close to another crossing.
