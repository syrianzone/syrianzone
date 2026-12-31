# Syrian Zone: High-Level System Map

High-level navigation map for the **Syrian Zone** codebase: a unified, same-origin **Laravel + Inertia.js + React (TypeScript)** monolith. Cookie-based session auth (Google OAuth), no separate backend/frontend workspaces.

---

## 1. System Architecture Overview

```mermaid
graph TD
    User([User Browser])
    Edge[Cloudflare Edge<br/>HTML/API Cache + Early Hints]
    Caddy[Shared Caddy<br/>Blue/Green Health Checks]
    Proxy[Nginx container<br/>base-php8.4-node22 + s6]
    Laravel[Laravel 13 App Engine<br/>PHP-FPM + OPcache JIT]
    SSR[Inertia SSR Cluster<br/>Node 22, up to 4 workers]
    React[React 19 Views]
    DB[(MySQL 8.4<br/>+ spatial columns)]
    Valkey[(Valkey 8<br/>Cache / Sessions / Queue)]
    R2[(Cloudflare R2<br/>assets / geojson / backups)]
    Reverb[Reverb WebSockets :6001]
    Queue[Queue Worker + Scheduler<br/>s6 longruns]

    User <-->|HTTP / Edge-Cached HTML & Assets| Edge
    Edge <-->|Origin Miss / Authenticated / XHR| Caddy
    Caddy <-->|Blue/Green Upstream| Proxy
    Proxy <-->|FastCGI| Laravel
    Laravel <-->|SSR Render :13714| SSR
    Laravel <-->|Inertia Props| React
    Laravel <-->|Eloquent ORM / Spatial SQL| DB
    Laravel <-->|Cache / Session / Queue| Valkey
    Laravel -->|Flysystem S3 driver| R2
    React <-->|Echo + pusher-js| Reverb
    Queue --> Laravel
```

### Technology Stack (current)

| Layer | Technology |
|---|---|
| Edge & CDN | Cloudflare (stateless guest HTML caching via `PublicHtmlEdgeCache`, public `/api/v1/*` cache rule, 103 Early Hints, Smart Tiered Cache, 0-RTT, CI cache purge) |
| Backend | Laravel 13, PHP 8.3+ (runtime image PHP 8.4 with dynamic FPM pool + OPcache tracing JIT), Eloquent ORM |
| Admin & personal hubs | Unified Inertia Admin Console (`/admin/*`, wrapped by `Components/admin/AdminLayout.tsx` + `AdminSubNav.tsx`, incl. `/admin/users`, `/admin/polls`, `/admin/suggestions`, `/admin/transit`, `/admin/crossings`, `/admin/sites`, `/admin/house`, and all module consoles; `/superadmin` 301-redirects to `/admin/users`) + Personal & Contributor Hub at `/dashboard` |
| Frontend bridge | Inertia.js v3 (Laravel ↔ React page props, persistent `MainLayout`, hover prefetch), multi-worker SSR cluster (`ssr.tsx`, `docker/s6/ssr-cluster.mjs`) |
| View layer | React 19.2, TypeScript (strict), Tailwind CSS v4, shadcn-style components (Radix + CVA), Lucide icons |
| State/data | Zustand for map/studio stores; TanStack react-query (staleTime 5 min) for API data; the one API client in `resources/js/Lib/api.ts` |
| Mapping | MapLibre GL JS (shared canvas, RTL plugin and basemap styles in `Components/map/`) and Leaflet/react-leaflet (shared Leaflet bits in `Components/map/leaflet/`) |
| Realtime | Laravel Reverb (websockets) — Guess Who state relay, echo client in `resources/js/echo.js` |
| Database | MySQL 8.4 with spatial geometry columns (production); sqlite in tests (no spatial) |
| Cache / Sessions / Queue | Valkey (`valkey/valkey:8-alpine`, 256 MB `volatile-lru` with AOF persistence in production); array/sqlite in tests |
| Search | Laravel Scout, `collection` driver by default (`SCOUT_DRIVER`) |
| Storage | Cloudflare R2 via Flysystem S3 driver (media, transit geojson, tierlist assets, spatie backups) |
| Auth | Google OAuth via Socialite; Sanctum bearer tokens (agent/MCP surface); capability middleware aliases (`transit_admin`, `places_admin`, …, `superadmin`) |
| Monitoring | Sentry (Laravel + @sentry/react, CI sourcemap upload), Prometheus `/api/v1/metrics` |
| Backups | spatie/laravel-backup every 6h → local + R2 |
| Bundler | Vite 8 / Rolldown (`laravel-vite-plugin`, SSR build, Brotli-9/Gzip-9 precompression via Bun) |

---

## 2. Directory Tree Map

```
syrianzone/
├── app/
│   ├── Console/                 # Scheduled jobs & artisan commands (R2 migrations, HalaSyria sync…)
│   ├── Events/                  # Broadcast events (Guess Who state)
│   ├── Mcp/                     # Agent (MCP) server, tools and resources — see modules/agent-mcp.md
│   ├── Http/Controllers/        # One controller (or group) per feature module
│   │   ├── Admin/               # Unified admin console controllers (AdminOverview, UsersAdmin, CrossingAdmin, SyrianSiteAdmin, HouseAdmin…)
│   │   └── Api/                 # JSON API controllers (V1/ TransitController, VotingDataController, …)
│   ├── Models/                  # Eloquent models incl. spatial definitions
│   ├── Providers/               # AppServiceProvider (rate limiters, gates)
│   ├── Services/                # Isolated business logic (PlaceImageService, HalaSyriaService, WeatherService…)
│   │   └── Places/               # Places moderation domain, shared by the dashboard and MCP tools
│   ├── Support/                  # PermissionCatalogue + agent auth, Facts (resources/data/*.json), Security/SafeRemoteImageFetcher, Governorates, SEO supports
│   └── Exceptions/               # Domain refusals extending DomainActionException (Places, Directories, Transit, Users)
├── bootstrap/app.php            # Middleware config, aliases, CSRF exceptions, DomainActionException rendering, AutoLoginDevUser
├── config/                      # Standard Laravel config + reverb/scout/sentry/backup/inertia
├── database/migrations/         # Schema per module (see reference/database-schema.md)
├── docker/                      # s6-overlay longruns (queue, scheduler, reverb, inertia-ssr cluster, post-boot), php/zz-opcache-prod.ini, nginx conf
├── docs/                        # This documentation tree
├── public/                      # Static files, flag-replacer extension, .well-known assetlinks
├── resources/
│   ├── css/                     # Tailwind v4 entry (@theme tokens, themes, fonts)
│   ├── data/                    # Shared facts both languages read (governorates, syria box, …) — see its README
│   ├── js/
│   │   ├── Components/          # Shared UI: ui/ (shadcn), admin/ (AdminLayout, AdminSubNav), layout/, brand/, directory/, share/, poll/, charts/, map/, Icons/
│   │   ├── Contexts/            # AuthContext
│   │   ├── Domain/              # Modules more than one page needs (geography, places, prayer, …)
│   │   ├── Layouts/MainLayout.tsx
│   │   ├── Lib/                 # api.ts (the one client + error extractor), media.ts, analyticsConsent.ts, cn(), theme/font utils, routes, geo-utils…
│   │   ├── Pages/               # One folder per route/module (Inertia pages, incl. Admin/* and Dashboard/)
│   │   └── app.tsx / ssr.tsx    # Client + SSR entry points (both resolve pages through Lib/pages.ts)
│   └── views/app.blade.php      # Inertia root view
├── routes/                      # web.php, api.php, channels.php, console.php, ai.php (MCP servers)
├── scripts/                     # gate.sh (the CI gate), a11y_axe_audit.py, build-map-glyphs.mjs, atlas/…
├── tests/                       # Pest (Feature + Unit suites) and Vitest (*.test.ts, incl. layering + layoutStructure + a11yStructure)
├── Dockerfile / Dockerfile.base # Multi-stage app build on pre-baked base-php8.4-node22 (plus hybrid fast-release path in deploy.yml)
├── mobile/                      # Native apps: android/ (Kotlin) and ios/ (SwiftUI + TCA)
└── _legacy/                     # Retired mobile apps kept for reference only (not built by CI)
```

---

## 3. Request Flows

### Inertia page load
Browser → Nginx → Laravel controller → returns `Inertia::render('Page/Name', props)` → React 19 page component hydrates. Subsequent navigation is XHR-based SPA navigation.

### API data flow
React pages fetch JSON from `/api/v1/*` through the typed per-resource clients in `Domain/<module>/api.ts`, which sit on the one client in `Lib/api.ts` (CSRF, JSON, one timeout) and are wrapped in react-query (offlineFirst). Rate limits defined in `AppServiceProvider` + route middleware: `voting` 10/min, `promise-voting` 30/min per guest IP or 60/min per account, `public-api` 60/min per IP, `mcp` 120/min per API token (agent surface); contributors + `app-icon` + transit v1 reads + places reads throttle 60/min; Guess Who room create 10/min, join 30/min. See [reference/api.md](../reference/api.md).

### Spatial query flow (transit/places)
Controllers issue raw spatial SQL (`ST_AsGeoJSON`, `ST_Distance_Sphere`) against MySQL/MariaDB geometry columns; results cached (e.g. city geojson 1h) and large static datasets served from R2 CDN.

---

## 4. Module Index

| Module | Routes | Controllers | Pages (`resources/js/Pages/`) | Doc |
|---|---|---|---|---|
| Home portal | `/` | HomeController | Home.tsx | — |
| Polls / Tier list | `/polls/*`, `/tierlist*`, `/admin/polls`, `/api/v1/polls*` | PollController, CandidateController, CandidateGroupController, Api\V1\VotingDataController | Polls/, TierList/, Admin/Polls/ | [reference/api.md](../reference/api.md#5-polls--tier-list-voting-api-apiv1polls) |
| Transit | `/transit*`, `/admin/transit` (canonical; `/transit/admin` kept for backwards compatibility), `/api/v1/transit/*` | TransitAdminController, TransitStudioController, Api\V1\TransitController | Transit/ | [modules/transit.md](../modules/transit.md), [reference/api.md](../reference/api.md#4-transit--transit-studio-api-apiv1transit) |
| Mishwar (hidden places) | `/mishwar`, `/api/v1/places…`, `/my/places…` | Place*, PlaceDiscovery, PlaceEngagement controllers | Places/ | [modules/mishwar-places.md](../modules/mishwar-places.md) |
| Board ("لوحتي") | `/board`, `/api/v1/board` | BoardController | Board/ (14 widgets) | [modules/board.md](../modules/board.md) |
| Guess Who | `/guesswho*`, `/api/v1/guesswho/*`; admin (`guesswho.manage`) at `/admin/guesswho` + `/api/v1/admin/guesswho/*` | GuessWhoController, GuessWhoAdminController | GuessWho/, Admin/GuessWho/ | [modules/guess-who.md](../modules/guess-who.md) |
| Officials directory | `/syofficial`, `/api/v1/admin/syofficial/*` | SyOfficial*, SyOfficialAdminController | SyOfficial/ | [modules/directories.md](../modules/directories.md) |
| Phonebook | `/phonebook`, `/api/v1/admin/phonebook/*` | Phonebook*, PhonebookAdminController | Phonebook/ | [modules/directories.md](../modules/directories.md) |
| Gov apps | `/govapps`, `/api/v1/admin/govapps` | GovAppController, GovAppsAdminController | GovApps/ | [modules/directories.md](../modules/directories.md) |
| GovWeb Observatory | `/gov-web`, `/gov-web/{slug}`, `/admin/gov-web`, `/api/v1/gov-web*` | GovWebController, GovWebAdminController, `app/Services/GovWeb/*` | GovWeb/, Admin/GovWeb/ | [modules/directories.md](../modules/directories.md) |
| Directory Parity & SSoT | `/admin/parity`, `/api/v1/admin/directories/{parity,lookup-by-host}`; CLI `directory:audit-parity`, `sites:deduplicate-projected`, `syofficial:migrate-people-to-govtcvs` | Admin\DirectoryParityAdminController, `app/Services/Directories/DirectoryParityService` | Admin/Parity/ | [modules/directories.md](../modules/directories.md) |
| Hotels (HalaSyria) | `/api/v1/hotels*` | HotelController, HalaSyriaService | Places/ hotel layer | [modules/directories.md](../modules/directories.md) |
| Atlas of Syria | `/atlas` (canonical; `/population` 301-redirects), `/api/v1/atlas*` | AtlasController, Api\AtlasController | Atlas/ | [modules/atlas.md](../modules/atlas.md) |
| Widgets APIs | `/api/v1/weather`, `/answers`, `/recipes/today`, `/events/today`, `/feed`, `/prayer-times` | Weather/Answers/Recipe/Events/Feed/Prayer controllers | Board widgets consume these | [modules/board.md](../modules/board.md), [reference/api.md](../reference/api.md#8-atlas-contributors-widgets--utility-endpoints-apiv1) |
| External data | `/syid`, `/sites` (`/admin/sites`), `/house` (`/admin/house`), `/alignment`, `/syrian-contributors` (`/party` 301-redirects to `/` — phased out) | ExternalDataController, ContributorController, Admin\SyrianSiteAdminController, Admin\HouseAdminController | SyId/, Sites/, House/, Alignment/, SyrianContributors/, Admin/Sites/, Admin/House/ | — |
| Muslim Corner | `/muslim`, `/muslim/prayer`, `/muslim/quran`, `/muslim/radio`, `/muslim/ramadan/{city}`, `/roznama` | (Inertia closures) | Muslim/ (Index, Prayer, Quran, Radio, Ramadan), Roznama/ | [modules/muslim-corner.md](../modules/muslim-corner.md) |
| Games | `/games`, `/games/{2048,solitare,tarneeb,trix,microbus,tawla,kahraba,siniyeh}`, `/games/officials` (`/games/fakenews` 301-redirects to `/aman/fakenews`) | Inertia closures; OfficialsGameController (`/games/officials`) | Games/ | [modules/games.md](../modules/games.md) |
| Aman (`أمان` digital safety) | `/aman`, `/aman/reels`, `/aman/simulator`, `/aman/fakenews`, `/aman/checklist`, `/api/v1/aman/*`, `/api/v1/fakenews/*` | AmanController, FakeNewsTestController, `AmanStats`, `AmanPreview` | Aman/, FakeNewsTest/ | [modules/aman.md](../modules/aman.md) |
| Promises tracker (عداد الوعود) | `/promises`, `/promises/{number}`, `/promises/suggest`, `/api/v1/promises*`; admin `/admin/promises*` + `/api/v1/admin/promises/*` | PromiseController, PromisesAdminController, `app/Services/Promises/*` | Promises/, Admin/Promises/ | [modules/promises.md](../modules/promises.md) |
| Ministries (وزارات سوريا) | `/ministries`, `/ministries/{slug}` | MinistryController, `app/Services/Ministries/MinistryDirectoryService` | Ministries/ | — |
| Govt CVs (السير الذاتية للمسؤولين) | `/govtcvs`, `/govtcvs/movements`, `/govtcvs/{slug}`; admin `/admin/govtcvs*` | GovtCvController, GovtCvAdminController, `app/Services/GovtCvs/*` | GovtCvs/, Admin/GovtCvs/ | [runbooks/govtcvs-official-updates.md](../runbooks/govtcvs-official-updates.md) |
| Governorates (المحافظات السورية) | `/governorates`, `/governorates/{id}`, `/governorates/{id}/emergency.vcf` | GovernorateController, `app/Services/Governorates/*` | Governorates/ | — |
| Crossings (المعابر الحدودية) | `/crossings`, `/crossings/{slug}`, `/admin/crossings` | Inertia closures; Admin\CrossingAdminController | Crossings/, Admin/Crossings/ | [modules/crossings.md](../modules/crossings.md) |
| Syrians abroad (دليل السوريين في الخارج) | `/abroad`, `/abroad/{country}`; `/api/v1/abroad/*` | AbroadController, Api\AbroadApiController; `abroad:check-links` (monthly) | Abroad/ | [modules/abroad.md](../modules/abroad.md) |
| Martyrs memorial (شهداء الثورة) | `/martyrs`, `/admin/martyrs` | MartyrsController, MartyrsAdminController, `app/Services/Martyrs/*` | Martyrs/, Admin/Martyrs/ | [modules/martyrs.md](../modules/martyrs.md) |
| On this day (في مثل هذا اليوم) | `/on-this-day` | closure in `routes/web.php`, reads `resources/data/on-this-day.json` | OnThisDay/ | — |
| «هكذا تحررت» (معركة ردع العدوان) | `/liberation` | LiberationController | Liberation/ | [modules/liberation.md](../modules/liberation.md) |
| Museum (كنوز سوريا) | `/museum` | MuseumController | Museum/ | [modules/museum.md](../modules/museum.md) |
| Jobs (فرص العمل) | `/jobs`, `/admin/jobs`; `/api/v1/jobs` | JobsController, JobsAdminController, Api\JobsApiController; `jobs:sync` (daily) | Jobs/, Admin/Jobs/ | [modules/jobs.md](../modules/jobs.md) |
| News map (خريطة الأخبار) | `/news-map`, `/admin/news-map`; `/api/v1/news-stories` | NewsMapController, Admin\NewsMapAdminController, Api\NewsStoriesApiController; `news-map:sync` (every five minutes) | NewsMap/ | [modules/news-map.md](../modules/news-map.md) |
| Currency (الليرة السورية) | `/currency` | Inertia closure | Currency/ | — |
| Wildlife (الحياة البرية) | `/wild`, `/wild/{slug}` | WildlifeController | Wild/ | [modules/wildlife.md](../modules/wildlife.md) |
| Wasfatna recipes (وصفاتنا) | `/recipes*`, `/admin/recipes*`, `/api/v1/recipes*`, `/api/v1/admin/recipes/*` | Recipe* controllers, `app/Services/Recipes/*` | Recipes/, Admin/Recipes/ | [modules/recipes.md](../modules/recipes.md) |
| Telecom map (خريطة الاتصالات) | `/atlas/telecom` | AtlasController | Atlas/Telecom.tsx, Atlas/_components/telecom/ | [modules/atlas-telecom.md](../modules/atlas-telecom.md) |
| My town today (بلدتي اليوم) | `/atlas/my-town` | AtlasController | Atlas/MyTown.tsx, Atlas/_components/towns/ | [modules/atlas-my-town.md](../modules/atlas-my-town.md) |
| Quizzes | `/compass`, `/compass/stats`, `/compass/s/{shareId}`, `/priorities` | CompassController; `/priorities` is a closure | Compass/, Priorities/ | — |
| Legal & info | `/about`, `/stats`, `/privacy`, `/terms` | AboutController; the rest are closures | About.tsx, Stats.tsx, Privacy.tsx, Terms.tsx | — |
| Standalone pages | `/roznama`, `/shawarma`, `/justice` | (Inertia closures) | Roznama/, Shawarma/, Justice/ | — |
| Personal Hub & auth | `/dashboard` (Personal & Contributor Hub: Overview, Contributions, Saved & Bookmarks, Account; workspace switcher to `/admin`), `/auth/google*`, `/api/v1/user` | AuthController, DashboardController | Dashboard/ | — |
| Admin Console & Users | `/admin` (overview), `/admin/users` (Users & Permissions; `/superadmin` 301-redirects to `/admin/users`) | Admin\AdminOverviewController, Admin\UsersAdminController | Admin/Index.tsx, Admin/Users/ | — |
| Suggestions admin | `/admin/suggestions`, `/api/v1/admin/suggestions/overview` (open to capability-scoped moderators: `govtcvs.edit`, `syofficial.edit`, `govapps.edit`, `phonebook.edit`, `promises.review`, `places.review\|approve`, `transit.review_drafts` with `allowedTransitCities()` scoping) | IncomingSuggestionsAdminController, DirectorySuggestionAdminController | Admin/Suggestions/ | — |
| Navigation admin | `/admin/navigation`, `/api/v1/admin/navigation`, `/api/v1/navigation` | SiteNavigationAdminController | Admin/Navigation/ | — |
| Assets admin | `/admin/assets`, `/api/v1/admin/assets*` | AssetUploadController | Admin/AssetManager | [reference/asset-storage.md](../reference/asset-storage.md) |
| Agent / MCP | `/mcp/admin` (bearer token; `MCP_ENABLED` flag), `/admin/api-tokens` | MCP tools in `app/Mcp/`, `ApiTokenAdminController`, `RequireApiToken` | Admin/ApiTokens/ | [modules/agent-mcp.md](../modules/agent-mcp.md) |
| Site popup | `/admin/site-popup`, `/api/v1/admin/site-popup` (`site.popup`; shared as `sitePopup` prop, versioned dismiss) | SitePopupAdminController | Admin/SitePopup | — |
| Meta | `/sitemap.xml`, `/healthcheck`, `/api/v1/metrics`, `/api/v1/app-icon` | Sitemap/Metrics/AppIcon controllers | — | — |
