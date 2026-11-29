# Routes & API Map

Generated from `routes/web.php`, `routes/api.php`, `routes/ai.php`, and the modular route files:
- Public APIs: `routes/api-bootstrap.php` (`/api/v1/bootstrap`), `routes/api-public-civic.php` (public read-only civic datasets), `routes/api-civic-crud.php` (public read-only crossings, sites, house members)
- Admin console & pages: `routes/admin-console.php` (`/admin`, `/admin/polls`), `routes/admin-users.php` (`/admin/users` + users CRUD API), `routes/admin-civic-pages.php` (`/admin/crossings`, `/admin/sites`, `/admin/house`)
- Admin APIs: `routes/admin.php` (the `api` middleware group: Bearer tokens without CSRF, browser sessions with it; today `/api/v1/admin/{crossings,sites,house/members}`, `/api/v1/admin/govtcvs/*` and `/api/v1/admin/promises/*`) and `routes/web.php` (the module admin JSON still under `/api/v1/admin/*`, moving to `routes/admin.php` module by module)

Grouped by feature area, matching the module docs.

> [!TIP]
> For detailed request/response schemas, query parameters, rate limits, error envelopes, and the full canonical-to-legacy alias map, see the **[Central API Reference (`docs/reference/api.md`)](api.md)**.

Modules served under more than one prefix (transit admin, polls admin, asset manager, Guess Who, transit API/studio, Compass shares, the public widgets) are written **once** in the route files as a closure and mounted at each prefix, with the mount carrying the prefix, the route-name prefix and any per-prefix difference (an extra route, a different segment, a legacy-only throttle). Adding a route to either URL therefore means editing one place.

## Public web pages (`web.php`)

### Core / meta
| Method | Path | Handler |
|---|---|---|
| GET | `/` | HomeController@index — customizable links portal |
| GET | `/healthcheck` | closure → "OK" |
| GET | `/sitemap.xml` | SitemapController@index (DB-driven, 1h cache) |
| GET | `/up` | Laravel health endpoint |

### Polls / Tier list
- `GET /polls`, `GET /polls/{slug}`, `GET /polls/{slug}/leaderboard`
- `GET /tierlist`, `GET /tierlist/leaderboard`

### Promises tracker (عداد الوعود)
- `GET /promises` (list) · `GET /promises/{number}` (detail, numeric) · `GET /promises/suggest`
- Canonical JSON API (`/api/v1/promises/*`, in `api.php`): `POST /promises` (suggest, signed in), `GET /promises/speakers`, `POST /promises/{number}/reports`, `POST /promises/{number}/vote`

### Directories & data pages
- `GET /syofficial`, `/phonebook`, `/govapps`, `/atlas` (canonical; `/population` 301-redirects to `/atlas`)
- Inertia closures: `/priorities`, `/roznama`, `/shawarma`, `/justice`, `/crossings`, `/stats`, `/privacy`, `/terms`
- CompassController: `/compass`, `/compass/stats` (public anonymous aggregate), `/compass/s/{shareId}` (shared result card)
- AboutController: `/about` (fetches the repo's GitHub contributors, bots excluded, cached 1h)
- ExternalDataController: `/syid`, `/syrian-contributors`, `/sites`, `/house`, `/alignment` (`/party` 301-redirects to `/`)

### Guess Who
- Pages: `GET /guesswho` · `GET /guesswho/room/{roomCode}`
- Canonical JSON API (`/api/v1/guesswho/*`): `POST /rooms` (10/min) · `POST /rooms/{roomCode}/join` (30/min) · `POST /rooms/{roomCode}/actions` (120/min) · `GET /rooms/{roomCode}/state` (60/min) · `POST /broadcasting/auth` (30/min)
- Legacy JSON aliases (`/guesswho/*`): `POST /guesswho/rooms`, `POST /guesswho/room/{roomCode}/join`, `POST /guesswho/room/{roomCode}/action`, `GET /guesswho/room/{roomCode}/state`, `POST /guesswho/broadcasting/auth`

### Games
- `GET /games` · `GET /games/2048` · `GET /games/solitare` · `GET /games/tarneeb` · `GET /games/trix` (Inertia closures; records are device-local, no API)

### Muslim Corner
- `GET /muslim` (hub) · `GET /muslim/prayer` · `GET /muslim/quran` · `GET /muslim/radio` (Inertia closures; old `/muslim?tab=` links 301 to the matching sub-page)
- Quran bookmarks API: `GET`/`POST /api/v1/quran-bookmarks`, `DELETE /api/v1/quran-bookmarks/{surah}/{ayah}` (auth)
- Radio data usage: canonical `POST /api/v1/user/radio-usage`, `DELETE /api/v1/user/radio-usage` (legacy `POST /api/user/radio-usage`, `POST /api/user/radio-usage/clear`)

### Transit
- `GET /transit` (closure; cached cities with `ST_AsGeoJSON`)
- `GET /transit/city/{id}` → `Transit/city/[id]/Index`
- Old map URLs 301-redirect · `GET /transit/studio` · `GET /admin/transit` & `GET /transit/admin` (`transit_admin:any`)

### Mishwar (hidden places)
- `GET /mishwar` (old `/places` → 301)
- `GET /board` → Board dashboard (guest mode via localStorage)

### Auth & dashboard
- Web OAuth & session: `GET /user`, `GET /auth/google` + `GET /auth/google/callback`, `POST /logout`
- Cross-platform mobile token OAuth (`api.php`): `POST /api/v1/auth/google/token` (alias `POST /api/v1/auth/google`), `GET /api/v1/auth/user`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/logout-devices`, `POST /api/v1/auth/token/refresh`
- User settings: canonical `PATCH|PUT|POST /api/v1/user/settings` (legacy `POST /api/user/settings`)
- `GET /dev/impersonate/{role}` (dev only)

## Authenticated (`web.php` & `api.php`)

- Dashboard (`web.php`): `GET /dashboard`
- Admin console (`routes/admin-console.php`, `routes/admin-users.php`, `routes/admin-civic-pages.php`, `routes/web.php`):
  - `GET /admin` (`AdminOverviewController@index`) · `GET /admin/polls` (`AdminOverviewController@polls`, `polls_admin:any`)
  - `GET /admin/users` (`UsersAdminController@index`, `users_admin:users.ban`; `/superadmin` and `/superadmin/{any}` 301-redirect to `/admin/users`)
  - `GET /admin/crossings`, `GET /admin/sites`, `GET /admin/house` (`CivicAdminPagesController`, `superadmin`)
  - `GET /admin/suggestions` + `GET /api/v1/admin/suggestions/overview` (`IncomingSuggestionsAdminController`, capability-scoped)
- Legacy account aliases (`web.php`): `/api/user`, `POST /api/account/update|avatar|delete`, `POST /api/user/settings`, `POST /api/user/radio-usage(/clear)`
- Superadmin (`web.php`):
  - Revoke every agent token of a user: `DELETE /api/v1/admin/users/{userId}/api-tokens` (legacy `POST /api/v1/admin/api-tokens/revoke-all/{userId}`) — the only route in the `superadmin` group.
- Site-wide settings (`web.php`, `site_admin` group, capability per route):
  - Asset explorer (`assets_admin:assets.manage`): `/admin/assets` + `GET /api/v1/admin/assets/list`, `POST /api/v1/admin/assets/upload`, `DELETE /api/v1/admin/assets/delete`
  - Site navigation & icon catalog (`site.navigation`): `/admin/navigation` + `GET|PUT /api/v1/admin/navigation`
  - Homepage popup (`site.popup`): `/admin/site-popup` + `GET|PUT /api/v1/admin/site-popup`
- Agent API tokens (`web.php`, `agent_tokens` middleware: any capability holder, own tokens only; superadmins manage all; bearer-token callers refused): `/admin/api-tokens` + `POST /api/v1/admin/api-tokens`, `DELETE /api/v1/admin/api-tokens/{id}`

### Admin moderation panels (capability-gated)

Every panel below is gated by a single per-route capability, not by module membership. `ModuleCapabilityGuard` (in `app/Http/Middleware/`) denies any route inside these groups that does not name a capability, so a capability such as `phonebook.reorder` no longer implies `phonebook.delete`. Page shells and read-only indexes are tagged `any`, meaning "any one capability in this module". Adding a route to one of these groups therefore requires choosing its capability; `ModuleCapabilityRoutesTest` fails the build if one is missing, is not a real capability, is used on the wrong module's middleware, or if `any` appears on a mutating route.

| Area | Pages | API |
|---|---|---|
| Admin Console | `/admin` (`AdminOverviewController@index`), `/admin/suggestions` | `GET /api/v1/admin/suggestions/overview` (capability-scoped) |
| Polls | `/admin/polls` (`polls_admin:any`, `routes/admin-console.php`) | `/api/v1/admin/polls*` (writes, `routes/admin.php`); public reads `/api/polls*`, `/api/v1/polls*` |
| Places | `/admin/places` (`places_admin:any`) | `/api/v1/admin/places*`, `/api/v1/admin/place-photos*` and `/api/v1/admin/place-reports*` (`routes/admin.php`) |
| Transit | `/admin/transit`, `/transit/admin` (`transit_admin:any`) | `/api/v1/admin/route-drafts*`, `/api/v1/admin/routes*` (`routes/admin.php`) |
| Guess Who | `/admin/guesswho` (`guesswho_admin:guesswho.manage`) | `/api/v1/admin/guesswho/categories*`, `/api/v1/admin/guesswho/characters*` |
| Site navigation | `/admin/navigation` (`site_admin:site.navigation`) | `GET\|PUT /api/v1/admin/navigation` |
| Site popup | `/admin/site-popup` (`site_admin:site.popup`) | `GET\|PUT /api/v1/admin/site-popup` |
| SyOfficial | `/admin/syofficial` (`syofficial_admin:any`) | `/api/v1/admin/syofficial/categories*`, `/api/v1/admin/syofficial/entities*` |
| Gov apps | `/admin/govapps` (`govapps_admin:any`) | `/api/v1/admin/govapps*` |
| Phonebook | `/admin/phonebook` (`phonebook_admin:any`) | `/api/v1/admin/phonebook/categories*`, `/api/v1/admin/phonebook/entries*` |
| Compass | `/admin/compass*` (`compass_admin:compass.*`) | `/api/v1/admin/compass/figures*`, `/api/v1/admin/compass/personas*` |
| Users & Permissions | `/admin/users` (`users_admin:users.ban`, `routes/admin-users.php`; `/superadmin*` → 301) | `PATCH /api/v1/admin/users/{id}/ban` (`users.ban`), `POST /api/v1/admin/users`, `PUT\|DELETE /api/v1/admin/users/{id}`, `POST /api/v1/admin/users/{id}/restore` (`superadmin`) |
| Civic Datasets | `/admin/crossings`, `/admin/sites`, `/admin/house` (`superadmin`, `routes/admin-civic-pages.php`) | `GET\|POST\|PUT\|PATCH\|DELETE /api/v1/admin/{crossings,sites,house/members}` (`superadmin`, `routes/admin.php`) |
| Promises | `/admin/promises`, `/admin/promises/{id}/edit`, `/admin/promises/review`, `/admin/promises/speakers`, `/admin/promises/sectors` (`promises_admin:<capability>`) | `/api/v1/admin/promises*` |

### Agent / MCP surface (`routes/ai.php`, no session, no CSRF)

| Route | Auth | Notes |
|---|---|---|
| `POST\|GET\|DELETE /mcp/admin` | `auth:sanctum` + `RequireApiToken` + `throttle:mcp` | Only registered when `MCP_ENABLED=true`; session cookies and mobile user tokens (any token carrying the `mobile` ability) are refused. Effective permission = user's live permission AND token abilities. See [modules/agent-mcp.md](../modules/agent-mcp.md) |
| `POST\|GET\|DELETE /mcp/public` | Public + `throttle:public-api` | Only registered when `MCP_ENABLED=true`; strictly read-only, zero-PII public civic MCP server (`PublicServer`, 8 tools + `syrianzone://catalog/modules` resource). See [modules/agent-mcp.md](../modules/agent-mcp.md) |

## JSON API (`api.php` — Canonical `/api/v1/*` + Legacy Aliases)

See **[docs/reference/api.md](api.md)** for full payload schemas and parameter tables.

- **Auth (`/api/v1/auth/*`)**:
  - `POST /api/v1/auth/google/token` (alias `POST /api/v1/auth/google`)
  - `GET /api/v1/auth/user`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/logout-devices`, `POST /api/v1/auth/token/refresh`
- **Account, Preferences, Board & Bookmarks (`auth:sanctum`)**:
  - Account: `GET /api/v1/user`, `PATCH|PUT /api/v1/account`, `POST /api/v1/account/avatar` (10/min), `DELETE /api/v1/account`
  - User settings & radio usage: `PATCH|PUT|POST /api/v1/user/settings` (60/min), `POST /api/v1/user/radio-usage` (60/min), `DELETE /api/v1/user/radio-usage` (10/min)
  - Board sync: `GET|PUT /api/v1/board` (60/min)
  - Quran bookmarks: `GET|POST /api/v1/quran-bookmarks`, `DELETE /api/v1/quran-bookmarks/{surah}/{ayah}` (60/min)
- **Bootstrap, Navigation & Icon Catalog (`/api/v1/bootstrap`, `/api/v1/navigation`)**:
  - `GET /api/v1/bootstrap` (`routes/api-bootstrap.php`, ETag/304, `navigation`, `popup`, `themes`, `reference`, `datasetVersions`)
  - `GET /api/v1/navigation` (optional `?surface=home|navbar|mobile_menubar` & `?include_disabled=1`)
- **Public Read-Only Civic Datasets (`routes/api-public-civic.php` & `routes/api-civic-crud.php`, `throttle:public-api`)**:
  - `GET /api/v1/phonebook`, `GET /api/v1/syofficial`, `GET /api/v1/govapps[/{id}]`, `GET /api/v1/wildlife[/{slug}]`
  - `GET /api/v1/promises`, `GET /api/v1/promises/options`, `GET /api/v1/promises/{number}`
  - `GET /api/v1/ministries[/{slug}]`, `GET /api/v1/governorates[/{id}]`, `GET /api/v1/compass/stats`, `GET /api/v1/compass/config`
  - `GET /api/v1/crossings[/{slug}]`, `GET /api/v1/sites[/{slug}]`, `GET /api/v1/house/members[/{member_number}]`
- **Search**:
  - `GET /api/v1/search/global` (legacy `GET /api/v1/global-search`)
  - `GET /api/v1/transit/search` (legacy `GET /api/v1/search`)
  - `GET /api/v1/transit/pois` (legacy `GET /api/v1/geo/poi`)
  - `GET /api/v1/places`, `GET /api/v1/places/geocode`
- **Transit (`/api/v1/transit/*`)**:
  - `GET /api/v1/transit/cities` (legacy `/api/v1/cities`)
  - `GET /api/v1/transit/cities/{id}/routes` (legacy `/api/v1/cities/{id}/routes`)
  - `GET /api/v1/transit/cities/{id}/map` & `/map-data` (legacy `/api/v1/cities/{id}/map-data`)
  - `GET /api/v1/transit/stops/nearby` (legacy `/api/v1/stops/nearby`)
  - `GET /api/v1/transit/search` (legacy `/api/v1/search`)
  - `GET /api/v1/transit/pois` (legacy `/api/v1/geo/poi`)
  - Transit Studio: `GET|POST /api/v1/transit/studio/routes`, `GET|PUT|PATCH|DELETE /api/v1/transit/studio/routes/{id}`, `GET .../from-route` (legacy `/api/v1/studio/routes*`)
- **Polls & Voting (`/api/v1/polls/*`)**:
  - `GET /api/v1/polls`, `GET /api/v1/polls/{idOrSlug}`, `GET .../candidates`, `GET .../scores`, `GET .../ballots`, `GET .../leaderboard`
  - `POST /api/v1/polls/{idOrSlug}/ballots` & `POST /api/v1/polls/ballots` (legacy `POST /api/submit`, `GET /api/polls*`)
- **Places & Hotels (`/api/v1/places/*`, `/api/v1/my/*`, `/api/v1/hotels/*`)**:
  - Public reads: `GET /api/v1/places`, `/places/map`, `/places/nearby`, `/places/geocode`, `/places/photos`, `/places/{id}`, `/guides`
  - Authenticated writes & saves (`auth:sanctum`): `POST /api/v1/places`, `GET /api/v1/my/places`, `PATCH /api/v1/my/places/{id}`, `PATCH .../location`, `POST .../photos`, `POST .../resubmit`, `DELETE /api/v1/my/places/{id}`, `DELETE|POST /api/v1/my/place-photos/{id}(/rotate)`, `GET /api/v1/my/saves`, `POST|DELETE /api/v1/places/{id}/save`
  - Hotels: `GET /api/v1/hotels`, `/hotels/map`, `/hotels/{id}`
- **Compass (`/api/v1/compass/*`)**:
  - `GET|POST|DELETE /api/v1/compass/results[/{id}]`, `POST|GET /api/v1/compass/shares[/{shareId}]` (legacy `/share`), `POST|DELETE /api/v1/compass/stats`
- **Promises tracker (`/api/v1/promises/*`)**:
  - `POST /api/v1/promises` (suggest a promise, `auth:sanctum`, `10/60min`), `GET /api/v1/promises/speakers` (`public-api`), `POST /api/v1/promises/{number}/reports` (`auth:sanctum`, `20/60min`), `POST /api/v1/promises/{number}/vote` (`promise-voting`)
  - Admin: `/api/v1/admin/promises*`, `/api/v1/admin/promises/sectors*`, `/api/v1/admin/promises/speakers*`, `/api/v1/admin/promises/reports/*` (one capability per route)
- **Atlas, Contributors, Widgets & Utilities (`/api/v1/*` + legacy `/api/*`)**:
  - `GET /api/v1/atlas`, `GET /api/v1/atlas/environment` (legacy `/api/population/master`, `/api/population/env-report`)
  - `GET /api/v1/contributors[/{contributor}]` (legacy `/api/contributors*`)
  - `GET /api/v1/weather`, `/prayer-times`, `/events/today`, `/recipes/today` (legacy `/recipe-of-the-day`), `/feed`, `/answers`, `/metrics`, `/app-icon`

## Broadcasting channels (`channels.php`)
Private/presence channels for Guess Who room state.
