# Design & Conventions

Repo-wide styling, brand, and coding conventions. This document is the single normative reference for cross-cutting UI, theming, layering, and backend conventions across all modules.

## Styling system

- **Tailwind CSS v4** via `@tailwindcss/postcss`; entry `resources/css/app.css` uses `@import "tailwindcss"` with `@theme` tokens.
- **shadcn-style components**: Radix primitives + `class-variance-authority` + `cn()` (`clsx` + `tailwind-merge`, in `Lib/utils.ts`). Shared primitives live in `resources/js/Components/ui/` — reuse them before writing new ones.
- **Theming (15 entries / 14 concrete themes + `system`)**: HSL token set (`--background`, `--primary`, `--muted`, `--border`, …) mapped through `@theme`. The theme is two attributes set together at `document.documentElement` — `data-theme` (which theme) and `data-scheme` (`light`/`dark`) — not a class. The registry (ids, labels, storage keys, dark flags) lives in `resources/data/themes.json`, which Blade, CSS and TS all read through `Lib/theme.ts`:
  - `system` — resolves automatically to `nili` (light) or `nili-night` (dark).
  - **6 Al-Madar (المدار) themes**: `nili` / `nili-night` (system defaults), `qashani` / `qashani-night`, `limestone` / `basalt`.
  - **6 standard themes**: `light`, `dark`, `dark-blue`, `dark-purple`, `dark-green`, `high-contrast`.
  - **2 heritage themes**: `damascus-rose`, `jasmine`.
  - Users switch themes from `Components/AppearanceMenu` (the navbar control). See [architecture/brand-and-ui-system.md](../architecture/brand-and-ui-system.md).
- **Fonts**: Display headings use **Beiruti** (`750` / variable `700–800`, `.sz-display`, preloaded via `app.blade.php`) and UI body copy uses **IBM Plex Sans Arabic** (`400` and `700` weights covering `400–500` and `600–700`, from `@ibm/plex-sans-arabic`, `font-display: swap`), both self-hosted in `public/fonts/` and split with `unicode-range` subsetting (core Arabic/Latin vs. extended `-ext.woff2`) plus a metric-matched `IBM Plex Sans Arabic Fallback` local face. `--font-sans` falls back to `var(--site-font)`.
- **RTL is the default direction** — `<DirectionProvider dir="rtl">` wraps both client (`app.tsx`) and SSR entry (`ssr.tsx`). Never hardcode left/right without checking RTL semantics.
- Map labels use `@mapbox/mapbox-gl-rtl-text`; map font glyphs generated with fontnik (`scripts/build-map-glyphs.mjs`).

## Frontend conventions

- **Inertia for page loads**, react-query (`Providers/QueryProvider`, staleTime 5 min, offlineFirst) for API data, and the one API client in `Lib/api.ts`. Features build typed functions per resource on top of it (`Domain/<module>/api.ts`); pages never import axios, spell an `/api/...` URL or unwrap a response.
- **API failures are Arabic and visible**: pass the error to `apiErrorMessage()` and show it (`notify.error`, an inline `<Alert>`, a field error). A non-Arabic server message is a framework default and is replaced by the fallback. Silent catches are only for background work (device storage, unload saves) and say so in a comment.
- **Layout widths, headers & guardrails**: `PageShell` (`Components/layout/PageShell.tsx`) defines 3 canonical width presets: `narrow` (`48rem`, readers & step flows), `default` (`76rem`, directories, trackers, hubs — matching Navbar/Footer), and `full` (flush map apps). Use `PageHeader` (and `PageBreadcrumbs` for nested/detail routes, matching `/syid/flag` with `Node` dot separators and `aria-current="page"`) instead of ad-hoc hero banners or bespoke breadcrumb bars, and avoid nested cards / double containers inside `PageBody`. `resources/js/layoutStructure.test.ts` forbids nesting `<PageHeader>` inside `<PageBody>` (which doubles padding) and combining Tailwind `.container` with `max-w-[76rem]` in `Navbar.tsx`.
- **Media URLs & analytics**: Cloudflare R2 media URLs are dual-sourced: backend runtime uses `R2_URL` (`.env`), while frontend/SSR JS bundles read `Lib/media.ts` (`MEDIA_BASE`, defaulting to `resources/data/media.json` at build time and overridable with `VITE_MEDIA_BASE`, and `mediaUrl()`). When switching the R2 host, update both — see [runbooks/cloudflare-and-r2.md](../runbooks/cloudflare-and-r2.md). Consent-gated GA4 loading and the strongly-typed zero-PII Top-10 custom event catalogue (`AnalyticsEventMap`) live in `Lib/analyticsConsent.ts` (respecting `navigator.globalPrivacyControl`).
- **Zustand stores are colocated per page** (e.g. `Pages/Transit/_store/useTransitStore.ts`); the only app-wide store is `Lib/appShell.ts` (`useAppShell`: global search, the dialogs the navbar opens).
- Page-scoped folders under `Pages/<Module>/` with `_components`, `_lib`, `_widgets` subfolders for private code; code a second page or the shell needs goes to `Domain/<module>/`; shared cross-module UI goes to `Components/` (see [Layering](#layering-pages--domain--shared)).
- Grid layouts on the Board use inline styles instead of Tailwind responsive classes (CSS chunk cascade trap — see board spec).
- TypeScript strict mode; one path alias, `@/` → `resources/js/`.

## Layering: Pages → Domain → shared

Dependencies run one way: a page depends on a domain module, a domain module
depends on the shared layer. `resources/js/layering.test.ts` reads the import
graph and fails on a violation, so run `npm run test:js` after moving code.

| Layer | Holds | May import |
|---|---|---|
| `Pages/<Feature>/` | the page and its private `_components`/`_lib`/`_data` | `Domain/`, the shared layer, its own folder |
| `Domain/<module>/` | anything more than one page — or the shell — needs (`quran`, `settings`, `location`, `prayer`, `games`, `muslim`, `places`, `promises`, `compass`, `polls`) | the shared layer, other `Domain/` modules |
| `Components/`, `Lib/`, `Layouts/`, `Contexts/`, `Providers/` | the shell and generic primitives | itself; `Lib/` only uses `Components/ui`; a `Domain/` facts module (see below) |

- Never import `Pages/**` from `Domain/` or the shared layer, and never import
  another feature's `Pages/<Other>/`. When a page module gets a second consumer,
  move it into `Domain/<module>/` verbatim — do not import across folders. A
  widget only one page renders stays in that page's `_components/` however large
  it is (`Pages/Polls/_components/TimeseriesChart.tsx`).
- `Domain/` folders are per domain and cohesive; do not add a grab-bag folder.
- App-wide UI state lives in `Lib/appShell.ts`; page state stays in the page
  store. `Layouts/MainLayout.tsx` is the single owner of the Ctrl/Cmd+K
  shortcut: a page that renders an inline search field registers its focus
  function with `registerInlineSearch`, so the shell never looks up a DOM id.
- A shared component may read a `Domain/` *facts* module — pure data and lookups
  (a registry, a label table), no page code — rather than keep its own copy of
  the table, e.g. `Components/GlobalSearch` listing transit cities from
  `Domain/transit/cities.ts`. The test holds the exact edge list in
  `SHARED_TO_DOMAIN_ALLOWED`: the facts edges, plus today's few exceptions
  (the components and stores `MainLayout` mounts, the account-settings write
  behind the appearance menu, the reader-session lookup in the search box). The
  list is a ratchet — delete a line when its edge goes, and no new one can be
  added.

## Accessibility

Accessibility is a first-class requirement, not a polish pass. The full standard
lives in [accessibility.md](accessibility.md); the short version:

- One `<main id="main-content">` (from `ConditionalLayout`) and one `<h1>` per page.
- Every control has an accessible name; icon-only buttons carry `aria-label`.
- Outcomes go through `Lib/notify.ts`; destructive actions through
  `confirmDialog()` (`Lib/confirm.ts`). No native `alert`/`confirm`.
- Real tabs use `Lib/useTabList.ts`; filter chips use
  `Components/ui/filter-chip.tsx`; never `<Badge onClick>` or ad-hoc `aria-pressed`
  tab sets.
- Run the gate: `python3 scripts/a11y_axe_audit.py --base http://localhost:8000`.
  It must stay at **0 violations**.

## Language & i18n

- **The product surface is Arabic (RTL).** User-facing copy is Modern Standard
  Arabic; see the root `README.md` and the Arabic guide. Keep it free of
  translated-English syntax.
- **Code is English.** Identifiers, comments, commits, and docs are English.
- **Do not hardcode user-facing strings where a translation map exists.** The
  directories (SyOfficial, Phonebook, GovApps) and the Muslim section carry
  `TRANSLATIONS`/label maps — add to those rather than inlining strings.
- **Framework messages are Arabic in `lang/ar/`.** `lang/ar/validation.php` is
  the home of every Laravel validation rule message: the same keys and
  placeholders as the framework's English file, plus an `attributes` map that
  supplies the Arabic `:attribute` name. A resource adds its own message map
  (`PlaceRules::messages()`, `PromiseRules`, a controller's inline array) only
  where it says something more specific than the generic rule — never to
  restate a limit the rule already covers. Locale and fallback are both `ar`,
  so a missing key prints the raw `validation.*` key on the product surface.
- **Quran-related names follow the terminology standard** enforced by the
  `quranic-terminology-lint` pre-commit hook (`.terminology.json`). This is the
  model for any future naming standard: a machine-checkable rule, not prose.
  The hook's `files:` regex is generated from `.terminology.json` by
  `tests/Feature/Tooling/TerminologyPathsTest.php`, so the two cannot drift.
- **Numbers, dates & units**: all UI and content numerals use Western `123` digits (`-u-nu-latn`), with `dir="ltr"` and `tabular-nums` in LTR/numeric contexts (times, prices, coordinates); Quranic Uthmani ayah markers are preserved. The homepage top bar displays the Hijri date via `formatHijriDate` (`Domain/prayer/hijri.ts`).

## Theming

- Colour is **always** a token (`hsl(var(--…))` or a Tailwind token class).
  Literal hex/`rgb()` in a component is a bug — it escapes the 14 themes.
- The theme is `data-theme="…"` plus `data-scheme="light|dark"`, applied together
  at `document.documentElement` (the pre-paint script in `resources/views/app.blade.php`
  and `applyTheme()` in `Lib/theme.ts`). The registry, its 15 entries (14 concrete
  themes + `system` defaulting to `nili`/`nili-night`), labels, storage keys and
  dark flags live in `resources/data/themes.json`, which Blade, CSS and TS all
  read: add a theme by adding its CSS variable block in `resources/css/app.css`
  **and** an entry in that file, and check contrast.
  CSS never lists dark theme ids: the shared dark token block and Tailwind's
  `dark:` variant use `[data-scheme="dark"]`. Read the current scheme with
  `useColorScheme()`; never compare `data-theme` to a theme id yourself.
- Every theme must satisfy `--primary` vs `--primary-foreground` (both
  directions) and `--muted-foreground` on `--background` for small text.
- Never dim inactive/disabled table rows with row-level `opacity-*`
  (`opacity-60`, `opacity-65`) when the row contains text or status badges —
  multiplying alpha drops small-text contrast below WCAG AA (4.5:1) across
  themes. Use a surface tint (such as `bg-muted/35`) instead.
- User-chosen appearance (theme + font) is owned by `Components/AppearanceMenu`
  only; do not add a second theme switcher.

## Avoid overlapping abstractions

The single biggest source of drift is a second implementation of something that
already exists. Before writing a component, search `Components/` and
`Components/ui/`.

| Need | Use (do not re-create) |
|---|---|
| Toast / feedback | `Lib/notify.ts` + `Components/ui/sonner` |
| Confirm dialog | `Lib/confirm.ts` + `Components/ConfirmHost` |
| API client + error extraction | `Lib/api.ts` (`api`, `apiErrorMessage`, `apiFieldErrors`); typed per-resource wrappers in `Domain/<module>/api.ts` |
| Alert (inline) | `Components/ui/alert.tsx` |
| Tabs / segmented switcher | `Lib/useTabList.ts` (custom) or `Components/ui/tabs` |
| Filter chips | `Components/ui/filter-chip.tsx` |
| Search field with filter chips | `Components/SmartFilterSearch.tsx` |
| Brand marks, patterns, headings & status pills | `Components/brand/*` (`Logo`, `Node`, `Pattern`, `Rings`, `SectionHeading`, `StatusBadge`) |
| Page shell, headers, breadcrumbs, grids & layout templates | `Components/layout/*` (`PageShell` with `narrow`/`default`/`full` presets, `PageBody`, `PageHeader`, `PageBreadcrumbs`, `PageToolbar`, `SplitLayout`, `KpiGrid`, `CardGrid`, `EmptyState`, `ReaderLayout`, `FlowLayout`) |
| Unified admin console shell | `Components/admin/AdminLayout.tsx` + `AdminSubNav.tsx` (wraps all `/admin/*` pages) |
| Media URLs & analytics events | `Lib/media.ts` (`MEDIA_BASE`, `mediaUrl()`) and `Lib/analyticsConsent.ts` (typed zero-PII GA4 events) |
| Site footer | `Components/SiteFooter.tsx` |
| Branded share cards & PNG export dialog | `Components/share/BrandShareFrame.tsx` + `Components/share/ShareImageDialog.tsx` |
| Directory responsive tables & progressive lists | `Components/directory/ResponsiveTable.tsx`, `Components/directory/ProgressiveListFooter.tsx`, `Lib/useProgressiveList.ts` |
| Buttons, dialogs, sheets, selects, tables, scroll areas | `Components/ui/*` |
| Icon-only button | `Components/ui/button` + `aria-label` |
| Weather icons, cluster layers, media-query hook | one shared helper per concern |

Rules:

- **One primitive per concern.** If you need a variant, extend the existing
  component (a `variant`/prop) rather than forking it.
- **One source of truth for data** that several surfaces read (e.g. governorate
  tables, project icons, permission ids). Duplicated constants drift. A fact
  both PHP and TypeScript need lives in `resources/data/*.json` and is read
  through `App\Support\Facts` and a `Domain/` module — never restated on one
  side (see `resources/data/README.md`).
- **Extract on the second use, not the first.** A pattern copied a third time is
  a defect; a pattern used once can stay local.
- Cross-module UI goes to `Components/`; page-private UI stays in
  `Pages/<Module>/_components`.

## Backend conventions

- One controller per feature area under `app/Http/Controllers`, JSON APIs under `Api/` (versioned `V1`).
- Business logic isolated in `app/Services` (e.g. `PlaceImageService`, `HalaSyriaService`). When more than one transport needs a rule (dashboard + agent), extract it to a transport-free service and let both call it.
- **API error responses & domain exceptions**:
  - Every `4xx`/`5xx` JSON error response includes a top-level string `message` key (`{ "message": "..." }`), matching Laravel's default exception envelope. Validation errors (`422`) add `errors: Record<string, string[]>`, and domain/geographic errors may add `code: string`. Legacy endpoints that historically returned `error` emit both `message` and `error` (`bootstrap/app.php` also normalizes any exception-rendered `JsonResponse` that has `error` without `message`).
  - Domain services that back both HTTP controllers and MCP tools throw subclasses of `App\Exceptions\DomainActionException` (`PlaceActionException`, `DirectoryActionException`, `TransitActionException`, `UserModerationException`). `bootstrap/app.php` suppresses reporting for `DomainActionException` and renders it directly to `{ "message": $e->getMessage() }` with `$e->httpStatus()` (converting `404` on non-JSON web requests into a `NotFoundHttpException` so Inertia renders the 404 page).
- Rate limiters named in `AppServiceProvider`: `voting` (10/min), `promise-voting` (30/min per guest IP, 60/min per account), `public-api` (60/min per IP), `mcp` (120/min, keyed by API token id so one agent cannot starve another behind the same IP), `compass-stats`, `studio-submit` (5/min guest, 30/min signed in); widget endpoints 60/min.
- Module capability middleware aliases (`bootstrap/app.php`): `transit_admin`, `syofficial_admin`, `phonebook_admin`, `places_admin`, `polls_admin`, `govapps_admin`, `compass_admin`, `users_admin`, and `superadmin`. The `*_admin` aliases take per-route capability params (e.g. `transit_admin:transit.approve`). There is no general `admin` alias any more.
- `auth:sanctum` is for mounts that *require* a caller. A mount that also answers a browser session, or is open to guests but behaves differently for a signed-in visitor, carries `api_user` (`ResolveApiUser`) instead; the action then reads `$request->user()`. Do not re-implement `$request->user() ?? Auth::guard('sanctum')->user()` in a controller: without the middleware's `setUserResolver()` the rest of the request still sees a guest.
- Capability ids live **only** in `app/Support/Permissions/PermissionCatalogue.php` — the Inertia users console (`/admin/users`, `Admin\UsersAdminController` + `Admin/Users/Index.tsx`) and agent API tokens both read it. Never introduce a second permission vocabulary.
- Authorisation is capability-based, not role-based. `User::hasPermission()` is: superadmin, **or** the id is in the account's `permissions` array (which may contain `*`). The module roles (`*_admin`) and the old `admin` role stopped conferring capabilities (Phases D and G, `2026_09_27`); every non-superadmin account's access is exactly its stored `permissions`. `User::effectivePermissions()` resolves the same rule against the catalogue and is shared with the frontend.
- Capability checks in React go through `useCan()` (`Lib/useCan.ts`) against the server-resolved `effective_permissions`. Never re-derive role implications in TypeScript — use `User::effectivePermissions()` server-side and share the result through `User::toAuthPayload()`, which fills both the Inertia `auth.user` prop and `GET /api/v1/auth/user`.
- **Unified Inertia Admin Console & Personal Hub**: All admin consoles (`/admin` overview, `/admin/users`, `/admin/polls`, `/admin/crossings`, `/admin/sites`, `/admin/house`, `/admin/suggestions`, `/admin/transit`, and all migrated legacy modules) are Inertia pages wrapped by `Components/admin/AdminLayout.tsx` + `AdminSubNav.tsx`. `/superadmin` permanently redirects (`301`) to `/admin/users`. `/dashboard` is the Personal & Contributor Hub (Overview, Contributions, Saved & Bookmarks, Account) with a workspace switcher to `/admin` (also in `UserNav.tsx`). `/admin/suggestions` (`IncomingSuggestionsAdminController`) is open to capability-scoped moderators (`govtcvs.edit`, `syofficial.edit`, `govapps.edit`, `phonebook.edit`, `promises.review`, `places.review|approve`, `transit.review_drafts` with `allowedTransitCities()` scoping), not superadmin-only.
- **Security headers & remote image fetching**: `App\Http\Middleware\SecurityHeaders` + `config/security.php` emit baseline headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy`), `Content-Language: ar` on HTML documents, and CSP controlled by `CSP_ENFORCE` (default `false`) and `CSP_REPORT_ONLY` (default `true`). Server-side remote image downloads must go through `App\Support\Security\SafeRemoteImageFetcher` (SSRF-safe host/IP/size validation).
- **Browser translation & SPA hygiene (no site-wide `notranslate`)**: We deliberately do **not** emit `<meta name="google" content="notranslate">`, so non-Arabic speakers can still translate the portal with Chrome/Safari/Edge Translate. To avoid triggering Chromium's Translate infobar repeatedly on SPA interactions, HTML responses send `Content-Language: ar`, client-side `history.replaceState`/`pushState` calls must guard against no-op URL writes (`nextUrl !== window.location.href`), and frequently ticking or non-translatable elements (live clocks/countdowns, keyboard shortcuts, `syrian.zone` brand marks, and Quranic Uthmani mushaf text) carry `translate="no"`.
- Agent (MCP) tools live in `app/Mcp/`, extend `AuditedTool`, and share domain services with the dashboard controllers rather than re-implementing rules. Token minting lives at `/admin/api-tokens` inside the unified Inertia Admin Console. Authorisation is an AND: user permission AND token ability. See [modules/agent-mcp.md](../modules/agent-mcp.md).
- CSRF exceptions are explicit in `bootstrap/app.php` (studio routes, poll votes, submit, guesswho broadcasting auth).
- Public voting data must never select `voter_key` / `ip_hash` / `user_agent` / poll owner columns — keep column selection explicit.
- Migrations follow the create-then-alter history; avoid resurrecting dropped tables (place likes/comments/reports were removed deliberately).
- **UserFactory**: defaults to `role => 'user'`; a fresh account holds no capabilities (only `superadmin` bypasses), so grant `permissions` explicitly when seeding privileged users.

## Testing & quality

- **Pest** (`vendor/bin/pest`), RefreshDatabase auto-applied; sqlite :memory:, array cache/session drivers.
- Lint/format with **Pint** (`vendor/bin/pint`).
- **Never run Pint on `routes/web.php`.** Its `fully_qualified_strict_types` fixer strips the leading `\` from FQCNs, assuming a `use` import exists. That file has no namespace declaration, keeps `use` statements mid-file, and references several controllers that are never imported — so Pint rewrites `\App\Http\Controllers\PlaceAdminController` to `PlaceAdminController`, which PHP then resolves against the global namespace and fails to find. It surfaces as ~122 `ReflectionException: Class "...Controller" does not exist` test failures. Pint the app code and leave the route files alone.
- **Do not run Pint on `bootstrap/app.php` either.** It is safe there, but Pint rewrites every inline FQCN into a new `use` import and realigns the whole alias table, so a one-line change to a middleware alias turns into a 40-line reformat that buries the real edit in review. Add the entry by hand and match the surrounding alignment.
- Pint runs in the CI gate **advisory only**: roughly 170 pre-existing files are not Pint-clean, so `scripts/gate.sh` runs `vendor/bin/pint --test`, prints the result and never fails the job. Do not reformat untouched files to "fix" a Pint run — keep the diff to what the change actually needs.
- **One gate for CI and for humans**: `scripts/gate.sh` runs the typecheck, the lint (`eslint.config.js`: rules of hooks, `no-alert`, `no-console`, no direct axios), the vitest suite, the client + SSR build (a broken import fails here, not in the image build), the answer-card renderer tests (`node --test`), OG freshness (`npm run og:check`), Pest and the advisory Pint. `.github/workflows/tests.yml` runs the same checks split across parallel `frontend` and 3-shard `php` jobs (each PHP shard builds the real Vite manifest in parallel with `composer install` because `PerformanceOptimizationTest` and `ServiceWorkerTest` inspect `public/build/manifest.json` and `public/build/assets/`; advisory Pint runs only on PR shard 1). Both deploy workflows call `tests.yml`, and production skips re-running it when the exact git tree SHA already passed on a PR. Keep `scripts/gate.sh` and `.github/workflows/tests.yml` in sync when adding a check.
- Feature suites cover Polls, Places, Voting API, Weather, Sitemap, Prayer, middleware, models, VotingService.
- **A list that mirrors another list is asserted, not trusted.** Six places
  restate something the code already knows, and each has a test that reads both
  sides and fails on drift: `public/sw.js`'s path lists against `routes/*.php`
  (`tests/Feature/Pwa/ServiceWorkerTest.php`), the terminology hook's `files:`
  regex against `.terminology.json` (`Tooling/TerminologyPathsTest.php`),
  `config/*.php`'s env keys against `.env.example`
  (`Tooling/EnvExampleTest.php`), the browser Sentry build-arg names across
  `Dockerfile`, both deploy workflows and the code that consumes them
  (`Tooling/BuildArgsTest.php`), the axe sweep's route lists against the routes
  that render an Inertia page, and the deferred-page prefixes in
  `resources/js/Lib/pages.ts` against the `Pages/` folders
  (`Tooling/A11yRouteCoverageTest.php`). When you change one side, run its test:
  it prints the exact value the other side needs.
- **The accessibility sweep's coverage is the thing worth asserting.** A route
  that renders an Inertia page must be in `scripts/a11y_axe_audit.py`'s
  `PUBLIC_ROUTES`/`ADMIN_ROUTES`; there is no exclusion list. A new page
  therefore fails the gate until the sweep visits it.

## Admin route authorisation

Admin panel groups are guarded by `ModuleCapabilityGuard`, which enforces **one
capability per route**:

- Every route inside a guarded group must name its capability, e.g.
  `->middleware('polls_admin:polls.delete')`. A route with no tag is **denied**,
  so a forgotten tag breaks a feature rather than silently over-granting.
- `ModuleCapabilityGuard::ANY` means "any one capability in this module". Use it
  only on page shells and read-only indexes, never on a mutating route.
- The capability must belong to the middleware's own module, or the route is
  locked out entirely.
- Adding a capability id means adding it to `PermissionCatalogue` — the same list
  the Inertia users console (`/admin/users`) renders. Never introduce a second vocabulary.
- `ModuleCapabilityRoutesTest` asserts the route table matches all of the above,
  so a typo fails the build instead of producing a route nobody can reach. Run
  it after touching any admin group.
- Role bypasses are resolved in `User::hasPermission()` (superadmin, and the `*`
  wildcard in the account's `permissions` array). The module roles (`*_admin`)
  and the old general `admin` role stopped conferring capabilities (Phases D and
  G, `2026_09_27`); the middleware must not re-implement them.
- A new action that is **application-wide rather than module-specific** (banning
  a user, for example) gets its own capability and its own group — do not file it
  inside a content module's group just because the UI that calls it lives on that
  module's page. A capability is also the only way to grant an action to one
  person without granting it to everyone who shares a role, so prefer it over an
  inline role list in a controller.
- Adding a capability also means: `PermissionCatalogue::groups()` **and**
  `groupMeta()`, registering the section in `AdminSubNav.tsx` / `siteModules.ts` if
  it has a console page, and a drawing in
  `resources/data/project-icons.json` — the one icon file both the React app
  (`Lib/projectIcons.tsx`) and `<x-project-icon>` render, so the console never
  shows a blank icon. `SiteModuleCatalogueTest` asserts every group and every
  site module names a drawing that exists, and `TransitGovernorateScopeTest`
  asserts each group has meta and a matching `{group}.` prefix.

## Commits

Conventional-ish format: `feat(module): …`, `fix(module): …` (see root CONTRIBUTING.md).
