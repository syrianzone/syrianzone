# People's Assembly (`/house`)

The members of the 2026 People's Assembly as one picture: Syria drawn with one
hexagon tile per sitting member. The same members can also be seen in the hall,
or one governorate at a time with a card for each.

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
  says which for every member: by colour and by the figure's shade on a tile, and
  in words on a card's heading, in the search, in the list of names and when a
  tile is pointed at. It never suggests that a town voted for an appointed member.

## Address

`/house?governorate={id}` opens one governorate (ids from
`resources/data/governorates.json`). Opening one is a step in the browser's
history, so Back closes it and finds it again from a member's page. The change
goes through Inertia's router: a bare `history.replaceState` is lost on Back.
Inertia mounts the page anew on Back, so the place, the colour, the legend's
group and the search are kept with `useRemember`.

## The map

| Part | File |
|---|---|
| State, search, colours, legend | `AssemblyExplorer.tsx` |
| The map or the hall, governorate names | `AssemblyMap.tsx` |
| One governorate's cards | `GovernoratePanel.tsx` |
| Which tile belongs to whom, the hall's seats | `tiles.ts` |
| Where the names stand | `labels.ts` |
| One tile or card, with a photo or a figure | `Seat.tsx` |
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
- `mapLabels()` places every name over no tile and no other name, and draws a line
  only when a name found no room beside its tiles.
- `portrait_url` on a member replaces the figure: a square cut-out, the head in
  the middle, its top 7% below the edge. No member has one yet.
- With `prefers-reduced-motion` the pictures change without any movement.
