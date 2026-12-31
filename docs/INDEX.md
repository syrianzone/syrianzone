# Syrian Zone — Documentation Index

Canonical task-oriented router and complete index of all active documentation in `docs/`.
Start with [`AGENTS.md`](../AGENTS.md) for non-negotiable rules and `bash scripts/gate.sh` for the CI quality gate.

---

## Task-Oriented Quick Router

| I want to… | Start here |
|---|---|
| Run the app locally & seed dev data | [getting-started/development.md](getting-started/development.md) |
| Understand the codebase layout & modules | [architecture/system_map.md](architecture/system_map.md) |
| Build UI, use themes, tokens, or shared primitives | [guidelines/design-and-conventions.md](guidelines/design-and-conventions.md) · [architecture/brand-and-ui-system.md](architecture/brand-and-ui-system.md) |
| Check accessibility rules & run the axe gate | [guidelines/accessibility.md](guidelines/accessibility.md) |
| Add/update SEO metadata, JSON-LD, or OG cards | [guidelines/seo.md](guidelines/seo.md) |
| Change or add a section icon | [ICONS.md](../ICONS.md) · [design/section-icons/README.md](design/section-icons/README.md) |
| Work on bundle size, compression, or list perf | [architecture/performance.md](architecture/performance.md) |
| Call or add a `/api/v1` endpoint | [reference/api.md](reference/api.md) · [reference/routes-api-map.md](reference/routes-api-map.md) |
| See where the API is heading and which step comes next | [architecture/api-platform-plan.md](architecture/api-platform-plan.md) |
| Inspect database tables or R2 asset storage | [reference/database-schema.md](reference/database-schema.md) · [reference/asset-storage.md](reference/asset-storage.md) |
| Deploy to production or staging | [getting-started/deployment.md](getting-started/deployment.md) · [getting-started/staging.md](getting-started/staging.md) |
| Manage Cloudflare DNS/cache, edge purge, or R2 custom domain | [runbooks/cloudflare-and-r2.md](runbooks/cloudflare-and-r2.md) |
| Update official CVs from SANA / Al-Ikhbariya | [runbooks/govtcvs-official-updates.md](runbooks/govtcvs-official-updates.md) |

---

## Complete Active Documentation Index

### Getting Started
| Document | Description |
|---|---|
| [getting-started/development.md](getting-started/development.md) | Prerequisites, local quickstart, seeders, dev server, useful artisan commands |
| [getting-started/deployment.md](getting-started/deployment.md) | Production hybrid fast-release + Docker blue/green deploys (`Dockerfile.base`, Brotli-9/Gzip-9, Valkey, OPcache JIT, multi-worker `inertia-ssr`, PHP CVE mitigations), Cloudflare edge purge, backups, rollback |
| [getting-started/staging.md](getting-started/staging.md) | `staging.syrian.zone` sibling stack and operational caveats |

### Architecture
| Document | Description |
|---|---|
| [architecture/system_map.md](architecture/system_map.md) | High-level architecture diagram, tech stack, directory map, request flows, complete module index |
| [architecture/brand-and-ui-system.md](architecture/brand-and-ui-system.md) | Al-Madar tokens, 14 concrete themes + `system`, Beiruti + IBM Plex typography, `Components/brand\|layout\|directory\|share`, OG & X-card pipeline |
| [architecture/performance.md](architecture/performance.md) | Cloudflare stateless HTML/API edge caching, SHA-256 CSP hashes (`InlineScripts`), 103 Early Hints, Valkey, OPcache JIT, SSR cluster, Vite 8/Rolldown chunking, Brotli-9/Gzip-9 precompression, lean SW precache, `useProgressiveList`, font subsetting |
| [architecture/api-platform-plan.md](architecture/api-platform-plan.md) | Phased plan to one stable, documented API for web, MCP, apps and admin tools: decisions, target shape, Phase 0 fixes, per-module PRs |

### Guidelines & Standards
| Document | Description |
|---|---|
| [guidelines/design-and-conventions.md](guidelines/design-and-conventions.md) | Styling, 15-entry theme registry, RTL, layering (`Pages → Domain → shared`), shared primitives, backend conventions, testing & quality gate |
| [guidelines/accessibility.md](guidelines/accessibility.md) | WCAG A+AA standard: landmarks, labels, feedback, forms, tabs, RTL, contrast across 14 themes, 74+ route axe gate |
| [guidelines/seo.md](guidelines/seo.md) | Server-rendered meta (`SeoMeta`), canonical/OG/Twitter cards, JSON-LD, sitemap & robots |
| [design/section-icons/README.md](design/section-icons/README.md) | Section icons: the final drawings, their geometry and the scripts that build and wire them (spec in `ICONS.md`) |

### Modules
| Document | Description |
|---|---|
| [modules/abroad.md](modules/abroad.md) | Syrians abroad (`/abroad`) — a directory of sources per host country: data model, sourcing rules, verification record |
| [modules/alerts.md](modules/alerts.md) | National early warning & emergency alerts (`/alerts`) — ClimWeb / CAP 1.2 ingestion, polygon map, update chains, outage transparency, homepage ticker, and API |
| [modules/house.md](modules/house.md) | People's Assembly (`/house`): the four pictures made of its members (map, land, hall, generations), the governorate view, its data and photos, and how to rebuild the honeycomb |
| [modules/martyrs.md](modules/martyrs.md) | Martyrs memorial (`/martyrs`) — the curated records and portraits, the names of «ردع العدوان», the figures' sources, adding people and corrections |
| [modules/liberation.md](modules/liberation.md) | «هكذا تحررت» (`/liberation`) — the 3D film of «ردع العدوان» on the map: the story's data and sources, how the land is built, the scene |
| [modules/museum.md](modules/museum.md) | «كنوز سوريا» (`/museum`) — the time line of eras: the pieces and their sources, how photographs become lit and turning things, how the page stays light |
| [modules/jobs.md](modules/jobs.md) | Jobs (`/jobs`) — openings read every day from official job pages: sources, sync rules, suggestions, how to add a source |
| [modules/universities.md](modules/universities.md) | Syrian Universities (`/universities`) — interactive campus map, directory, 4-way compare, MOHE tuition notes, and cross-directory SSoT links (adapted from EduSyria) |
| [modules/agent-mcp.md](modules/agent-mcp.md) | Agent/MCP surfaces: authenticated `/mcp/admin` (tokens, permission ceiling, audit trail) and unauthenticated read-only `/mcp/public` |
| [modules/aman.md](modules/aman.md) | Aman digital safety hub (`/aman`): reels, Syrian phone simulator, checklists, fake-news quiz, anonymous stats, dynamic OG previews |
| [modules/board.md](modules/board.md) | "لوحتي" widget dashboard at `/board` — normative spec |
| [modules/crossings.md](modules/crossings.md) | Border crossings and ports at `/crossings` — live status list and the static illustrated map |
| [modules/directories.md](modules/directories.md) | SyOfficial, Phonebook, Gov Apps, and Hotels directories |
| [modules/games.md](modules/games.md) | Games hub at `/games`: 2048, Solitaire, Tarneeb, Trix (FakeNewsTest moved to `/aman/fakenews`) |
| [modules/guess-who.md](modules/guess-who.md) | Multiplayer Guess Who game relayed over Laravel Reverb |
| [modules/mishwar-places.md](modules/mishwar-places.md) | Hidden Places ("مشوار") at `/mishwar` — data model, image pipeline, API, moderation |
| [modules/news-map.md](modules/news-map.md) | News map at `/news-map`: what official channels announced that changes a place, how a post becomes a story, the rules of the reader and how to change them |
| [modules/muslim-corner.md](modules/muslim-corner.md) | Muslim Corner: prayer times, Quran reader, followed-recitation radio, Ramadan imsakiya |
| [modules/atlas.md](modules/atlas.md) | Atlas of Syria at `/atlas` and the dark-sky and night-lights views at `/atlas/nights`: the drawn governorate and district map, its data (`atlas_*` tables, `AtlasData`, the live layer), the Black Marble monthly grid, colour tokens, API and tests (legacy `/population` redirects) |
| [modules/atlas-telecom.md](modules/atlas-telecom.md) | Telecom map at `/atlas/telecom`: speed-test dots and figures, the cable drawing, sources and how to update them (legacy `/telecom-map` redirects) |
| [modules/atlas-my-town.md](modules/atlas-my-town.md) | «بلدتي اليوم» at `/atlas/my-town`: a town's returns and night light, when a light counts as back, the WebGL map, its data and how to rebuild it |
| [modules/atlas-vegetation.md](modules/atlas-vegetation.md) | Vegetation cover observatory at `/atlas/vegetation`: FAO 2024 land cover raster, governorate choropleths, FAO GIEWS / ASIS drought condition, 2001–2025 historical trends (legacy `/ghars/vegetation` 301-redirects) |
| [modules/promises.md](modules/promises.md) | Promises tracker (`عداد الوعود`) at `/promises` — data model, pages, admin, wiring |
| [modules/pwa.md](modules/pwa.md) | Installable app and push notifications: the home screen install card, topics and sending, and the review of where each section can notify |
| [modules/recipes.md](modules/recipes.md) | Wasfatna recipes ("وصفاتنا") at `/recipes` — data model, API v1, moderation, AI/import, SEO, `food.syrian.zone` cutover |
| [modules/settings-sync.md](modules/settings-sync.md) | Device ↔ account preference sync: conflict modal, location key families, single account writer |
| [modules/tierlist-x-automation.md](modules/tierlist-x-automation.md) | Requirements and acceptance criteria for `@SyrianZone` tierlist announcements on X |
| [modules/transit.md](modules/transit.md) | Transit maps, community Transit Studio, and moderation workflow |
| [modules/wildlife.md](modules/wildlife.md) | Syrian wildlife guide (`/wild`) — data model, sourcing rules, verification |
| [modules/ghars.md](modules/ghars.md) | Ghars Syrian plants guide & home-planting advisor (`/ghars`, `/ghars/advisor`) — open data sources, attribution, scoring engine |
| [modules/codex.md](modules/codex.md) | Syrian Codex open-source community hub, projects directory, and GitHub contributors (`/codex`, `/codex/projects`, `/codex/explore`, `/admin/codex`) |

### Implementation plans

| Document | Scope |
|---|---|
| [Syria at night](plans/atlas-nights/README.md) | Proposed work for `/atlas/nights`, delivery order and shared state |
| [0 · Reader experience](plans/atlas-nights/00-experience.md) | Core journey, controls, state transitions and usability checks |
| [1 · Stage and timeline](plans/atlas-nights/01-stage-and-time.md) | Responsive map, playback, trend and accessible readings |
| [2 · Compare two months](plans/atlas-nights/02-comparison.md) | Reveal slider, threshold crossings, uncertainty and shareable links |
| [3 · Places and years](plans/atlas-nights/03-places-and-years.md) | Governorate calculations and same-month maps across years |
| [4 · Share and release](plans/atlas-nights/04-share-and-release.md) | CSV export, regression tests and browser checks (share card since removed) |
| [5 · Map and light](plans/atlas-nights/05-map-and-light.md) | Map fitting, orientation labels and colour scale |
| [6 · Place history](plans/atlas-nights/06-place-history.md) | Cell inspection and a calendar of monthly observations |
| [7 · Recurring light](plans/atlas-nights/07-recurring-light.md) | Same-month frequency map and uncertainty rules |
| [8 · Source resolution](plans/atlas-nights/08-source-resolution.md) | Real-data studies and on-demand detail |
| [9 · Quality and precision](plans/atlas-nights/09-quality-and-precision.md) | Observation quality, threshold decisions and regional measurements |
| [10 · Source continuity](plans/atlas-nights/10-source-continuity.md) | Data refresh safety and the NOAA-20 transition |

### Reference
| Document | Description |
|---|---|
| [reference/api.md](reference/api.md) | Central `/api/v1` reference — bootstrap, navigation/icons, public read-only civic datasets, search, transit, polls, places, promises, user, and admin CRUD endpoints + error contract |
| [reference/asset-storage.md](reference/asset-storage.md) | `filesystems.media_disk` (`r2` vs `public`), R2 bucket layout, `SafeRemoteImageFetcher`, upload allowlists & caps, exported module icons, and `AvatarService` |
| [reference/database-schema.md](reference/database-schema.md) | ER-style schema chart of every table (from migrations) |
| [reference/routes-api-map.md](reference/routes-api-map.md) | Full web, `/admin` console, MCP, and modular API route map grouped by feature |

### Runbooks
| Document | Description |
|---|---|
| [runbooks/cloudflare-and-r2.md](runbooks/cloudflare-and-r2.md) | Cloudflare zone/account migrations (Error 1000 prevention), edge cache rules & CI purge, stale-chunk recovery, and dual-source R2 media host cutovers |
| [runbooks/govtcvs-official-updates.md](runbooks/govtcvs-official-updates.md) | Editorial ops playbook (intentionally in Arabic) for tracking and applying official decree/cabinet updates to `/govtcvs` |
| [runbooks/atlas-data-refresh.md](runbooks/atlas-data-refresh.md) | Refreshing the atlas's figures: check freshness, fetch a DTM / rainfall / climate snapshot, import it, read the change report, import on production |

### Security & Threat Models
| Document | Description |
|---|---|
| [security/tierlist-x-automation-threat-model.md](security/tierlist-x-automation-threat-model.md) | Threat model for tierlist X announcements |
| [security/tierlist-x-automation-assessment.md](security/tierlist-x-automation-assessment.md) | Security assessment and verification evidence for tierlist X announcements |
| [security/threat-model-review-report.md](security/threat-model-review-report.md) | Scoped threat-model review for bounded answer discovery and X command diagnostics |

### Architecture Decision Records (ADRs)
| Document | Description |
|---|---|
| [adr/0001-architecture-decision-records.md](adr/0001-architecture-decision-records.md) | ADR policy and template |
| [adr/0002-durable-tierlist-social-outbox.md](adr/0002-durable-tierlist-social-outbox.md) | Durable outbox architecture for tierlist X delivery |
| [adr/0003-zero-downtime-deploys.md](adr/0003-zero-downtime-deploys.md) | Blue/green deploys behind Caddy health checks and slimmer boot |

### Platform & Ecosystem
| Document | Description |
|---|---|
| [platform/android-twa.md](platform/android-twa.md) | Bubblewrap TWA packaging of the PWA for Google Play (retired; wrapper kept in `_legacy/android/`) |
| [ecosystem.md](ecosystem.md) | Satellite subdomain projects outside this repository |

### Archive (Historical)
- [archive/ui-ux-simplification-exploration.md](archive/ui-ux-simplification-exploration.md) — historical pre-redesign UI/UX exploration audit (retained for context; superseded by the Al-Madar redesign).
