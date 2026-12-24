# Directory Modules — SyOfficial, Phonebook, Gov Apps, Hotels

Four read-mostly directory modules sharing the same pattern: string-ID keyset tables with bilingual labels, `order_column` manual reordering, `is_active` toggles, and a capability-gated Inertia admin page (wrapped by `Components/admin/AdminLayout.tsx` + `AdminSubNav.tsx`) backed by `/api/v1/admin/*` write routes. Incoming community suggestions for SyOfficial, Phonebook, and Gov Apps also surface in the cross-section inbox at `/admin/suggestions` for moderators holding `syofficial.edit`, `phonebook.edit`, or `govapps.edit`.

The three admin panels above are Inertia pages, so their write routes answer one way: validate, write, `redirect()->back()` with an Arabic `success` flash. A validation failure is the standard `422` envelope, which the Inertia form renders on its field.

All three validate in the controller and delegate to a transport-free service
(`SyOfficialDirectoryService`, `PhonebookDirectoryService`, `GovAppService`)
that owns ids, per-category ordering, cache invalidation and the
`{orders: [{id, order_column}]}` reorder payload the shared `SortableList`
posts — the same rule cannot diverge between the dashboard and the agent tools.

## SyOfficial (الحسابات الرسمية السورية)

Route `/syofficial` · Pages/SyOfficial · Controllers: `SyOfficialController`, `SyOfficialAdminController`

- **official_categories** — string id (`governorates`, …), label_ar/en, icon, order_column, is_active
- **official_entities** — string id (`gov-damascus`, …), category_id FK, nullable `governorate_id` (canonical governorate slug from `App\Support\Governorates`), name/name_ar, descriptions, image, order_column, is_active
- **Organization vs. People SSoT** — `official_entities` is the single source of truth for **official organizations** (ministries, governorates, universities, authorities, embassies, etc.). People categories (`ministers`, `governors`, `public_figures`) are projected live from published `govt_officials` rows that have `socials` (using `syofficial_category_id` or inferred from `highest_tier`), so ministers, governors, and public figures are managed in `/admin/govtcvs` rather than duplicated in `official_entities`. Remaining unlinked legacy rows in `official_entities` stay visible until migrated via `php artisan syofficial:migrate-people-to-govtcvs [--apply]`.
- `socials` is a **platform-keyed map** (`{"facebook": "https://…", "telegram_secondary": "…"}`), never a list: the public tile resolves the icon and label from the key, and the admin form reads it back by key. The vocabulary is `resources/data/social-platforms.json` (`Facts::socialPlatforms()` / `Domain/syofficial/social.ts`); a list-shaped payload is refused, and `php artisan syofficial:repair-socials` rewrites rows an older write path flattened.
- Entity images hosted on R2 under `syofficial/entities/` (see [reference/asset-storage.md](../reference/asset-storage.md)), served via `Lib/media.ts` (`MEDIA_BASE` / `mediaUrl()`), with server-side remote imports fetched through `App\Support\Security\SafeRemoteImageFetcher`
- Initial data comes from `SyOfficialSeeder` (the published sheet), run once per installation by `php artisan datasets:seed-once syofficial` (`docker/s6/post-boot-run`). Reads never seed: an empty table renders an empty directory, and a directory an admin emptied is not seeded again.
- Kurdish translation of the page contributed by haiueida
- Admin: categories/entities CRUD + reorder under `/api/v1/admin/syofficial/*`; capability middleware alias `syofficial_admin`

## Phonebook

Route `/phonebook` · Pages/Phonebook · Controllers: `PhonebookController`, `PhonebookAdminController`

- **phonebook_categories** — id key (`emergency`, `embassies`, …), label_ar/en, icon, order_column, is_active
- **phonebook_entries** — category_id, name_ar/en, number, is_whatsapp flag, source_url citation, nullable `governorate_id` (canonical governorate slug), nullable `official_entity_id` FK → `official_entities.id`, order_column, is_active
- `/governorates/{id}/emergency.vcf` — the governorate's emergency numbers as one phone contact (vCard 3.0; an iPhone offers only the first contact of a file). Each number's label is written twice, as `TEL;TYPE` for Android and `X-ABLabel` for iPhone. `App\Services\Governorates\EmergencyContacts::RULES` decides, per category id, which entries are emergencies; a category it does not list, and lines only for complaints, stay out. Mobiles are written as +963…, landlines and short codes as published
- Admin: CRUD + toggle active + reorder under `/api/v1/admin/phonebook/*`; capability middleware alias `phonebook_admin`
- Every entry carries a `source_url` so numbers remain verifiable
- Initial data comes from `PhonebookSeeder` (the published sheet, or a built-in default when it is unreachable), run by `db:seed` locally and by `StagingSeeder` on staging. Reads never seed: an empty table renders an empty directory, so a deleted category stays deleted.

## Gov Apps

Route `/govapps` · Pages/GovApps · Controllers: `GovAppController`, `GovAppsAdminController`

- **gov_apps** — string id, nullable `official_entity_id` FK → `official_entities.id`, name/name_ar, descriptions, icon, images JSON, links JSON (multi-platform store links), order_column, is_active, soft deletes
- Catalog inspired by f3alia.com; icons proxied via `GET /api/app-icon` (iTunes Lookup / Play Store scraping, 24h cache), remote image imports fetched via `App\Support\Security\SafeRemoteImageFetcher`, and R2 URLs built with `Lib/media.ts` (`mediaUrl()`)
- Active app official websites (`links.official`) project live into `/sites` and sync into `/gov-web` (`gov_web_sites.gov_app_id`).
- Admin: CRUD + reorder under `/api/v1/admin/govapps`; capability middleware alias `govapps_admin`

## Cross-Directory SSoT, Projections & Parity

Civic directories share three canonical single-source-of-truth (SSoT) relationships enforced by `App\Services\Directories\DirectoryParityService` and surfaced at `/admin/parity` (as well as MCP tools `lookup-by-host` and `audit-directory-parity`):

1. **Websites & Directories**:
   - `official_entities` (organizations) and `gov_apps` project their official website URLs live into `/sites` (`ExternalDataController` / `GET /api/v1/sites`, tagged `source: official_entity | gov_app | site`).
   - `syrian_sites` stores independent Syrian websites and distinct sub-portals (optionally linked via `official_entity_id`, with `canonical_host` normalization and `track_in_gov_web` opt-in). Redundant root-host rows are cleaned up with `php artisan sites:deduplicate-projected [--apply]`.
   - `gov_web_sites` (`/gov-web` Observatory) links back via `official_entity_id`, `gov_app_id`, and `syrian_site_id`.
   - `abroad_resources` links central `kind=syrian_gov` entries to `official_entity_id` to inherit verified channels live (see [abroad.md](abroad.md)).
2. **Geography**:
   - Canonical 14 Syrian governorate slugs live in `App\Support\Governorates` (`resources/data/governorates.json`) and are referenced via `governorate_id` on `official_entities`, `phonebook_entries`, and `house_members_2026` (plus `/governorates/{slug}` profiles).
3. **People**:
   - `govt_officials` (`/govtcvs`) is the canonical record for ministers, governors, and public figures, holding `socials` and `syofficial_category_id` (projected live into `/syofficial`) and linked bidirectionally from `promise_speakers.govt_official_id` (unique), `candidates.govt_official_id`, and `house_members_2026.govt_official_id`.

Artisan parity & migration commands:
- `php artisan directory:audit-parity [--json]` — read-only drift report across all 9 parity checks.
- `php artisan sites:deduplicate-projected [--apply]` — dry-run/apply deactivation of redundant active `syrian_sites` root rows already projected from `official_entities`/`gov_apps`, transferring any `gov_web_sites` ownership.
- `php artisan syofficial:migrate-people-to-govtcvs [--apply]` — dry-run/apply migration of `linked_ready` legacy `official_entities` people rows into `govt_officials` (skipping unlinked or non-projectable rows so nothing disappears from `/syofficial`).

## Hotels (HalaSyria)

API-only module consumed inside the Mishwar map (Pages/Places hotel layer). Controller: `HotelController` + `App\Services\HalaSyriaService`.

- **hotels** — hala_syria_id UUID unique, names/city bilingual, slug, lat/lng indexed, star_rating, rating, review_count, now_show_rate, currency, address, phone/email, descriptions, images JSON, amenity booleans (restaurant/pool/spa/fitness/parking/shuttle/bar/room_service), source_url, last_synced_at
- Synced from halasyria.com every 2 days via scheduled command; read endpoints: `GET /api/v1/hotels/map`, `/hotels`, `/hotels/{id}`
