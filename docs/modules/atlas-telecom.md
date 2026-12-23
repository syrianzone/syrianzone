# Atlas telecom map

Canonical route: `/atlas/telecom` (`/telecom-map` 301-redirects, keeping its `?gov=`; deep links `?m=&v=&u=&f=&cables=0`) · Page: `Pages/Atlas/Telecom.tsx` · Controller: `App\Http\Controllers\AtlasController::telecom`

Connection speeds where people measured them, and the cables behind them, on
the [atlas](atlas.md)'s drawing. It replaced the December 2026 `/telecom-map`,
whose governorate ratings were editorial; nothing here is a rating.

The page has no props, no database table and no API: every figure is a
committed file.

## What it shows

| Part | Data | Where |
|---|---|---|
| Dots, governorate and district medians | Ookla open data, one quarter | `resources/data/atlas-telecom.json`, `atlas-telecom-dots.json` (a lazy chunk) |
| Cables, their status and last report | Hand-kept, each with its sources | `Domain/atlas/telecom/network.ts` |
| National figures, operators, 2026 timeline | Hand-kept, each with its sources | `Domain/atlas/telecom/facts.ts` |
| Reports, datasets, citation numbers | | `Domain/atlas/telecom/sources.ts` |
| Measures, order, places | | `Domain/atlas/telecom/measures.ts` |

The drawing is the atlas's own `AtlasMap`; `Dots` and `Cables` are its
`overlay`. The list, colour classes and selection (`_lib/useUnitSelection.ts`)
are shared with `/atlas`.

## Speed tests

- **Figure:** the median of the tiles' averages, weighted by tests. Ookla's own
  national medians are of single tests and lower, above all for fixed lines.
  The page says so.
- **Suppression:** a unit with fewer than 30 tests has no figure.
- **Dots:** quadkey cells of zoom 14 (about 2 km), sized by tests.
- **Occupied Golan:** its tiles are left out. They run on Israeli networks and
  gave Quneitra a fixed median of 251.8 Mbps instead of 4.6. The boundary is
  Natural Earth's (`storage/app/seed_data/atlas/telecom/occupied-golan.geojson`).
- **«الثابت وWi-Fi»:** everything tested over Wi-Fi, so it includes Starlink and
  cross-border providers. Al-Hasakah and Raqqa are high for that reason.
- **The quarter:** 2025 Q4. Each 2026 quarter published so far has fewer than
  100 mobile tiles in Syria, most of them in the Golan.
- **Licence:** CC BY-NC-SA 4.0. The two JSON files are derived from it and
  carry the same licence; the attribution on the page must stay.

Refresh: [runbooks/atlas-data-refresh.md](../runbooks/atlas-data-refresh.md) § Telecom.

## Cables

- A link is listed only when a report or a register names both its ends.
- Lines are schematic: straight between cities, bent at sea. No route is
  published, and the legend says so.
- `status` is what the newest report says, `asOf` its date: `operating`,
  `repair`, `unconfirmed` (sources conflict or are old), `planned`.
- A governorate with no line has no published report. The card says that this
  is not the same as having no fibre.
- SilkLink is described, not drawn: its route is unpublished.

To update: open the new report, add it to `SOURCES`, change the fact, its
`asOf` and `sources`, and set `CHECKED_ON` once every entry was reviewed.

## Colour

`--atlas-speed-1…5` in `app.css`, slow to fast, mixed from each theme's
`--warning` and maps hue. Latency reads the ramp backwards. The class breaks
are the same at every level, so a colour is one speed in all three views.
Cable status is a line pattern, not a colour.

## Tests

- `scripts/atlas/build-telecom.test.ts`: the committed JSON matches the
  snapshot, small units are suppressed, the Golan is excluded.
- `Domain/atlas/telecom/telecom.test.ts`: every fact is cited, every source is
  used, ids exist on the map.
- `Pages/serverRendering.test.ts`: the server-rendered page has the list, the
  table and an entry for every citation.
- `tests/Feature/Atlas/AtlasTelecomPageTest.php`: the route and the redirect.
- `Lib/atlasPalette.test.ts`: the ramp in all 14 themes.
