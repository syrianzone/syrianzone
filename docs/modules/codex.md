# Codex — Syrian Open-Source Community & Projects Directory (`/codex`)

Canonical routes:
- `/codex` — Editorial introduction to Codex Syria, open-source principles, curated technical resources, and featured projects (`Pages/Codex/Index.tsx`)
- `/codex/projects` & `/codex/projects/{slug}` — Searchable, filterable directory of verified Syrian open-source projects and per-project detail pages (`Pages/Codex/Projects.tsx`, `Pages/Codex/Show.tsx`)
- `/codex/explore` — Two-scope contributors directory: Codex directory repository contributors (default, supports `?project=<slug>`) and the legacy Syrian GitHub contributors roster (`?scope=github`; `/syrian-contributors` permanently 301-redirects here)
- `/admin/codex` — Editorial management for projects and community add/edit suggestions (`Pages/Admin/Codex/Index.tsx`, wrapped in `AdminLayout`)

Community project submissions go through the standard moderated `DirectorySuggestion` workflow (`POST /api/v1/suggestions/codex`); there is no unmoderated public publishing or separate developer account linking.

## Where things live

| Piece | Path |
|---|---|
| Migrations (`codex_projects`, seed import, navigation update) | `database/migrations/2026_12_25_120*` |
| Model | `app/Models/CodexProject.php` |
| Seed snapshot & export command | `resources/data/codex-projects.json`, `php artisan codex:export` |
| Community charter, channels & resources | `resources/data/codex-community.json` |
| Services | `app/Services/Codex/Codex{Rules,Policy,Presenter,Data,Editor,Importer}.php` |
| Controllers | `CodexController`, `Api\CodexApiController`, `Admin\CodexAdminController` |
| SEO preview & JSON-LD (`ItemList`, `SoftwareSourceCode`) | `app/Support/Seo/Preview/Resolvers/CodexProjectPreview.php`, `resources/data/seo.json` |
| Sitemap entries | `SitemapBuilder::codexUrls()` |
| GitHub metadata & contributors sync | `app/Console/Commands/SyncCodexProjects.php` (`codex:sync-projects`, daily ETag-cached; auto-disables `looking_for_contributors` when archived or inactive >12m), `app/Console/Commands/SyncCodexContributors.php` (`codex:sync-contributors`, weekly ETag-cached snapshot in `site_settings`), `scripts/codex/sync_github_meta.py`, `scripts/codex/sync_contributors.py` |
| Frontend domain | `resources/js/Domain/codex/{types,data,api}.ts`, `codex.test.ts` |
| Frontend pages & admin console | `resources/js/Pages/Codex/{Index,Projects,Show,Explore}.tsx`, `resources/js/Pages/Admin/Codex/Index.tsx` |

## API endpoints

Public read-only (ETag cached, `throttle:public-api`):
- `GET /api/v1/codex/projects` (`api.v1.codex.projects.index`)
- `GET /api/v1/codex/projects/{slug}` (`api.v1.codex.projects.show`)
- `GET /api/v1/codex/developers` (`api.v1.codex.developers.index`)

Moderated community suggestions (`auth:sanctum`):
- `POST /api/v1/suggestions/codex`

Admin CRUD (`routes/admin.php`, `codex_admin`, audited by `AuditAdminWrites`):
- `GET/POST/PUT/PATCH/DELETE /api/v1/admin/codex/projects*`
- `GET/POST /api/v1/admin/codex/suggestions*`

Updating a project with `PUT` requires `codex.edit`. Including `is_hidden` also requires `codex.toggle`.

## Contributor refresh

Production runs `php artisan codex:sync-contributors` each Sunday at 06:00 UTC, after the daily project metadata refresh at 04:15 UTC. The command publishes to `site_settings` after it has read stats for every eligible published repository. An incomplete scan retains the previous snapshot. Use `--dry-run --limit=N` to preview a subset. Set the optional `GITHUB_TOKEN` environment variable to authenticate both refresh commands.

Recent activity uses whole Sunday-to-Sunday UTC buckets that overlap each rolling window, so the weekly, monthly, and yearly totals are approximate. Explore ranks by contributions to the selected repositories when a project filter is active. Run `python3 scripts/codex/sync_contributors.py --write` to refresh the committed fallback separately.
