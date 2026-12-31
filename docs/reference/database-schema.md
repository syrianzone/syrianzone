# Database Schema Chart

Derived from `database/migrations/`. Polls, Guess Who games and the promises tracker use UUID primary keys; most other feature tables (places, boards, the directories) use auto-increment ids. Production DB is MySQL/MariaDB with spatial geometry columns; tests run on sqlite (spatial features unavailable — see board-spec caveats).

## Module ER overview

```mermaid
erDiagram
    USERS ||--o{ POLLS : owns
    USERS ||--o{ ROUTES : owns
    USERS ||--o{ PLACES : submits
    USERS ||--o{ BOARDS : has
    USERS ||--o{ PLACE_SAVES : saves
    POLLS ||--o{ CANDIDATE_GROUPS : has
    POLLS ||--o{ BALLOTS : receives
    CANDIDATE_GROUPS ||--o{ CANDIDATES : groups
    BALLOTS ||--o{ BALLOT_VOTES : contains
    CANDIDATES ||--o{ BALLOT_VOTES : voted
    CITIES ||--o{ ROUTES : has
    CITIES ||--o{ STOPS : has
    ROUTES ||--o{ ROUTE_STOP : orders
    STOPS ||--o{ ROUTE_STOP : at
    ROUTES ||--o{ ROUTE_GEOMETRIES : drawn-as
    ROUTES ||--o{ ROUTE_DRAFTS : published-from
    PLACES ||--o{ PLACE_PHOTOS : has
    GUESS_WHO_CATEGORIES ||--o{ GUESS_WHO_CHARACTERS : has
    GUESS_WHO_CATEGORIES ||--o{ GUESS_WHO_GAMES : used-in
    OFFICIAL_CATEGORIES ||--o{ OFFICIAL_ENTITIES : contains
    PHONEBOOK_CATEGORIES ||--o{ PHONEBOOK_ENTRIES : contains
```

## Users & auth

**users** — name, email, google_id (OAuth), avatar_url, role enum, permissions JSON, permission_scopes JSON (2026_09_22, per-module scoping e.g. `{"transit": ["damascus"]}`), settings JSON (2026_07_23), soft deletes + `is_banned`. Agent API tokens via Sanctum (`personal_access_tokens`, `abilities` = the subset of capability ids the token may exercise — see [modules/agent-mcp.md](../modules/agent-mcp.md)). User avatars stored as `avatars/{id}/{uuid}.webp` (256×256 WebP via `AvatarService`); see [asset-storage.md](asset-storage.md) for URL contract.

**mcp_tool_calls** (2026_09_25) — append-only agent audit trail. `user_id` / `token_id` nullable and unconstrained on purpose: the row must survive deletion of either, which is exactly when the audit log gets read. `token_name` is denormalised for the same reason. `tool`, `outcome` (`ok`\|`denied`\|`invalid`\|`error`), `arguments` JSON (redacted by key before write), `error`, `duration_ms`, `ip`, `user_agent`, `created_at`. No `updated_at`; rows are never mutated. See [modules/agent-mcp.md](../modules/agent-mcp.md) §6.

**admin_audit_events** (2026_11_29) — append-only trail of every successful write to the admin JSON API (`routes/admin.php`), written by the `AuditAdminWrites` middleware. `user_id` / `token_id` nullable and unconstrained, like `mcp_tool_calls`. `channel` (`session`\|`bearer`), `action` (the route name), `method`, `path`, `route_parameters` JSON, `input` JSON (redacted by key; uploads reduced to name, size and type; oversized payloads summarised), `status`, `ip`, `user_agent`, `created_at`. No `updated_at`; rows are never mutated.

## Site settings (homepage popup)

- **site_settings** — key unique (`homepage_popup`), value JSON (enabled, title, description, buttonText, dismissText, link, version), updated_by FK → users nullable nullOnDelete. Served cached (`site_popup` 5min) via `SiteSetting::getPopup()`, shared on all Inertia responses as `sitePopup`; every update bumps `version` so clients can key the dismiss flag (`site_popup_dismissed_v{version}`).

## Contributors

- **contributors** — name, avatar_url, profile_url, total_contributions
- **contributions** — contributor_id FK, repository, type, url, description, date
- (`static_sites` was created then dropped — moved out of the repo)

## Polls / Tier list voting

All UUID PKs.

- **polls** — slug, title, timezone (default Europe/Amsterdam), is_active, user_id (nullable owner; `$hidden` so it never leaks on public poll reads)
- **candidate_groups** — poll_id, name, key (`minister`, `governor`, …), sort_order, is_default, is_active (a disabled category keeps its row, candidates and scores but leaves the public tierlist, the leaderboard and the vote path)
- **candidates** — poll-scoped via group; name, title, image_url, category default `minister`, sort, candidate_group_id, legacy_id, archive fields (archived_at), user_id, `govt_official_id` FK nullable indexed → `govt_officials` (`nullOnDelete`, added in `2026_12_14_120000_add_people_ssot_links`)
- **ballots** — poll_id, vote_day, voter_key (hashed identity), ip_hash, user_agent — never exposed by public API
- **ballot_votes** — ballot_id, candidate_id, tier (S–F), position
- daily aggregate table — composite PK (poll_id, candidate_id, day) with votes + score
- **tierlist_social_states**: one observed and published ranking snapshot per poll
- **tierlist_social_posts**: durable X outbox with transition hashes, prepared text, delivery state, safe error summaries, attempts, and remote post ID

## Atlas

Created by `2026_12_10_100000_create_atlas_tables`; the old population tables it replaced were dropped in `2026_12_13_100000_drop_population_atlas_tables`. Loaded only by `php artisan atlas:import <source>` from committed snapshots in `storage/app/seed_data/atlas/`; `AtlasSeeder` runs `atlas:import all`.

- **atlas_units** — string id PK (`gov:aleppo`, `dist:aleppo/al-bab`, `dist:damascus`; stable, never reused), level `governorate`|`district` (indexed), governorate_id (indexed, id from `resources/data/governorates.json`), name_ar, name_en, status (districts: `1:1`|`reduced`|`grown`|`new`|`reconstituted`), ocha_pcode (legacy `SY####`), carved_from JSON, sort_order, area_km2 decimal(10,1) (districts: the drawn area from `official-areas.json`; governorates: OCHA's sub-district areas summed), admin JSON (sub-districts, unit counts, notes; Quneitra's Golan displaced units), admin_as_of date, timestamps. 14 governorates + 70 official districts + Damascus.
- **atlas_admin3** — the crosswalk: OCHA COD-AB legacy admin-3 pcode PK → district_id FK `atlas_units` (cascade), split boolean, split_with JSON (the other districts of a split sub-district). 272 rows.
- **atlas_datasets** — one row per source release: source (indexed), version, unique (source, version), is_current (exactly one per source), publisher_ar/en, title_ar, landing_url, download_url, licence, reference_period, published_at, retrieved_at, sha256, method_ar, caveat_ar, timestamps.
- **atlas_indicators** — string key PK, group (indexed), source, label_ar, unit_ar, kind, scale, breaks JSON (`{governorate: [...], district: [...]}`, recomputed by every import of its source; null for `scale = none`), decimals, sort_order, timestamps. Definitions live in `App\Services\Atlas\AtlasIndicators` (written by `atlas:import` and `AtlasIndicatorSeeder`).
- **atlas_values** — dataset_id FK (cascade), indicator_key FK, unit_id FK, value decimal(18,4) (a missing row means no data), estimated_from; unique (dataset_id, indicator_key, unit_id), index (indicator_key, unit_id).

## Transit

Spatial (geometry point/linestring columns):

- **cities** — string id, name_ar/en, point center geometry, polygon bounds, zoom, status
- **routes** — city_id, names, color_index, price_old/new, status draft|published, user_id, `name_ar_fold`
- **stops** — point geometry, `name_ar_fold`
- **route_stop** — pivot with order column
- **route_geometries** — LINESTRING/MULTILINESTRING per route
- **route_drafts** — user_id nullable, city_id, names, price, notes, geojson JSON, status pending|approved|rejected, rejection_reason, route_id link to published route
- Performance indexes added 2026_05_26

## Mishwar (places)

- **places** — user_id, name, category (indexed, fixed enum), description, lat/lng decimal, status pending|approved|rejected, rejection_reason, approved_at, `name_fold`/`description_fold`
- **place_photos** — place_id, original/display/thumb paths, sort
- **place_saves** — unique (place_id, user_id)
- Likes/comments tables and their denormalized counters were created and later **dropped** (2026_07_16); `place_reports` was dropped with them and **recreated on 2026_11_11** (Play's UGC policy needs an in-app report path), so saves and reports are the two live side tables.

Full contract: [modules/mishwar-places.md](../modules/mishwar-places.md).

## Board ("لوحتي")

- **boards** — unique user_id, `version` int (always 1 today: it is storage metadata, not a sync clock), document JSON (full `sz-board:v1` widget layout doc). The server validates shape and size and never interprets it; the client merges last-write-wins on the document's `updatedAt`. Schema and merge rules in [modules/board.md](../modules/board.md).

## Guess Who

- **guess_who_categories** — name_ar/en, slug, is_active
- **guess_who_characters** — category_id, names ar/en, image_path, attributes JSON, is_active
- **guess_who_games** — room_code UUID unique, category_id, player_1/2_session, player_1/2_character_id (the secrets), character_ids JSON (selections), player_1/2_eliminated JSON (each player's own crossed-off board), status lobby|selecting|playing|finished, turn_session, winner_session

## Directories

- **official_categories** — string id key (`governorates`, …), label_ar/en, icon, order_column, is_active
- **official_entities** — string id (`gov-damascus`…), category_id FK, governorate_id nullable indexed (`2026_12_14_110000_add_geography_and_phonebook_ssot_links`, id from `resources/data/governorates.json`), name/name_ar, descriptions, image, socials JSON, order_column, is_active, `name_ar_fold`/`description_ar_fold`
- **gov_apps** — string id, name/name_ar, descriptions, icon, images JSON, links JSON, order_column, is_active, soft deletes, `name_ar_fold`/`description_ar_fold`
- **phonebook_categories** — id key (emergency, embassies…), label_ar/en, icon, order_column, is_active
- **phonebook_entries** — category_id, governorate_id nullable indexed, official_entity_id FK nullable → official_entities (nullOnDelete; both added in `2026_12_14_110000_add_geography_and_phonebook_ssot_links`), name_ar/en, number, is_whatsapp, source_url, order_column, is_active, `name_ar_fold`
- **house_members_2026** (`2026_09_07_000001_create_house_members_2026_table`; `governorate_id` added in `2026_12_14_110000_add_geography_and_phonebook_ssot_links`; `govt_official_id` added in `2026_12_14_120000_add_people_ssot_links`) — name_ar, governorate_ar, governorate_id nullable indexed (auto-resolved from `governorate_ar` on save when omitted), govt_official_id FK nullable indexed → `govt_officials` (`nullOnDelete`), district, town, gender, birth_year, age, selection_method, category, status (`active`|`resigned`|`dead`|`inactive`), member_number unique, management_position, facebook_url, twitter_url, timestamps
- **hotels** — hala_syria_id UUID unique, bilingual names/city, slug, lat/lng indexed, star_rating, rating, review_count, now_show_rate, address, phone/email, images JSON, amenity booleans, source_url, last_synced_at (synced from HalaSyria every 2 days)
- **crossings** (`2026_11_28_100000_create_crossings_table`) — slug unique, name_ar, name_en (nullable), country (indexed), governorate (indexed), type (`crossing` default, indexed), status (`open` default, indexed), hours_ar, notes_ar, phone, lat/lng decimal(10,7), sort_order (indexed), is_active (indexed), meta JSON, timestamps
- **abroad_countries** (`2026_11_30_200000_create_abroad_tables`) — slug unique, iso2 unique, name_ar, name_en, sort_order (indexed), is_active (indexed), timestamps
- **abroad_resources** (same migration; `official_entity_id` added in `2026_12_14_100000_add_directory_ssot_links`) — slug unique, abroad_country_id FK nullable (null = every country, nullOnDelete), official_entity_id FK nullable → official_entities (nullOnDelete; when linked, inherits social `channels` live from `OfficialEntity`), kind (indexed), name_ar, name_original, name_original_lang, publisher, url, languages JSON, topics JSON, description_ar, channels JSON, internal_path, sensitive, source_url, verified_at date, verified_via, link_status (indexed) / link_http_status / link_checked_at (monthly `abroad:check-links`), sort_order (indexed), is_active (indexed), timestamps
- **job_listings** (`2026_12_18_100000_create_job_listings_tables`; `vacancies` added in `2026_12_30_100000_add_vacancies_to_job_listings`) — slug unique, origin (`sync`/`manual`), source_key + external_id (unique pair, null for manual rows), title, organization, org_type, unit, field, employment_type, governorate, place, country, is_remote, vacancies (nullable: not stated), url (2048), posted_at, deadline, status (`open`/`closed`), closed_at, last_seen_at, is_active, timestamps
- **job_listing_sources** (same migration) — key unique (an entry of `resources/data/job-sources.json`), checked_at, succeeded_at, emptied_at (a list that just became empty, until the next check), open_count, error: how the last `jobs:sync` of each official page went
- **news_stories** (`2026_12_28_100000`) — link unique (the newest official post that tells the story), told_at (indexed), title, short, reach, thing, state, details JSON (places, steps, number, abroad, follows…), hidden_at (an editor took it off the page): the stories of the news map
- **news_channels** (`2026_12_28_110000`) — name unique, last_post, read_at, error: how far `news-map:sync` has read each official channel; the row `jard` is how far it has read Jard's feed
- **push_subscriptions** (`2026_12_22_100000_create_push_subscriptions_table`) — endpoint_hash unique (sha256 of endpoint), endpoint, public_key, auth_token, topics (JSON list of ids from `resources/data/push-topics.json`), governorate (only for prayer times), timestamps: one row per browser, no account
- **syrian_sites** (`2026_11_28_100100_create_syrian_sites_table`; SSoT link columns added in `2026_12_14_100000_add_directory_ssot_links`) — slug unique, name, description, url (2048), canonical_host (indexed, synced on save), category (indexed), tags JSON, icon_url (2048), official_entity_id FK nullable → official_entities (nullOnDelete), track_in_gov_web bool (indexed), is_active (indexed), sort_order (indexed), timestamps. Public `/sites` composes active `OfficialEntity` org websites + `GovApp` portals + non-duplicate `SyrianSite` rows via `SyrianSitesDirectory`.
- **gov_web_sites** (`2026_12_11_110000_create_gov_web_tables`; `syrian_site_id` added in `2026_12_14_100000_add_directory_ssot_links`) — uuid PK, slug unique, name_ar/en, url, canonical_host (indexed), category, official_entity_id, gov_app_id, syrian_site_id FK nullable → syrian_sites (nullOnDelete), ministry_slug, is_gov_sy, is_active, manual_checks JSON, latest audit summary columns (`latest_audit_id`, `latest_score`, `latest_health_status`, …), auto-synced on writes via `GovWebAutoSync`.

## Search fold columns

`routes`, `stops`, `places`, `phonebook_entries`, `official_entities` and `gov_apps` each carry one `*_fold` column per searched Arabic text column (marked in the bullets above): `App\Support\ArabicSearch::fold()` of the source column, written by `App\Models\Concerns\FoldsSearchColumns` on save. The one list of what is folded is `App\Support\SearchFold::COLUMNS`. `2026_11_13_120000_add_search_fold_columns` added the columns and backfilled the existing rows; `php artisan search:backfill-fold` re-folds every table after a rule change. English and numeric search columns (`name_en`, `name`, `number`, ids) are compared with the raw query.

## Promises tracker (عداد الوعود)

Full contract: [modules/promises.md](../modules/promises.md).

- **promise_sectors** — string id key (`electricity`, …), label, icon (lucide key), order_column, is_active. Seeded by the create migration.
- **promise_speakers** — uuid; name, title, institution_id → official_entities, image_url, x_handle; optional links `candidate_id` → candidates, `official_entity_id` → official_entities, `house_member_id` → house_members_2026, `govt_official_id` → `govt_officials` (nullable indexed, `nullOnDelete`, added in `2026_12_14_120000_add_people_ssot_links`); status approved|pending|rejected + moderation columns.
- **promises** — uuid; `number` (public id, assigned on first publish), title, summary, quote, quote_is_verbatim, speaker_id, speaker_title (snapshot), institution_id, sector_id, is_national, statement_date, statement_venue, deadline_wording/date/reasoning, target_value/unit, baseline_value/note, status (pending|in_progress|fulfilled|partially_fulfilled|broken|postponed|retracted), resolved_at, restates_promise_id (self), review_status pending|published|rejected, `version` (bumped by every save; optimistic locking for the editor and agents, 2026_11_09), origin editor|public|research, submitter_note + moderation columns, soft deletes. `overdue` is derived, never stored.
- **promise_governorate**, **promise_tags** — pivots (governorate slugs from `App\Support\Governorates`; free tags).
- **promise_sources** — url, outlet, type, published_date, language, archive_url, screenshot_url, video_timestamp, is_primary, sort.
- **promise_updates** — the public change log: type progress|status_change|official_response|note, happened_on, body, status_from/to, value, source_url, archive_url, created_by.
- **promise_reports** — visitor progress/error reports with review status.
- **promise_votes** — "will it be kept?": voter_key + ip_hash are HMACs (app key); unique (promise_id, voter_key); only aggregates are ever read publicly.


## Government CVs (`السير الذاتية للمسؤولين`)

Created by `2026_11_19_100000_create_govt_cvs_tables`; SSoT people columns and reciprocal links added in `2026_12_14_120000_add_people_ssot_links`.

- **govt_office_slots** — uuid PK, slug unique, title_ar, `title_ar_fold`, institution_id FK nullable → official_entities (`nullOnDelete`), institution_name_ar, tier, is_single_seat, status (`active`|`merged`|`abolished`), active_from, ended_at, lineage_note_ar, replaced_by_slot_id, timestamps.
- **govt_officials** — uuid PK, slug unique, full_name_ar, display_name_ar, full_name_en, honorific_ar, `full_name_ar_fold`/`display_name_ar_fold`, bio_summary_ar, `bio_summary_ar_fold`, office_status, highest_tier, birth_year, birth_place_ar, gender, languages JSON, portrait_url, `socials` JSON (nullable, platform-keyed social URLs projected to `/syofficial`, added in `2026_12_14_120000_add_people_ssot_links`), `syofficial_category_id` (string 64 nullable indexed — `ministers`|`governors`|`public_figures`, added in `2026_12_14_120000_add_people_ssot_links`), cv_completeness, first_seen_in_office_at, last_seen_in_office_at, optional unique cross-links (`candidate_id` → candidates, `promise_speaker_id` → promise_speakers, `official_entity_id` → official_entities, `house_member_id` → house_members_2026), publish_status, verification_level, `version`, published_at, timestamps.
- **govt_official_aliases** — uuid PK, official_id FK → govt_officials (`cascadeOnDelete`), alias_ar, `alias_ar_fold`, alias_type, source_note, timestamps.
- **govt_tenures** — uuid PK, official_id FK → govt_officials (`cascadeOnDelete`), office_slot_id FK nullable → govt_office_slots (`nullOnDelete`), institution_id FK nullable → official_entities (`nullOnDelete`), institution_name_ar, role_title_ar, `role_title_ar_fold`, tier, government_phase, status, started_at/ended_at + date precisions/decree refs/end_reason, operational seen dates & mentions count, is_acting, notes_ar, timestamps.
- **govt_cv_entries** — uuid PK, official_id FK → govt_officials (`cascadeOnDelete`), section, title_ar, organization_ar, location_ar, start_year/end_year, is_ongoing, details_ar, sort_order, timestamps.
- **govt_evidence_links** — uuid PK, official_id FK → govt_officials (`cascadeOnDelete`), tenure_id FK nullable → govt_tenures (`nullOnDelete`), evidence_type, paperless record/channel/message columns, chunk_type, source_title_ar, source_channel_ar, source_url, published_date, excerpt_ar, timestamps.

## Wildlife guide (الحياة البرية)

Full contract: [modules/wildlife.md](../modules/wildlife.md).

- **wildlife_species** — slug unique (the public URL `/wild/{slug}`), position (the guide's order), `record` JSON (the published species, in the shape of a species in `resources/data/wildlife.json`; null until first published), `draft` JSON (an edit awaiting `wildlife.publish`), is_hidden (unpublished but kept), `version` (bumped by every write; optimistic locking for agents), draft_updated_by/at, published_by/at → users. Seeded once from `resources/data/wildlife.json` by `2026_11_27_120100_import_wildlife_species`.

## Ghars plants guide (`غرس`)

Full contract: [modules/ghars.md](../modules/ghars.md).

- **ghars_plants** — slug unique (the public URL `/ghars/{slug}`), position (the guide's order), `record` JSON (published plant in the shape of `resources/data/ghars.json`), `draft` JSON (optional pending edit), is_hidden, `version`, draft_updated_by/at, published_by/at → users. Seeded once from `resources/data/ghars.json` by `2026_12_10_120100_import_ghars_plants`.

## Aman digital safety (`أمان`)

Full contract: [modules/aman.md](../modules/aman.md). Both tables are strictly anonymous aggregates with no `user_id` or IP columns (`2026_12_05_100000_create_aman_stats_tables`).

- **aman_item_stats** — `item_id` primary key (`r01..r20`, `sim01..sim08`), `safe_count`, `trapped_count`.
- **aman_simulator_score_stats** — `score` primary key (`0..8`), `runs_count`.
