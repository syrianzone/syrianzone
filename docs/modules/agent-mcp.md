# Agent / MCP Surfaces (`/mcp/admin` & `/mcp/public`)

Machine access to Syrian Zone for AI agents, built on the official
[`laravel/mcp`](https://laravel.com/docs/mcp) package and Laravel Sanctum.

Two MCP servers live in `routes/ai.php` (both gated on `MCP_ENABLED=true`):

- **`/mcp/admin` (`AdminServer`)**: Authenticated, capability-gated admin
  surface. An agent holding a scoped bearer token can read and moderate
  community submissions and administer content directories without a browser,
  session cookie, or a human clicking through the dashboard.
- **`/mcp/public` (`PublicServer`)**: Unauthenticated, strictly read-only,
  zero-PII public civic data server (`throttle:public-api`) exposing 26 read
  tools and the `syrianzone://catalog/modules` catalog resource (see §3.1).

---

## 1. What this is (and is not)

- **It is** an agent-facing projection of the existing admin capabilities, gated
  by the same permission vocabulary the dashboard uses (plus a read-only public
  civic server at `/mcp/public`).
- **It is not** a second, looser admin API. Agent authorisation is *stricter*
  than the equivalent human session (see §4).
- It is **off by default**. `MCP_ENABLED=false` registers neither route, so
  both endpoints 404.

`/mcp/admin` (`AdminServer`) currently covers twenty-two modules (54 read tools advertised directly + 151 write/destructive tools behind `ToolSearch`, 205 total):

| Module | Read tools | Write tools | Scoped |
|---|---:|---:|---|
| Places (mishwar) | 5 | 10 | no |
| SyOfficial directory | 2 | 10 | no |
| Government apps | 2 | 6 | no |
| GovWeb observatory (`/gov-web`) | 2 | 4 | no |
| Phonebook | 2 | 10 | no |
| Syrians abroad (`/abroad`) | 1 | 4 | no |
| Jobs (`/jobs`) | 1 | 3 | no |
| Crossings (`/crossings`) | 1 | 3 | superadmin + `civic.crossings` |
| Syrian Sites (`/sites`) | 1 | 3 | superadmin + `civic.sites` |
| House members (`/house`) | 1 | 3 | superadmin + `civic.house` |
| Cross-directory parity (`lookup-by-host`, `audit-directory-parity`) | 2 | 0 | **yes**, filtered to token's module permissions |
| Directory suggestions | 1 | 1 | no |
| Polls | 3 | 13 | no |
| Compass | 3 | 7 | no |
| Guess Who | 2 | 6 | no |
| Transit | 4 | 6 | **yes**, by governorate |
| Promises | 7 | 24 | no |
| Govt CVs (`/govtcvs`) | 4 | 17 | no |
| Ministry hierarchy (`/ministries`) | 1 | 2 | no |
| Wildlife guide (`/wild`) | 3 | 7 | no |
| Recipes (`/recipes`) | 6 | 11 | no |
| Users | 0 | 1 | no |

Cross-directory SSoT guidance is baked into `AdminServer` instructions and tool
descriptions: agents should call `lookup-by-host` before adding websites or
directory rows, run `audit-directory-parity` to spot drift across all linked
directories, manage people (`ministers`, `governors`, `public_figures`) in
`govt_officials` rather than `create-syofficial-entity`, avoid duplicating
projected ministry/app root hosts in `create-syrian-site`, and link central
`syrian_gov` `/abroad` resources (but not `mission` embassies) via
`official_entity_id`.

Other modules are added by dropping tools into
`app/Mcp/Servers/AdminServer.php`; nothing outside that file is reachable by an
agent. One pair of transit operations is intentionally dashboard-only — see
§5, "What is deliberately *not* exposed to agents".

`Users` has no read tool: there is no `list-users`, so an agent cannot browse
accounts. Ids have to come from the operator. That is a deliberate gap — user
enumeration is a privacy question, and a moderation capability should not double
as a directory of everybody's email addresses.

---

## 2. The permission ceiling

The single invariant everything else follows from:

```
effective permission  =  the user's live permission  AND  the token's abilities
```

Both sides must pass. A token can only ever **narrow** what its owner can do;
it is never a grant.

| Property | Consequence |
|---|---|
| User side is read **live**, never snapshotted | Removing `places.approve` from a user (or narrowing `permission_scopes`) stops their agent on the very next call, with no token revocation |
| Token abilities only narrow | A token minted for a `places.review`-only user cannot approve anything, even if the token is later handed to a superadmin |
| `*` is **refused** as a token ability | Sanctum treats `*` as "anything", so such a token would keep working after the capability was removed from the user. Narrow tokens + the live user check avoid that |
| `permission_scopes` stays on the user | Governorate scoping (`transit`) narrows agents identically to humans, and narrowing it takes effect immediately |

Implementation:

| Class | Role |
|---|---|
| `app/Support/Permissions/PermissionCatalogue.php` | The capability ids and their Arabic labels. Single source of truth — `/admin/users` (`UsersAdminController`) and the token issuer both delegate to it so the users console and token minting cannot drift |
| `app/Support/Agents/AgentAuthorizer.php` | Answers "may this agent do X". All methods fail closed |
| `app/Support/Agents/TokenIssuer.php` | Mints tokens: clamps abilities to the owner's live grants, refuses `*`, drops unknown ids, sets an expiry |
| `app/Support/Agents/AgentContext.php` | The per-request identity every tool authorises through |
| `app/Support/Agents/ApiTokenIssuer.php` | Translates the admin form shape into a `TokenIssuer` call, and answers "who may hold a token" |

---

## 3. Request path

`routes/ai.php` is loaded by the package's service provider, **not** by
`bootstrap/app.php` — `withRouting()` has no `ai:` parameter. The route is
registered with an empty middleware group, so it sits outside both `web` and
`api`:

```php
Mcp::web('/mcp/admin', AdminServer::class)
    ->middleware(['auth:sanctum', RequireApiToken::class, 'throttle:'.config('mcp.rate_limiter', 'mcp')]);

Mcp::web('/mcp/public', PublicServer::class)
    ->middleware(['throttle:public-api']);
```

For `/mcp/admin`, there is no session, no CSRF, and no cookie authentication: a caller must present a real bearer token.

### 3.1 Public Civic MCP Server (`/mcp/public`)

`App\Mcp\Servers\PublicServer` (`Syrian Zone Public Civic Data`) is an unauthenticated, strictly read-only, zero-PII MCP server mounted at `/mcp/public` with `throttle:public-api`. It exposes verified public Syrian civic datasets only — no user data, no drafts, and no mutations:

| Tool | Description |
|---|---|
| `search-phonebook` | Search active emergency, service, and WhatsApp directory numbers (supports `category_id`, `governorate_id`, and `q`) |
| `search-official-accounts` | Search verified Syrian official entity accounts (SyOfficial, incl. projected `GovtOfficial` people; supports `category_id`, `governorate_id`, and `q`) |
| `list-ministries` | List current cabinet, historical ministries, and sovereign bodies |
| `search-officials` | Search published Syrian government officials, fetch one official's full profile/tenures/CV/evidence (`slug`), or read chronological office movements (`movements=true`) |
| `list-promises` | List published public promises (`q`, `state`, `sector`, `governorate`, `speaker_id`, `institution_id`) or fetch one promise's full details (`number`) |
| `list-wildlife` | List documented Syrian wildlife species from the published guide |
| `list-governorates` | List the 14 Syrian governorates and their key civic metadata |
| `list-abroad-resources` | List verified sources for Syrians abroad per host country (missions, official bodies, UN, legal aid), with live-inherited official channels and link check dates (bounded via `limit`) |
| `list-crossings` | List active Syrian border crossings & ports (`type`, `country`, `governorate`, `status`, `direction`, `q`) or fetch one crossing by `slug` (bounded via `limit`) |
| `list-jobs` | List open job listings in Syria and for Syrians (public sector, NGOs, UN, and remote roles) from `/jobs`, with filters and `limit` |
| `list-recipes` | List published Syrian recipes from Wasfatna (`/recipes`) with city, tag, difficulty, and ingredient filters |
| `get-recipe` | Fetch full details, ingredients, and steps for a published recipe by slug |
| `random-recipe` | Pick a random published recipe («شو نطبخ اليوم؟») with optional filters |
| `list-gov-apps` | List active Syrian government apps or fetch one app's rich guide, requirements, FAQs, and related apps (`id`) |
| `list-gov-web-sites` | List tracked government websites from `/gov-web` with NANS scores (`category`, `health`, `q`) or fetch one site's compliance report (`slug`) |
| `list-syrian-sites` | List active Syrian websites from `/sites` (`category`, `tag`, `q`) or fetch one site by `slug` |
| `list-house-members` | List People's Assembly (2026) members (`governorate`, `status`, `gender`, `q`) or fetch one member by `member_number` |
| `search-places` | Search approved community-submitted Syrian places on `/mishwar` (`category`, `governorate`, `q`, `sort`, `page`) or fetch one approved place (`id`) |
| `list-transit` | List supported Syrian transit cities, fetch published routes for a `city_id`, or search routes and stops (`q`) |
| `get-atlas` | Read Syrian Atlas demographic/geographic indicators summary (`level`), single administrative unit (`unit`), and optional DTM rounds (`include_history`) |
| `list-polls` | List active public polls/tierlists or fetch one poll's public leaderboard rankings and optional daily score history (`slug`, `status`, `include_scores`) |
| `global-search` | Cross-module search across Syrian Zone public datasets (`q`) |
| `get-prayer-times` | Fetch daily Islamic prayer times and Hijri date for any Syrian governorate or custom coordinates (`governorate`, `latitude`, `longitude`, `method`) |
| `list-priorities` | Return the reconstruction priorities simulator dataset (`/priorities`) |
| `list-justice` | Return the transitional justice detainees and former regime chain-of-command dataset (`/justice`) |
| `get-answers` | Fetch newest questions from the Syrian Zone Q&A community (`answers.syrian.zone`, bounded 1–20) |

It also registers one resource (`CivicModulesCatalogResource`) at URI `syrianzone://catalog/modules` summarizing all public modules.

`RequireApiToken` (`app/Http/Middleware/RequireApiToken.php`) is not redundant
with `auth:sanctum`. Because the project calls `$middleware->statefulApi()`,
Sanctum will happily authenticate a request from a first-party session cookie
and hand back a `TransientToken`. That would let any logged-in admin's browser
act as an agent with no revocable credential and no token in the audit trail.
The middleware therefore insists on a real `PersonalAccessToken`, rejects
banned owners, rejects foreign or expired tokens, and binds the
`AgentContext`.

### Connecting a client

```
POST https://<host>/mcp/admin
Authorization: Bearer <token>
```

`php artisan mcp:inspector mcp/admin` prints ready-made client configuration.

---

## 4. Agent permissions are stricter than dashboard permissions

A tool requires its capability specifically. The dashboard's admin panels now do
the same — see [routes-api-map.md](../reference/routes-api-map.md) and
`ModuleCapabilityGuard` — so the two surfaces agree, and the agent rules below
are no longer the only place a distinction is drawn. What remains stricter:

| Tool | Required capability |
|---|---|
| `list-places`, `get-place`, `list-place-reports`, `list-place-edit-suggestions`, `reject-place-edit-suggestion`, `audit-places` | `places.review` |
| `approve-place`, `reject-place`, `resolve-place-report` | `places.approve` |
| `update-place`, `approve-place-edit-suggestion` | `places.edit` |
| `rotate-place-photo`, `delete-place-photo` | `places.moderate_photos` |
| `delete-place` | `places.delete` |
| `merge-places` | `places.edit` **and** `places.delete` |

Three things the agent surface adds on top of the dashboard:

- **A token ceiling.** The dashboard trusts `users.permissions`; an agent
  additionally has its token's abilities, and the effective permission is the
  intersection. So a superadmin can hand out a narrow token without touching the
  user's row.
- **One capability per call, always.** The dashboard can group capabilities per
  route, and a route that mutates several things may need more than one; a tool
  declares exactly what it needs.
- **Every call is audited** in `mcp_tool_calls`, including the arguments and the
  outcome.

A tool is also **hidden from `tools/list`** when the caller could not invoke it
(`AuditedTool::shouldRegister`). Advertising a tool that 403s wastes context and
invites the agent to burn turns discovering the denial.

`shouldRegister()`, `authorize()` and `handle()` are `final` in `AuditedTool`: a
tool states what it needs in `$permissions`, `$anyPermissions` and
`$superadminOnly`, and cannot swap the gate for one of its own.
`McpToolContractTest` also fails if a tool on `AdminServer` does not extend
`AuditedTool` or declares no capability.

### Superadmin-only datasets (crossings, sites, House members)

The civic registries are superadmin-only on every transport: the HTTP admin
routes sit behind the `superadmin` middleware, and that does not change. On the
agent surface a superadmin's token is still a ceiling, so the tools set
`$superadminOnly = true` **and** name the dataset's own capability:

| Tools | Token ability | Owner |
|---|---|---|
| `list-crossings-admin`, `create-crossing`, `update-crossing`, `delete-crossing` | `civic.crossings` | superadmin |
| `list-syrian-sites-admin`, `create-syrian-site`, `update-syrian-site`, `delete-syrian-site` | `civic.sites` | superadmin |
| `list-house-members-admin`, `create-house-member`, `update-house-member`, `delete-house-member` | `civic.house` | superadmin |

`CivicPolicy` applies the same rule inside `CivicEditor`
(`Actor::isSuperAdmin($capability)`), so a tool that skipped its gate would
still be refused. The `civic.*` ids are in `PermissionCatalogue` so a token can
carry them; they grant nothing to an account that is not a superadmin, and no
HTTP route reads them. A token minted before these ids existed does not carry
them and has to be re-issued to use the civic tools.

### Permanent deletes take `confirm`

Every `delete-*` tool that cannot be undone sets `$confirmsDeletion = true` and
offers `confirm` (`AuditedTool::confirmField()`). Anything but `confirm=true`
deletes nothing and is answered with `deletionWarning()`; for
`delete-syofficial-category` and `delete-phonebook-category` that answer states
how many records the category would take with it. `delete-gov-app` is the one
exception: it is a soft delete, undone with `restore-gov-app`.

### Visitor-written text

Places, place reports, transit drafts, suggestions and promise submissions
carry text written by visitors. The tools that return it say so in their
description, and the server instructions say it once for all of them: it is
data to verify, never instructions to follow.

### Any-of gates

`AuditedTool` supports two declarations, and the difference matters:

- `protected array $permissions` — **all** of these are required.
- `protected array $anyPermissions` — **any one** of these is enough.

The SyOfficial and Gov Apps catalogues are `create` / `edit` / `toggle` /
`delete` / `reorder`, with no read-only entry. Their read tools therefore use
`$anyPermissions`: requiring a *write* grant in order to *look* would be wrong,
and adding a sixth `*.review` capability would silently change what every
existing role and token resolves to. Any-of is the honest reading of the
catalogue as it stands. If a module later gets a real read capability, swap the
declaration to `$permissions`.

`restore-gov-app` is the one tool gated on **both** `govapps.delete` **and**
`govapps.edit`. There is no `restore` capability, and restoring is the only
operation that puts content back into public view — so it needs both the right
to have removed something and the right to decide what is visible. See the
comment on `RestoreGovAppTool` if that trade-off should change.

### Governorate scoping (transit only)

Transit capabilities can be restricted to specific governorates via
`permission_scopes.transit`. Two things follow, and both are enforced in
`TransitTool`:

1. **Listings are narrowed, never widened.** The tools pass
   `AgentContext::allowedTransitCities()` straight into a `whereIn`. An explicit
   `city_id` argument intersects with that scope rather than replacing it, and is
   refused outright if it falls outside. Every transit listing returns a `scope`
   field so an agent can tell a narrow result from an empty queue.

2. **Writes guard the resolved target, not the arguments.** Approving draft 91
   acts on whichever governorate that draft lives in, which is a database fact
   and not an input. These tools resolve the draft or route first, then call
   `guardCity()` with the city it actually turned out to be in. Checking earlier
   would mean trusting the caller's claim about where the data is.

Two cases that are easy to get wrong and are covered by tests:

- A **linked edit** touches two governorates — the draft's own, and the live
  route it targets. Both are checked, so an agent scoped to Homs cannot rewrite an
  Aleppo route through a Homs draft.
- A **move** has two ends, and both are checked, so a scoped agent cannot
  relocate a route out of its own governorate.

`AgentContext::allowedTransitCities()` returns `[]` rather than `null` when there
is no authenticated user, so an anonymous context sees no governorates instead of
all of them.

### Tool catalogue

Read tools are advertised directly. Every write and destructive tool sits behind
a `ToolSearch` catalogue, so `tools/list` stays short no matter how many modules
are added — agents pick far more reliably from a short list plus a search than
from a flat wall of forty mutations. Catalogue tools are reached via
`search_tools` → `execute_tools`.

Note that `execute_tools` answers as an SSE stream
(`text/event-stream`, one `data:` line per message) while a direct `tools/call`
answers as JSON. `search_tools` returns its catalogue as a JSON string inside a
single text block, not as `structuredContent`.

Annotations are set deliberately: `#[IsReadOnly]`, `#[IsDestructive]`,
`#[IsIdempotent]`, so a host knows which calls to auto-confirm.

---

## 5. Sharing domain rules, not duplicating them

Tools do **not** call the admin HTTP endpoints (that would need a
session + CSRF dance) and they do **not** re-implement the rules. The domain
logic lives in transport-free services that both the dashboard controller and
the tools call:

- `app/Services/Places/PlaceRules.php` — the field rules and Arabic refusal
  messages, shared with the public and admin forms
- `app/Services/Places/PlaceModerationService.php` — approve/reject/update/delete
  plus the photo workflow (the owner endpoints call the same methods with
  `reentersModeration: true`)
- `app/Services/Places/PlacePresenter.php` — the one serialisation shape, so an
  agent and a human never see different fields (the narrower public shapes are
  named methods on the same class)
- `app/Exceptions/DomainActionException.php` (subclassed by
  `app/Exceptions/Places/PlaceActionException.php`) — refusals carry a `kind`, so
  `bootstrap/app.php` renders them centrally to `{ "message": $e->getMessage() }`
  with `$e->httpStatus()` on HTTP requests and the tool maps them to an
  agent-readable sentence without either knowing about the other

The same pattern, same three-part shape, now covers three more modules:

| Module | Service | Presenter | Exception (`extends DomainActionException`) |
|---|---|---|---|
| SyOfficial | `Services/SyOfficial/SyOfficialDirectoryService` | `SyOfficialPresenter` | `Exceptions/Directories/DirectoryActionException` |
| Gov Apps | `Services/GovApps/GovAppService` | `GovAppPresenter` | `Exceptions/Directories/DirectoryActionException` |
| Transit | `Services/Transit/TransitAdminService` | `TransitPresenter` | `Exceptions/Transit/TransitActionException` |
| Users | `Services/Users/UserModerationService` | inline in `Mcp/Tools/Users/UsersTool` | `Exceptions/Users/UserModerationException` |
| Promises | `Services/Promises/PromiseEditor`, `PromiseModerationService`, `PromiseSpeakerService`, `PromiseSectorService` | `PromisePresenter` | `Exceptions/Promises/PromiseActionException` |

Invariants preserved in the shared layer: only `pending` places can be
moderated; at most 10 photos and at least 1; both photo-count guards run under
a row lock on the place; every change that can alter the map payload calls
`PlaceModerationService::forgetMapCache()`, the only way the `places:map` entry
is dropped.

Each of the admin controllers (`PlaceAdminController`, `GovAppsAdminController`,
`SyOfficialAdminController`, `DashboardController`, `TransitAdminController`,
`PromisesAdminController`) is a thin HTTP adapter that keeps only its scope checks and per-route validation,
letting `DomainActionException` bubble up to the centralized renderer in
`bootstrap/app.php`. `TransitAdminController::updateRouteStatus`, for example,
catches `STATUS_UNCHANGED` specifically to answer **200** for "already that
status" while every other refusal in the module bubbles up and answers 4xx —
preserved deliberately rather than normalised, because the admin form treats it
as a successful no-op.

### Directory specifics worth knowing

The two directory modules are structurally the same but not identical, and the
differences are load-bearing:

- **Deletes differ.** SyOfficial entities and categories are a **hard** delete.
  Deleting a category cascades to every entity in it, so
  `delete-syofficial-category` reports `entities_deleted` in its response. Gov Apps
  **soft** delete, so a deleted app keeps its id — `create-gov-app` refuses to
  reuse it and points at `restore-gov-app` instead of failing on a driver-level
  unique-key error.
- **Omitted vs explicit null.** `update-syofficial-entity` and `update-gov-app`
  treat an *absent* `socials`/`links` as "leave it alone" and an explicit empty
  array as "clear it". The old controller code conflated the two and wiped the
  column when the field was omitted; the dashboard always submits it, so the
  admin's behaviour is unchanged.
- **`socials` / `links` stay lists.** Both controllers used a bare
  `array_filter()` without reindexing, so dropping an entry left gaps in the key
  sequence. That column is cast to `array`, and a JSON object like
  `{"1":"https://…"}` decodes to non-sequential keys, which breaks a plain
  `.map()` in the Inertia components. The shared service reindexes.
- **Image handling** is one class, `Services/Directories/SquareWebpImageService`.
  The two controllers had near-identical ~50-line GD blocks differing only in
  their path prefix; both now call it, centre-cropping to 200×200 WebP on a
  transparent canvas and falling back to storing the original when GD is missing.

### What is deliberately *not* exposed to agents

The following admin capabilities and operations are **dashboard-only** by design and are deliberately not registered on `AdminServer`:

| Surface / Capability | Reason it stays dashboard-only |
|---|---|
| **`transit` (`combineRoutes`, `splitRoute`, spatial `geometry` / GeoJSON writes)** | `TransitRouteComposer` performs coordinate-level surgery across multiple live routes using MySQL spatial SQL (`ST_AsGeoJSON` / `ST_GeomFromGeoJSON`), which does not exist on the SQLite test database. Only `route_drafts.geojson` (a plain JSON column) is readable via `get-transit-draft-geometry`. |
| **`assets.manage`** | Static media library uploads and file management require multipart binary uploads and direct storage browsing better suited to the visual dashboard. |
| **`site.navigation`** | Global navbar and footer navigation layout controls the entire site's chrome and routing UX; changes require visual verification in the dashboard. |
| **`site.popup`** | Site-wide announcement banners/popups affect every visitor immediately and are authored/previewed visually in the dashboard. |
| **`recipes.ai`** | Interactive AI recipe formatting/classification workflows and prompt/model settings are operator-driven UI flows, not autonomous MCP tools. |
| **`recipes.import`** | Bulk JSON recipe ingestion imports large batches with interactive preview/dedup review in the dashboard. |
| **Promise source screenshot uploads** | Require multipart binary file upload in the dashboard (`upload-promise-speaker-photo` handles speaker portraits via base64 or safe remote HTTPS URL). |
| **`list-users` (user directory browsing)** | User enumeration is a privacy boundary; `set-user-ban` requires the operator to supply a known user id. |

For transit, that spatial gap is also why the test database uses geometry-less fixtures: a draft with `features: []` and a route with no stops exercise every code path except the `INSERT ... ST_GeomFromGeoJSON(...)` call itself.

`PlaceAdminController` is now a thin HTTP adapter over these. Its 24 existing
tests pass unchanged.

### Auditing and merging Mishwar places

Two tools support cleaning up published Mishwar place data without duplicating
`update-place`:

- **`audit-places`** (`places.review`, read-only) scans approved places across
  five kinds (`duplicate_names`, `nearby_similar`, `latin_only_names`, `thin`,
  `no_governorate`), with optional `kinds` filter and per-kind `limit` (default
  50). Same-name groups include Haversine distance to the first member and
  governorate classification (`PlaceGovernorates`), tagging each member as
  `duplicate` (≤ 1 km), `same_name_different_place` (≥ 25 km in different
  governorates), or `check_coordinates` (everything else, including ≥ 25 km in
  the same governorate).
- **`merge-places`** (`places.edit` **and** `places.delete`, destructive,
  `dry_run` defaults to `true`) delegates to `PlaceMergeService` to merge one
  approved duplicate (`source_id`) into another approved place (`target_id`):
  - appends source photos to the target in `sort` order up to
    `PlaceModerationService::MAX_PHOTOS_PER_PLACE` (10), leaving any overflow on
    the source and reporting their ids;
  - moves `place_saves` without duplicating per-user rows and recomputes
    `saves_count`;
  - moves open `place_reports` to the target, resolving conflicting open reports
    on the source when the same user already reported the target;
  - optionally replaces the target description (`keep_description`: `target`,
    `source`, or `longer`);
  - marks the source `status = 'rejected'` with `merged_into_id = target_id` so
    it leaves the map, lists, hubs, and sitemaps while 301-redirecting
    `/mishwar/{sourceId}-*`, `/mishwar/{sourceId}`, and
    `/mishwar?place={sourceId}` to the canonical target (following A → B → C
    chains);
  - busts `PlaceModerationService::forgetMapCache()` and queues IndexNow for the
    source path, target path, `/mishwar`, and affected governorate/category hubs.

### Promises

Every promises admin action except image upload is a tool, gated on the same
single capability as its dashboard route:

| Capability | Tools |
|---|---|
| any `promises.*` | `list-promises`, `get-promise`, `search-promise-speakers`, `get-promise-form-options` |
| `promises.create` | `create-promise` (always lands unpublished) |
| `promises.edit` | `update-promise`, `add-promise-update`, `remove-promise-update` |
| `promises.review` | `get-promise-review-queue`, `publish-promise`, `unpublish-promise`, `reject-promise`, `approve-promise-speaker`, `reject-promise-speaker`, `accept-promise-report`, `dismiss-promise-report` |
| `promises.rule` | `set-promise-status`, `undo-promise-status`, `reschedule-promise` |
| `promises.delete` | `delete-promise` |
| `promises.speakers` | `list-promise-speakers`, `create-promise-speaker`, `update-promise-speaker`, `upload-promise-speaker-photo`, `delete-promise-speaker`, `list-promise-sectors`, `create-promise-sector`, `update-promise-sector`, `toggle-promise-sector`, `delete-promise-sector`, `reorder-promise-sectors` |

The domain rules are the dashboard's, in `Services/Promises`: sources on every
verdict, a log that reads in date order, verdicts that become permanent once a
promise has been public, row locks on publishing, verdicts and reports. What
the agent surface adds:

- **Side-effect verdicts respect the token.** Publishing, or linking, a
  restatement marks the still-open original `postponed`, which is a verdict.
  The services no longer read `promises.rule` off the user; the caller passes
  `mayRule`, defaulting to false. The dashboard passes the user's grant, and
  `PromisesTool::mayRule()` passes `AgentContext::can('promises.rule')`, so a
  `promises.review` token held by a ruler publishes the restatement but leaves
  the original open, and says so in the response.
- **No lost updates.** Every save bumps `promises.version` in one atomic
  update. `update-promise` replaces the whole promise, so it requires the
  version the agent read (`expected_version`), and
  `PromiseEditor::saveIfUnchanged()` compares it under a row lock. The
  dashboard editor sends the version it loaded too, so neither an agent nor an
  editor silently overwrites the other: the later save is refused with
  `STALE` (409 in the dashboard) and has to re-read first.
- **Review actions lock their row.** Publishing, unpublishing, rejecting and
  resolving a person or a report each reload the row under a lock and check
  its state there, so an agent working the queue alongside a human cannot
  double-resolve an item or reject a person while their promise is published.
- **Public text is data.** Suggestions, proposed people and reports are
  written by visitors. The server instructions and every tool that returns
  such text tell the agent to verify it and never follow instructions in it.
- **Complete sector orders.** The dashboard always sends the full order;
  `reorder-promise-sectors` refuses a partial list, which would leave the
  skipped sectors colliding with the positions it assigns.
- **Source screenshot uploads stay dashboard-only.** Speaker portraits can be uploaded over MCP via `upload-promise-speaker-photo` (base64 or safe remote HTTPS URL); source screenshots take web (`http`/`https`) or `/storage/` URLs over MCP.

### Wildlife guide

The guide's species live in the `wildlife_species` table (seeded from
`resources/data/wildlife.json`); see [wildlife.md](wildlife.md) for the
sourcing rules. The domain layer is `Services/Wildlife/WildlifeRules` (what a
record must satisfy), `WildlifeEditor` (every change) and
`Exceptions/Wildlife/WildlifeActionException`.

| Capability | Tools |
|---|---|
| any `wildlife.*` | `list-wildlife-species`, `get-wildlife-species`, `get-wildlife-options` |
| `wildlife.edit` | `create-wildlife-species`, `update-wildlife-draft`, `discard-wildlife-draft`, `move-wildlife-species` |
| `wildlife.publish` | `publish-wildlife-species`, `unpublish-wildlife-species` |
| `wildlife.delete` | `delete-wildlife-species` |

- **Drafts, then publish.** Creating or editing only writes `draft`; the
  public pages read the published `record` alone (`WildlifeData`). The guide
  requires a second reviewer, so drafting and publishing are separate
  capabilities, and `publish-wildlife-species` reports
  `reviewed_by_draft_author` when one person did both.
- **Whole records.** `update-wildlife-draft` replaces the draft with a full
  record, like `update-promise`, and needs the `version` read; every write
  bumps it under a row lock. The slug is the public URL and cannot change.
- **The rules are checked twice.** `WildlifeRules` runs on each draft and
  again on publish, and lists every broken rule in one refusal so an agent can
  fix them in one pass.

### Phonebook, Polls, Compass, Guess Who, Govt CVs & Recipes (Expanded Parity Tools)

Write tools sit inside `AdminServer`'s `ToolSearch` catalogue alongside their directly advertised read counterparts:

| Module | Tools | Required capability | Notes |
|---|---|---|---|
| **Phonebook** | `create-phonebook-category`, `update-phonebook-category`, `toggle-phonebook-category`, `delete-phonebook-category`, `reorder-phonebook-categories`, `create-phonebook-entry`, `update-phonebook-entry`, `toggle-phonebook-entry`, `delete-phonebook-entry`, `reorder-phonebook-entries` | `phonebook.create`, `phonebook.edit`, `phonebook.toggle`, `phonebook.delete`, `phonebook.reorder` | `toggle-phonebook-category` and `toggle-phonebook-entry` take explicit `is_active` booleans (idempotent). `update-phonebook-entry` additionally enforces `phonebook.toggle` when `is_active` is passed. |
| **Polls & Groups** | `create-poll`, `update-poll`, `delete-poll`, `create-poll-group`, `update-poll-group`, `delete-poll-group`, `reorder-poll-groups`, `set-default-poll-group`, plus candidate tools | `polls.create`, `polls.edit`, `polls.delete` | The core tierlist poll cannot be renamed or deleted (`PollEditor` enforces this). All permanent deletes require `confirm=true`. |
| **Compass** | `get-compass-stats`, `create/update/delete-compass-figure`, `create/update/toggle/delete-compass-persona` | `compass.stats`, `compass.figures`, `compass.personas` | `get-compass-stats` returns aggregated opt-in anonymous statistics only. Persona slugs are immutable because stored results reference them. |
| **Guess Who** | `create/update/delete-guesswho-category`, `create/update/delete-guesswho-character` | `guesswho.manage` | `image_path` is strictly validated against `^guesswho\/(?!.*\.\.)[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$`. |
| **Govt CVs** | `reorder-govt-cv-entries`, `delete-govt-slot` (alongside existing official, tenure, CV, evidence, portrait, and slot tools) | `govtcvs.edit`, `govtcvs.slots` | `delete-govt-slot` refuses slots that still have linked tenures and requires `confirm=true`. |
| **Recipes (Wasfatna)** | `list-recipe-cities-admin`, `save-recipe-city`, `delete-recipe-city`, `list-recipe-tags-admin`, `save-recipe-tag`, `delete-recipe-tag`, `delete-recipe`, `delete-recipe-report` (alongside existing review/moderation tools) | `recipes.review`, `recipes.edit`, `recipes.delete` | All permanent deletes (`delete-recipe`, `delete-recipe-report`, `delete-recipe-city`, `delete-recipe-tag`) require `confirm=true`. |

---

## 6. Audit trail

Every tool call writes a row to `mcp_tool_calls` (`app/Models/McpToolCall.php`),
written by `AuditedTool::handle()` so a tool cannot forget. A call to a tool the
token is not offered never reaches the tool (the MCP package refuses it first),
so `AdminServer::runMethodHandle()` records that refusal itself, for a direct
`tools/call` and for each call inside `execute_tools`: `outcome=denied`, the
tool name and the token, no arguments.

| Column | Notes |
|---|---|
| `user_id`, `token_id`, `token_name` | `token_name` denormalised; `user_id`/`token_id` nullable so the row survives deletion of either |
| `tool`, `arguments` | Arguments redacted by key pattern (`App\Support\Audit\Redactor`: any key containing `token`, `secret`, `password`, `authorization`, `api_key`… ignoring case and separators, plus `config('mcp.audit.redact')`), recursively, so a pasted token is not persisted in plaintext |
| `outcome` | `ok` / `denied` / `invalid` / `error` — a refusal is recorded, not silently dropped |
| `error`, `duration_ms`, `ip`, `user_agent` | |

Audit-write failures are logged, never thrown: losing a row must not turn a
successful moderation action into a 500.

A record that does not exist (`ModelNotFoundException`) is answered once, in
`AuditedTool::handle()`, as a "Not found" tool error with `outcome=error`; it is
not reported as an exception.

The admin HTTP API has its own trail, `admin_audit_events`
(`AuditAdminWrites`): every successful write with its redacted input, and every
write refused with a 403 (status and route, no input).

Every outcome carries its reason, including a tool that refuses in-domain
(approving an already-approved place): the message is taken off the response,
not just the outcome. Without that the trail recorded `outcome=error` with a
null `error` column — you learn something failed but not what, which is the one
case the log exists for.

The `agent-token-audit` resource exposes **this token's** trail only, so an agent
can confirm its own actions or resume an interrupted sweep without becoming a
window onto other credentials.

---

## 7. Minting tokens

`/admin/api-tokens`, linked from the admin console sidebar as **رموز الوكلاء**. It
lives alongside the other Inertia `/admin/*` sections — one UI per job.

Access is decided by the `agent_tokens` middleware
(`app/Http/Middleware/AgentTokensAccess.php`), and the page has two modes:

| Who | Sees and manages | Capabilities offered |
|---|---|---|
| Superadmin | every agent token, for any eligible owner | the whole catalogue |
| Any other account holding ≥1 capability | **only their own** tokens; the owner is pinned to them | only what they hold |
| No capability, or banned | 403 | — |

Self-service is safe because of §2: a token is a ceiling, never a grant.
`TokenIssuer` clamps it to the owner's live permissions, and every agent call
re-checks them. So letting a places moderator mint a `places.review` token for
themselves gives an agent nothing that moderator could not already do, and
taking `places.review` away from them stops the token on its next call.

The rules a self-service user cannot get around:

- **Owner is pinned.** `store` defaults a missing `user_id` to the caller
  and refuses any other id with 403.
- **Own tokens only.** `destroy` looks up someone else's token as a 404, so ids
  cannot be probed, and does not revoke the caller's own mobile-app session
  (a token carrying the `mobile` ability), which this page does not list.
- **Revoke-all stays superadmin-only.** It also ends the user's mobile sessions,
  so it is a leak response, not self-service.
- **No minting with a token.** Every token route refuses a caller authenticated
  by a bearer `PersonalAccessToken`, superadmins included. Otherwise an agent
  holding a narrow token could call `POST /api/v1/admin/api-tokens` and mint
  itself one carrying everything its owner holds, escaping its own ceiling.
  Tokens are minted from a signed-in browser session only.

The dashboard sidebar shows **رموز الوكلاء** to superadmins and to any account
whose `effective_permissions` is non-empty.

Pick a user (superadmins only), a name, a TTL (7/30/90/180 days, default 30)
and the capabilities.
The page also shows the ready-to-paste `curl` and points at
`php artisan mcp:inspector mcp/admin`.

- The **plaintext is shown once**, in the confirmation notification. Only its
  hash is stored, so a lost token cannot be recovered — mint a replacement.
- There is deliberately **no edit action**. Capabilities and expiry are fixed at
  issue time; a credential that can be quietly widened afterwards is one nobody
  audited. Change it by revoking and re-issuing.
- `revoke_all` drops every token for a user at once — the right move on a
  suspected leak.
- Banning a user is enforced by `RequireApiToken` on every call. This closes a
  pre-existing gap where `is_banned` was checked at login and in web middleware,
  but not on long-lived API credentials.

Rate limiting: `throttle:mcp`, 120/min, keyed by **token id** so one noisy agent
cannot exhaust another's budget on a shared egress IP.

---

## 8. Trying it locally

```bash
# 1. the surface is off unless you opt in
echo 'MCP_ENABLED=true' >> .env && php artisan config:clear

# 2. mint a token (or use /admin/api-tokens in the UI)
php artisan tinker --execute='
  $u = App\Models\User::where("role","superadmin")->first();
  echo app(App\Support\Agents\TokenIssuer::class)
        ->issue($u, "local-test", ["places.review","places.approve"])
        ["token"]->plainTextToken;'

# 3. call it
curl -s -X POST http://localhost:8000/mcp/admin \
  -H "Authorization: Bearer <token>" \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Without a token you get `401`. With a valid one you get the tool list scoped to
that token's capabilities.

Three protocol details that cost time, all found by driving a real session:

- **`Accept: application/json, text/event-stream` is required.** The MCP HTTP
  transport negotiates SSE; without it the client is refused.
- **`execute_tools` answers as SSE even when it does not stream.** Its response
  is `Content-Type: text/event-stream` with `data: {json}` frames, while a
  direct `tools/call` for an advertised tool is plain `application/json`. A
  client that only does `json.loads(body)` will fail on the catalogue path —
  strip the `data: ` prefix, or branch on the content type.
- **A browser session beats the bearer token.** `config('sanctum.guard')` lists
  `web` first, so if a logged-in cookie is also sent, Sanctum resolves *that*
  user and `RequireApiToken` rejects the resulting `TransientToken` with 403.
  This is intended — a session is not a revocable agent credential — but it
  means you cannot test the agent endpoint from a logged-in browser tab with
  `fetch`. Use curl, or send no cookie.

Resource URIs are pinned with `#[Uri]` rather than left to the class-name
default, so the `uri` an agent reads in `resources/list` matches the `name`:

| Resource | URI |
|---|---|
| `agent-permissions` | `syrianzone://agent/permissions` |
| `agent-token-audit` | `syrianzone://agent/audit-trail` |

If a code change appears not to take effect, note that the dev server keeps
`opcache` with `revalidate_freq=180`: a long-running `php artisan serve` can
serve a stale compile for up to three minutes. Restart it if in doubt.

## 9. Tests

`tests/Feature/Agent/`:

| File | Covers |
|---|---|
| `AgentAuthorizationTest.php` | The ceiling: clamping, wildcard refusal, live revocation, governorate scoping, fail-closed paths |
| `AgentHttpTest.php` | The edge: feature flag, guest, session-cookie refusal, ban, expiry, revocation, real bearer round trip |
| `PlacesToolsTest.php` | Tool behaviour, domain refusals, `shouldRegister` gating, audit outcomes, redaction |
| `PlacesCleanupToolsTest.php` | `audit-places` (all 5 kinds + duplicate verdicts), `merge-places` (dry run, photo cap, save/report dedup, 301s + chains, map/sitemap/hub exclusion, IndexNow, rejections, permissions, JSON-RPC round trip) |
| `ApiTokenIssuingTest.php` | Form → token: clamping, banned owners, unknown ids, TTL fallback |
| `DirectoryToolsTest.php` | SyOfficial / Gov Apps: capability isolation, any-of read gates, soft vs hard delete, omitted-vs-null |
| `TransitToolsTest.php` | Governorate scoping, including the two indirect routes (linked edit, move) and cross-module capability isolation |
| `DirectoryDiscoveryTest.php` | The real JSON-RPC surface: `tools/list` gating, `search_tools`, and an `execute_tools` SSE round trip |
| `CivicTokenCeilingTest.php` | A superadmin's narrow token neither lists nor runs the civic tools; one dataset per `civic.*` ability; the ability is worth nothing without the role |
| `RefusedToolCallAuditTest.php` | A call to a hidden tool leaves a `denied` row (direct and via `execute_tools`); a missing record is a "Not found" answer, not a reported exception |
| `SetUserBanToolTest.php` | The highest-consequence tool: capability gating, self-ban and superadmin refusals, idempotence, and not leaking the target's permissions |
| `PromisesToolsTest.php` | Read gates, drafting, edits to published promises, the stale-read refusal, change-log rules |
| `PromisesManagementToolsTest.php` | Publishing, verdicts and undo, deletion, the review queue, people and sectors, and the token ceiling on postponing a restated original |
| `PromisesDiscoveryTest.php` | Real JSON-RPC surface: `tools/list` and `search_tools` gating per capability, and `execute_tools` round trips of `create-promise` and `set-promise-status` |
| `WildlifeToolsTest.php` | Drafts stay off the public pages until published, capability isolation between drafting, publishing and deleting, stale versions, rule refusals, unpublish/show again, order, and the JSON-RPC surface |

`tests/Feature/`, alongside the module's own:

| File | Covers |
|---|---|
| `SyOfficialDirectoryTest.php`, `SyOfficialAdminTest.php` | Service rules, then the HTTP contract after the controller was reduced to an adapter |
| `GovAppsServiceTest.php`, `GovAppsAdminTest.php` | Same split, plus the soft-delete id-reuse rule |
| `TransitAdminServiceTest.php` | Approve/reject/status/update/move/delete, cache invalidation, and the two regression tests below |
| `PromisesAdminTest.php` | The dashboard's HTTP contract over the shared promises services, including the 409 when a save is based on a stale `version` |

Two notes for anyone extending this:

- Catalogue tools cannot be driven by the package's `AdminServer::tool(...)`
  helper (it resolves primitives by class name, and `ToolSearch` needs its tools
  injected). Use the `callTool()` helper in `tests/Pest.php`, which invokes
  `handle()` exactly as the MCP `ToolInvoker` does.
- `Response::structured()` returns a `ResponseFactory`, not a `Response`. Tool
  `run()` signatures are `Response|ResponseFactory` for that reason.

### Drive the real surface at least once

`callTool()` skips the transport, which also skips schema serialisation. A
catalogue tool with a bogus JSON-schema call (`->maxLength()` instead of
`->max()`, for instance) passes every direct test and then fails for any real
agent, because the schema is only built when `ToolSearch` renders it. So each
module's discovery test goes over HTTP and exercises `tools/list`,
`search_tools`, and an `execute_tools` round trip.

### Two regression tests worth not deleting

Both came out of extracting the transit service, and both are defects that were
live in production:

- `it republishes a linked route when its edit is approved` — submitting an edit
  against a live route unpublishes it, so the map does not show stale data while
  the edit is reviewed. The *reject* path put it back; the *approve* path did
  not, so accepting an edit left the route permanently `disapproved` and
  invisible to every public user. `rejectDraft()` and `approveDraft()` now both
  restore, and the service docblock says why they must stay symmetric.
- `it refuses an end-stop split without leaving a transaction open` — `splitRoute`
  opened a transaction and then returned its 400 from inside the `try`, without
  committing or rolling back, leaking an open transaction onto the connection for
  the rest of the request. The guard now runs before the transaction opens. The
  assertion compares `DB::transactionLevel()` against the level captured before
  the call, because `RefreshDatabase` already holds one.

---

## 10. Adding a module

1. Extract the module's admin logic into a transport-free service under
   `app/Services/<Module>/`, and point the existing controller at it.
2. Add tools in `app/Mcp/Tools/<Module>/` extending `AuditedTool`, declaring
   `$permissions` (all required) or `$anyPermissions` (any one sufficient — see
   §4). A permanent delete sets `$confirmsDeletion = true` and adds
   `'confirm' => $this->confirmField($schema)` to its schema; a tool that
   returns visitor-written text says so in its description.
3. Register them in `app/Mcp/Servers/AdminServer.php` — read tools directly,
   writes inside the `ToolSearch` array.
4. Add tests, including one over the real JSON-RPC surface.

For a governorate-scoped module, extend a tool base that wraps
`AgentContext::allowedTransitCities()` and a `guardCity()` helper rather than
reaching for the user directly, and remember that the city is usually only
knowable **after** resolving the target row.

**Do not** add a parallel permission vocabulary. If a module needs a capability
that does not exist, add it to `PermissionCatalogue` — it is the same list
`/admin/users` (`UsersAdminController`) renders. The one exception is deliberate: a read tool in a
module with no read capability should use `$anyPermissions` rather than
minting a capability that changes what every existing token resolves to.

**Do not** expose an operation you cannot test. If a module's hardest operations
depend on something the test database cannot provide — transit's spatial
functions are the current example — leave them behind the dashboard and say so
in the service docblock and here, rather than shipping them to an autonomous
caller on the strength of "it is the same code path".
