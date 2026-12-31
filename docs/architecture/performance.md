# Performance Architecture

Key build-time, edge, runtime, and client optimizations that keep initial loads,
in-app transitions, and long directories fast on mobile and low-bandwidth
connections.

---

## 1. Cloudflare Edge Caching, Stateless HTML & Early Hints

Anonymous public HTML documents are cached at Cloudflare's edge PoPs so cold
visitors get ~60–80 ms TTFB without hitting PHP-FPM or MySQL:

- **Stateless public HTML (`App\Http\Middleware\PublicHtmlEdgeCache`)**: runs as
  global middleware (after session and cookie middleware) for anonymous `GET`/`HEAD`
  requests on public routes (`PUBLIC_HTML_CACHE_ENABLED=true`, excluding
  `/admin`, `/dashboard`, `/auth`, `/login`, `/api`, `/mcp`, `/og`, `/healthcheck`,
  Inertia `X-Inertia` visits, signed-in visitors carrying the session cookie,
  responses with flash messages, and `no-store` responses). It strips
  `Set-Cookie` and emits:
  - `Cache-Control: max-age=0, public, s-maxage=300, stale-while-revalidate=300`
  - `Vary: Accept-Encoding, X-Inertia, CF-IPCountry`
- **Deterministic SHA-256 CSP hashes (`App\Support\Security\InlineScripts`)**:
  public edge-cacheable HTML must never embed per-request nonces or dynamic JS
  snippets. `InlineScripts` is the single source of truth for the three static
  inline scripts in `resources/views/app.blade.php` (`BOOT`, `BFCACHE`,
  `SERVICE_WORKER`) and computes their `'sha256-...'` CSP tokens for
  `SecurityHeaders`. Per-response config (`isSyrianIp`, theme/font keys, Reverb,
  GA id) is passed via a non-executable `<script type="application/json" id="sz-boot">`
  block, which CSP `script-src` ignores. Private/authenticated responses keep a
  per-request CSP nonce.
- **103 Early Hints (`SecurityHeaders`)**: emits HTTP `Link: <...>; rel=preload`
  headers for the Vite entry CSS, JS, and fonts; Cloudflare **Early Hints**
  forwards them while origin/edge prepares the HTML.
- **Cloudflare edge features**: HTML Cache Rule + public `/api/v1/*` Cache Rule
  (`respect_origin`, excluding `/admin`, `/user`, `/auth`, `/quran-bookmarks`,
  and `Authorization` headers), **Smart Tiered Cache**, and **0-RTT**.
- **Deploy cache coherence**: `deploy.yml` purges Cloudflare edge cache on every
  production deploy (via `CLOUDFLARE_API_TOKEN`), and `resources/js/app.tsx`
  listens for `vite:preloadError` to reload once (15-second guard in
  `sessionStorage`) if a tab or cached HTML still references a removed chunk
  hash from a previous deploy. See
  [runbooks/cloudflare-and-r2.md](../runbooks/cloudflare-and-r2.md).

---

## 2. Origin Runtime: Valkey, PHP-FPM, OPcache JIT & SSR Cluster

- **Valkey (`syrianzone-valkey`)**: backs Laravel's production cache, sessions,
  and queues in memory (`valkey/valkey:8-alpine`, 256 MB `volatile-lru` with AOF
  persistence), removing database round-trips from every request.
- **PHP-FPM + OPcache JIT**: production uses `pm=dynamic` (`start_servers=8`,
  `min_spare=4`, `max_spare=16`, `max_children=50`), authoritative Composer
  classmap (`composer dump-autoload --no-dev --optimize --classmap-authoritative`),
  and `docker/php/zz-opcache-prod.ini` (`validate_timestamps=0`, 256 MB memory,
  32 MB interned strings, 20,000 accelerated files, `opcache.jit=tracing`,
  64 MB JIT buffer). `validate_timestamps=0` is safe because both full Docker
  and fast hybrid deploys always boot a fresh blue/green container per release.
- **Multi-worker Inertia SSR cluster**: `docker/s6/inertia-ssr-run` launches
  `docker/s6/ssr-cluster.mjs`, which forks `min(4, availableParallelism())`
  Node.js worker processes (overridable via `INERTIA_SSR_WORKERS`) so concurrent
  SSR renders do not serialize on a single event loop.

---

## 3. Vite 8 / Rolldown Chunk Splitting & Precompression

`vite.config.js` configures Rolldown `codeSplitting` (`minSize: 20000`) for the
client bundle (SSR builds externalize dependencies instead):

| Chunk | Packages | Priority | Purpose |
|---|---|---|---|
| `vendor-react` | `react`, `react-dom`, `scheduler` | 40 | Long-lived cache across app deploys |
| `vendor-inertia` | `@inertiajs/*`, `axios` | 35 | Shared navigation runtime |
| `vendor-ui` | `@floating-ui/*`, `sonner`, `clsx`, `tailwind-merge`, `class-variance-authority` | 30 | Shared UI utility layer |
| `vendor-state` | `@tanstack/*`, `zustand` | 30 | Query & client store runtime |
| `vendor-maplibre` | `maplibre-gl` | 20 | Isolated heavy mapping engine (loaded only on map routes) |
| `vendor-leaflet` | `leaflet`, `react-leaflet` | 20 | Isolated Leaflet runtime (loaded only on Leaflet routes) |

Page modules are resolved through `resources/js/Lib/pages.ts` (globbing
`./Pages/**/*.tsx` while excluding private `_*/**` folders so private helpers do
not inflate the entry chunk's preload map). Source maps are generated as `hidden`
only in CI (`SENTRY_AUTH_TOKEN` present), uploaded to Sentry, and deleted from
`public/build/**/*.map` before packaging.

`/crossings` no longer loads `vendor-maplibre`: its map is one server-rendered
SVG built from `resources/data/crossings-map.json` (~3.7 KB of path text,
generated by `scripts/export-crossings-map.mjs` and committed; a test fails when
it is stale), avoiding the 270 KB mapping engine, basemap style, and third-party
tile requests — see [modules/crossings.md](../modules/crossings.md).

### Precompressed static assets & Nginx caching

Static JS, CSS, and SVG bundles are precompressed at build time (both in
`Dockerfile` Stage 1 and in `deploy.yml`'s `build-fast` job) so Nginx spends
zero runtime CPU on compression:

- **Build step**: after `bun run build`, `bun scripts/precompress-assets.mjs`
  compresses every `.js`, `.css`, and `.svg` file ≥ 1 KB in
  `public/build/assets/` in parallel across CPU cores into `.br` (Brotli quality
  9, text mode — 5–10× faster than level 11 with ~1% size difference) and `.gz`
  (Gzip level 9) sidecars whenever smaller than raw.
- **Serving (`docker/server-opts.d/assets-compression.conf`)**:
  - `/build/assets/*.{js,css,svg}`: serves `.br` via internal rewrite when
    `Accept-Encoding` includes `br`, falling back to `gzip_static on` (`.gz`),
    with `Cache-Control: public, max-age=31536000, immutable` and
    `Vary: Accept-Encoding`.
  - `/fonts/`, `/quran-data/`, `/flag-replacer/`, `/syid-assets/`, `/icons/`:
    `Cache-Control: public, max-age=31536000, immutable`.
  - `/assets/`, `/data/`: `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`.

---

## 4. Client Navigation, Payload Hygiene & Service Worker

- **Persistent layout + hover prefetch**: `app.tsx` and `ssr.tsx` pass `MainLayout`
  as Inertia's default persistent layout so the shell, navbar, and providers survive route
  transitions without unmounting, paired with Inertia `<Link prefetch>` for
  near-instant hover navigation.
- **Slimmed `siteNavigation` Inertia prop**: `SiteSetting::webNavigation()`
  omits redundant image URLs when an item's `iconKey` resolves (via
  `SiteSetting::resolveIconKey()`) to an inline `ProjectIcon` drawing, while
  preserving custom light/dark artwork pairs and unresolved aliases — cutting
  the shared navigation payload by ~46% (~51.4 KB → ~27.5 KB).
- **Lean Service Worker precache (`public/sw.js`)**: `PRECACHE_PAGES` caches
  only `['/']` on install (avoiding a ~1.9 MB install storm across all sections).
  On `X-Inertia` visits, `cacheDocumentIfMissing()` warms the visited route's
  HTML and its matching `SECTION_SHELLS` entry in the background so offline
  reloads stay on the visited section. A page load that hangs opens the saved
  copy after four seconds, with its date. Rules: `docs/modules/pwa.md`, "Saved copies".
- **Progressive list rendering (`useProgressiveList`)**: large client-filtered
  directories render an initial slice (`initial = 30`), keep full-array
  filtering in memory, reset when `resetKey` changes, and append `step = 30`
  items via `IntersectionObserver` (`rootMargin: '600px 0px'`). Paired with
  `Components/directory/ProgressiveListFooter.tsx` for an accessible "Show more"
  fallback.

---

## 5. Fonts, CLS Prevention & Media

- **Two weights + two subsets**: `IBM Plex Sans Arabic` ships only 400 and 700
  weights (mapped to `400 500` and `600 700`), and both `IBM Plex Sans Arabic`
  and `Beiruti` split core Arabic/Latin ranges from extended symbols
  (`-ext.woff2`) via CSS `unicode-range`.
- **Preload & fallback metrics**: `Beiruti-VariableFont_wght.woff2` is preloaded
  in `resources/views/app.blade.php`, and `IBM Plex Sans Arabic Fallback` sets
  `ascent-override: 108.5%`, `descent-override: 41.5%`, `line-gap-override: 0%`
  so font swap causes zero vertical layout shift.
- **Ramadan gallery thumbnails**: `Pages/Muslim/Ramadan/Index.tsx` renders
  lightweight thumbnails from `/images/ramadan/thumbs/` (manifest in
  `resources/data/ramadan-images.json`, populated by
  `scripts/fetch-ramadan-images.py`) in the grid, loading full-resolution images
  only on inspection/download.
- **User-uploaded photos (Mishwar)**: `PlaceImageService` encodes uploads to
  WebP (`400×400` thumb q75, `≤1600px` display q80) stored on Cloudflare R2
  (`MEDIA_DISK=r2`).

---

## 6. Guardrails (What Not to "Optimize")

- **Do not `React.lazy()` `Navbar`:** non-home routes need `<Navbar />`
  synchronously during SSR so crawlers see navigation links and visitors do not
  get a navbar flash/CLS. (If trimming `app-*.js`, only defer client-only parts
  like the mobile drawer sheet or lazy-mounting `<Toaster />`.)
- **Do not chase unscored Lighthouse "unused JS/CSS" diagnostics on `/`:**
  `vendor-inertia-*.js` (~53 KiB Brotli) naturally reports ~60% unused on a cold
  landing load before SPA navigation runs, and `app-*.css` (~34 KiB Brotli)
  holds all 14 themes + Tailwind utilities in a single immutable cached file.
  Splitting CSS per route or stripping inline `ProjectIcon` SVGs breaks live
  CSS-variable theming or adds SSR fragility for negligible LCP/FCP gain.
