# My town today (بلدتي اليوم)

Canonical route: `/atlas/my-town` (deep link `?t=C3985`, a place's p-code) · Page: `Pages/Atlas/MyTown.tsx` · Controller: `App\Http\Controllers\AtlasController::myTown`

Type a town and see two things: who came back to it since December 2024, and
whether its night light did. It covers 7,948 cities, towns and villages.

The page has no props, no database table and no API: every figure is a
committed file.

## Data

| Part | Source | File |
|---|---|---|
| Returns, population, displaced people per town | IOM DTM, the newest round in the repository | `resources/data/atlas-towns.json` (a lazy chunk) |
| Arabic names and positions | OCHA populated places | in the same file |
| National figures, how to read the light | | `resources/data/atlas-my-town.json` |
| The most returned-to towns of a governorate or district | | `resources/data/atlas-top-towns.json` |
| One October night of every year, 4 km cells | NASA Black Marble, repacked from the `/atlas/nights` grid | `public/assets/atlas/nights/octobers-*.bin` |
| Sharp nights (500 m) | the `/atlas/nights` detail planes | `public/assets/atlas/nights/detail/` |

`scripts/atlas/build-towns.mjs` (`npm run map:towns`) writes the first five
from committed inputs only. `build-towns.test.ts` rebuilds them and fails when
they are stale. Refresh: [runbooks/atlas-data-refresh.md](../runbooks/atlas-data-refresh.md) § My town.

- **Returns** are people back from displacement inside Syria plus people back
  from abroad. Counts under 10 read «أقل من 10».
- **The large cities** are surveyed by neighbourhood; the page adds them up.
- **Names** are OCHA's. 356 places IOM surveys are missing from OCHA's list and
  keep IOM's English name, because no source gives an Arabic one. The list dates
  from 2020: places renamed since are in `RENAMED` (`build-towns.mjs`), each with
  its source. Other names people type are in `OTHER_NAMES` (`Domain/atlas/towns.ts`).

## When a light "came back"

`relight()` in `build-towns.mjs`. All of these must hold:

- lit in 2012, by the lit threshold of `/atlas/nights`;
- then dark for at least 24 months in a row, and not dark again since;
- lit in the newest month that has a reading, and the middle of the last six
  months, a missing one counted as dark, is at least a quarter of 2012's;
- the first lit month is December 2024 or later, and at least 90% of the
  months have a reading.

Lit and dark are read from the middle of six months, because one cloudy month
proves nothing. A town reads the one 4 km cell it stands in, so a village
beside a city can read the city's light. Every other town gets a comparison
of October 2012 and October 2026, or a line saying its light is too faint to
compare (`lightLine()`).

## The map

MapLibre with one custom WebGL2 layer (`_lib/lightLayer.ts`), loaded after the
search. `_lib/townDirector.ts` plays the film; `_lib/useTownMap.ts` loads
and joins the parts. `_lib/townScene.ts` opens the map for this page and for
«أضواء عادت» on `/atlas/nights` ([atlas.md](atlas.md)).

- The search, the figures, a town's light over the years and its picture work
  without the map and without WebGL. When the nights fail to load, the search
  and the figures still work.
- A chosen town is shown as it is today. The map then asks whether to play its
  years (`YearsPrompt`); closing the question ends it for the visit, and the
  play button stays.
- With reduced motion the map jumps instead of flying, and the film cuts from
  night to night.
- When a phone drops the page's graphics, the map is built again.
- Colours are the `--nights-*` tokens; gold only marks a light that came back.
- `Pages/Atlas/_lib/townLights.ts` reads the light files.

## Sharing

- **The picture** («شارك …») is drawn on a canvas by
  `_lib/townShare.ts`: three nights, the name, the figures.
- **On X** the post is `townPost()`: the town's news and its address. X cannot
  be handed a picture, so the picture is copied to be pasted. Without it the
  post shows the link's card.
- **A link to a town** (`?t=`) previews as that town: `TownPreview`, card
  `/og/r/town/{code}.png` (see [guidelines/seo.md](../guidelines/seo.md)).

## Links in

The `/atlas`, `/atlas/nights` and `/atlas/telecom` headers; every town of
«أضواء عادت» on `/atlas/nights?view=returned`, which the line «وعاد الضوء إلى …»
links to; the unit card on
`/atlas` and the «العائدون» section of `/governorates/{id}`, both through
`Domain/atlas/topTowns.ts`; «لكل السوريين في الخارج» on `/abroad`, which a town
links back to beside `/crossings`.

## Tests

`Domain/atlas/towns.test.ts`, `topTowns.test.ts`,
`Pages/Atlas/_lib/townLights.test.ts`, `nightsReturned.test.ts`,
`returnsDirector.test.ts`, `scripts/atlas/build-towns.test.ts`,
`Pages/serverRendering.test.ts`, `tests/Feature/Atlas/AtlasMyTownPageTest.php`.
