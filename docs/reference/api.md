# Syrian Zone — Central API Reference (`/api/v1`)

This document is the single canonical reference for all JSON API endpoints in **Syrian Zone** ([syrian.zone](https://syrian.zone)), covering Authentication (Web Session + Cross-Platform Mobile Bearer Tokens), Navigation & Icon Catalog APIs, Transit & Transit Studio APIs, Search endpoints, Polls, Hidden Places ("Mishwar"), Syrian Compass,Authenticated User APIs, and Capability-Gated Admin APIs.

---

## 1. Conventions, Authentication, Rate Limiting & Error Contract

### Base URL & Versioning
- **Canonical Base URL**: `https://syrian.zone/api/v1`
- All canonical endpoints are versioned under `/api/v1/*` and have named Laravel routes (`api.v1.*`).
- Every endpoint has one path under `/api/v1` and one verb; there are no aliases (see [§11](#11-one-path-per-endpoint)).

### Machine-Readable Contract (OpenAPI)
- [`docs/reference/openapi.json`](openapi.json) is the OpenAPI 3.1 description of every canonical route: the named routes under `/api/v1`.
- It is generated from the code (routes, validation rules, return types) by [Scramble](https://scramble.dedoc.co), never edited by hand. `tests/Feature/Tooling/OpenApiSpecTest.php` fails the gate when it no longer matches the code. To regenerate it after an API change, run:
  ```bash
  UPDATE_OPENAPI=1 vendor/bin/pest tests/Feature/Tooling/OpenApiSpecTest.php
  ```
- On a development machine, `/docs/api` serves a browsable reference of the same spec. The deployed images (production and staging) install without dev dependencies, so they have no docs routes; production also refuses to register them as a second guard.
- `resources/js/types/api.generated.ts` holds TypeScript types generated from the spec (`npm run api:types`, never edited by hand). The gate runs `npm run api:types:check`, which fails when the file does not match the spec. Frontend code reads a response type as `paths['/v1/places']['get']['responses'][200]['content']['application/json']`. `Domain/<module>/api.ts` switches to these types module by module.
- The spec describes request parameters and validation precisely. Response bodies come from what Scramble can infer, with these project rules on top (`app/Support/ApiDocs/`):
  - `Envelope::make()` is documented as `{data, included?, meta?}`, with `data` typed from its first argument.
  - A service or model method that states its exact array shape (`@return array{...}` or `list<array{...}>`) is documented with that shape, not with Scramble's guess. This holds for instance and static calls alike.
  - A value that is open by design (a board widget's own settings, a GeoJSON feature's `properties`) is written as `\App\Support\ApiDocs\FreeFormJson` inside such a shape. It is documented as an object of any keys, marked `x-free-form: true`. Use it only where the keys really belong to the value's author.
  - Where a controller builds its response in a way inference can't follow, a `@response array{...}` tag on the controller method states the shape. Prefer typing at the source: a `@response` tag replaces the inferred error responses.
  - **Refusals.** A service that refuses with a module exception (`DomainActionException`) states the status in its docblock: `@throws PromiseActionException<409> votingClosed`. Every endpoint whose call chain reaches that method then documents the status, with a `{message}` body saying why (mostly Arabic; some, mainly those admin tools and agents meet, are in English). The status lives in the exception's `kind`, so it is written by hand. `tests/Feature/Tooling/RefusalDocsTest.php` calls each named factory and fails when a tag's status is not the one it answers. A bare `@throws PromiseActionException` documents nothing.
- **Every public response is typed.** `tests/Feature/Tooling/ApiLayeringTest.php` fails the gate when a public (non-admin) success response documents any untyped part. The only open parts it accepts are the marked free-form objects above.
- **Documented shapes are tested.** `tests/Feature/Tooling/ApiContractTest.php` calls each enveloped public endpoint with realistic data and validates the real body against the schema the spec documents (`tests/Support/Contract.php`). A module's endpoints join that test in the PR that moves them to the envelope. When it fails, fix the code or its annotation so inference is right, then regenerate the spec; never hand-edit the spec.

### Required Headers
Always send:
```http
Accept: application/json
Content-Type: application/json
```
> [!IMPORTANT]
> Send `Accept: application/json`. An `/api` path answers JSON even without it (a `401` or a `422`, never a redirect to an HTML page), but the header is what tells proxies and tools what you expect.

---

### 1.1 Authentication Architecture (Single Cross-Platform User Pool)

Syrian Zone uses a **single unified `users` table / account pool** across the Web application and mobile (Flutter) clients:
- Accounts are matched by verified Google **`email`**. Signing in with the same Google account on Web and Flutter resolves to the exact same `User` record (`id`, `role`, `effective_permissions`, `avatar_url`, `settings`, saved places, Quran bookmarks, Compass results, and Transit Studio drafts).
- If a user previously uploaded a custom avatar to Cloudflare R2 (`/avatars/{id}/...`), subsequent Google logins on any platform preserve the custom avatar rather than overwriting it with Google's profile picture.
- A deleted account answers by who deleted it. One its owner deleted is reopened by signing in within 30 days, and erased after that (a later sign-in starts a new account). One an administrator deleted is refused with `403 Forbidden` until a superadmin restores it. Banned accounts (`is_banned = true`) are rejected with `403 Forbidden`.

#### Mode A — Web Browser Session Auth (`web` guard + CSRF)
Used by the React/Inertia web app:
1. **Login**: Redirect the browser to `GET /auth/google` (optional `?redirect=/transit/studio` relative path).
2. **Callback**: `GET /auth/google/callback` upserts the user by `email`, establishes a stateful session cookie (`syrian_zone_session`) + remember-me cookie, and redirects to the intended path (default `/dashboard`).
3. **Authenticated Requests**: Browser requests include the session cookie and `X-XSRF-TOKEN` (read from the `XSRF-TOKEN` cookie) or `X-CSRF-TOKEN`.
4. **Logout**: `POST /logout` invalidates the web session and regenerates the CSRF token.

#### Mode B — Mobile / Flutter Stateless Bearer Token Auth (`sanctum` guard)
Used by native mobile clients (Flutter iOS/Android):
1. **Native Google Sign-In**: The Flutter app authenticates the user natively via `google_sign_in` and obtains a Google **`id_token`** and/or **`access_token`**.
2. **Token Exchange**: Call `POST /api/v1/auth/google/token` with either `id_token` or `access_token` and an optional `device_name`.
   - **Audience Verification**: Set `GOOGLE_ALLOWED_CLIENT_IDS` in `.env` as a comma-separated list of your Web, iOS, and Android Google OAuth Client IDs (defaults to `GOOGLE_CLIENT_ID`).
3. **Authenticated Requests**: Send the returned Sanctum token on any authenticated `/api/v1/*` endpoint:
   ```http
   Authorization: Bearer <plainTextToken>
   Accept: application/json
   ```
   No cookies or CSRF tokens are required when authenticating with `Authorization: Bearer <token>`.
   **Expiry**: a mobile token expires `SANCTUM_MOBILE_TOKEN_TTL_DAYS` (default 90) days after it is minted; `expires_at` in the response says when. Before then, call `POST /api/v1/auth/token/refresh` to swap it for a new token with a fresh expiry. After it expires the API answers `401` and the app signs in with Google again.
4. **Scope Isolation**: Mobile login tokens are minted with the `mobile` ability. Any token whose abilities include `mobile` authenticates every user-facing endpoint (`auth:sanctum` / `auth:web,sanctum`), is **rejected (`403`)** on the admin JSON API (`/api/v1/admin/*`, browser sessions only until an app admin feature exists) and on the automated `/mcp/admin` agent endpoint, and is excluded from the MCP agent token table (`/admin/api-tokens`). Membership decides it, not array identity (`App\Support\Agents\TokenAbilities`). Agent tokens (capability-scoped, minted on `/admin/api-tokens`) authenticate **only** on `/mcp/*`, where their capability ceiling is enforced; on every other endpoint they are `401`. A banned owner's tokens authenticate nowhere.

#### Auth Endpoints Summary

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /auth/google` | `login` | Public (Browser) | Web | Redirect browser to Google OAuth consent screen (`?redirect=/path`) |
| `GET /auth/google/callback` | — | Public (Browser) | Web | Google OAuth web callback; logs in session & redirects |
| `POST /api/v1/auth/google/token` | `api.v1.auth.google.token` | Public | `20/min` | Exchange Google `id_token` or `access_token` for a Sanctum `Bearer` token |
| `GET /api/v1/user` | `api.v1.user.show` | Session or Bearer | `60/min` | Return the current user payload; `401` for a guest or an expired/revoked token |
| `POST /api/v1/auth/logout` | `api.v1.auth.logout` | Session or Bearer | `30/min` | Revoke current Bearer token (or log out current web session) |
| `POST /api/v1/auth/logout-devices` | `api.v1.auth.logout-devices` | Session or Bearer | `10/min` | Revoke **all** mobile Bearer tokens for the authenticated user |
| `POST /api/v1/auth/token/refresh` | `api.v1.auth.token.refresh` | Mobile Bearer | `10/min` | Rotate the caller's mobile token: new token, new expiry, old token revoked |

#### `POST /api/v1/auth/google/token`
**Request Body** (provide `id_token`, `access_token`, or both):
```json
{
  "id_token": "eyJhbGciOiJSUzI1NiIs...",
  "access_token": "ya29.a0AfH6SM...",
  "device_name": "Flutter iOS (iPhone 16)"
}
```
**Response (`200 OK`)**:
```json
{
  "data": {
    "token": "14|9f8e7d6c5b4a3...",
    "token_type": "Bearer",
    "expires_at": "2027-03-01T10:00:00+00:00",
    "user": {
      "id": 42,
      "name": "Hadi",
      "email": "user@syrian.zone",
      "role": "user",
      "is_banned": false,
      "avatar_url": "https://cdn.syrian.zone/avatars/42/avatar.webp",
      "permissions": [],
      "effective_permissions": [],
      "permission_scopes": {},
      "transit_scope": null,
      "settings": {
        "theme": "dark",
        "governorate": "damascus"
      }
    }
  }
}
```
- `user` is `User::toAuthPayload()`, the same shape `GET /api/v1/user` and the Inertia `auth.user` prop carry, so the two can never disagree.
- **Errors**:
  - `401 Unauthorized`: Invalid/expired Google token, unverified Google email, or `aud` not in `GOOGLE_ALLOWED_CLIENT_IDS`.
  - `403 Forbidden`: `{ "message": "تم حظر حسابك." }`.
  - `422 Unprocessable Entity`: Neither `id_token` nor `access_token` was provided.

#### `POST /api/v1/auth/token/refresh`
Send the current mobile token as `Authorization: Bearer <token>`, no body. The response has the same shape as the token exchange above: `token`, `token_type`, a new `expires_at`, and `user`. The old token is deleted in the same transaction, so the client must store the new token right away. A practical client policy is to refresh when fewer than 30 days remain.
- **Errors**:
  - `401 Unauthorized`: No token, an expired or revoked token, or a banned owner.
  - `403 Forbidden`: The caller is a browser session, not a mobile token (`{ "message": "يمكن تجديد رموز جلسات التطبيق فقط." }`).
  - `429 Too Many Requests`: More than 10 refreshes per minute.

#### `POST /api/v1/auth/logout` & `POST /api/v1/auth/logout-devices`
- `POST /api/v1/auth/logout`: Deletes only the caller's active `PersonalAccessToken` (`{ "data": null }`).
- `POST /api/v1/auth/logout-devices`: Deletes all `mobile` tokens belonging to the user across all phones/tablets (`{ "data": null, "meta": { "revoked_count": 2 } }`).

---

### 1.2 Success Envelope
Every success response has one shape, built by `App\Http\Responses\Envelope`:

```json
{
  "data": { "id": "…", "role_title_ar": "وزير المالية" },
  "included": { "official": { "id": "…", "tenures": [] } },
  "meta": { "stats": { "total": 42 } }
}
```

- `data` is always the resource the URL names: an object, a list, or `null` after a delete.
- `included` holds related records the client should refresh, keyed by type. For example, a tenure write returns the refreshed official the editor redraws.
- `meta` holds counts, pagination and filters. `included` and `meta` appear only when they are not empty.
- A response carries only the envelope: there are no other top-level keys. Read `data`, `included` and `meta`.
- On the frontend, type these responses with `ApiEnvelope<T, I, M>` from `Lib/api.ts`.
- **Status codes.** A create answers `201`. A delete answers `204` with no body where the client needs nothing back, and `200` with the envelope (`data: null`, a confirmation in `meta.message`) where it shows the server's message. Everything else answers `200`.
- **Not enveloped, on purpose** (five operations). `GET /api/v1/places/map`, `GET /api/v1/hotels/map` and `GET /api/v1/admin/routes/{id}/geojson` answer a raw GeoJSON `FeatureCollection`: it is a standard document a map library reads as it is, and these are the largest payloads in the API, sent to people on slow, expensive connections, so they carry no wrapper and no second copy of anything. `POST /api/v1/guesswho/broadcasting/auth` answers the body the Pusher protocol requires, and `GET /api/v1/metrics` answers Prometheus text.

### 1.3 Standard Error Response Envelope
Every error on `/api` (`HTTP >= 400`) has one shape, whatever raised it (`App\Http\Middleware\ApiErrorShape`):

```json
{
  "message": "حقل خط العرض مطلوب. (and 1 more error)",
  "code": "validation_failed",
  "errors": {
    "lat": ["حقل خط العرض مطلوب."],
    "lng": ["حقل خط الطول مطلوب."]
  }
}
```

- **`code`** names the kind of error by its status. Switch on it, and localise by it; never parse `message`.
- **`message`** is what the endpoint wrote. Product copy is Arabic and can be shown as it is. Where the endpoint had nothing specific to say, it is a standard English sentence (`Not found.`, `Unauthenticated.`, `Too Many Attempts.`): show your own wording for the `code` instead. A `404` never names a model class or a route.
- **`errors`** is present on a `422` validation failure: field name to a list of messages.

| HTTP Status | `code` | Typical Causes |
|---|---|---|
| `400` | `bad_request` | Domain rule refusal (e.g., fewer than 3 candidates ranked in a poll ballot, unsupported store in `/api/v1/app-icon`). |
| `401` | `unauthenticated` | Missing or expired session / token. `405` answers `method_not_allowed`, `419` `session_expired`. |
| `403` | `forbidden` | Missing module capability (`polls.edit`, `transit.approve`, etc.), banned user, or protected core resource. |
| `404` | `not_found` | Unknown resource ID, slug, or city ID (`{ "message": "City not found." }`). |
| `409` | `conflict` | State collision (e.g., duplicate directory slug/ID or soft-deleted gov app ID collision). |
| `413` | `payload_too_large` | Uploaded file or settings payload exceeds size cap. |
| `422` | `validation_failed` | Validation failure (`errors` bag present) or domain state constraint refusal. |
| `429` | `too_many_requests` | Rate limit exceeded. Inspect `Retry-After`, `X-RateLimit-Limit`, and `X-RateLimit-Remaining` headers. |
| `500` / `502` / `503` | `server_error` / `upstream_failed` / `unavailable` | Unexpected server error or upstream data source failure. |

- **No legacy keys.** An error body carries `message`, `code` and, on a `422`, `errors`. The older `error`, `ok: false` and `success: false` keys are gone.
- **Web frontend helper**: every browser call goes through the one client in [`resources/js/Lib/api.ts`](../../resources/js/Lib/api.ts) (`api.get/post/put/patch/delete`, returning the response body). Failures go through `apiErrorMessage(err, fallback)` — one Arabic message for the `{message}`, `{error}`, `{errors}` (validation), 429-with-`Retry-After` and transport shapes, falling back when the server text is not Arabic — and `apiFieldErrors(err, { arabicOnly })` for inline form errors. Feature modules (`Domain/<module>/api.ts`) expose one typed function per resource on top of it, so pages never spell a URL.

---

## 2. Bootstrap, Dynamic Navigation & Icon Catalog API (`/api/v1/bootstrap`, `/api/v1/navigation`)

### 2.1 App Bootstrap (`GET /api/v1/bootstrap`)

Single-call cold-start payload (`App\Http\Controllers\Api\BootstrapController`, mounted in `routes/api-bootstrap.php`, `throttle:60,1`, route name `api.v1.bootstrap.show`) designed for mobile and static clients so they can hydrate navigation, popup announcements, themes, reference constants, and dataset change fingerprints in one request.

- **Caching & Conditional Requests**: Returns a strong `ETag` (16-char SHA-1 prefix of the JSON payload) and `Cache-Control: public, max-age=300, stale-while-revalidate=3600`. Clients sending a matching `If-None-Match` receive `304 Not Modified` with an empty body.
- **Response (`200 OK`)**: the payload is under `data`, like every enveloped endpoint (`{ "data": { … } }`):
  - `data.apiVersion`: `"1"`
  - `data.navigation`: Normalized navigation & icon catalog from `SiteSetting::getNavigation()`
  - `data.popup`: Homepage popup configuration from `SiteSetting::getPopup()`
  - `data.themes`: `{ defaults: { light, dark }, items: [{ id, nameAr, isDark, bg, primary }] }`
  - `data.reference`: `{ governorates: [{ id, name_ar, name_en, lat, lng, sort_order }], prayerMethods: { default_method, methods: [{ id, name_ar, name_en, detail }] }, mediaBaseUrl }`
  - `data.datasetVersions`: 12-character SHA-1 fingerprints (cached 60s) for `phonebook`, `syofficial`, `govapps`, `wildlife`, `promises`, `govtcvs`, `crossings`, `ministries`, `sites`, `house`, `compass`, `governorates`, `abroad`, and `jobs` — clients compare hashes and only re-fetch datasets whose version changed.
- The exact shape is in [`openapi.json`](openapi.json) (`GET /v1/bootstrap`), built by `App\Services\Bootstrap\BootstrapPayload`.

### 2.2 Dynamic Navigation & Exported Module Icons (`/api/v1/navigation`)

Single-source-of-truth catalog for all Syrian Zone modules, icons, titles, subtitles, routing targets, surface visibility (`home`, `navbar`, `mobile_menubar`), and nested `subCategories`. Consumed by both the Web app (via Inertia shared props + `/api/v1/navigation`) and Flutter mobile clients.

- **Standalone Module Icon Export (`npm run icons:export`)**: `scripts/export-module-icons.mjs` compiles `resources/data/project-icons.json` into **82 standalone light and dark SVG files** under `public/assets/icons/modules/` (`<key>.svg` and `<key>-dark.svg`, zero Tailwind classes or CSS custom properties) alongside `public/assets/icons/modules/manifest.json` (aliases + per-file 8-char SHA-256 content hashes).
- **Automatic Absolute Cache-Busted Icon URLs**: When a navigation item has an `iconKey` and no custom `iconUrl`, `SiteSetting::normalizeNavigationItem()` resolves the canonical key (including aliases) against `manifest.json` and auto-populates absolute, cache-busted `iconUrl` and `iconUrlDark` URLs (plus legacy `image` / `imageDark` aliases) so mobile and external clients receive ready-to-render SVGs without bundling icon definitions.

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/navigation` | `api.v1.navigation.show` | Public | `60/min` | Fetch the unified navigation & icon catalog |
| `GET /api/v1/admin/navigation` | `api.v1.admin.navigation.show` | `site_admin:site.navigation` | `60/min` | Fetch navigation catalog for the superadmin editor |
| `PUT /api/v1/admin/navigation` | `api.v1.admin.navigation.update` | `site_admin:site.navigation` | `60/min` | Update order, visibility, icons, custom items, and `subCategories` (or reset) |

### `GET /api/v1/navigation`
**Query Parameters**:
- `surface` *(optional)*: Filter items by surface (`home`, `navbar`, or `mobile_menubar`). When omitted, returns all enabled items across all surfaces so the client can filter locally.
- `include_disabled` *(optional, boolean)*: Default `false`. When `1` / `true`, includes items where `enabled = false`.

**Response (`200 OK`)**:
```json
{
  "data": {
    "navbarTopCount": 5,
    "useSeparateNavbarOrder": false,
    "navbarOrder": ["roznama", "muslim", "games", "transit", "mishwar"],
    "groups": [
      { "id": "politics", "title": "السياسة والحكومة" },
      { "id": "utility", "title": "أدوات وخدمات" },
      { "id": "maps", "title": "الخرائط والنقل" },
      { "id": "community", "title": "المجتمع" },
      { "id": "external", "title": "روابط خارجية وشقيقة" }
    ],
    "version": 3,
    "items": [
      {
        "id": "transit",
        "title": "ترانزيت",
        "subtitle": "شبكة وخطوط النقل العام",
        "iconUrl": "https://syrian.zone/assets/icons/transit.svg",
        "iconUrlDark": null,
        "iconKey": "transit",
        "group": "maps",
        "groupOrder": 1,
        "type": "native",
        "target": "transit_map",
        "href": "/transit",
        "enabled": true,
        "surfaces": ["home", "navbar", "mobile_menu", "mobile_home"],
        "subCategories": [
          {
            "id": "transit_studio",
            "title": "استوديو المسارات",
            "subtitle": "أضف أو عدل مساراً",
            "iconUrl": null,
            "iconKey": "transit",
            "type": "native",
            "target": "transit_studio",
            "href": "/transit/studio"
          }
        ],
        "text": "ترانزيت",
        "image": "https://syrian.zone/assets/icons/transit.svg",
        "imageDark": null,
        "isFlag": false,
        "external": false,
        "isInternal": true,
        "showOnHome": true,
        "showInNavbar": true,
        "isCustom": false
      }
    ]
  }
}
```

#### Field Semantics for Cross-Platform Clients (Web + Flutter)
- `groups`: Ordered list of canonical tool categories (`politics`, `utility`, `maps`, `community`, `external`) with their Arabic `title`. Clients can group `items` by `item.group` and sort within each group by `item.groupOrder`.
- `id`: Stable canonical identifier (`transit`, `mishwar`, `polls`, `tierlist`, `compass`, `muslim`, `games`, `syofficial`, `phonebook`, `govapps`, `atlas`, etc.). Clients can select or exclude specific IDs per screen.
- `title` / `subtitle`: Arabic display title and short description.
- `iconUrl` / `iconUrlDark` / `iconKey`: Custom uploaded icon URL (light mode default, plus optional `iconUrlDark` / `imageDark` for dark themes such as `jard`) or built-in vector icon key (`transit`, `mishwar`, `polls`, `compass`, `muslim`, `games`, etc.).
- `group` / `groupOrder`: Optional category ID matching an entry in `groups` (`politics`, `utility`, `maps`, `community`, `external`) and its 0-based display order within that group.
- `type`:
  - `"native"` — Open a native screen in Flutter identified by `target` (e.g. `transit_map`, `mishwar`, `polls`, `compass`, `muslim_hub`) or navigate internally to `href` on Web.
  - `"web"` / `"webview"` — Internal web page without a dedicated native screen yet; open `href` in an in-app WebView on Flutter or internal link on Web.
  - `"external"` — External website (`https://...`); open in external browser / custom tab.
- `surfaces`: Array of surfaces where the item is active (`"home"`, `"navbar"`, `"mobile_menu"`, `"mobile_home"`).
- `subCategories`: Optional array of child items (e.g. `/muslim/prayer`, `/muslim/quran`, `/muslim/radio` under `muslim`, or individual games under `games`).

### `PUT /api/v1/admin/navigation` (`site.navigation` only)
Managed visually from the dashboard at `/admin/navigation`.
- To **reset** to code defaults, send `{ "reset": true }` or `{ "items": [] }`.
- To **save** custom ordering, visibility (`enabled: false` hides an item globally; `surfaces` controls per-surface placement), custom icons, or `subCategories`, send:
```json
{
  "navbarTopCount": 4,
  "useSeparateNavbarOrder": false,
  "navbarOrder": ["transit", "mishwar", "polls", "compass"],
  "items": [
    {
      "id": "transit",
      "title": "ترانزيت",
      "subtitle": "شبكة وخطوط النقل العام",
      "href": "/transit",
      "iconKey": "transit",
      "iconUrl": null,
      "type": "native",
      "target": "transit_map",
      "enabled": true,
      "surfaces": ["home", "navbar", "mobile_menubar"],
      "subCategories": []
    }
  ]
}
```
> [!NOTE]
> Any built-in module from `SiteSetting::defaultNavigationItems()` that is omitted from `items` is automatically appended at the end of the catalog so newly deployed modules never disappear; to hide a built-in module, keep it in `items` with `"enabled": false` (or remove surfaces from its `"surfaces"` array).

---

## 3. Search & Discovery Endpoints

All search endpoints live under `/api/v1` and accept `q` as the primary search query parameter.

**Arabic spelling.** Every Arabic text match on the server is folded on both
sides (`App\Support\ArabicSearch::fold()`): «احمد» finds «أحمد», «صلاه» finds
«صلاة», «موسسه» finds «مؤسسة», and diacritics or tatweel never hide a row. The
fold is stored per searched column (`routes.name_ar_fold`,
`stops.name_ar_fold`, `places.name_fold`/`description_fold`,
`phonebook_entries.name_ar_fold`,
`official_entities.name_ar_fold`/`description_ar_fold`,
`gov_apps.name_ar_fold`/`description_ar_fold`) and kept in step by
`App\Models\Concerns\FoldsSearchColumns` on save, so a search never re-folds a
column at query time. English and numeric columns (`name_en`, `name`,
`number`, ids) are matched with the raw query, and `%`/`_` are escaped so a
literal wildcard stays literal. The browser folds with the same rules
(`Lib/arabic.ts`), pinned by `resources/data/search-fold.json`.

| Scope | Canonical Endpoint | Route Name | Query Params | Rate Limit |
|---|---|---|---|---|
| **Global Search** (Cross-Module) | `GET /api/v1/search/global` | `api.v1.search.global` | `q` (`2..80` chars, required) | `60/min` |
| **Transit Search** (Routes & Stops) | `GET /api/v1/transit/search` | `api.v1.transit.search` | `q` (string), `city_id` (optional) | `60/min` |
| **Transit POI Search** (Map POIs) | `GET /api/v1/transit/pois` | `api.v1.transit.pois.index` | `q` (`3..100` chars, required), `city_id` (optional) | `60/min` |
| **Places Search** (Mishwar) | `GET /api/v1/places` | `api.v1.places.index` | `q`, `category`, `sort` (`newest\|popular`), `user_id`, `page` | `60/min` |
| **Places Geocode** (Google Places proxy) | `GET /api/v1/places/geocode` | `api.v1.places.geocode` | `q` (`2..100` chars, required) | `places-geocode`: guests `12/min` per IP, signed-in `30/min`; answers an empty list when the shared Google Places budget is spent |

### `GET /api/v1/search/global`
Cross-module search returning up to 5 matches per module across Transit routes, Mishwar places, Phonebook entries, SyOfficial entities, and GovApps. Arabic columns (route/place/entity/app names and the place/entity/app descriptions) are matched folded; `name_en`, `name` and `number` are matched raw.
```json
{
  "data": {
    "routes": [
      { "id": "mezzeh-bab-touma", "name_ar": "المزة - باب توما", "name_en": "Mezzeh - Bab Touma", "city_id": "damascus" }
    ],
    "places": [
      { "id": 42, "title_ar": "قصر العظم", "title_en": "Azm Palace", "governorate": "damascus", "category": "culture" }
    ],
    "phonebook": [
      { "id": "sarc-damascus", "name": "الهلال الأحمر العربي السوري", "phone": "133", "city": "دمشق", "category_id": "emergency" }
    ],
    "officials": [
      { "id": "ministry-of-communications", "name": "وزارة الاتصالات وتقانة المعلومات", "category_id": "ministries" }
    ],
    "govapps": [
      { "id": 1, "name": "وين", "description": "تطبيق البطاقة الذكية" }
    ]
  }
}
```

---

## 4. Transit & Transit Studio API (`/api/v1/transit/*`)

Public, unauthenticated read API over published transit data (cities, routes, stops, GeoJSON map layers, and POIs), plus community **Transit Studio** route draft creation, listing, editing, and withdrawal.

- **Combined Damascus metro network**: `damascus` and `rif-dimashq` are served as one unified network because transit lines cross the boundary. Requesting either ID returns both.
- **Unknown city ID**: Returns `404` `{ "message": "City not found." }` (never a cached empty `200`).
- **Map Vector Tiles**: The transit maps draw our own Protomaps archive once `basemap_archive` is set (see [the transit module](../modules/transit.md#the-basemap)). Every other MapLibre map, and transit until then, resolves its basemap from `Components/map/resolveStyle.ts` to `/styles/styles/dark-matter-vector.json` (dark scheme) or `/styles/styles/light-vector.json` (light scheme), which load vector tiles from `https://tiles.basemaps.cartocdn.com/vector/carto.streets/v1/tiles.json` (`openmaptiles` schema).

### Transit Endpoints Summary

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/transit/cities` | `api.v1.transit.cities.index` | Public | `60/min` | All cities with published route counts, bounds, and SVG governorate icon |
| `GET /api/v1/transit/cities/{id}/routes` | `api.v1.transit.cities.routes.index` | Public | `60/min` | Published routes for a city (`stopsCount` is always an integer) |
| `GET /api/v1/transit/cities/{id}/map-data` | `api.v1.transit.cities.map-data` | Public | `60/min` | Full GeoJSON `FeatureCollection`s for `routes` (`LineString`) and `stops` (`Point`), and `places`: stops that stand together, grouped under the name most of them carry |
| `GET /api/v1/transit/stops/nearby` | `api.v1.transit.stops.nearby` | Public | `60/min` | Stops within `radius` (`1..5000`m, default `500`) of `lat` & `lng` |
| `GET /api/v1/transit/search` | `api.v1.transit.search` | Public | `60/min` | Search routes and stops by `q` and optional `city_id` |
| `GET /api/v1/transit/pois` | `api.v1.transit.pois.index` | Public | `60/min` | Nearby points of interest (Photon OSM + Google Places fallback, 24h cache) |
| `GET /api/v1/transit/studio/routes` | `api.v1.transit.studio.routes.index` | Auth (`sanctum` / `web`) | `60/min` | List the authenticated user's own route drafts (newest first, optional `?status=`) |
| `POST /api/v1/transit/studio/routes` | `api.v1.transit.studio.routes.store` | Public or Auth (`sanctum` / `web`) | `studio-submit` (`5/min` guest, `30/min` auth) | Submit a new Transit Studio route draft (or edit suggestion when `route_id` is passed) |
| `GET /api/v1/transit/studio/routes/{id}` | `api.v1.transit.studio.routes.show` | Auth (`sanctum` / `web`) | `60/min` | Load an existing route draft for editing |
| `PUT /api/v1/transit/studio/routes/{id}` | `api.v1.transit.studio.routes.update` | Auth (`sanctum` / `web`) | `60/min` | Update an existing route draft and return it to `pending` review |
| `DELETE /api/v1/transit/studio/routes/{id}` | `api.v1.transit.studio.routes.destroy` | Auth (`sanctum` / `web`) | `10/min` | Withdraw (delete) a `pending` route draft |
| `GET /api/v1/transit/studio/routes/{id}/from-route` | `api.v1.transit.studio.routes.from-route` | Auth (`sanctum` / `web`) | `60/min` | Convert a published live route `{id}` into Studio GeoJSON editor format |

### `GET /api/v1/transit/cities`
Cached for 1 hour (`transit:cities:api`). Coordinates use GeoJSON `[lng, lat]` order:
```json
{
  "data": [
    {
      "id": "damascus",
      "nameAr": "دمشق",
      "nameEn": "Damascus",
      "status": "active",
      "zoom": 12,
      "center": [36.2765, 33.5138],
      "bounds": [[35.8, 33.3], [36.8, 33.7]],
      "routeCount": 4,
      "mapGroup": ["damascus", "rif-dimashq"],
      "mapGroupLabel": "دمشق الكبرى",
      "icon": { "viewBox": "0 0 0.174653 0.124551", "path": "M0.160,0.058 L..." }
    }
  ]
}
```

`mapGroup` lists the city ids drawn on one shared map (the city itself included)
and `mapGroupLabel` is that map's Arabic name; for a city with a map of its own
`mapGroup` is `[id]` and the label is `null`. `icon` is the governorate outline
`forApi()` adds; `forPage()` omits it.

### `GET /api/v1/transit/cities/{id}/routes`
Cached for 10 minutes. Returns published routes for `{id}`:
```json
{
  "data": [
    {
      "id": "mezzeh-bab-touma",
      "cityId": "damascus",
      "nameAr": "المزة - باب توما",
      "nameEn": "Mezzeh - Bab Touma",
      "colorIndex": 1,
      "priceOld": 2000,
      "priceNew": 3000,
      "stopsCount": 10
    }
  ]
}
```

### `GET /api/v1/transit/cities/{id}/map-data`
Cached for 10 minutes (`Cache-Control: public, max-age=600`). Returns two GeoJSON `FeatureCollection` objects:
- `routes`: Each feature has `geometry.type = "LineString"` where `coordinates` is an array of `[lng, lat]` pairs (`[[lng1, lat1], [lng2, lat2], ...]`) tracing the bus/microbus path along the streets.
- `stops`: Each feature has `geometry.type = "Point"` where `coordinates` is a single `[lng, lat]` pair (`[lng, lat]`) marking a bus stop, with `properties.routeIds` listing the published routes serving that stop.

```json
{
  "data": {
    "routes": {
      "type": "FeatureCollection",
      "features": [
        {
          "type": "Feature",
          "geometry": { "type": "LineString", "coordinates": [[36.24, 33.5], [36.25, 33.51]] },
          "properties": {
            "id": "mezzeh-bab-touma",
            "nameAr": "المزة - باب توما",
            "nameEn": "Mezzeh - Bab Touma",
            "colorIndex": 1,
            "priceOld": 2000,
            "priceNew": 3000
          }
        }
      ]
    },
    "stops": {
      "type": "FeatureCollection",
      "features": [
        {
          "type": "Feature",
          "geometry": { "type": "Point", "coordinates": [36.24, 33.5] },
          "properties": {
            "id": "stop-1",
            "nameAr": "المزة",
            "routeIds": ["mezzeh-bab-touma"]
          }
        }
      ]
    }
  }
}
```

### `GET /api/v1/transit/stops/nearby`
Query parameters: `lat` (required, numeric), `lng` (required, numeric), `radius` (optional, `1..5000` meters, default `500`).
```json
{
  "data": [
    {
      "id": "stop-1",
      "nameAr": "المزة فيلات غربية",
      "cityId": "damascus",
      "coordinates": [36.24, 33.5],
      "routes": [{ "id": "mezzeh-bab-touma", "name_ar": "المزة - باب توما" }]
    }
  ]
}
```

### `GET /api/v1/transit/search`
Query parameters: `q` (search text), `city_id` (optional city filter). Empty `q` returns `{ "data": { "routes": [], "stops": [] } }`. Route and stop names are matched folded («احمد» finds «أحمد»); route ids and city ids keep the raw pattern.
```json
{
  "data": {
    "routes": [
      { "type": "route", "id": "mezzeh-bab-touma", "nameAr": "المزة - باب توما", "nameEn": "Mezzeh - Bab Touma", "cityId": "damascus" }
    ],
    "stops": [
      { "type": "stop", "id": "stop-1", "nameAr": "المزة", "cityId": "damascus", "coordinates": [36.24, 33.5] }
    ]
  }
}
```

### `GET /api/v1/transit/pois`
Query parameters: `q` (`3..100` chars, required), `city_id` (optional, biases search to city bounds). Backed by Photon (OSM) with automatic Google Places fallback when results are thin; expands common Arabic POI category synonyms (`جامع`/`مسجد`, `مشفى`/`مستشفى`, `صيدلية`, etc.). The query is folded with the shared Arabic fold first (diacritics, tatweel and spelling variants), so «مقهى» and «مقهي» are one cached query and one set of variants. Cached 24h (`Cache-Control: public, max-age=3600`). Never returns `500` on upstream failure.
```json
{
  "data": [
    {
      "name": "جامع خالد بن الوليد",
      "category": "place_of_worship",
      "lat": 34.7368,
      "lng": 36.7161,
      "district": "الخالدية",
      "city": "حمص",
      "source": "osm"
    }
  ]
}
```

---

### 4.1 Transit Studio APIs (`/api/v1/transit/studio/routes*`)

Transit Studio allows community members and transit moderators to draw new bus/microbus routes and stops or suggest edits to existing published routes.

#### How Authentication & Permissions Interact with Transit Studio
1. **Authentication Support**: Every Transit Studio endpoint resolves the caller from **either** a web session cookie (`web` guard) **or** an `Authorization: Bearer <token>` header (`sanctum` guard). `POST /api/v1/transit/studio/routes` is exempt from CSRF token requirements for public/API submissions.
2. **New Route Draft (`POST /api/v1/transit/studio/routes` without `route_id`)**:
   - Can be submitted by a **guest** (`user_id = null`, rate-limited to `5/min` per IP) or an **authenticated user** (`user_id = $user->id`, rate-limited to `30/min` per user ID).
   - Banned users receive `403 Forbidden`.
3. **Live Route Edit Suggestion (`POST /api/v1/transit/studio/routes` with `route_id`)**:
   - **Requires authentication** (`401 Unauthorized` if guest).
   - `route_id` must belong to the same `city_id` (`422` otherwise).
   - **Immediate Live Route Unpublish Behavior**: As soon as a draft with `route_id` is created (or updated via `PUT /api/v1/transit/studio/routes/{id}`), the linked live route in `routes` is **immediately set to `status = 'disapproved'`** (removing it from the public map and invalidating city map caches) and an `unpublished_for_edit` audit row is recorded in `transit_route_logs`. The route remains hidden until a transit admin approves the draft (which applies the new geometry/stops and republishes the route) or republishes it from `/transit/admin`.
4. **Viewing, Updating & Withdrawing Drafts (`GET`, `PUT`, `DELETE`)**:
   - **Requires authentication** (`auth:sanctum`).
   - Allowed if the caller is the **draft owner** (`$draft->user_id === $user->id`) OR holds the **`transit.edit_routes`** capability (within their allowed governorate scope if governorate-scoped).
   - `DELETE` is only allowed while `status === 'pending'` (`422` if already `approved` or `rejected`).

#### 1. List Authenticated User's Drafts — `GET /api/v1/transit/studio/routes`
- **Auth**: Required (Session cookie or `Authorization: Bearer <token>`).
- **Query Parameters**:
  - `status` *(optional)*: Filter by `pending`, `approved`, or `rejected`.
- **Response (`200 OK`)**: Returns the user's drafts ordered newest first (`created_at DESC`) under `data`:
```json
{
  "data": [
    {
      "id": 108,
      "user_id": 42,
      "city_id": "damascus",
      "route_id": "mezzeh-bab-touma",
      "name_ar": "المزة - باب توما",
      "name_en": "Mezzeh - Bab Touma",
      "price": 3000,
      "color_index": 2,
      "notes": "تمت إضافة موقف ساحة الأمويين",
      "status": "pending",
      "rejection_reason": null,
      "geojson": {
        "type": "FeatureCollection",
        "features": [
          {
            "type": "Feature",
            "properties": { "type": "route" },
            "geometry": { "type": "LineString", "coordinates": [[36.24, 33.50], [36.31, 33.51]] }
          },
          {
            "type": "Feature",
            "properties": { "type": "stop", "nameAr": "المزة" },
            "geometry": { "type": "Point", "coordinates": [36.24, 33.50] }
          }
        ]
      },
      "city": { "id": "damascus", "name_ar": "دمشق", "name_en": "Damascus" },
      "linked_route": { "id": "mezzeh-bab-touma", "name_ar": "المزة - باب توما", "name_en": "Mezzeh - Bab Touma" },
      "created_at": "2026-04-15T10:00:00.000000Z",
      "updated_at": "2026-04-15T10:00:00.000000Z"
    }
  ]
}
```

#### 2. Submit a New Route Draft (or Live Route Edit) — `POST /api/v1/transit/studio/routes`
- **Auth**: Optional for new routes; **Required** when `route_id` is non-null.
- **Request Body**:
```json
{
  "city_id": "damascus",
  "route_id": null,
  "name_ar": "المزة - البرامكة",
  "name_en": "Mezzeh - Baramkeh",
  "price": 3000,
  "color_index": 1,
  "notes": "يمر عبر جسر الرئيس",
  "geojson": {
    "type": "FeatureCollection",
    "features": [
      {
        "type": "Feature",
        "properties": { "type": "route" },
        "geometry": {
          "type": "LineString",
          "coordinates": [[36.2412, 33.5011], [36.2895, 33.5124]]
        }
      },
      {
        "type": "Feature",
        "properties": { "type": "stop", "nameAr": "المزة" },
        "geometry": {
          "type": "Point",
          "coordinates": [36.2412, 33.5011]
        }
      }
    ]
  }
}
```
- **Validation Rules**:
  - `city_id`: required, must exist in `cities.id`.
  - `name_ar`: required, string, max `255`.
  - `name_en`: nullable, string, max `255`.
  - `price`: nullable, integer.
  - `color_index`: nullable, integer (`0..20`).
  - `notes`: nullable, string.
  - `route_id`: nullable, must exist in `routes.id` and belong to `city_id`.
  - `geojson`: required object with `features` array (`1..500` features), each containing `geometry.type` (`LineString`, `MultiLineString`, or `Point`) and `geometry.coordinates` (non-empty array).
- **Response (`201 Created`)**: Returns the created `RouteDraft` object (including `id`, `status: "pending"`, `user_id`, `city_id`, `route_id`, `geojson`, `created_at`).

#### 3. Load a Draft for Editing — `GET /api/v1/transit/studio/routes/{id}`
- **Auth**: Required (owner or `transit.edit_routes`).
- **Response (`200 OK`)**: Returns the `RouteDraft` object with `user`, `city`, and `linked_route` relations.

#### 4. Load a Published Route into Studio Format — `GET /api/v1/transit/studio/routes/{id}/from-route`
- **Auth**: Required (any authenticated user or scoped transit staff).
- **Description**: Reads a live published route (`routes.id = {id}`), converts its PostGIS `route_geometries` (`LineString` / `MultiLineString`) and ordered `stops` (`Point` features with `properties: { type: "stop", nameAr }`) into a single Studio-compatible GeoJSON `FeatureCollection`, and returns:
```json
{
  "data": {
    "id": "mezzeh-bab-touma",
    "route_id": "mezzeh-bab-touma",
    "city_id": "damascus",
    "name_ar": "المزة - باب توما",
    "name_en": "Mezzeh - Bab Touma",
    "price": 3000,
    "notes": null,
    "geojson": {
      "type": "FeatureCollection",
      "features": [
        {
          "type": "Feature",
          "properties": { "type": "route" },
          "geometry": { "type": "LineString", "coordinates": [[36.24, 33.50], [36.31, 33.51]] }
        },
        {
          "type": "Feature",
          "properties": { "type": "stop", "nameAr": "المزة" },
          "geometry": { "type": "Point", "coordinates": [36.24, 33.50] }
        }
      ]
    },
    "status": "published",
    "user": { "name": "" },
    "city": { "id": "damascus", "name_ar": "دمشق", "name_en": "Damascus" },
    "is_published_route": true
  }
}
```
> [!TIP]
> After loading a published route via `from-route`, submit the user's changes via `POST /api/v1/transit/studio/routes` with `"route_id": "<published-route-id>"`.

#### 5. Update an Existing Draft — `PUT /api/v1/transit/studio/routes/{id}`
- **Auth**: Required (owner or `transit.edit_routes`).
- **Request Body**: Any subset of `city_id`, `name_ar`, `name_en`, `price`, `color_index`, `notes`, `geojson`.
- **Behavior**: Resets `status` to `"pending"` and clears `rejection_reason` so rejected drafts re-enter the review queue. If linked to a `route_id`, ensures the live route is unpublished (`disapproved`) while pending review.
- **Response (`200 OK`)**: Returns the updated `RouteDraft` object.

#### 6. Withdraw a Pending Draft — `DELETE /api/v1/transit/studio/routes/{id}`
- **Auth**: Required (owner or `transit.edit_routes`).
- **Response (`200 OK`)**: `{ "data": null }` (or `422` `{ "message": "لا يمكن سحب إلا المسودة التي ما زالت قيد المراجعة." }` if already reviewed).

---

## 5. Polls & Tier-List Voting API (`/api/v1/polls/*`)

Public REST API over tier-list polls, leaderboards, daily scores, anonymized ballots, and vote submission.

### Privacy Guarantees
Voter-identifying data is **never** returned by any endpoint:
- `ballots.voter_key`, `ballots.ip_hash`, and `ballots.user_agent` are never selected at the SQL query level.
- `polls.user_id` (poll owner) is never selected and is hidden on `Poll::$hidden`.
- Anonymized ballot reads return only the ballot UUID, `vote_day`, `created_at`, and tier item assignments (`candidate_id`, `tier`, `position`).

### Polls Endpoints Summary

| Method & Canonical Path | Route Name | Rate Limit | Description |
|---|---|---|---|
| `GET /api/v1/polls` | `api.v1.polls.index` | `public-api` (`60/min`) | List active polls (`id`, `title`, `slug`, `timezone`, `is_active`, `created_at`) |
| `GET /api/v1/polls/{idOrSlug}` | `api.v1.polls.show` | `public-api` (`60/min`) | The poll as `data`; its published categories and active candidates as `included` (`?include_archived=1` adds archived ones; a `polls.edit` holder gets the full roster); today's scores and `vote_day` as `meta` |
| `GET /api/v1/polls/{idOrSlug}/candidates` | `api.v1.polls.candidates.index` | `public-api` (`60/min`) | Candidates filtered by `?status=active\|archived\|all` (default `all`) |
| `GET /api/v1/polls/{idOrSlug}/scores` | `api.v1.polls.scores.index` | `public-api` (`60/min`) | Paginated daily score rows (`?from=YYYY-MM-DD&to=YYYY-MM-DD&candidate_id=&per_page=1..200`, default 100; the window is at most 31 days and defaults to the last 31 when no date is sent; candidates of a disabled category are left out) |
| `GET /api/v1/polls/{idOrSlug}/ballots` | `api.v1.polls.ballots.index` | `public-api` (`60/min`) | Paginated anonymized ballots + tier items (`?from=YYYY-MM-DD&to=YYYY-MM-DD&per_page=1..200`; the window is at most 31 days and defaults to the last 31 when no date is sent; `404` for an inactive poll unless the caller holds `polls.edit`) |
| `GET /api/v1/polls/{idOrSlug}/leaderboard` | `api.v1.polls.leaderboard` | `public-api` (`60/min`) | Cached (60s + ETag) leaderboard rankings + daily history (`?status=active\|former\|all`) |
| `POST /api/v1/polls/{idOrSlug}/ballots` | `api.v1.polls.ballots.store` | `voting` (`10/min`) | Submit a tier-list ballot for a poll (minimum 3 candidates ranked). `tiers` is keyed `S/A/B/C/D/F`, each a list of `{candidateId, pos?}`. A signed-in voter is keyed to the account, a guest to `deviceId`. `409` when the poll is not running; `429` past the daily ceiling for one address |

The leaderboard payload carries `groups` as `{ id, name, key, rankingKey,
sortOrder, isDefault }`, and each published category's ranking rows live under
its `rankingKey` (e.g. the `minister` category ranks under `ministers`). Only
published categories are listed, so a client renders one tab per `groups` entry
and never has to hardcode category keys. Any change to a category drops the
cached payload for that poll, so a disabled category disappears immediately
rather than after the 60s TTL.

### Submitting a Ballot (`POST /api/v1/polls/{idOrSlug}/ballots`)
```json
{
  "deviceId": "client-generated-uuid-v4",
  "tiers": {
    "S": ["candidate-uuid-1"],
    "A": ["candidate-uuid-2", "candidate-uuid-3"],
    "B": [],
    "C": [],
    "D": [],
    "F": []
  }
}
```
- The poll is named only by the path; there is no body-addressed or unversioned copy.
- Returns `200 OK` `{ "data": null }` on success, `400` `{ "message": "…", "code": "bad_request" }` if fewer than 3 candidates are assigned across tiers, or `429` if rate-limited (`10/min` per IP+device).

---

## 6. Hidden Places ("Mishwar") & Hotels API (`/api/v1/places/*`, `/api/v1/hotels/*`)

### Public Read Endpoints (`throttle:60,1`)

| Method & Canonical Path | Route Name | Query / Path Parameters | Description |
|---|---|---|---|
| `GET /api/v1/places` | `api.v1.places.index` | `q`, `category`, `sort` (`newest\|popular`), `user_id`, `page` | Paginated approved places directory (`q` matches name and description folded, so «صلاه» finds «صلاة») |
| `GET /api/v1/places/map` | `api.v1.places.map` | none | Lightweight pin coordinates & summary properties for the map (all approved places; the client filters) |
| `GET /api/v1/places/nearby` | `api.v1.places.nearby` | `lat`, `lng`, `radius_km` (`0.05..25`, default `2`), `include_pending` | Approved places near a coordinate (max 20, nearest first) |
| `GET /api/v1/places/geocode` | `api.v1.places.geocode` | `q` (`2..100` chars, required) | Syria-bounded Google Places text search (`{ data: [{ name, address, lat, lng }] }`; empty without a key, cached) |
| `GET /api/v1/places/photos` | `api.v1.places.photos` | `user_id`, `page` | Approved community photo stream |
| `GET /api/v1/places/{id}` | `api.v1.places.show` | `{id}` (numeric) | Single place details, photos, and save count |
| `GET /api/v1/guides` | `api.v1.guides.index` | `sort` (`points\|submissions\|saves\|recent`) | Curated governorate & thematic guides |
| `GET /api/v1/hotels` | `api.v1.hotels.index` | `city`, `q`, `min_stars`, `max_price`, `page` | HalaSyria hotels directory (synced every 2 days) |
| `GET /api/v1/hotels/map` | `api.v1.hotels.map` | none | Lightweight hotel markers for map view |
| `GET /api/v1/hotels/{id}` | `api.v1.hotels.show` | `{id}` (numeric) | Single hotel details, amenities, and room photos |

### Authenticated Place Owner & Save Endpoints (`auth:sanctum`, Session+CSRF or Bearer Token)

| Method & Canonical Path | Route Name | Rate Limit | Description |
|---|---|---|---|
| `POST /api/v1/places` | `api.v1.places.store` | `60/min` | Submit a new place for moderation (`multipart/form-data` with photos) |
| `GET /api/v1/my/places` | `api.v1.my.places.index` | `60/min` | List current user's submitted places |
| `PATCH /api/v1/my/places/{id}` | `api.v1.my.places.update` | `20/60min` | Update details of own place (re-enters moderation queue) |
| `PATCH /api/v1/my/places/{id}/location` | `api.v1.my.places.location.update` | `20/60min` | Move pin coordinates of own place (re-enters moderation queue) |
| `POST /api/v1/my/places/{id}/photos` | `api.v1.my.places.photos.store` | `20/60min` | Upload additional photo to own place (`max 8` photos per place) |
| `POST /api/v1/my/places/{id}/resubmit` | `api.v1.my.places.resubmit` | `20/60min` | Resubmit a rejected place for moderation |
| `DELETE /api/v1/my/places/{id}` | `api.v1.my.places.destroy` | `20/60min` | Delete own place submission |
| `DELETE /api/v1/my/place-photos/{id}` | `api.v1.my.place-photos.destroy` | `20/60min` | Delete a photo from own place (cannot delete last remaining photo) |
| `POST /api/v1/my/place-photos/{id}/rotate` | `api.v1.my.place-photos.rotate` | `20/60min` | Rotate own place photo (`direction: cw\|ccw`) |
| `GET /api/v1/my/saves` | `api.v1.my.saves.index` | `60/min` | List current user's saved places |
| `POST /api/v1/places/{id}/save` | `api.v1.places.save.store` | `60/min` | Save/bookmark a place |
| `DELETE /api/v1/places/{id}/save` | `api.v1.places.save.destroy` | `60/min` | Remove place from saved list |
| `POST /api/v1/places/{id}/report` | `api.v1.places.report.store` | `10/60min` | Flag an approved place (`{reason, details?}`; one report per user per place) |

---

## 7. Syrian Compass API (`/api/v1/compass/*`)

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/compass/results` | `api.v1.compass.results.index` | Auth (`sanctum` / `web`) | `60/min` | List signed-in user's saved compass results |
| `POST /api/v1/compass/results` | `api.v1.compass.results.store` | Auth (`sanctum` / `web`) | `20/min` | Save a compass test result to user account |
| `DELETE /api/v1/compass/results` | `api.v1.compass.results.destroy-all` | Auth (`sanctum` / `web`) | `60/min` | Delete all saved compass results for current user |
| `DELETE /api/v1/compass/results/{id}` | `api.v1.compass.results.destroy` | Auth (`sanctum` / `web`) | `60/min` | Delete a specific saved compass result |
| `POST /api/v1/compass/shares` | `api.v1.compass.shares.store` | Public | `30/min` | Create an account-independent shareable result card |
| `GET /api/v1/compass/shares/{shareId}` | `api.v1.compass.shares.show` | Public | `30/min` | Fetch a shared compass result by `shareId` |
| `GET /api/v1/abroad/countries` | `api.v1.abroad.countries.index` | `api-public-civic.php` | Host countries of the Syrians-abroad directory with resource and mission counts |
| `GET /api/v1/abroad/countries/{slug}` | `api.v1.abroad.countries.show` | `api-public-civic.php` | One host country and its resources (`[a-z0-9-]+`) |
| `GET /api/v1/abroad/resources` | `api.v1.abroad.resources.index` | `api-public-civic.php` | Resources filtered by `country` (a slug or `global`), `kind`, `topic`, `language`, `q` |
| `GET /api/v1/jobs` | `api.v1.jobs.index` | `api-public-civic.php` | Open jobs, nearest deadline first, filtered by `governorate` (an id, `remote` or `abroad`), `field`, `org_type`, `employment_type`, `q`; `meta.checked_at` is the last daily check |
| `GET /api/v1/compass/stats` | `api.v1.compass.stats.index` | Public | `public-api` (`60/min`) | Public anonymous aggregate statistics (`routes/api-public-civic.php`) |
| `GET /api/v1/compass/config` | `api.v1.compass.config` | Public | `public-api` (`60/min`) | Public compass axes, questions, active figures & personas config (`routes/api-public-civic.php`) |
| `POST /api/v1/compass/stats` | `api.v1.compass.stats.store` | Public | `compass-stats` | Submit opt-in anonymous compass statistics. `answers` takes statement keys only (`<axis>#<n>`, `align#<n>`) with JSON-number values `-2..2`; `scores` known axes within `-1..1`; `align` known blocs within `±100`; anything else is a `422` (saved runs and shares follow the same rules) |
| `DELETE /api/v1/compass/stats` | `api.v1.compass.stats.destroy` | Public | `30/min` | Withdraw anonymous stats entry by token |

---

## 7.1 Public Read-Only Civic Datasets API (`/api/v1/*`)

Unauthenticated, strictly read-only, zero-PII civic datasets with ETag + `Cache-Control` support and `throttle:public-api` (`60/min`) rate limiting. Defined in `routes/api-public-civic.php` and `routes/api-civic-crud.php`. Clients can poll `GET /api/v1/bootstrap` (`datasetVersions`) to know when any dataset changes.

| Method & Canonical Path | Route Name | Route File | Description |
|---|---|---|---|
| `GET /api/v1/phonebook` | `api.v1.phonebook.index` | `api-public-civic.php` | Active phonebook categories and entries (emergency, service, WhatsApp) |
| `GET /api/v1/syofficial` | `api.v1.syofficial.index` | `api-public-civic.php` | Active SyOfficial categories and verified official entities |
| `GET /api/v1/govapps` | `api.v1.govapps.index` | `api-public-civic.php` | Active Syrian government apps directory |
| `GET /api/v1/govapps/{id}` | `api.v1.govapps.show` | `api-public-civic.php` | Single government app with rich guide metadata (`[A-Za-z0-9_-]+`) |
| `GET /api/v1/wildlife` | `api.v1.wildlife.index` | `api-public-civic.php` | Published Syrian wildlife species guide listing |
| `GET /api/v1/wildlife/{slug}` | `api.v1.wildlife.show` | `api-public-civic.php` | Single published wildlife species record (`[a-z0-9-]+`) |
| `GET /api/v1/promises` | `api.v1.promises.index` | `api-public-civic.php` | Paginated published public promises with filters |
| `GET /api/v1/promises/options` | `api.v1.promises.options` | `api-public-civic.php` | Promises filter options (sectors, statuses, governorates) |
| `GET /api/v1/promises/{number}` | `api.v1.promises.show` | `api-public-civic.php` | Single published promise detail, sources, and update log (`[0-9]{1,9}`) |
| `GET /api/v1/ministries` | `api.v1.ministries.index` | `api-public-civic.php` | Current cabinet, historical ministries, and sovereign bodies |
| `GET /api/v1/ministries/{slug}` | `api.v1.ministries.show` | `api-public-civic.php` | Single ministry detail (`[a-z0-9-]+`) |
| `GET /api/v1/governorates` | `api.v1.governorates.index` | `api-public-civic.php` | The 14 Syrian governorates and civic metadata |
| `GET /api/v1/governorates/{id}` | `api.v1.governorates.show` | `api-public-civic.php` | Single governorate detail (`[a-z0-9-]+`) |
| `GET /api/v1/compass/stats` | `api.v1.compass.stats.index` | `api-public-civic.php` | Public anonymous Syrian Compass aggregate statistics |
| `GET /api/v1/compass/config` | `api.v1.compass.config` | `api-public-civic.php` | Public Syrian Compass configuration, figures, and personas |
| `GET /api/v1/crossings` | `api.v1.crossings.index` | `api-civic-crud.php` | Active Syrian border crossings, status, hours, and coordinates |
| `GET /api/v1/crossings/{slug}` | `api.v1.crossings.show` | `api-civic-crud.php` | Single border crossing detail (`[a-z0-9-]+`) |
| `GET /api/v1/sites` | `api.v1.sites.index` | `api-civic-crud.php` | Active Syrian civic websites directory |
| `GET /api/v1/sites/{slug}` | `api.v1.sites.show` | `api-civic-crud.php` | Single Syrian civic website entry (`[a-z0-9-]+`) |
| `GET /api/v1/house/members` | `api.v1.house.members.index` | `api-civic-crud.php` | People's Assembly (`house_members_2026`) members directory |
| `GET /api/v1/house/members/{member_number}` | `api.v1.house.members.show` | `api-civic-crud.php` | Single assembly member detail (`[0-9A-Za-z-]+`) |

---

## 8. Atlas, Contributors, Widgets & Utility Endpoints (`/api/v1/*`)

All endpoints below are public and throttled at `60/min` (except `/api/v1/metrics` at `10/min`; the atlas uses the `public-api` limiter, also `60/min`).

| Method & Canonical Path | Route Name | Description |
|---|---|---|
| `GET /api/v1/atlas` | `api.v1.atlas.index` | The atlas: current datasets, measures with their class breaks, governorates and districts, and every current value (`?level=governorate\|district` keeps one level; 1h cache, ETag) |
| `GET /api/v1/atlas/units/{unit}` | `api.v1.atlas.units.show` | One unit (`gov:aleppo`, `dist:aleppo/dayr-hafir`) with every current figure and the datasets it cites; `404` for an unknown id (1h cache) |
| `GET /api/v1/atlas/units/{unit}/history` | `api.v1.atlas.units.history` | One unit's population, IDPs, IDP returnees and arrivals from abroad in each available IOM DTM round from round 2, oldest first; `404` for an unknown id (1h cache) |
| `GET /api/v1/atlas/environment` | `api.v1.atlas.environment` | Weather and air quality now at the 14 governorate capitals (Open-Meteo, CAMS), or `?unit=dist:…` for one district's centre; a failed part is `null` with `available: false`, a kept answer is `stale: true`, `503` when nothing is available (10 min cache). See [modules/atlas.md](../modules/atlas.md) |
| `GET /api/v1/contributors` | `api.v1.contributors.index` | Community contributors leaderboard |
| `GET /api/v1/contributors/{contributor}` | `api.v1.contributors.show` | Single contributor profile & approved contributions |
| `GET /api/v1/weather` | `api.v1.weather.show` | Weather forecast for a governorate or custom `lat`/`lon` |
| `GET /api/v1/prayer-times` | `api.v1.prayer-times.show` | Daily Islamic prayer times (`city`, `method`, or `lat`/`lon`) |
| `GET /api/v1/events/today` | `api.v1.events.today` | Roznama events for `governorate` on the current day in Syria; `scope=upcoming` returns the next ones, soonest first |
| `GET /api/v1/recipes/today` | `api.v1.recipes.today` | Daily Syrian recipe from Syriana (deterministic by date) |
| `GET /api/v1/feed` | `api.v1.feed.show` | Aggregated news/community feed |
| `GET /api/v1/answers` | `api.v1.answers.index` | Quick answers / FAQ widget items |
| `GET /api/v1/metrics` | `api.v1.metrics.index` | Public platform counters (`10/min`) |
| `GET /api/v1/app-icon` | `api.v1.app-icon.show` | Resolves mobile app icon from Apple App Store (`store=apple&id=`) or Google Play (`store=google&id=`) |

---

## 9. Authenticated User, Board, Muslim Corner & Guess Who APIs

These endpoints accept either a stateful Web session cookie + CSRF token (`web` guard) or a mobile `Authorization: Bearer <token>` header (`sanctum` guard).

### Account, Settings, Board & Muslim Corner

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/user` | `api.v1.user.show` | Session or Bearer | — | Current user profile + `effective_permissions` + `transit_scope` |
| `PATCH /api/v1/account` | `api.v1.account.update` | Session or Bearer | — | Update account `name` (returns JSON for Bearer requests, Inertia redirect for Web). **`email` is immutable** (bound to Google OAuth): `DashboardController::updateAccount()` accepts the unchanged email submitted by the profile form, but rejects any attempt to change it (`422`). |
| `POST /api/v1/account/avatar` | `api.v1.account.avatar.store` | Session or Bearer | `10/min` | Upload profile avatar (`max 2MB`; returns `{ ok, avatar_url, user }` for Bearer requests) |
| `DELETE /api/v1/account` | `api.v1.account.destroy` | Session or Bearer | — | Delete the account: tokens and sessions are revoked at once; signing in within 30 days reopens it, after which the personal data is erased (`accounts:purge-deleted`) |
| `PATCH /api/v1/user/settings` | `api.v1.user.settings.update` | Session or Bearer | `60/min` | Merge whitelisted user preferences (`theme`, `fontFamily`, `governorate`, `customLinks`, the prayer/Quran keys, etc.) |
| `POST /api/v1/user/radio-usage` | `api.v1.user.radio-usage.store` | Session or Bearer | `60/min` | Add Quran radio streaming delta (`bytes`, `seconds`) under row lock |
| `DELETE /api/v1/user/radio-usage` | `api.v1.user.radio-usage.destroy` | Session or Bearer | `10/min` | Reset Quran radio usage counters |
| `GET /api/v1/board` | `api.v1.board.show` | Session or Bearer | `60/min` | Fetch user's synced `/board` widget layout |
| `PUT /api/v1/board` | `api.v1.board.update` | Session or Bearer | `60/min` | Save user's `/board` widget layout |
| `GET /api/v1/quran-bookmarks` | `api.v1.quran-bookmarks.index` | Session or Bearer | `60/min` | List user's Quran ayah bookmarks |
| `POST /api/v1/quran-bookmarks` | `api.v1.quran-bookmarks.store` | Session or Bearer | `60/min` | Create/update a Quran ayah bookmark |
| `DELETE /api/v1/quran-bookmarks/{surah}/{ayah}` | `api.v1.quran-bookmarks.destroy` | Session or Bearer | `60/min` | Remove a Quran ayah bookmark |

### Multiplayer Guess Who Game (`web.php`)

| Method & Canonical Path | Route Name | Rate Limit | Description |
|---|---|---|---|
| `POST /api/v1/guesswho/rooms` | `api.v1.guesswho.rooms.store` | `10/min` | Create a multiplayer room |
| `POST /api/v1/guesswho/rooms/{roomCode}/join` | `api.v1.guesswho.rooms.join` | `30/min` | Join an existing room |
| `POST /api/v1/guesswho/rooms/{roomCode}/actions` | `api.v1.guesswho.rooms.actions.store` | `120/min` | Submit a game turn action (relayed via Reverb) |
| `GET /api/v1/guesswho/rooms/{roomCode}/state` | `api.v1.guesswho.rooms.state` | `60/min` | Poll/resync room state |
| `POST /api/v1/guesswho/broadcasting/auth` | `api.v1.guesswho.broadcasting.auth` | `30/min` | Authenticate Reverb presence channel |

---

## 10. Admin & Moderation APIs (`/api/v1/admin/*`)

Every admin endpoint is protected by `auth:web,sanctum` and a per-route capability middleware (`<module>_admin:<capability>`) enforced by `ModuleCapabilityGuard` and verified at test time by `ModuleCapabilityRoutesTest`. Only `superadmin` bypasses individual capability checks.

### 10.1 Polls Admin (`polls_admin`)
The dashboard's poll editor writes under `/api/v1/admin/polls`, in the `api`
middleware group with the other admin APIs (Sanctum session or first-party
token, audited). The unversioned `/api/polls*` and `/api/submit` paths are gone;
the public reads and ballots live only under `/api/v1/polls`.

| Method & Path | Required Capability |
|---|---|
| `POST /api/v1/admin/polls` | `polls.create` |
| `PUT /api/v1/admin/polls/{id}` | `polls.edit` |
| `DELETE /api/v1/admin/polls/{id}` | `polls.delete` |
| `GET /api/v1/admin/polls/candidate-groups` | `any` (`polls.*`) |
| `GET /api/v1/admin/polls/candidate-groups/{id}` | `any` (`polls.*`) |
| `POST /api/v1/admin/polls/candidate-groups` | `polls.create` |
| `PUT /api/v1/admin/polls/candidate-groups/{id}` | `polls.edit` |
| `DELETE /api/v1/admin/polls/candidate-groups/{id}` | `polls.delete` |
| `POST /api/v1/admin/polls/candidate-groups/reorder` | `polls.edit` |
| `POST /api/v1/admin/polls/candidate-groups/{id}/default` | `polls.edit` |
| `POST /api/v1/admin/polls/candidates` | `polls.create` |
| `PUT /api/v1/admin/polls/candidates/{id}` | `polls.edit` |
| `DELETE /api/v1/admin/polls/candidates/{id}` | `polls.delete` |
| `PATCH /api/v1/admin/polls/candidates/{id}/archive` | `polls.edit` |
| `PATCH /api/v1/admin/polls/candidates/{id}/restore` | `polls.edit` |

`PUT .../candidate-groups/{id}` also accepts `is_active` (boolean). Setting it
to `false` disables the category without deleting it: the row, its candidates,
images and scores stay, but the category leaves `/tierlist` and `/polls/{slug}`,
its ranks and history drop out of the leaderboard and its X snapshots, and
ballots naming its candidates are rejected. Disabling the default
category clears `is_default`, and a disabled category cannot be set as the
default. `GET /api/v1/polls/{idOrSlug}` returns the full roster (disabled
categories included) only to callers holding `polls.edit` — that is how the
dashboard editor finds a disabled category again; everyone else gets the
published subset.

### 10.2 Places (Mishwar) Admin (`places_admin`)
| Method & Canonical Path | Required Capability |
|---|---|
| `GET /api/v1/admin/places` | `places.review` |
| `POST /api/v1/admin/places/{id}/approve` | `places.approve` |
| `POST /api/v1/admin/places/{id}/reject` | `places.approve` |
| `PATCH /api/v1/admin/places/{id}` | `places.edit` |
| `DELETE /api/v1/admin/places/{id}` | `places.delete` |
| `POST /api/v1/admin/places/{id}/photos` | `places.edit` |
| `POST /api/v1/admin/place-photos/{id}/rotate` | `places.moderate_photos` |
| `POST /api/v1/admin/place-photos/{id}/replace` | `places.moderate_photos` |
| `DELETE /api/v1/admin/place-photos/{id}` | `places.moderate_photos` |
| `GET /api/v1/admin/place-reports` | `places.review` |
| `POST /api/v1/admin/place-reports/{id}/resolve` | `places.approve` |

### 10.3 Transit Admin (`transit_admin`, Governorate-Scoped)
The dashboard and the studio call these paths; the `/api/v1/admin/transit/*`
twin that no client requested is gone: one route tree per module.

| Method & Path | Required Capability |
|---|---|
| `GET /api/v1/admin/route-drafts` | `transit.review_drafts` |
| `POST /api/v1/admin/route-drafts/{id}/approve` | `transit.approve` |
| `POST /api/v1/admin/route-drafts/{id}/reject` | `transit.reject` |
| `GET /api/v1/admin/routes` | `transit.review_drafts` |
| `GET /api/v1/admin/routes/logs` | `transit.review_drafts` |
| `GET /api/v1/admin/routes/{id}/geojson` | `transit.review_drafts` |
| `GET /api/v1/admin/routes/{id}/stops` | `transit.review_drafts` |
| `PATCH /api/v1/admin/routes/{id}/status` | `transit.edit_routes` |
| `PUT /api/v1/admin/routes/{id}` | `transit.edit_routes` |
| `DELETE /api/v1/admin/routes/{id}` | `transit.delete_routes` |
| `POST /api/v1/admin/routes/{id}/move` | `transit.edit_routes` |
| `POST /api/v1/admin/routes/combine` | `transit.edit_routes` |
| `POST /api/v1/admin/routes/split` | `transit.edit_routes` |
| `POST /api/v1/admin/routes/import-preview` | `transit.review_drafts` (`30/min`) |
| `POST /api/v1/admin/routes/import-publish` | `transit.edit_routes` (`30/min`) |

### 10.4 Directory & Module Admin Panels
These three panels are driven by their Inertia pages, so every write answers the
same way: validate, write, `redirect()->back()` with an Arabic `success` flash.
They are not JSON endpoints — an over-long field comes back as the standard
`422` envelope in §1.2, and the page reloads from the redirect.

- **SyOfficial (`syofficial_admin`, `/api/v1/admin/syofficial/*`)**:
  - `POST /categories` (`syofficial.create`), `PUT /categories/{id}` (`syofficial.edit`), `DELETE /categories/{id}` (`syofficial.delete`), `POST /categories/reorder` (`syofficial.reorder`).
  - `POST /entities` (`syofficial.create`), `PUT /entities/{id}` (`syofficial.edit`), `DELETE /entities/{id}` (`syofficial.delete`), `POST /entities/reorder` (`syofficial.reorder`).
- **GovApps (`govapps_admin`, `/api/v1/admin/govapps/*`)**:
  - `POST /` (`govapps.create`), `PUT /{id}` (`govapps.edit`), `DELETE /{id}` (`govapps.delete`), `POST /reorder` (`govapps.reorder`).
- **Phonebook (`phonebook_admin`, `/api/v1/admin/phonebook/*`)**:
  - `POST /categories` (`phonebook.create`), `PUT /categories/{id}` (`phonebook.edit`), `DELETE /categories/{id}` (`phonebook.delete`), `POST /categories/reorder` (`phonebook.reorder`).
  - `POST /entries` (`phonebook.create`), `PUT /entries/{id}` (`phonebook.edit`), `PATCH /entries/{id}/toggle` (`phonebook.toggle`), `DELETE /entries/{id}` (`phonebook.delete`), `POST /entries/reorder` (`phonebook.reorder`).
- **Compass (`compass_admin`, `/api/v1/admin/compass/*`)**:
  - Figures (`compass.figures`): `GET /figures`, `POST /figures`, `POST /figures/upload-image`, `PUT /figures/{id}`, `DELETE /figures/{id}`, `PATCH /figures/{id}/toggle`.
  - Personas (`compass.personas`): `GET /personas`, `POST /personas`, `PUT /personas/{id}`, `DELETE /personas/{id}`, `PATCH /personas/{id}/toggle`.
- **Promises (`promises_admin`, `/api/v1/admin/promises/*`)**:
  - Promise CRUD and the review queue: `POST /promises` (`promises.create`), `PUT /promises/{id}` (`promises.edit`; moving the deadline of a promise that was ever published also needs `promises.rule`, normally through reschedule), `DELETE /promises/{id}` (`promises.delete`), `POST /promises/{id}/publish|unpublish|reject` (`promises.review`), `POST /promises/{id}/status` + `DELETE /promises/{id}/status/{updateId}` (`promises.rule`), `POST /promises/{promise}/reschedule` (`promises.rule`), `POST /promises/{id}/updates` + `DELETE /promises/{id}/updates/{updateId}` (`promises.edit`), `POST /promises/{id}/upload-image` (`promises.edit`).
  - Sub-resources (`promises.speakers` unless noted): `/promises/sectors[/{id}]` incl. `reorder` and `toggle`, `/promises/speakers[/{id}]` incl. `upload-image` and `search`; the review verdicts `POST /promises/speakers/{id}/approve|reject` and `POST /promises/reports/{id}/accept|dismiss` take `promises.review`.
- **Users & Permissions Admin (`routes/admin-users.php` & `routes/web.php`)**:
  - Ban / unban (`users_admin:users.ban`): `PATCH /api/v1/admin/users/{id}/ban` with `{ "banned": true|false }`. `banned` is required (a request without it is a `422`), so the call is idempotent.
  - User CRUD (`superadmin`, `FirstPartyAdminTransport`, `throttle:120,1`, via `UsersAdminController`): `POST /api/v1/admin/users`, `PUT /api/v1/admin/users/{id}`, `DELETE /api/v1/admin/users/{id}`, `POST /api/v1/admin/users/{id}/restore`.
- **Civic Datasets Admin CRUD (`routes/admin.php`, `superadmin`, `FirstPartyAdminTransport`)**: runs in the `api` middleware group; browser sessions keep CSRF through Sanctum's stateful check, and every Bearer token is refused with `403` (mobile tokens until an app admin feature exists; agent tokens use `/mcp`).
  - Border Crossings (`CrossingAdminController`): `GET /api/v1/admin/crossings`, `POST /api/v1/admin/crossings`, `PUT /api/v1/admin/crossings/{id}`, `DELETE /api/v1/admin/crossings/{id}`.
  - Syrian Sites (`SyrianSiteAdminController`): `GET /api/v1/admin/sites`, `POST /api/v1/admin/sites`, `PUT /api/v1/admin/sites/{id}`, `DELETE /api/v1/admin/sites/{id}`.
  - House Members (`HouseAdminController`): `GET /api/v1/admin/house/members`, `POST /api/v1/admin/house/members`, `PUT /api/v1/admin/house/members/{id}`, `DELETE /api/v1/admin/house/members/{id}`.
- **Cross-Section Incoming Suggestions Overview (`routes/web.php`)**:
  - `GET /api/v1/admin/suggestions/overview` (`IncomingSuggestionsAdminController::index`, route name `api.v1.admin.suggestions.overview`) — capability-scoped overview returning only the incoming queues (places, transit drafts, promises, directory suggestions, etc.) that the authenticated moderator's `effective_permissions` permit (or all queues for `superadmin`).
- **Site-wide settings (`site_admin`, one capability per route)**:
  - Asset Storage (Cloudflare R2): `GET /api/v1/admin/assets/list`, `POST /api/v1/admin/assets/upload`, `DELETE /api/v1/admin/assets/delete` (`assets.manage`; the paths the asset page and the poll editor's image upload call).
  - Site Navigation & Icon Catalog (`site.navigation`): `GET /admin/navigation`, `GET|PUT /api/v1/admin/navigation`.
  - Site Popup (`site.popup`): `GET /admin/site-popup`, `GET|PUT /api/v1/admin/site-popup`.
- **Superadmin-only (`superadmin`)**:
  - Agent API Tokens, revoke all for a user: `DELETE /api/v1/admin/users/{userId}/api-tokens`. Minting (`POST /api/v1/admin/api-tokens`) and single revocation (`DELETE /api/v1/admin/api-tokens/{id}`) sit behind `agent_tokens` and are open to any capability holder for their own tokens; see [agent-mcp.md §7](../modules/agent-mcp.md).
- **Guess Who content (`guesswho_admin:guesswho.manage`)**:
  - Roster: `POST|PUT|DELETE /api/v1/admin/guesswho/categories[/{id}]`, `POST|PUT|DELETE /api/v1/admin/guesswho/characters[/{id}]`.

---

## 11. One Path per Endpoint

Every endpoint answers on one named `/api/v1` path, with one verb. There are no
aliases and no deprecated paths: the older ones (`/api/weather`, `/api/metrics`,
`/api/v1/cities`, `/api/v1/studio/*`, `/api/v1/auth/user`, `/api/population/*`,
the web-group Guess Who JSON paths and `/user`, the `POST` copies of admin
`PUT`/`PATCH` writes, and the rest) answer `404` or `405`. `ApiLayeringTest`
fails on any route under `/api` that is unnamed or outside `/api/v1`, with no
exceptions.

A form that uploads a file sends its `PUT` as `POST` with `_method=PUT`
(Laravel's method override), which routes to the `PUT` endpoint.

---

## 12. Promises Tracker API (`/api/v1/promises/*`)

The public surface of the promises tracker (عداد الوعود). Pages and the admin
capability map are described in [modules/promises.md](../modules/promises.md); the
admin write endpoints are listed in §10.4 style under `/api/v1/admin/promises*`.

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/promises` | `api.v1.promises.index` | Public | `public-api` (`60/min`) | Paginated published public promises (`routes/api-public-civic.php`) |
| `GET /api/v1/promises/options` | `api.v1.promises.options` | Public | `public-api` (`60/min`) | Filter options: sectors, statuses, governorates (`routes/api-public-civic.php`) |
| `GET /api/v1/promises/{number}` | `api.v1.promises.show` | Public | `public-api` (`60/min`) | Single published promise detail, sources, and update log (`routes/api-public-civic.php`) |
| `GET /api/v1/promises/speakers` | `api.v1.promises.speakers` | Public | `public-api` (`60/min`) | Speaker search for the suggestion form (`?q=`, approved people only) |
| `POST /api/v1/promises` | `api.v1.promises.store` | Session or Bearer | `10/60min` | Suggest a promise (`speaker_ref` or `speaker_name`, `title`, `quote`, `statement_date`, `source_urls[]`; lands as `review_status = pending`, `origin = public`) |
| `POST /api/v1/promises/{number}/reports` | `api.v1.promises.reports.store` | Session or Bearer | `20/60min` | Report progress or an error on a published promise (`kind`, `body`, `source_url` required for `progress`) |
| `POST /api/v1/promises/{number}/vote` | `api.v1.promises.vote` | Public | `promise-voting` | "Will it be kept?" vote (`believes`, optional `device_id`; returns the updated tally) |

Unpublished or unknown numbers answer `404`.

---

## 13. Arbaa Online API (`/api/v1/arbaa/*`)

Online «الأربعة تربح» (four in a row). The game rules, clocks and ratings are
described in [modules/games.md](../modules/games.md#arbaa-online). Reads are
public. Writes need a signed-in account: a web session with CSRF, or a mobile
Bearer token. Every response uses the envelope (§1.2); refusals use the error
shape (§1.3) with an Arabic `message`.

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/arbaa/me` | `api.v1.arbaa.me.show` | Session or Bearer | `60/min` | `{player, games}`: the account's `ArbaaPlayer` (`null` before it picks a handle) and its waiting and active games, newest first (at most 20) |
| `PUT /api/v1/arbaa/me` | `api.v1.arbaa.me.update` | Session or Bearer | `10/min` | Pick or change the handle (`handle`: 3-20 characters, `^[\p{Arabic}A-Za-z0-9_]+$`). Answers `{player}`; `409` when another account has it (any case) |
| `GET /api/v1/arbaa/games` | `api.v1.arbaa.games.index` | Public | `60/min` | Open waiting games, newest first (at most 30) |
| `POST /api/v1/arbaa/games` | `api.v1.arbaa.games.store` | Session or Bearer | `10/min` | Open a game (`pace`: `live` or `daily`). `201` with the `ArbaaGame`; `409` without a handle or beyond 3 waiting / 20 active games |
| `GET /api/v1/arbaa/games/{code}` | `api.v1.arbaa.games.show` | Public | `120/min` | One game, its clock settled first |
| `POST /api/v1/arbaa/games/{code}/join` | `api.v1.arbaa.games.join` | Session or Bearer | `30/min` | Take the second seat; the game starts. `409` for your own game or a game that no longer waits |
| `POST /api/v1/arbaa/games/{code}/moves` | `api.v1.arbaa.games.moves.store` | Session or Bearer | `120/min` | Drop a disc (`column` 0-6, `ply` 0-41 = the number of moves the client saw). `403` for a non-player; `409` for a stale `ply`, not your turn, a full column or a game that is not active |
| `POST /api/v1/arbaa/games/{code}/resign` | `api.v1.arbaa.games.resign` | Session or Bearer | `30/min` | Resign an active game; the opponent wins |
| `POST /api/v1/arbaa/games/{code}/cancel` | `api.v1.arbaa.games.cancel` | Session or Bearer | `30/min` | Withdraw a waiting game (its creator only) |
| `GET /api/v1/arbaa/leaderboard?page=N` | `api.v1.arbaa.leaderboard` | Public | `60/min` | Rated players, best first, with `meta: { pagination: { current_page, last_page, per_page: 50, total } }` |
| `GET /api/v1/arbaa/players/{handle}` | `api.v1.arbaa.players.show` | Public | `60/min` | `{player, recent}`: a profile (handle in any case) and its last 20 finished games |

Each endpoint has its own rate-limit counter. A guest gets `401` on the
signed-in endpoints, an unknown code or handle `404`, and a failed validation
`422`.

**`ArbaaGame`**

```json
{
  "code": "k3x9q2ma",
  "status": "active",
  "pace": "live",
  "turn_seconds": 120,
  "moves": "4453",
  "turn": 1,
  "players": { "one": { "handle": "صقر", "rating": 1216 }, "two": { "handle": "falcon", "rating": 1184 } },
  "winner": null,
  "end_reason": null,
  "winning_line": [],
  "rated": false,
  "rating_change": null,
  "turn_deadline_at": "2026-12-13T10:02:00+00:00",
  "created_at": "2026-12-13T09:58:00+00:00",
  "updated_at": "2026-12-13T10:00:00+00:00",
  "version": 6
}
```

- `status`: `waiting`, `active`, `finished` or `cancelled`. `end_reason`:
  `line`, `draw`, `resign`, `timeout`, `aborted` (finished before both sides
  moved), `expired` (nobody joined in 24 hours), `cancelled`, or `null`.
- `moves` is the board: the columns played, as the digits 1-7 (column + 1),
  the same string as the offline `?m=` link. A cell index is `row * 7 + col`
  with row 0 at the top. `turn` is the side to move and is meaningful only
  while the game is active.
- `players.one` is the creator, who moves first. `rating` is the player's
  current rating.
- `winning_line` lists the winning cells (four or more; two lines at once list
  both), `[]` when there is none.
- `rated` is `true` only after a rated finish, and `rating_change` is set then.
  Player two's change is the negative of player one's.
- `turn_deadline_at` is when the side to move loses on time (active) or when
  the game expires (waiting); `null` once the game is over.
- `version` increases with every change. Clients drop an update whose version
  is lower than the one they show.

**`ArbaaPlayer`**: `{handle, rating, wins, losses, draws, games, rank}`. `rank`
is `null` until the player has a rated game; equal ratings share a rank.

**Realtime.** Each change is broadcast on the public channel
`arbaa.game.{code}` as the event `arbaa.state`, with the payload `{game}` (an
`ArbaaGame`). Clients also poll `GET /api/v1/arbaa/games/{code}`, so a missed
broadcast only delays an update.

## 14. Chess Online API (`/api/v1/chess/*`)

Online «شطرنج». It is built like §13: the game rules, clocks and ratings are
described in [modules/games.md](../modules/games.md#chess-online). Game state
and rankings are public. Account data, reactions and all writes require a
signed-in account (session with CSRF, or Bearer). The
handle is the account's one games handle, shared with «الأربعة تربح»: picking
it on either API changes it for both.

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/chess/me` | `api.v1.chess.me.show` | Session or Bearer | `60/min` | `{player, games}`: the account's `ChessPlayer` (`null` before it picks a handle; the starting record before its first chess game) and its waiting and active games, newest first (at most 20) |
| `PUT /api/v1/chess/me` | `api.v1.chess.me.update` | Session or Bearer | `10/min` | Pick or change the games handle (the rules of §13). Answers `{player}`; `409` when another account has it |
| `GET /api/v1/chess/games` | `api.v1.chess.games.index` | Public | `60/min` | Open waiting games, newest first (at most 30) |
| `POST /api/v1/chess/games` | `api.v1.chess.games.store` | Session or Bearer | `10/min` | Match the oldest open game for `pace` (`blitz` 5+3 or `rapid` 10+5), or open a seat for 60 seconds. Returns `201` with the active or waiting `ChessGame`. Optional `colour` (`white`, `black`, default `random`) applies when opening a seat. Repeating a search resumes the wait. New `daily` games return `422`. |
| `GET /api/v1/chess/games/{code}` | `api.v1.chess.games.show` | Public | `120/min` | One game, its clock settled first |
| `POST /api/v1/chess/games/{code}/join` | `api.v1.chess.games.join` | Session or Bearer | `30/min` | Take the empty seat; the game starts and white's first-move clock runs |
| `GET /api/v1/chess/games/{code}/reactions` | `api.v1.chess.games.reactions.index` | Players only | `120/min` | Current reactions, at most one per side. Each has `id`, `side`, `reaction` and `expires_at`. |
| `POST /api/v1/chess/games/{code}/reactions` | `api.v1.chess.games.reactions.store` | Players only | `12/min` | Send one `reaction` from `good_luck`, `nice`, `wow`, `thinking`, `gg`, `thanks`. Extra fields return `422`. A four-second cooldown applies. Available during play and for 30 seconds after the finish. |
| `POST /api/v1/chess/games/{code}/moves` | `api.v1.chess.games.moves.store` | Session or Bearer | `180/min` | Play a move (`move` in UCI: `e2e4`, `e1g1` to castle, `e7e8q` to promote; `ply` = the number of moves the client saw). `422` for an illegal move; `409` for a stale `ply`, not your turn or a game that is not active; `403` for a non-player |
| `POST /api/v1/chess/games/{code}/resign` | `api.v1.chess.games.resign` | Session or Bearer | `30/min` | Resign an active game; the opponent wins (before both sides moved: `aborted`) |
| `POST /api/v1/chess/games/{code}/draw` | `api.v1.chess.games.draw` | Session or Bearer | `30/min` | `action`: `offer`, `accept` or `decline`. Offering while the opponent's offer stands accepts it; `409` to accept or decline when there is no offer |
| `POST /api/v1/chess/games/{code}/cancel` | `api.v1.chess.games.cancel` | Session or Bearer | `30/min` | Withdraw a waiting game (its creator only) |
| `GET /api/v1/chess/leaderboard?page=N` | `api.v1.chess.leaderboard` | Public | `60/min` | Rated players, best first, with `meta: { pagination: { current_page, last_page, per_page: 50, total } }` |
| `GET /api/v1/chess/players/{handle}` | `api.v1.chess.players.show` | Public | `60/min` | `{player, recent}`: a profile and its last 20 finished games; `404` for a handle that never played chess |

**`ChessGame`**

```json
{
  "code": "k3x9q2ma",
  "status": "active",
  "pace": "blitz",
  "initial_seconds": 300,
  "increment_seconds": 3,
  "moves": ["e2e4", "e7e5", "g1f3"],
  "fen": "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2",
  "turn": "b",
  "players": { "white": { "handle": "فارس", "rating": 1216 }, "black": { "handle": "knight", "rating": 1184 } },
  "creator": "w",
  "winner": null,
  "end_reason": null,
  "draw_offer": null,
  "clock": { "white_ms": 296500, "black_ms": 300000, "running": "b" },
  "turn_deadline_at": "2026-12-14T10:05:12.250Z",
  "rated": false,
  "rating_change": null,
  "created_at": "2026-12-14T09:58:00+00:00",
  "updated_at": "2026-12-14T10:00:12+00:00",
  "server_now": "2026-12-14T10:00:12.250Z",
  "version": 6
}
```

- `end_reason`: `checkmate`, `stalemate`, `insufficient`, `threefold`, `fifty`,
  `move_limit` (1200 plies), `agreement`, `resign`, `timeout`,
  `timeout_insufficient` (a flag fall against a side that could never mate:
  a draw), `aborted`, `expired`, `cancelled`, or `null`. `winner` is `w`, `b`
  or `null` (a draw or no result).
- `moves` is the whole game in UCI from the initial position; `fen` is the
  position it reaches. `turn` is the side to move.
- `clock`: each side's bank in milliseconds when the current turn began;
  only `running` counts down. `turn_deadline_at` is when the side to move
  runs out (its bank, or a live game's first-move window, or the invite's
  expiry while waiting). `server_now` lets a client correct its own clock.
- `version` increases with every change; clients drop older versions.

**`ChessPlayer`**: `{handle, rating, wins, losses, draws, games, rank}`, as in §13.

**Realtime.** Each change is broadcast on the public channel
`chess.game.{code}` as the event `chess.state`, with the payload `{game}`.
Clients also poll `GET /api/v1/chess/games/{code}`.

## 15. Card Tables Online API (`/api/v1/cards/{game}/*`)

Online «طرنيب», «تركس», «لودو» and «برسيس», `{game}` being `tarneeb`, `trix`,
`ludo` or `barsis`. The table rules, clocks, computer seats and ratings are
described in [modules/games.md](../modules/games.md#tarneeb-and-trix-online)
and, for the race games, [Ludo and Barsis](../modules/games.md#ludo-and-barsis). Reads are
public; writes need a signed-in account (session with CSRF, or Bearer). The
handle is the account's one games handle (§13).

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/cards/{game}/me` | `api.v1.cards.me.show` | Session or Bearer | `60/min` | `{player, tables}`: the account's `CardPlayer` in this game (`null` before it picks a handle) and its waiting and active tables |
| `PUT /api/v1/cards/{game}/me` | `api.v1.cards.me.update` | Session or Bearer | `10/min` | Pick or change the games handle (§13) |
| `GET /api/v1/cards/{game}/tables` | `api.v1.cards.tables.index` | Public | `60/min` | Tables waiting for players, newest first (at most 30), as summaries without cards |
| `POST /api/v1/cards/{game}/tables` | `api.v1.cards.tables.store` | Session or Bearer | `10/min` | Open a table (`seat`: 0-3, default 0; Trix: `teams`; Ludo: `players` 2-4; Barsis: `players` 2 or 4). `201`; `409` without a handle, beyond 2 waiting tables, beyond 5 open tables across all games, or a seat past the last |
| `GET /api/v1/cards/{game}/tables/{code}` | `api.v1.cards.tables.show` | Public (session or Bearer resolved) | `240/min` | One table, settled first. A seated caller gets its own `hand` and `legal`; everyone else gets `null` for both |
| `POST /api/v1/cards/{game}/tables/{code}/join` | `api.v1.cards.tables.join` | Session or Bearer | `30/min` | Sit in `seat` (or the first empty one); a seated player moves. The fourth person seated starts the table |
| `POST /api/v1/cards/{game}/tables/{code}/leave` | `api.v1.cards.tables.leave` | Session or Bearer | `30/min` | Give up a seat before the start (not the creator) |
| `POST /api/v1/cards/{game}/tables/{code}/start` | `api.v1.cards.tables.start` | Session or Bearer | `30/min` | Deal (the creator only); empty seats become the computer |
| `POST /api/v1/cards/{game}/tables/{code}/actions` | `api.v1.cards.tables.actions.store` | Session or Bearer | `120/min` | `step` (the steps the client saw) and `type`: `bid` (`value` 7-13), `pass`, `trump` (`suit` S/H/D/C), `play` (`card`, e.g. `H13`), `contract` (`queens`, `diamonds`, `tricks`, `kingOfHearts`, `trix`), `double` (`cards`: a list out of `legal.doubles`, empty to double nothing); for Ludo and Barsis `roll` (the server draws the die or the shells) and `move` (`piece`: seat * 4 + piece; Barsis `index`: which thrown value). `422` for a move the rules refuse; `409` for a stale step, not your turn or a table that is not active |
| `POST /api/v1/cards/{game}/tables/{code}/reclaim` | `api.v1.cards.tables.reclaim` | Session or Bearer | `30/min` | Take the seat back from the computer after running out of time |
| `POST /api/v1/cards/{game}/tables/{code}/cancel` | `api.v1.cards.tables.cancel` | Session or Bearer | `30/min` | Withdraw a table that has not started (its creator only) |
| `GET /api/v1/cards/{game}/leaderboard?page=N` | `api.v1.cards.leaderboard` | Public | `60/min` | Rated players of this game, best first, with `meta: { pagination: { current_page, last_page, per_page: 50, total } }` |
| `GET /api/v1/cards/{game}/players/{handle}` | `api.v1.cards.players.show` | Public | `60/min` | `{player, recent}`: a profile in this game and its last 20 finished tables |

**`CardTable`** (one table, for one viewer; a summary in lists drops the fields after `version`)

```json
{
  "code": "k3x9q2ma",
  "game": "tarneeb",
  "status": "active",
  "teams": true,
  "creator_seat": 0,
  "seats": [
    { "seat": 0, "player": { "handle": "فارس", "rating": 1216 }, "bot": false, "away": false },
    { "seat": 1, "player": { "handle": "rana", "rating": 1184 }, "bot": false, "away": false },
    { "seat": 2, "player": null, "bot": true, "away": false },
    { "seat": 3, "player": null, "bot": true, "away": false }
  ],
  "rated": true,
  "result": null,
  "rating_changes": null,
  "end_reason": null,
  "expires_at": null,
  "created_at": "2026-12-15T09:58:00+00:00",
  "updated_at": "2026-12-15T10:00:12+00:00",
  "version": 31,
  "step": 27,
  "my_seat": 0,
  "hand": ["S1", "S12", "H4"],
  "legal": { "cards": ["S1", "S12"], "doubles": [], "bids": [], "contracts": [], "pass": false, "trump": false, "roll": false, "moves": [] },
  "state": { "match": {}, "round": {}, "last_round": null },
  "turn": 0,
  "deadline_at": "2026-12-15T10:00:42.250Z",
  "next_at": "2026-12-15T10:00:42.250Z",
  "server_now": "2026-12-15T10:00:12.250Z"
}
```

- `hand` and `legal` belong to the caller's own seat; nobody else's cards are
  ever sent. `state` is the game's public view (cards on the table, the
  auction, scores, hand sizes): `TarneebGame::view()` or `TrixGame::view()`.
- `result`: `{totals, winner}` per scoring unit (teams `[0,2]` and `[1,3]`, or
  each seat in solo Trix); `rating_changes` is per seat, `null` for the
  computer. `end_reason`: `complete`, `abandoned` (everyone away for five
  minutes; unrated), `expired`, `cancelled`.
- `deadline_at` is when the player on turn runs out of time; `next_at` is
  when the table acts by itself (a computer's move, a timeout, the next deal).
- While a Trix deal is in its `doubling` phase, `turn` is `null` and `deadline_at`
  is when the phase ends, the same for everyone; only the `legal.doubles` of a
  seat that may double tells it so. Its answer changes neither `version` nor
  `step`. `state.deal.doubled` (`{seat, card, held}`) stays empty until the phase
  ends; `held` tells whether the card is still in that hand.

**`CardPlayer`**: `{handle, rating, wins, losses, draws, games, rank}`, as in §13.

**Realtime.** Each change is broadcast on the public channel
`cards.table.{code}` as the event `cards.state`, with only `{code, version}`.
A client whose version is older fetches the table, which answers its own hand.

---

## 16. Recipes, Lists & Meal Plans API (`/api/v1/recipes/*`, `/api/v1/recipe-lists/*`, `/api/v1/meal-plans/*`)

Community Syrian recipes catalogue («وصفاتنا»), personal recipe collections, meal plans, and moderation endpoints. Every response uses the standard envelope (§1.2) and paginated lists use `meta.pagination`.

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/recipes` | `api.v1.recipes.index` | Public | `public-api` (`60/min`) | Paginated approved recipes (`q`, `city`, `tag`, `difficulty`, `ingredient`, `sort`, `page`) |
| `GET /api/v1/recipes/today` | `api.v1.recipes.today` | Public | `60/min` | Deterministic daily Syrian recipe |
| `GET /api/v1/recipes/cities` | `api.v1.recipes.cities` | Public | `public-api` (`60/min`) | Syrian cities/regions with recipe counts |
| `GET /api/v1/recipes/tags` | `api.v1.recipes.tags` | Public | `public-api` (`60/min`) | Active recipe tags grouped by category |
| `GET /api/v1/recipes/ingredients` | `api.v1.recipes.ingredients` | Public | `public-api` (`60/min`) | Canonical ingredient autocomplete catalogue |
| `POST /api/v1/recipes/random` | `api.v1.recipes.random` | Public | `60/min` | Random recipe picker matching optional filters |
| `GET /api/v1/recipes/{slug}` | `api.v1.recipes.show` | Public | `public-api` (`60/min`) | Full recipe detail, ingredients, steps, tags, and author |
| `GET /api/v1/recipes/{slug}/variations` | `api.v1.recipes.variations` | Public | `public-api` (`60/min`) | Regional variations linked to a recipe |
| `GET /api/v1/recipes/authors/{userId}` | `api.v1.recipes.author` | Public | `public-api` (`60/min`) | Public author profile and approved recipes |
| `POST /api/v1/recipes` | `api.v1.recipes.store` | Session or Bearer | `30/min` | Submit a new recipe (multipart when uploading an image) |
| `PUT /api/v1/recipes/{recipe}` | `api.v1.recipes.update` | Session or Bearer | `30/min` | Update own recipe (re-enters moderation when required) |
| `DELETE /api/v1/recipes/{recipe}` | `api.v1.recipes.destroy` | Session or Bearer | `30/min` | Delete own recipe |
| `GET /api/v1/recipe-lists` | `api.v1.recipe-lists.index` | Public / Auth | `60/min` | Browse public recipe lists or user's own lists |
| `GET /api/v1/meal-plans` | `api.v1.meal-plans.index` | Session or Bearer | `60/min` | User's weekly/Ramadan meal plans and presets |
| `POST /api/v1/recipe-reports` | `api.v1.recipe-reports.store` | Session or Bearer | `20/min` | Report an issue on a recipe or list |

Admin moderation endpoints live under `/api/v1/admin/recipes/*` (capability-gated via `recipes_admin`, documented in [`openapi.json`](openapi.json)).

---

## 17. Jobs Directory API (`/api/v1/jobs`, `/api/v1/admin/jobs/*`)

Public directory of open jobs across Syrian government portals, international agencies, and remote/abroad postings, synced daily alongside editor-curated manual listings.

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/jobs` | `api.v1.jobs.index` | Public | `public-api` (`60/min`) | Open jobs ordered by nearest deadline first; filters: `governorate` (governorate id, `remote`, or `abroad`), `field`, `org_type`, `employment_type`, `q`. `meta.total` gives the match count and `meta.checked_at` is the last daily sync timestamp |
| `POST /api/v1/admin/jobs` | `api.v1.admin.jobs.store` | `jobs_admin:jobs.create` | `60/min` | Add a manual job listing |
| `PUT /api/v1/admin/jobs/{slug}` | `api.v1.admin.jobs.update` | `jobs_admin:jobs.edit` | `60/min` | Update an existing job listing |
| `PATCH /api/v1/admin/jobs/{slug}/toggle` | `api.v1.admin.jobs.toggle` | `jobs_admin:jobs.edit` | `60/min` | Toggle `is_active` visibility for a job listing |

The martyrs memorial's admin endpoint, `PUT /api/v1/admin/martyrs/{slug}` (`api.v1.admin.martyrs.update`, `martyrs_admin:martyrs.edit`, `60/min`), corrects or hides a person a visitor added. See [martyrs.md](../modules/martyrs.md).

---

## 18. Aman Digital Safety API (`/api/v1/aman/*`)

Anonymous aggregate counters for the «أمان» digital-safety reels and phishing simulator (`/aman`, `/aman/reels`, `/aman/simulator`). All responses return the standard envelope `{ "data": { ... } }` with refreshed counters.

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/aman/stats` | `api.v1.aman.stats` | Public | `60/min` | Aggregate safe/trapped counts per item (`r01`–`r20`, `sim01`–`sim08`) and simulator score distribution |
| `POST /api/v1/aman/answer` | `api.v1.aman.answer` | Public | `60/min` | Record one reel or simulator answer (`{ "item_id": "r01", "outcome": "safe" \| "trapped" }`) |
| `POST /api/v1/aman/result` | `api.v1.aman.result` | Public | `60/min` | Record one completed simulator run (`{ "score": 0..8 }`) |

---

## 19. Government Websites Audit API (`/api/v1/gov-web/*`)

Public transparency directory and monthly health/compliance audit results for Syrian government websites (`.gov.sy` domains and official portals).

| Method & Canonical Path | Route Name | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `GET /api/v1/gov-web` | `api.v1.gov-web.index` | Public | `public-api` (`60/min`) | Audited government websites with latest health status, TLS validity, response time, and compliance score |
| `GET /api/v1/gov-web/rules` | `api.v1.gov-web.rules` | Public | `public-api` (`60/min`) | Full audit rubric and scoring rules catalogue |
| `GET /api/v1/gov-web/{slug}` | `api.v1.gov-web.show` | Public | `public-api` (`60/min`) | Single government website detail, rule-by-rule audit breakdown, and historical audit runs |

Admin CRUD and audit recording endpoints live under `/api/v1/admin/gov-web/*` (capability-gated via `gov_web_admin`).

---

## 20. Ghars Native Plants (`/ghars`)

The Syrian native plants guide, planting advisor, and reforestation campaigns are served as Inertia web pages (`/ghars`, `/ghars/advisor`, `/ghars/campaigns`, `/ghars/{slug}`) backed by `GharsController` and static/database catalogues; the vegetation cover observatory moved to `/atlas/vegetation` (with `/ghars/vegetation` 301-redirecting). There is currently no separate `/api/v1/ghars/*` JSON endpoint; platform metadata references Ghars in `/api/v1/navigation` and `/api/v1/bootstrap`.

---

## 21. Frozen Legacy `camelCase` Response Keys (Mobile Backward Compatibility)

New API endpoints and fields **MUST use `snake_case`** keys. However, several pre-existing v1 endpoints already shipped to native Android and iOS clients (see `mobile/android/api/operations.txt` and `mobile/ios/openapi-generator-config.yaml`) with `camelCase` response keys. Those keys are **frozen for `/api/v1` backward compatibility** and must not be renamed in place:

| Module / Endpoints | Frozen `camelCase` Keys |
|---|---|
| **Bootstrap & Navigation** (`/v1/bootstrap`, `/v1/navigation`) | `apiVersion`, `datasetVersions`, `mediaBaseUrl`, `prayerMethods`, `nameAr`, `isDark`, `navbarTopCount`, `useSeparateNavbarOrder`, `navbarOrder`, `iconUrl`, `iconUrlDark`, `iconKey`, `groupOrder`, `subCategories`, `imageDark`, `isFlag`, `isInternal`, `showOnHome`, `showInNavbar`, `isCustom` |
| **Transit** (`/v1/transit/cities`, `/v1/transit/cities/{id}/routes`, `/v1/transit/cities/{id}/map-data`, `/v1/transit/stops/nearby`, `/v1/transit/search`, `/v1/transit/studio/routes/{id}/from-route`) | `nameAr`, `nameEn`, `cityId`, `colorIndex`, `priceOld`, `priceNew`, `stopsCount`, `routeCount`, `mapGroup`, `mapGroupLabel`, `viewBox`, `routeIds` |
| **Polls Leaderboard & Ballots** (`/v1/polls/{slug}/leaderboard`, `/v1/polls/{idOrSlug}/ballots`) | `rankingKey`, `sortOrder`, `isDefault`, `deviceId`, `candidateId` |
| **Promises** (`/v1/promises`, `/v1/promises/{number}`, `/v1/promises/options`) | Any legacy `camelCase` fields documented in `openapi.json` (new promise fields use `snake_case`) |
| **Compass** (`/v1/compass/config`, `/v1/compass/stats`, `/v1/compass/results`, `/v1/compass/shares/{shareId}`) | `shareId` and axis/config metadata keys documented in `openapi.json` |
| **Wildlife & Governorates** (`/v1/wildlife*`, `/v1/governorates*`) | Dataset JSON keys preserved from `resources/data/wildlife.json` and governorate metadata |
| **Global Search** (`/v1/search/global`) | Per-module result projection keys documented in `openapi.json` |
| **Guess Who** (`/v1/guesswho/rooms/{roomCode}/state`) | `myCharacterId`, `myEliminated`, `opponentRemaining` |
| **Board** (`/v1/board`) | Widget layout keys preserved for synced client layouts |
| **Site Popup** (`/v1/bootstrap` `popup`, `/v1/admin/site-popup`) | Popup configuration keys documented in `openapi.json` |
| **User Settings** (`/v1/user`, `/v1/user/settings`) | `fontFamily`, `showWeather`, `showEvents`, `customLat`, `customLng`, `muslimLat`, `muslimLng`, `muslimMethod`, `prayerLog`, `quranLastPage`, `customLinks` |

Any future breaking key normalization belongs in `/api/v2`, never as an in-place rename on `/api/v1`.


