# Cloudflare R2 Asset Storage & CDN Guide

This document explains how static assets (Candidate avatars, user avatars, Guess Who character images, GeoJSON map datasets, brand kits, and uploaded files) are stored, served, and managed in the Syrian Zone platform.

---

## 1. Architecture Overview

To maintain a lightweight Git repository and ensure lightning-fast global delivery, large static assets and media files are stored externally in a **Cloudflare R2 Bucket** and served via Cloudflare's global CDN network.

* **Primary CDN Endpoint**: `https://pub-1d51b625c56e4fd085c58a79672e1b15.r2.dev`
* **Laravel Disk Name**: `r2` (configured in `config/filesystems.php`)
* **Unified Media Disk (`filesystems.media_disk`)**: Media uploads across **Compass**, **Promises**, **GovtCvs**, **Avatars**, and **GuessWho** (`GuessWhoCharacter::mediaDisk()`, `resolveImageUrl()`, `deleteStoredImage()`) all resolve their target disk through `config('filesystems.media_disk', 'public')` (`r2` when an R2 bucket is configured, automatically falling back to `public` `/storage/...` otherwise). There are **zero runtime `env('R2_*')` calls** outside `config/filesystems.php`, so config caching (`php artisan config:cache`) is always safe.
* **Frontend Media Base (`resources/js/Lib/media.ts`)**: Browser code builds R2 URLs via `MEDIA_BASE` and `mediaUrl(path)` — sourced from `VITE_MEDIA_BASE` with fallback to `resources/data/media.json` (`public_base`) — instead of hardcoding CDN origins.
* **Own media hosts (`App\Support\MediaStore::hosts()`)**: the hosts of `R2_URL`, of `public_base` in `media.json`, and of each base in `filesystems.media_bases`. A stored row keeps the URL it was written with, so a host must stay in this list after the public base moves. Three places use the list to tell an own URL from a foreign one: the share-card photo allowlist (`CardImages::allowedHosts()`, which also allows the site's own hosts and `OG_IMAGE_HOSTS`), the poll tools, and the Guess Who image delete. Add a base to `media_bases` in `config/filesystems.php` in the release that starts to use it, and never remove one.
* **Local Fallback**: In local development (`APP_ENV=local`), if R2 credentials are not set, the application falls back to the `public` disk (`/storage/...`) for local uploads and serves seeded public R2 CDN URLs over HTTPS.

---

## 2. Directory Structure on R2

The Cloudflare R2 bucket follows a clean, organized directory layout:

| Bucket Folder | Description | Example File Path |
| :--- | :--- | :--- |
| `tierlist/candidates/` | Candidate profile pictures for tierlist evaluation polls | `tierlist/candidates/gov01.jpg` |
| `syofficial/entities/` | Official entity logos, minister photos, and embassy flags | `syofficial/entities/gov-damascus.webp` |
| `avatars/{userId}/` | User avatars via `AvatarService` (256×256 WebP, fresh UUID per upload for CDN busting) | `avatars/42/9f3c….webp` |
| `guesswho/characters/` | Guess Who character images (`GuessWhoCharacter::mediaDisk()` — `r2` or `public` `/storage/…`) | `guesswho/characters/abc.webp` |
| `downloads/` | Large downloadable archives (BrandKit zip, master GeoJSON files) | `downloads/brandkit.zip` |
| `uploads/` | General superadmin uploaded assets | `uploads/sample-asset.png` |
| `maps/transit/{build}-{time}/` | Transit basemap archives from `php artisan transit:basemap`: `syria.pmtiles` and `cities/{map}.pmtiles`. Never changed after upload; `basemap_archive` in `resources/data/transit.json` names the folder in use (see [the runbook](../runbooks/cloudflare-and-r2.md#4-publishing-the-transit-basemap)) | `maps/transit/20261229-143005/syria.pmtiles` |
| `static/{module}/` | Static editorial media that `media:upload-static` copies from `public/` (see section 8) | `static/ramadan/thumbs/aleppo.webp` |

---

## 3. Local Development Seeding

When setting up local development, developers do **not** need to manually download or host image files. The database seeders automatically format candidate and entity image paths to point to the live R2 CDN endpoints:

### Seeding Tierlist Polls
```bash
php artisan db:seed --class="Database\Seeders\Staging\StagingPollsSeeder"
```
Seeds demo tierlist polls (`best-ministers`, `staging-mayors`) with candidates, scores, and candidate avatar URLs pointing to Cloudflare R2.

### Seeding SyOfficial Entities
```bash
php artisan db:seed --class=SyOfficialSeeder
```
Seeds official government entities, ministries, and embassies with normalized R2 CDN image URLs.

### Seeding Full Staging Environment
```bash
php artisan db:seed --class=StagingSeeder
```
Executes all staging seeders (Users, Places, Tierlists, Transit, Guess Who, and Contributors).

---

## 4. SuperAdmin R2 Asset Manager (`/admin/assets`)

SuperAdmin users can inspect, upload, and download R2 assets directly from the web application dashboard:

- **Route**: `GET /admin/assets` (accessible via Dashboard -> "إدارة ومستكشف أصول R2 CDN").
- **Features**:
  - **File Explorer**: Browse and search all R2 objects filtered by folder badges (cursor-paginated via S3 `ListObjectsV2`).
  - **URL Copy & Preview**: Copy direct R2 CDN URLs to clipboard or preview image thumbnails.
  - **Upload New Asset**: Upload files up to 50MB directly to allowlisted R2 bucket folders.
  - **Download All (ZIP)**: Download a single `.zip` archive containing all stored R2 assets for backups or offline inspection.
- **Allowlists & Traversal Guards (`AssetUploadController`)**:
  - **Folder allowlist (`ALLOWED_FOLDERS`)**: `uploads`, `downloads`, `tierlist`, `syofficial`, `govapps`, `avatars`, `guesswho`, `places`, `compass`. Paths containing `..` or outside the allowlist are rejected with `422`.
  - **MIME / extension allowlist (`ALLOWED_EXTENSIONS`)**: `jpg`, `jpeg`, `png`, `webp`, `gif`, `avif`, `pdf`, `txt`, `csv`, `json`, `zip`, `woff`, `woff2`, `ttf`, `mp3`, `mp4`, `webm` (HTML/SVG/executable uploads are rejected).

---

## 5. Upload Security & Dimension Caps

- **Admin Image Dimension Cap (`4800×4800`)**: Admin image upload endpoints across Compass (`CompassAdminController`), Promises (`PromisesAdminController`), GovApps (`GovAppsAdminController`), GuessWho (`GuessWhoAdminController`), and SyOfficial (`SyOfficialAdminController`) enforce `dimensions:max_width=4800,max_height=4800` to prevent decompression-bomb memory exhaustion during server-side GD/WebP processing.
- **SSRF-Hardened Remote Image Ingestion (`App\Support\Security\SafeRemoteImageFetcher`)**: Server-side remote logo/avatar/portrait fetching enforces:
  - **HTTPS-only** on port 443, with no embedded URL credentials and **HTTP redirects disabled** (`withoutRedirecting()`).
  - **DNS resolution & IP filtering**: resolves both A and AAAA records and rejects loopback, private, and reserved IPv4/IPv6 ranges (`FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE`).
  - **Size & pixel caps**: aborts downloads over **8 MB** (`MAX_BYTES`) via progress callback and post-fetch check, validates raster headers (`JPEG`, `PNG`, `WebP`, `GIF`), and rejects images exceeding **24 MP** (`MAX_PIXELS = 24_000_000`).

---

## 6. Exported Module Icons (`npm run icons:export`)

- `scripts/export-module-icons.mjs` compiles every icon in `resources/data/project-icons.json` (resolving Tailwind colour classes and `hsl(var(--primary))` against `resources/og/tokens.json`) into **82 standalone light and dark SVG files** under `public/assets/icons/modules/` (`<key>.svg` and `<key>-dark.svg`) plus `public/assets/icons/modules/manifest.json` (aliases + 8-char SHA-256 content hashes).
- `SiteSetting::normalizeNavigationItem()` uses `manifest.json` to auto-populate absolute, cache-busted `iconUrl` and `iconUrlDark` URLs for navigation items that rely on `iconKey` without a custom uploaded icon (used by native/API clients). For the web Inertia prop, `SiteSetting::webNavigation()` omits those default image URLs whenever `SiteSetting::resolveIconKey()` resolves to an inline `ProjectIcon` drawing — retaining image URLs only for custom light/dark artwork or unresolved aliases (-46% shared navigation payload).

---

## 7. User Avatars (`AvatarService`)

- Upload endpoint `POST /api/account/avatar` (throttle 10/min) → `AvatarService::update()` → 256×256 WebP at `avatars/{userId}/{uuid}.webp`, stored on `filesystems.media_disk`, `users.avatar_url` updated.
- **URL contract**: local disks return a root-relative `/storage/…` path (not `Storage::url()`, which prefixes `APP_URL` and breaks when `APP_URL` carries a path suffix/trailing slash); S3/R2 disks return their absolute URL.
- Old files are deleted only when the old URL path contains `/avatars/{userId}/`, so Google `lh3` URLs and pre-`MEDIA_DISK`-switch files are handled safely (disk uses `throw=false`, failed deletes never bubble).

---

## 8. Static Editorial Media (`static/`)

Issue [#170](https://github.com/syrianzone/syrianzone/issues/170) moves the editorial media under `public/` to R2, so that the folders can leave Git. The files of a module are stored at `static/{module}/{path below the module's folder}`:

| Module | Folder under `public/` | R2 prefix |
| :--- | :--- | :--- |
| `syid` | `syid-assets/` | `static/syid/` |
| `justice` | `assets/justice/` | `static/justice/` |
| `ramadan` | `images/ramadan/` | `static/ramadan/` |
| `compass` | `images/compass/` | `static/compass/` |
| `currency` | `images/currency/` | `static/currency/` |
| `govtcvs` | `images/govtcvs/` | `static/govtcvs/` |
| `shawarma` | `assets/shawarma/` | `static/shawarma/` |
| `fakenews` | `assets/fakenews/` | `static/fakenews/` |
| `house` | `images/house/` | `static/house/` |

Example: `public/images/ramadan/thumbs/aleppo.webp` has the key `static/ramadan/thumbs/aleppo.webp`, and `mediaUrl('static/ramadan/thumbs/aleppo.webp')` is its URL.

- **Upload**: `php artisan media:upload-static [--module=ramadan] [--dry-run]` (`UploadStaticMedia`) uploads each file that is not on R2. It needs the R2 credentials. `docker/s6/post-boot-run` runs it after each deploy, so a file committed under one of these folders reaches R2 with the release that carries it. `.js` and `.json` files are not media and stay in Git. A file name must not start with a dot or contain `.php`: the command reports such a file and does not upload it. Only one run uploads at a time (a cache lock): a run that starts while another one works exits with an error, and a dry run does not take the lock.
- **Objects do not change**: each object is stored with `Cache-Control: public, max-age=31536000, immutable`, and the command skips a key that exists. If a file differs from its R2 copy (by the MD5 that R2 lists), the command reports the file and exits with an error. Give the edited file a new name. This rule starts with the first upload, also while the pages still read `public/`.
- **Manifest**: after the uploads, a run that is not a dry run writes `static/manifest.json` (`no-cache`), a JSON object that maps every key under `static/` to its size in bytes. The command reads that list from the bucket, not from the checkout.
- **Offline work**: `php artisan media:pull [--module=ramadan]` (`PullStaticMedia`) reads the manifest and downloads the files into the gitignored `public/media-local/`. It needs no R2 credentials. After step 3 below, set `VITE_MEDIA_BASE=/media-local` and restart Vite to load the local copies. Use that setting only without a network: it moves every `mediaUrl()` to this machine, and the other R2 folders (`tierlist/`, `syofficial/`, `avatars/` and the rest) are not in the manifest and are not pulled.
- **Not an upload folder**: `static/` is not in `ALLOWED_FOLDERS` of the asset manager. Only `media:upload-static` writes there. The asset manager (`/admin/assets`) lists the whole bucket, so it shows these objects, but it cannot upload or delete them.

Rollout status. A file must be on R2 one release before a page points at it ([ADR-0003](../adr/0003-zero-downtime-deploys.md)), so the steps ship in separate releases:

1. **Done**: the two commands, and the upload after each deploy.
2. **Open**: the `media.syrian.zone` custom domain. When it serves the bucket, change `public_base` in `resources/data/media.json` and `R2_URL` in the deployment (see the step-by-step cutover procedure in [runbooks/cloudflare-and-r2.md](../runbooks/cloudflare-and-r2.md#2-switching-the-r2-public-media-base-mediasyrianzone--r2dev)). Add the new base to `filesystems.media_bases` in the same release (a test checks this). Before the bucket is served from a host under `syrian.zone`, list the whole bucket and delete or upload again each object outside `static/` whose extension or Content-Type a browser can run (`html`, `svg`, `xml`, `js`). Older releases of several uploads kept the extension of the client file name, and such an object would be same-site with the application.
3. **Open**: point the pages and the data files at `mediaUrl('static/...')`, and keep the `public/` folders for one more release. First make sure that `media:upload-static --dry-run` in production reports no file to upload and no file that differs.
4. **Open**: `git rm` the media files in the folders of the table above. The `.js` and `.json` files stay in Git.
