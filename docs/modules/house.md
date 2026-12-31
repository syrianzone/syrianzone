# People's Assembly (`/house`)

The members of the 2026 People's Assembly as one picture: Syria drawn with one
hexagon tile per sitting member. The same tiles form three more pictures, and one
governorate can be seen at a time with a card for each of its members.

| Picture | `?view=` | What it shows |
|---|---|---|
| الخريطة | none | One tile per member: a governorate is as large as its number of members |
| الأرض | `land` | The real borders: a governorate's tiles are as large as its land allows its members |
| القاعة | `hall` | The half circle, in blocks by the chosen colour |
| الأجيال | `ages` | Lines by decade of birth. The reader gives a birth year and gets a seat among them |

## Data

`house_members_2026` (managed at `/admin/house`), or the bundled snapshot
`Pages/House/members2026.ts` when the table cannot be read. `buildRoster()` in
`Pages/House/roster.ts` puts both into one shape.

- Only members with the status `active` get a tile and are counted. A member who
  resigned or died stays findable, always with that word: in the search, in the
  list of names and under «أعضاء سابقون» in their governorate.
- A member's governorate is the admin's choice (`governorate_id`) when there is
  one, else the source's text. A member with neither has a seat in the hall and a
  line in the list of names, but no tile.
- 136 members were elected and 70 appointed by decree (December 2026). The page
  says which for every member: by colour on a tile, and in words on a card's
  heading, in the search, in the list of names and when a tile is pointed at. It never suggests that a town voted for an appointed member.

## Address

`/house?view={picture}` opens a picture and `/house?governorate={id}` one
governorate (ids from `resources/data/governorates.json`); an unknown value opens
the map. Opening a governorate is a step in the browser's history, so Back closes
it and finds it again from a member's page. The change
goes through Inertia's router: a bare `history.replaceState` is lost on Back.
Inertia mounts the page anew on Back, so the colour, the legend's group, the
search and the reader's birth year are kept with `useRemember`. The birth year
stays in the browser: it is not in the address and is not sent anywhere, unless
the reader shares their picture, whose words name it.

## The pictures

| Part | File |
|---|---|
| State, search, colours, legend | `AssemblyExplorer.tsx` |
| Any of the four pictures, with its names | `AssemblyMap.tsx` |
| One governorate's cards | `GovernoratePanel.tsx` |
| Which tile belongs to whom, the hall's seats | `tiles.ts` |
| Every governorate's honeycomb inside its real borders | `land.ts` |
| Lines by decade, and where a birth year stands among them | `generations.ts` |
| The birth year's slider, the members of the same year | `YourYear.tsx` |
| Where the names stand | `labels.ts` |
| One tile, with a photo or a figure | `Seat.tsx`, `shapes.ts` |
| Whose photo it is, and which size to load | `portraits.ts` |
| The picture to share, its words and its dialog | `sharePicture.ts`, `AssemblyShare.tsx` |
| Seats flying from one picture to the next | `useSeatFlights.ts` |
| Colours, the same in all themes | `.sz-assembly-stage` in `resources/css/app.css` |

- The honeycomb comes from `npm run map:house`
  (`scripts/export-house-tiles.mjs`), which fits a hexagon grid to the outline in
  `resources/data/atlas-map.json` and writes `resources/data/house-tiles.json`. A
  test fails when the file is stale. The file holds a few spare tiles, so a member
  more or less needs no new export.
- `shareCells()` gives each governorate as many tiles as it has members, nearest
  to where it lies. A governorate's size on the map is its number of members, not
  its land.
- Inside a governorate a tile's place means nothing. `spreadAppointed()` mixes the
  two groups evenly, because colours sorted into two areas look like a claim about
  those areas.
- No two hexagons touch in any picture, and a face stays inside its own.
  `gap()` measures the space between two; `pictures.test.ts` checks every pair in
  every picture, and on the map also when a governorate gains or loses a member.
- `landLayout()` looks for the largest honeycomb that fits inside each
  governorate's borders. Damascus is too small for faces, so it stands enlarged
  beside the country, and a beam leads there from where it lies. No other
  governorate's name stands on the beam.
- `mapLabels()` places every name over no tile, no land and no other name, and
  draws a line only when a name found no room beside its tiles.
- The slider moves at once and the picture follows with `useDeferredValue`, so it
  stays smooth on a slow phone.
- A flying seat is only drawn inside its own picture, because the pictures are not
  equally tall: one that starts where words or buttons are now appears on its way.
- With `prefers-reduced-motion` the pictures change without any movement.

## Corrections to the source

The CSV starts from Omran's list. What was changed since, and why:

| Member | Now | Source |
|--------|-----|--------|
| 133 | Born 1966, Omran says 1986 | [Syrian Memory](https://syrianmemory.org/archive/figures/6a1f047dc82a607529fb8c98), syrianassembly.com |
| 197 | Resigned on 13 September 2026 | [The Assembly's channel](https://t.me/syriapam/9025) |
| 208 | Added: appointed in November 2026 | [SANA](https://sana.sy/presidency/2645630) |
| 22 members | A Facebook or X account Omran does not list | The account itself: its name, its town or its posts from the Assembly |

- An account is added only after opening it. Lists elsewhere also hold accounts of
  people with the same name, news posts and accounts that no longer exist.
- «لا حساب معروف» means no account is listed here, not that the member has none.
- Change the CSV, run `node scripts/export-house-members.mjs`, and add a migration
  for tables that are already filled. It changes only what still has the old value.

## Photos

`resources/data/house-portraits.json` lists the members who have a photo, by
member number: whose photo it is and the name of its file. The files are
`public/images/house/{file}.webp` (320 px) and `{file}-s.webp` (96 px): a square
cut-out without its background, the head in the middle, its top 7% below the
edge.

- A photo shows only while the member with that number still has the name in the
  file, so it never stands on someone else after a seat changes hands.
- A new photo gets a new file name, for example `12-2`. Browsers keep a picture
  for a year, so the old name would go on showing the old one.
- A member without a photo keeps the figure. Add one only when its source names
  the person: a likeness is not a source.
- `/house` gets every small photo in one request: `resources/data/house-faces.bin`
  is the `-s.webp` files one after another, and `loadFaces()` hands them out. Run
  `npm run faces:house` after a photo changes; a test compares the two. If the
  file does not load, each seat asks for its own photo.
- The pictures take the small ones, a governorate's cards the large ones. With
  the browser's data saver on the pictures get none, the cards and the lists of
  names the small ones.
