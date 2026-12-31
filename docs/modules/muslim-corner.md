# Muslim Corner (قُرّة)

The `/muslim` module provides an integrated suite of Islamic civic/lifestyle tools. It encompasses the **Roznama (Prayer Times / Hijri Calendar)** and the **Quran Reader / Audio Player**.

Tools render as server-routed shells. Some tools depend on live audio, location services or map tiles.

Like the games hub, each tool lives at its own **real server route** under
`/muslim/<slug>`: a tool URL is shareable, survives a reload, and renders on the
server. The hub at `/muslim` lists the tools as cards; the old `?tab=` scheme is
gone, and its shared links 301 to the matching sub-page.

---

## 1. Routes

| Method | Path | Inertia component | Notes |
|---|---|---|---|
| GET | `/muslim` | `Muslim/Index` | Hub; renders the tool grid from `TOOLS` |
| GET | `/muslim/prayer` | `Muslim/Prayer/Index` | Prayer times + Hijri + log |
| GET | `/muslim/quran` | `Muslim/Quran/Index` | Quran reader / audio |
| GET | `/muslim/qibla` | `Muslim/Qibla/Index` | Local bearing, live compass and on-demand map |
| GET | `/muslim/adhkar` | `Muslim/Adhkar/Index` | Morning & Evening Adhkar with daily counters |
| GET | `/muslim/sham` | `Muslim/Sham/Index` | Authentic hadiths that name al-Sham, with references |
| GET | `/muslim/radio` | `Muslim/Radio/Index` | Followed recitation |

All are public closures in `routes/web.php` on the standard web middleware stack.
`/roznama` is its own top-level page
(§2.2), not under `/muslim`.

## 2. Sub-Modules

### Morning & Evening Adhkar (`/muslim/adhkar`)

Bundled offline dataset (`resources/data/adhkar.json`, 34 authentic entries from Hisn al-Muslim with tashkil, repetition counts, fadl, source citations, full hadith text, and vocabulary explanations) served with zero network dependency through `Domain/adhkar/data.ts` and `Domain/adhkar/progress.ts`.

- **Smart Period Default**: Opens to Morning Adhkar before 15:00 Damascus time (`Asia/Damascus`) and Evening Adhkar from 15:00 onward, with an accessible RTL tab switcher (`useTabList`) showing live completion counts for both periods.
- **Sticky Progress & Dual Reading Modes**: A sticky header bar tracks progress as the visitor scrolls. Supports both a full scrollable list mode (with optional "hide completed" filter and "continue" jump) and a distraction-free single-dhikr focus mode with a circular progress ring. Auto-advance smoothly scrolls or advances to the next incomplete dhikr once a repetition target is reached.
- **Daily Device Persistence**: Counts live in `localStorage` (`sz-muslim-adhkar-progress`) per period (`morning:<order>`, `evening:<order>`), sync across tabs, and automatically reset at Damascus midnight (`Asia/Damascus`).
- **Completion State & Details**: Completing the last remaining dhikr in a period displays a serene completion message ("تقبّل الله منك") that does not replay on reload. Each entry's source, fadl, hadith text, and vocabulary notes open in `ResponsiveSettingsDialog`.

### Hadiths on al-Sham (`/muslim/sham`)

Bundled offline dataset (`resources/data/sham-hadiths.json`) read through `Domain/shamHadiths/data.ts`. Every entry names al-Sham, Damascus or its Ghouta, and its ruling on dorar.net is صحيح, إسناده صحيح or صحيح جدا.

- **Text and reference**: text, scholar, source, number, ruling and takhrij are copied from the entry's `url`. Only the spacing around punctuation and three vowel or hamza slips are corrected (`بالشامٍ`, `فاذا`, `اذا`). The narrator of `fasad-ahl-al-sham` is قرة بن إياس المزني, as dorar.net's other entries for the same hadith name him; the linked entry says قرة بن أعين.
- **One wording per hadith**: when several narrations carry the same meaning, the collection keeps one. Check for that before adding an entry.
- **Long narrations** carry an `excerpt`, an exact passage of `text` that names al-Sham. The card opens on it and expands to the full text.
- **Reading controls**: a sticky bar sets the text size (seven steps in rem) and shows or hides the tashkeel. Both live in `localStorage` (`sz-muslim-hadith-prefs`). Copying always gives the vowelled text with its reference.
- **Links**: `/muslim/sham#<id>` opens one hadith, so an `id` must not change once published.

### Qibla compass

The start button requests device orientation where required and gets one browser position. The page computes the initial great-circle bearing from geographic north using the Kaaba point in `resources/data/kaaba.json`. The prayer pages use the same point. The position, heading, and generated route live in the page's memory.

The compass uses Safari's magnetic heading and absolute orientation on supported Android Chromium browsers. The bundled WMM2025 model corrects declination locally. Green alignment and haptics require a stable reading within the bearing uncertainty threshold (and an acceptable accuracy estimate whenever the browser exposes one, as Safari does via `webkitCompassAccuracy`; Android Chromium does not report accuracy, so guidance is labelled approximate while still confirming alignment once stable). The page shows approximate guidance or a numeric bearing when readings are limited. Verify real devices before claiming support.

The Qibla document alone allows the orientation sensor features through Permissions Policy. Crossing that document boundary uses a full navigation. The map button lazy-loads the shared MapLibre canvas and the existing CARTO-backed styles; the route and markers are computed in memory, and tile requests reflect the map viewport.

The project icon adapts [Location Compass 1 by Streamline](https://icones.js.org/collection/streamline?s=location-compass-1) ([source SVG](https://icon-sets.iconify.design/streamline/location-compass-1/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Its original geometry is scaled and recolored to match the daily tools.

The site distributes the [`geomagnetism` Apache-2.0 license](../../public/licenses/geomagnetism.txt) at `/licenses/geomagnetism.txt`.

### 2.1 Quran Reader (`/muslim/quran`)
A hyper-optimized complete Quran reading and listening client.
- **Unified Payload Architecture**: The entire text structure (Ayahs, Surahs, Parts, Page definitions) is heavily compressed into a single 290KB JSON payload (`public/quran-data/mushaf-unified.json`).
- **Main-Thread Yielding**: The JSON is dehydrated to CPU memory sequentially using `yieldToMain()` chunking, bypassing `requestIdleCallback` to guarantee immediate UI rendering while strictly avoiding main-thread freezes.
- **Per-Surah Audio (MP3Quran v4)**: playback streams one file per surah and seeks to each Ayah's `start_ms` from the v4 ayah timings, so moving between Ayahs of one surah is a gapless in-file seek. Quality tiers are picked automatically (Opus → MP3-64 → source), the next surah is prefetched, and per-Ayah EveryAyah files remain as a fallback when a recitation/surah has no v4 timings.
- **Karaoke Highlight**: the word sounding now is highlighted (v4 word timings, aligned to the local Madina words by normalised matching), and the active word fills letter by letter from the v4 letter timings (`الحرف k/n`), with auto page-flip at the end of the visible Ayahs.
- **Reciter Catalogue (v4)**: recitations are selected by their permanent v4 code (`reciter/rN`); stored preferences are migrated from the old app ids/EveryAyah folders.
- **Audio Auto-Play / Auto-Flip**: reaching the last Ayah on the page flips to the next page and continues playback.
- **Uthmanic Display**: Native browser typography rendering via `quran-hafs.woff2`.
- **Fixed 25px Font**: The Mushaf page is always rendered at 25px — the size that keeps the Madina layout proportions (line width, stretch factors) correct. No user font-size control.
- **Fill-Viewport Scaling**: `MushafPage` uniformly scales each page (up or down) until either the slot width or the viewport height limit is hit, on both mobile single-page and desktop double-page spreads. Fitting is done purely by the `scale()` transform (never by squeezing the fixed-width layout), and the page stays centered via a flex wrapper with `items-start` so height measurement is never corrupted.
- **Focus Mode**: `quranFocus` in the app-shell store (`Lib/appShell.ts`) hides the navbar (`Navbar` returns `null` on `/muslim/quran`) and the reader chrome (top row, surah/juz row, pager), giving the reclaimed space to the viewport so the text enlarges; the bottom transport stays pinned so playback remains controllable. `Muslim/Quran/Index.tsx` gives the reader the full viewport height in focus mode (it drops the `--sz-navbar-h` offset).
- **Double-click to play**: a single click highlights an Ayah; a double click plays its recitation, in both normal and focus mode. Double-click only starts — it never stops — and double-clicking another Ayah while one is playing switches to it (the player stops the current recitation and starts the new one).

### 2.2 Roznama (`/roznama`)
A consolidated daily dashboard combining timing and locale.
- **Prayer Times**: Location-based adhan calculation (Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha), read through `Domain/prayer/times.ts`.
- **Syrian Civic Calendar**: Native rendering using `syrian-date.ts`, blending Hijri and Syrian naming conventions seamlessly contextually.

- **Year wheel** (`/roznama/year`, `Pages/Roznama/Year.tsx`): 2027 or the 2026-2027 school year as a ring of days, with official and school dates, both calendars and the seasons. Dates and sources are edited in `Pages/Roznama/_lib/yearWheel.ts`; the drawing (`yearWheelSvg.ts`) is shared by the screen, the printed A4 sheet and the PNG. Personal dates stay in `localStorage['sz-year-wheel']` and travel only inside a link the visitor copies (`#d=`, never sent to the server). Lunar dates follow Umm al-Qura, like the computed ones in `variableHolidays.ts`; when a sighting is announced, change both together.

### 2.3 Prayer times, location and the shared settings panel

One module owns each fact, so `/muslim/prayer`, `/roznama`, Home and the board's
`prayer` widget cannot drift apart:

- **Location** — `Domain/location/preference.ts`: the city, the manual
  coordinates, the location mode (manual city / GPS / IP / manual numbers), the
  resolved point, the one reactive store every surface reads, and the
  "preference → request parameters / place label" resolvers. It is the only
  writer of the `sz-muslim-*` and Home/Roznama location keys; see
  [settings-sync.md](settings-sync.md) §4 for the read precedence between the two
  key families. Device geolocation itself (GPS/IP requests) stays in
  `Domain/location/location.ts`; `LocationModeSelector` is its control.
- **Timings** — `Domain/prayer/times.ts`: the typed `GET /api/prayer-times`
  response (`{ governorate, latitude, longitude, method, timings, hijri }`), one
  fetch, and `usePrayerTimes(location, method, options)` for the plain-effect
  surfaces. The board widget keeps react-query and calls the same fetch through
  `sources.prayerTimes`.
- **Next/active prayer** — `Domain/prayer/nextPrayer.ts`: `prayerSchedule`,
  `nextPrayer` and `activePrayer`. A prayer starting exactly now is already
  active; after Isha the next prayer is tomorrow's Fajr (`rollover: false` is the
  named option a small tile uses to say "today's prayers are over");
  `includeSunrise: false` is the named option for a surface that lists only the
  five prayers. Sunrise is an event, never a prayer (`isPrayer: false`).
- **Hijri date** — `Domain/prayer/hijri.ts`: `hijriDateLabel(response.hijri)` for
  the endpoint's Umm al-Qura date and `formatHijriDate(date)` for the client-side
  fallback.
- **Calculation methods** — `Domain/prayer/methods.ts` projects
  `resources/data/prayer.json`, which `PrayerController` validates against: the
  picker offers `methods` (the twelve, in display order) and the endpoint also
  accepts `unlisted_method_ids` (7, 14, 15, 16) so a stored method is kept rather
  than silently reset. `default_method` is the Syrian standard (Muslim World
  League) and is not restated in TS or PHP.
- **Settings panel** — `Domain/prayer/PrayerSettingsFields`: location source,
  city, manual coordinates and (optionally) the calculation method, inside
  `Domain/prayer/ResponsiveSettingsDialog` (a bottom sheet on a phone, a centred
  dialog above `md`), rendered by `/muslim`, Roznama and Home's settings dialog.
  Each surface passes only its own copy (city label, whether the method select
  appears) and mirrors `onLocationChange` to its account-settings call.

### 2.4 Quran Radio (`/muslim/radio`)
"Followed recitation": continuous MP3Quran v4 playback (the whole mushaf, surah after surah) with the text under it. It replaces the old live streams, which had no timeline and so could never show what was being recited.
- **Global player**: one audio element + zustand store (`Domain/quran/quranPlayer.ts`) outside React, so playback survives view switches and is shared by the radio page, the Board `quran` widget, the reader and the floating mini player.
- **Floating mini player**: `Domain/quran/QuranMiniPlayer` (mounted once, above the Inertia page, by `QuranMiniPlayerHost` in `Providers/AppRoot`, so it survives visits) keeps any recitation of the shared player — the radio's or the reader's — visible and controllable after the visitor leaves the page that started it. Its bar names the surah, ayah, reciter and source (the source label carries a small icon that becomes an equalizer while reciting) and links back in one tap (the reader link lands on the ayah being recited); it collapses to that bar (the default on phones) or expands to the rolling five-word window (`QuranWordWindow`, compact) with prev/play/next and mute. It floats like a picture-in-picture window: it follows the pointer frame by frame, a soft magnet draws it in near a corner, and on release it is thrown (release velocity projected ahead) to the nearest corner and settles on a spring (`linear()` easing; reduced motion skips the animation); and the corner is remembered per device (`sz-quran-mini-player-corner`); the grip button moves it by keyboard (Enter cycles corners, arrows pick a side). It hides on `/muslim/quran`, and on `/muslim/radio` while the radio owns playback. On phones (< `md`) it is a full-width bar docked at the bottom by default (its own remembered position, `sz-quran-mini-player-corner-narrow`; it only moves up or down), with 44px targets; while docked at the bottom it publishes `--sz-mini-player-inset` (height + offset + safe area), which sizes the page-end spacer in `QuranMiniPlayerHost`, the `html` scroll padding, and lifts the toasts and the consent card. It steps aside while a text field has focus on a touch device (the on-screen keyboard), and every inset includes `env(safe-area-inset-*)`. It fetches nothing extra. When and where it shows lives in `Domain/quran/miniPlayerRules.ts` (tested): anything playing or loading always has a control — it hides only on the page that owns that playback, and the radio in the reader is pinned to the top, clear of the reader's own bar. The engine keeps the matching invariant (`quranPlayer.ownership.test.ts`): audio never plays without an owner (`source`) — `stop()` clears pending seeks and the source (abandoning the download), a superseded start is ignored, the element pauses itself if anything starts it ownerless, and lock-screen play/pause are explicit, never a toggle. `QuranMiniPlayerHost` keeps a failed chunk load or render error inside the player (retried with backoff, or when the connection returns) so it cannot unmount the app.
- **Text**: `QuranWordWindow` renders the words around the one being recited, in the recitation's riwayah (v4 `/v4/surahs/{n}/text`).
- **Continue in the reader**: maps the current `surah:ayah` to a page (`findPageForAyah`) and opens the reader there.
- **Sleep timer + data usage**: the deadline lives in the player store (`sleepUntil` in `Domain/quran/quranPlayer.ts`), so it survives leaving `/muslim/radio`; usage accrues globally (`Domain/quran/usageStore.ts`) and is shown in both the radio tab and the reader.

---

## 3. API Endpoints
All functionality is heavily front-end and statically bundled; minimal dynamic backend required.

## 4. Storage Assets
- **Quran Payload**: `/public/quran-data/mushaf-unified.json`
- **Uthmanic Font**: `/public/fonts/quran/`

## 5. Data Sources & Credits
- **Quran text & Madina layout**: King Fahd Glorious Quran Printing Complex (KFGQPC), vendored under `public/quran-data/`.
- **Uthmanic font**: KFGQPC HAFS Uthmanic Script, vendored as `public/fonts/quran-hafs.woff2` for offline use.
- **ayah mark ornament**: `quranpedia/ayah-marks` (`015-regular`, DigitalKhatt family) — see `AyahMark` ATTRIBUTION.md for the upstream license caveat.
- **Recitation audio**: MP3Quran v4 (`https://api-staging.mp3quran.net/v4`, base set by `VITE_MP3QURAN_API`), streamed per surah from `cdn.mp3quran.net` with ayah/word/letter timings (excluded from the offline cache). EveryAyah per-Ayah files remain as a fallback.
- **Followed recitation**: MP3Quran v4 on-demand surah files from `cdn.mp3quran.net` (no live streams).
- **Prayer times**: Aladhan timings API via the server proxy (`GET /api/prayer-times`), cached per day.
- **Weather**: Open-Meteo + OpenWeatherMap via the server proxy (`GET /api/weather`), cached 10 min server-side and 15 min in the browser; Home and Roznama read the user's point through `Domain/weather/weather.ts` (`useWeather`).
- **Morning & Evening Adhkar**: [`Seen-Arabic/Morning-And-Evening-Adhkar-DB`](https://github.com/Seen-Arabic/Morning-And-Evening-Adhkar-DB) (MIT License), derived from *Hisn al-Muslim* (حصن المسلم) by Sheikh Sa'id ibn Ali ibn Wahf al-Qahtani, vendored at `resources/data/adhkar.json`.
- **Hadiths on al-Sham**: the hadith encyclopedia of [dorar.net](https://dorar.net/hadith) (الموسوعة الحديثية, الدرر السنية), reviewed entry by entry on 2026-12-22; each entry links to its page there.
- **Approximate geolocation**: `ipwho.is` (see `Domain/location/location.ts` for the GPS/IP requests and `Domain/location/preference.ts` for the GPS → IP → manual coordinates → city order).
