# Aman — Digital Safety Hub (`أمان`)

Aman (`/aman`) is Syrian Zone's interactive cybersecurity and digital-literacy hub tailored to real Syrian threats: ShamCash & wallet phishing, WhatsApp hijacking, post-sanctions APK cleanup, bank card CVV/OTP fraud, misinformation, and protecting parents' phones.

---

## 1. Routes

| Method | Path | Controller / Component | Notes |
|---|---|---|---|
| GET | `/aman` | `AmanController@index` → `Aman/Index` | Hub with bespoke tool cards, live 10-second scam test (`HubLiveTestCard`), track links, official directory links, and family share card |
| GET | `/aman/links` | `AmanLinkController@index` → `Aman/Links` | Anonymous link lookup and abuse reporting |
| GET | `/aman/qr` | `AmanLinkController@qr` → `Aman/Qr` | Camera QR scanning with the same link lookup |
| GET | `/aman/reels` | `AmanController@reels` → `Aman/Reels` | Full-screen 20-card swipeable deck. Supports SSR deep-link props `?track=<id>` and `?reel=<id>` |
| GET | `/aman/simulator` | `AmanController@simulator` → `Aman/Simulator` | 8-episode interactive Syrian smartphone simulator («يوم بلا احتيال») with 3 live shields (`wallet`, `accounts`, `privacy`) |
| GET | `/aman/fakenews` | `FakeNewsTestController@index` → `FakeNewsTest/Index` | Misinformation swipe quiz («هل تميّزها؟»); `/games/fakenews` 301-redirects here |
| GET | `/aman/checklist` | `AmanController@checklist` → `Aman/Checklist` | 4 practical checklists (21 items total), local persistence, QR family share card. Supports SSR deep-link prop `?list=<id>` |
| GET | `/aman/first-aid` | Disabled (404) | Route currently disabled; `Pages/Aman/FirstAid.tsx` and `resources/data/aman-first-aid.json` remain isolated from active bundles |

### Public Anonymous Stats API (`/api/v1/aman/*`)

- `GET /api/v1/aman/stats` — returns aggregated `items` (`safe`/`trapped` counts for `r01..r20`, `sim01..sim08`), `simulator_scores` (`"0".."8"`), `total_runs`, and `average_score`.
- `POST /api/v1/aman/answer` — records one `safe` or `trapped` outcome for a reel or simulator item (`AmanRules::answer()`).
- `POST /api/v1/aman/result` — records one completed simulator run score `0..8` (`AmanRules::result()`).

No `user_id`, IP, or identifying column is ever stored (`aman_item_stats`, `aman_simulator_score_stats`).

### Link checker

`POST /api/v1/aman/links/check` (throttled via the `aman-links` limiter: 30/min per IP) compares the submitted URL with public source records and warnings without opening the URL, persisting the lookup, or shipping submitted payloads to Sentry (`App\Support\Security\SentryScrubber` filters errors, traces and breadcrumbs for the public and moderation link APIs). `AmanLinkDirectory` reads active GovWeb records, SyOfficial accounts and linked current ministries, the sites and government app directories, the border crossings authority, Abroad resources and their published channels, phonebook citations, the currency page's sources and exchange portal, open jobs and recruitment portals, and the visual identity references. Its short cache projects these existing datasets. Exact matches, domain-only matches, cited references, IDN/punycode host alerts, and the Syrian government namespace carry distinct meanings, and an active published warning always takes precedence over directory matches.

The Syrian Zone site, media host, and published official profiles are recognized as first-party. The public Codex directory contributes each published project's listing, repository, homepage, and documentation. On shared hosts a project's repository root can match known formatting variants without qualifying other repositories or paths.

`POST /api/v1/aman/links/report` (throttled via the multi-window `aman-link-reports` limiter: 5/min and 20/day per IP) stores the submitted link, canonical host, report count, and optional note privately for moderation while silently deduplicating repeat submissions and already-warned domains. A pending report alone never appears in public results. Superadmins review pending reports stacked by canonical domain at `/admin/aman-links`, where promoting a report to a host-wide warning or dismissing a domain stack resolves every pending report under that host in one atomic transaction. URL and exact-host warnings are distinct. Reporter notes are scrubbed automatically once reviewed, and the optional review reference stays private with separate public warning text.

### QR scanner

The scanner follows the Qibla compass's Inertia document boundary (enforced by `SecurityHeaders` and excluded from `public/sw.js` Inertia caching). Only the top-level `/aman/qr` document enables same-origin camera access (`camera=(self)`). Inertia requests entering or leaving it trigger a full document navigation, `X-Frame-Options: DENY` / `frame-ancestors 'none'` prevent embedding, and the microphone stays disabled. A click requests video using the rear camera when available. The page closes the stream after decoding, explicit stop, tab hiding, or navigation.

The scanner prefers the browser's hardware-accelerated `BarcodeDetector` and lazily loads `jsQR` as a fallback to decode a small crop of the video in the browser. No images or video are sent. A recognized web address is submitted to the existing Aman link-check API and receives the same directory results and warnings. Text, Wi-Fi credentials, and other QR payloads stay local, and scanned addresses are never opened automatically.

The site distributes the [`jsQR` Apache-2.0 license](../../public/licenses/jsqr.txt) at `/licenses/jsqr.txt`.

---

## 2. Datasets & Bundle-Split Domain Architecture

All Arabic content lives as validated JSON under `resources/data/`:

- `resources/data/aman-reels.json` (20 reels across 6 tracks)
- `resources/data/aman-simulator.json` (8 episodes)
- `resources/data/aman-checklist.json` (4 checklists, 21 items)
- `resources/data/aman-first-aid.json` (6 emergency guides; not imported by active routes)

On the frontend, `resources/js/Domain/aman/` splits datasets and helpers into focused leaf modules so Vite only ships the JSON a route needs:

- `tracks.ts` — track metadata, rank calculators, share URL/text builders, lightweight ID indexes (`AMAN_REEL_IDS`, `AMAN_CHECKLIST_ITEM_IDS`)
- `storage.ts` — SSR-safe `localStorage` helpers (`COMFORT_MODE_KEY`, checklist/reels/simulator persistence; imported by `useComfortMode.ts` with zero JSON payload)
- `plural.ts` — the counted nouns Aman uses (`ARABIC_COUNTS`); the `tamyīz` helper itself, `formatArabicCount`, is `Lib/arabicCount.ts`
- `reels.ts`, `simulator.ts`, `checklists.ts`, `firstAid.ts` — per-dataset loaders
- `content.ts` — re-export barrel kept for unit & SSR tests (`content.test.ts`, `serverRendering.test.ts`)

`Checklist.tsx` lazy-loads `AmanChecklistShareCard.tsx` (and `Lib/qr.ts`) only when the share dialog opens.

---

## 3. SEO, OG Cards & Client-Side Share Cards

- **Static OG cards (`public/og/aman*.png`)**: Built via `resources/og/cards.json` using bespoke Al-Madar project icons (`aman`, `aman_reels`, `aman_simulator`, `fakenews`, `aman_checklist` in `resources/data/project-icons.json`).
- **Dynamic previews & RecordCards**: `App\Support\Seo\Preview\Resolvers\AmanPreview` (registered in `Previews::RESOLVERS`, `cardType = 'aman'`) generates custom OG cards (`/og/r/aman/{checklist|reel|track}-*.png`) for `/aman/checklist?list=`, `/aman/reels?reel=`, and `/aman/reels?track=`, and emits Schema.org `HowTo` / `ItemList` JSON-LD on the canonical `/aman/checklist` and `/aman/reels` pages.
- **Client-side share cards**: `AmanShareCard`, `AmanScoreShareCard`, and `AmanChecklistShareCard` render through `BrandShareFrame` in both `360×640` (9:16 story) and exact `440×440` (1:1 square) formats, reading Al-Madar tokens (`warning`, `success`, `destructive`, `nodeInk`) from `Lib/theme.ts` and generating ISO 4-module quiet-zone QR codes (`#171A2E` on `#FFFFFF`) via `Lib/qr.ts`.
