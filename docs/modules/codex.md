# Codex — Syrian Open-Source Community & Projects Directory (`/codex`)

Canonical routes:
- `/codex` — Editorial introduction to Codex Syria, open-source principles, getting-started guide, Discord server channels & community charter, and curated featured projects (`Pages/Codex/Index.tsx`)
- `/codex/projects` & `/codex/projects/{slug}` — Searchable, filterable directory of verified Syrian open-source projects and per-project detail pages (`Pages/Codex/Projects.tsx`, `Pages/Codex/Show.tsx`)
- `/codex/explore` — Syrian GitHub open-source contributors directory enriched with maintained Codex projects (`Pages/Codex/Explore.tsx`; `/syrian-contributors` permanently 301-redirects here)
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
| GitHub metadata verifier & sync | `app/Console/Commands/SyncCodexProjects.php` (`codex:sync-projects`, daily ETag-cached), `scripts/codex/sync_github_meta.py`, `scripts/codex/sync_contributors.py`, `.github/workflows/codex-sync-contributors.yml` |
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
