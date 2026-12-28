# «كنوز سوريا» (`/museum`)

Eight thousand years of Syria, from the painted pottery of Tell Halaf to the Damascene
house. The page begins with a **walk**: a modern museum of eleven halls, one for each era,
where any piece tells its story when pressed. Under it the same pieces follow each other
along a **time line**: each era opens with a photograph of its real place, wears a strip of
its own ornament, then shows its pieces, wherever they are kept today.

## Data

| What | Where |
|---|---|
| Eras and pieces | `resources/data/museum.json` |
| How each photograph is cut and lit, the ornament bands | `scripts/museum/sources.json` |
| **Generated:** pieces | `public/assets/museum/<id>.webp` (lit, with its shadow), `<id>-large.webp`, `<id>-shape.webp` |
| **Generated:** the rest | `place-<era>.webp`, `band-<era>.webp`, `wall.webp` (the first also `-small`) |
| **Generated:** the halls | `hall/slab.webp`, `panel.webp`, `plaster.webp` (`scripts/museum/build_hall.py`), and `hall/front-{light,dark}[-tall].webp`: the view of the front door, saved from the walk itself. Take them again when the front changes |

- **Every piece names its source and its photograph**, with the photographer, the
  licence and a link to the original. Only public domain, CC0, CC BY and CC BY-SA
  photographs are used. A cut-out picture stays under the licence of its original.
- **A card says no more than its source.** Dates keep the source's range, and what is
  disputed says «على الأرجح» or «لعله». `now` tells where the piece is kept.
- **No invented symbols.** An era is styled only from its own art and places. The bands are
  cut from its pieces (`bands` in `sources.json`). A flag appears only if one is documented.
- **The turning shape is an estimate** made from one photograph. The page says so.

### Adding or changing a piece

1. Add it to `museum.json`, with its story (`more`), its material (`made`) and `tall`, its
   height in the halls in metres. The halls find a place for it by themselves. `form` decides how it is shown:

   | `form` | Opened |
   |---|---|
   | `picture` | a flat picture to zoom |
   | `figure` | raised from its photograph (`deep`: depth for its height) |
   | `vessel` | turned on its axis from its outline |
   | `lamp` | turned, with light inside |

   `rest` is how it is shown in its room: `stand` (in a niche), `hang`, `frame` or `lamp`.
   `span` is its width in columns: a row adds up to 12. `lead` puts its text beside it, and
   `pair` shows it beside its neighbour on a phone. `gleam` is how much it shines (0 to 1).
2. Say in `sources.json` how to cut the photograph, if the default is not enough:
   `cut` (`white` for a white ground), `crop` and `quad` (shares of width and height),
   `lift` (brighter), `flat` (thin things), `edge`.
3. Build its media, then raise `version` in `museum.json` so browsers fetch it again:

```sh
python3 -m venv .venv && .venv/bin/pip install pillow numpy scipy opencv-python-headless onnxruntime
swiftc -O scripts/museum/cut.swift -o cut && ./cut <originals>/<id>.jpg <originals>/<id>.mask.png
.venv/bin/python scripts/museum/build_media.py <originals> <depth.onnx> <piece id>
```

Without a piece id the script makes everything; with `scenes` it makes only the places, bands
and wall. The place photographs are `<originals>/place/<era>.jpg`.

`<originals>` holds one photograph per piece, `<id>.jpg`. What stands free also needs its
cut-out, `<id>.mask.png`, white on the piece: `cut.swift` makes it on a Mac, and any other
tool will do. `<depth.onnx>` is
[Depth Anything V2 Small](https://github.com/DepthAnything/Depth-Anything-V2). None of this
is needed to run the site.

## The page

| File | Holds |
|---|---|
| `Domain/museum/collection.ts` | the data and the addresses of the pictures |
| `Pages/Museum/_components/Walk.tsx` | the walk: its words, its bar of eras and the story of a piece |
| `Pages/Museum/_components/PieceStory.tsx` | the story itself, shared by the walk and the time line |
| `Pages/Museum/_components/TimeLine.tsx` | the line of years: beside the rooms, or a strip above them on a phone |
| `Pages/Museum/_components/EraRoom.tsx` | an era: its place, its band and its pieces |
| `Pages/Museum/_components/PieceView.tsx` | the close look and its card |
| `Pages/Museum/_lib/turntable.ts` | the piece that turns (WebGL2, no library) |
| `Pages/Museum/_lib/walk/` | the halls, see below |
| `Pages/Museum/museum.css` | the looks of both, by day and by night |

- **The time line stays light.** The page scrolls natively and nothing is tied to scrolling: no
  scroll-driven animation, filter, blur or reflection. Light and shadow are baked into the
  pictures, which load as they come near. (A first version turned every piece while
  scrolling and fell to 36 frames a second on a slow laptop.)
- **It follows the site's theme**: daylight in the light one, lamps in the dark one. `.museum`
  and `.museum-view` set the theme's colour names again, so shared controls follow.
- Titles use **Amiri**, cut down to the Arabic letters (`public/fonts/amiri`, SIL OFL 1.1).
- **3D loads only when a piece is opened**, draws only while something moves, and
  frees the graphics memory on closing. Without WebGL2 the photograph stays.
- **A piece turns only as far as its photograph allows** (`reach` in `turntable.ts`): a
  statue less than a relief, a vessel all the way round.
- **Reduced motion** keeps an opened piece still until the visitor turns it.
- `#<era id>` goes to an era and `#<piece id>` opens a piece, so each has a link of its own.

## The walk

WebGL2 without a library, in a chunk of its own that loads after the page is up. Until then,
and without WebGL2, a picture of the front door stands in its place, and the time line below
holds every piece.

| File in `_lib/walk/` | Holds |
|---|---|
| `plan.ts` | where the halls and pieces are, and where one stands to see them |
| `light.ts` | the lamps, and how much light reaches a point |
| `build.ts`, `bake.worker.ts` | the building of one hall with its light, made in a worker |
| `scene.ts`, `shaders.ts` | the drawing: loads a hall, keeps it, frees it |
| `walk.ts` | the visitor: walking, looking round, turning a piece, the tour |

- **Light is worked out once**, per corner and for day and night together, so changing the theme
  only mixes the two. The one thing drawn twice is the mirror in the floor.
- **Only the hall one is in and its two neighbours are kept.** The rest load as one comes near.
- **It gives way on a slow device**: less sharp first, then no mirror, and at last still views
  that fade into each other (also for reduced motion, and without a graphics chip).
- **It rests.** Nothing is drawn while the walk is off the screen, in a hidden tab, or
  twenty seconds after the last touch.
- A hand on the halls scrolls the page up and down as anywhere else. Across, it looks round or
  walks on; only an open piece takes the whole hand.
