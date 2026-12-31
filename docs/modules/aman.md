# Aman — Digital Safety Hub (`أمان`)

Aman (`/aman`) is Syrian Zone's interactive cybersecurity and digital-literacy hub tailored to real Syrian threats: ShamCash & wallet phishing, WhatsApp hijacking, post-sanctions APK cleanup, bank card CVV/OTP fraud, misinformation, and protecting parents' phones.

---

## 1. Routes

| Method | Path | Controller / Component | Notes |
|---|---|---|---|
| GET | `/aman` | `AmanController@index` → `Aman/Index` | Hub with bespoke tool cards, live 10-second scam test (`HubLiveTestCard`), track links, official directory links, and family share card |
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
