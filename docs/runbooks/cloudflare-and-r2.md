# Cloudflare, Edge Caching & R2 Media Runbook

Operational checklist for managing Cloudflare DNS/zone migrations, edge caching,
CI cache purging, and Cloudflare R2 media domain cutovers for `syrian.zone`.

Related docs:
- [architecture/performance.md](../architecture/performance.md) — `PublicHtmlEdgeCache`, `InlineScripts`, and Early Hints
- [getting-started/deployment.md](../getting-started/deployment.md) — CI deploy flow and secrets
- [reference/asset-storage.md](../reference/asset-storage.md) — `filesystems.media_disk` and bucket layout

---

## 1. Cloudflare Zone & Account Migrations (Preventing Error 1000)

When moving `syrian.zone` between Cloudflare accounts, Cloudflare's automatic
DNS scanner often imports the **proxied Cloudflare edge IPs** of the old zone
instead of the real VPS origin IP. Once nameservers switch, Cloudflare rejects
requests to its own IP range with **HTTP 403 — Error 1000 (`DNS points to prohibited IP`)**.

### Safe migration checklist

1. **Disable DNSSEC** on the active zone first if enabled.
2. **Create the new zone** in the target Cloudflare account (status starts as `pending`).
3. **Pre-load every DNS record explicitly** against the real origin IP(s) and
   subdomains (root `@`, `www`, `staging`, mail/TXT/SPF/DKIM/DMARC, satellite
   subdomains, and any R2 custom domain records) — never trust auto-import alone.
4. **Verify records directly against the new assigned nameservers** before
   touching the registrar:
   ```bash
   dig @<new-ns1>.ns.cloudflare.com syrian.zone A +short
   dig @<new-ns1>.ns.cloudflare.com staging.syrian.zone A +short
   ```
5. **Re-create zone settings and Cache Rules** in the new zone before cutover:
   - **Early Hints**: `on`
   - **0-RTT**: `on`
   - **Smart Tiered Cache**: `on`
   - **HTML Cache Rule**: cache anonymous `GET`/`HEAD` public HTML (respecting
     origin `Cache-Control`, bypassing when the session cookie or `X-Inertia`
     header is present and excluding `/admin`, `/dashboard`, `/auth`, `/api`,
     `/mcp`, `/healthcheck`, `/og`).
   - **Public `/api/v1/*` Cache Rule**: `respect_origin`, excluding
     `/api/v1/admin`, `/api/v1/user`, `/api/v1/auth`, `/api/v1/quran-bookmarks`,
     and requests carrying an `Authorization` header.
6. **Switch nameservers at the registrar (Porkbun)** and wait until the new zone
   transitions from `pending` → `active`.
7. **Rotate the CI purge credentials** (see Section 3 below) to target the new
   zone ID.

---

## 2. Switching the R2 Public Media Base (`media.syrian.zone` ↔ `r2.dev`)

Media URLs are **dual-sourced** in this repository. Updating only `.env` on the
VPS leaves frontend and SSR JavaScript bundles pointing at the old host.

### Where the R2 public base lives

1. **Server runtime (`.env` on the VPS):**
   - `R2_URL` — used by Laravel's `r2` filesystem disk (`config/filesystems.php`)
     for backend-generated URLs and uploads.
   - `OG_IMAGE_HOSTS` — comma-separated allowlist (`config/seo.php`) so OG share
     cards continue fetching legacy full URLs already stored in the database.
2. **Build-time JS/SSR bundles (in Git):**
   - [`resources/data/media.json`](../../resources/data/media.json) (`public_base`)
     — imported at Vite build time by [`resources/js/Lib/media.ts`](../../resources/js/Lib/media.ts)
     (overridable with `VITE_MEDIA_BASE`) and by `App\Support\Facts::media()`.
   - [`app/Support/Recipes/WasfatnaRedirectGenerator.php`](../../app/Support/Recipes/WasfatnaRedirectGenerator.php)
     and [`.env.example`](../../.env.example) defaults.

### Cutover procedure (e.g. `r2.dev` → `media.syrian.zone`)

0. **Same-site security precondition (see [reference/asset-storage.md §8](../reference/asset-storage.md#8-static-editorial-media-static)):**
   before serving the R2 bucket from a subdomain under `syrian.zone`, audit the
   bucket outside `static/` and delete or re-upload any legacy object with an
   executable extension or Content-Type (`html`, `svg`, `xml`, `js`) so
   user-uploaded files cannot execute same-site scripts.
1. **Bind the custom domain natively in Cloudflare R2** (`R2 Object Storage →
   syrianzone-media → Settings → Custom Domains → Connect Domain`). Do **not**
   reverse-proxy `media.syrian.zone` through Caddy on the VPS — native R2 Custom
   Domain gives free Cloudflare edge caching and zero VPS bandwidth overhead.
2. **Verify CORS** on the R2 bucket allows `GET` and `HEAD` from
   `https://syrian.zone` (required by lightbox image downloads).
3. **Wait until the custom domain is `active`** (TLS + ownership verified) and
   test a known object key returns `HTTP 200` on `https://media.syrian.zone/...`.
4. **Keep the old `r2.dev` public URL enabled temporarily** so already-indexed
   images and legacy full URLs in the DB do not 404 while crawlers re-index.
5. **Update VPS `/opt/syrianzone/.env`**:
   - Set `R2_URL=https://media.syrian.zone`
   - Keep the previous `*.r2.dev` host in `OG_IMAGE_HOSTS`
   - Refresh config or trigger a blue/green deploy.
6. **Update repo defaults** (`resources/data/media.json`, `.env.example`,
   `WasfatnaRedirectGenerator.php`, and any matching test expectations) and
   deploy so client and SSR bundles emit the new host.
7. **Verify the live JS bundle** no longer embeds the old host and purge
   Cloudflare's edge cache if needed.

*(To roll back to `r2.dev` during a zone migration, reverse steps 5–7 and keep
`media.syrian.zone` in `config/filesystems.php` allowed bases so re-enabling is
seamless.)*

---

## 3. Edge Cache Coherence & Stale-Chunk Recovery

Because Cloudflare caches anonymous public HTML for up to 5 minutes
(`s-maxage=300, stale-while-revalidate=300`), an unpurged HTML page after a
deploy can reference a Vite JS chunk hash that no longer exists on disk.

### Built-in protections

1. **Automatic CI purge (`.github/workflows/deploy.yml`):** every production
   deploy (both Docker and fast hybrid) sends `{"purge_everything":true}` to
   `/client/v4/zones/${CLOUDFLARE_ZONE_ID}/purge_cache` using the scoped
   `CLOUDFLARE_API_TOKEN` secret (`Zone → Cache Purge` on `syrian.zone` only).
   - **Pending zone caveat:** Cloudflare rejects `/purge_cache` with `403` while
     a zone is still `pending`. The workflow step is advisory (`|| echo "::warning::..."`)
     so a deploy never fails during a DNS migration; purge the currently active
     zone manually until nameservers flip.
2. **Client auto-recovery (`resources/js/app.tsx`):** a `vite:preloadError`
   listener triggers a single page reload (guarded by a 15-second
   `sessionStorage` cooldown) if a visitor's open tab tries to load a deleted
   chunk hash.

### Manual emergency purge

If users report `404` on `/build/assets/*.js` after a deploy or zone switch:

```bash
# Using Cloudflare CLI (`cf`)
cf cache purge --zone-id <active-zone-id> --everything

# Verify fresh HTML and chunk status
curl -sI https://syrian.zone/ | grep -iE '^(http/|cf-cache-status|cache-control)'
```

---

## 4. Publishing the Transit Basemap

The transit maps can draw our own vector basemap from one file on R2, read by
range requests. Until `basemap_archive` in `resources/data/transit.json` is set,
they draw the shared CARTO basemap, so nothing breaks before this is done.

Run it where the app runs in production: it needs the R2 credentials, a good
connection, about 1 GB of free disk and the
[`pmtiles`](https://github.com/protomaps/go-pmtiles/releases) program (`--bin`
names it when it is not on the `PATH`). Syria is about 360 MB down and, with the
city files, somewhat more up.

**Serve it from the custom domain.** Cloudflare rate-limits `r2.dev` and does not
mean it for production, and a map makes many small requests. Finish
[section 2](#2-switching-the-r2-public-media-base-mediasyrianzone--r2dev) before
step 5 below.

1. **Allow range requests from the site** (`R2 → bucket → Settings → CORS`):

   ```json
   [{
     "AllowedOrigins": ["https://syrian.zone"],
     "AllowedMethods": ["GET", "HEAD"],
     "AllowedHeaders": ["Range", "If-Match"],
     "ExposeHeaders": ["ETag", "Content-Range", "Content-Length"],
     "MaxAgeSeconds": 86400
   }]
   ```

   The bucket has one CORS policy: add to the rules that are there.
2. **See the sizes** without downloading or uploading:
   `php artisan transit:basemap --dry-run`
3. **Build and upload**: `php artisan transit:basemap`. It ends by printing the
   `basemap_archive` value to use.
4. **Check the file** answers a range with `206` and the CORS header:

   ```bash
   curl -sI -H 'Origin: https://syrian.zone' -H 'Range: bytes=0-126' \
     "$R2_URL/maps/transit/<build>-<time>/syria.pmtiles"
   ```
5. **Set `basemap_archive`** in `resources/data/transit.json` and deploy.

To refresh the map, repeat from step 3: each run writes a new folder, so
pages open on the old one keep working. Delete an old folder only some weeks
later. To go back to CARTO, set `basemap_archive` to `null` and deploy.
