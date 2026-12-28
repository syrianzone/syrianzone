# Wasfatna Recipes (`/recipes`): Implementation Spec

## 1. THESIS

Wasfatna ("وصفاتنا") is Syrian Zone's integrated Syrian culinary directory and kitchen planner at `/recipes` (merged from the retired `food.syrian.zone` standalone app, which 301-redirects in a single hop to `syrian.zone/recipes`). Visitors browse, filter, and search approved Syrian recipes by city/governorate, tags, difficulty, and ingredients; spin the randomizer ("شو نطبخ اليوم؟"); organize personal or public recipe lists and dated meal plans (including Ramadan presets and shareable token links); export clean Markdown for LLMs; and submit new recipes, revisions, and content reports through a capability-gated moderation workflow.

This document is the single contract for the feature as implemented. Every table, route, capability, JSON shape, and invariant below is normative.

## 2. HOUSE CONVENTIONS

Repo-wide conventions live in [docs/guidelines/design-and-conventions.md](../guidelines/design-and-conventions.md) and [AGENTS.md](../../AGENTS.md) (RTL `<html>`, logical Tailwind utilities, `useCan()`, `Lib/api.ts`, `Lib/notify.ts`, `confirmDialog()`, token-only theming, Pest + `RefreshDatabase`, Western `123` digits via `RecipeNormalizer::westernDigits()`).

Recipes-specific notes:

- **Typed frontend client**: all React pages under `resources/js/Pages/Recipes/` and `resources/js/Pages/Admin/Recipes/` call `resources/js/Domain/recipes/api.ts` (built on `Lib/api.ts`).
- **Single presenter**: `App\Services\Recipes\RecipePresenter` is the sole serializer shared across the public JSON API, admin JSON API, Inertia props, Dashboard (`AccountHub`), and MCP tools.
- **Routing split**:
  - Public & contributor Inertia pages + CDN-cacheable Markdown exports live in `routes/web.php`.
  - Public JSON reads and authenticated contributor JSON writes live in `routes/api.php` under `/api/v1`.
  - Staff JSON reads/writes live in `routes/admin.php` under `/api/v1/admin/recipes/*` (`auth:sanctum`, `FirstPartyAdminTransport`, `AuditAdminWrites`, `recipes_admin`).
- **Zero-PII invariant**: secrets (including `GEMINI_API_KEY`) live only in `.env` / `config/services.php` (never `site_settings`). Legacy user IDs, emails, and Google IDs are never committed to Git.

## 3. DATA MODEL

### 3.1 Schema (14 Domain Tables + Cutover User Map)

Created by `2026_12_05_000001_create_recipes_core_tables.php`, `2026_12_05_000002_create_recipe_lists_and_meal_plans_tables.php`, and `2026_12_05_000003_create_recipe_reports_and_user_maps_tables.php`:

1. **`recipe_cities`**: `id`, `name` (unique), `name_fold` (indexed), `slug` (unique), `governorate_id` (nullable string 64, indexed — links to Syria map IDs), `description`, `image_path`, `legacy_id` (unique nullable).
2. **`recipe_anonymous_authors`**: `id`, `name` (indexed), `name_fold` (indexed), `bio`, `legacy_id` (unique nullable) — editorial attribution profiles for staff/imported anonymous recipes.
3. **`recipe_ingredients_catalog`**: `id`, `name` (unique), `normalized_name` (unique — produced by `RecipeIngredient::normalize()`), `legacy_id` (unique nullable).
4. **`recipe_tags`**: `id`, `name` (unique), `name_fold` (indexed), `slug` (unique), `legacy_id` (unique nullable).
5. **`recipes`**: `id`, `name` (indexed), `name_fold` (indexed), `description` (280, nullable), `description_fold` (320, indexed), `slug` (unique), `image_path`, `image_thumb_path`, `legacy_image_path` (indexed), `time_needed` (`json`), `servings`, `recipe_city_id` (`nullOnDelete`), `user_id` (`nullOnDelete`), `anonymous_author_id` (`nullOnDelete`), `is_anonymous`, `steps` (`json`), `difficulty` (default `'متوسطة'`, indexed), `status` (default `'draft'`, indexed), `rejection_reason`, `approved_by` (`nullOnDelete`), `approved_at`, `needs_reapproval`, `legacy_id` (unique nullable).
6. **`recipe_ingredient_items`**: `id`, `recipe_id` (cascade), `ingredient_id` (cascade), `amount`, `unit`, `ingredient_descriptor`, `group`, `sort_order`.
7. **`recipe_tag_assignments`**: `id`, `recipe_id` (cascade), `recipe_tag_id` (cascade), unique `(recipe_id, recipe_tag_id)`.
8. **`recipe_revisions`**: `id`, `recipe_id` (cascade), `user_id` (`nullOnDelete`), `content` (`json` snapshot), `change_summary`, `legacy_id` (unique nullable).
9. **`recipe_lists`**: `id`, `user_id` (cascade), `name`, `slug`, `description`, `cover_image`, `is_default`, `is_public`, `status` (`draft` | `review` | `approved` | `rejected`), `legacy_id` (unique nullable).
10. **`recipe_list_items`**: `id`, `recipe_list_id` (cascade), `recipe_id` (cascade), `sort_order`, unique `(recipe_list_id, recipe_id)`.
11. **`meal_plan_presets`**: `id`, `name`, `slug` (unique), `description`, `start_date`, `end_date`, `type` (`ramadan` | `custom`), `is_active`, `legacy_id` (unique nullable).
12. **`meal_plans`**: `id`, `user_id` (cascade), `name`, `slug` (unique), `description`, `start_date`, `end_date`, `preset_id` (`nullOnDelete`), `is_public`, `share_token` (64, unique nullable), `legacy_id` (unique nullable).
13. **`meal_plan_entries`**: `id`, `meal_plan_id` (cascade), `date`, `recipe_id` (`nullOnDelete`), `custom_title`, `notes`, `meal_type` (`main` | `iftar` | `suhoor` | `dessert` | `breakfast` | `lunch` | `dinner`), `is_done`, `sort_order`, `legacy_id` (unique nullable).
14. **`recipe_reports`**: `id`, `user_id` (cascade), `reportable_type` (`recipe` | `recipe_list`), `reportable_id`, `type` (`content_issue` | `feedback`), `message`, `status` (`pending` | `fixed` | `rejected`), `admin_note`, `admin_reply`, `legacy_id` (unique nullable).
15. **`wasfatna_user_maps`** (cutover ID map): `id`, `legacy_user_id` (unique), `user_id` (cascade), `matched_by` (`email` | `google_id` | `created` | `anonymized`).

### 3.2 Arabic Search Folding & Canonical JSON Shapes

- **Search folding**: `Recipe`, `RecipeCity`, `RecipeTag`, and `RecipeAnonymousAuthor` use `App\Models\Concerns\FoldsSearchColumns` to maintain `*_fold` columns on save via `App\Support\ArabicSearch::fold()`. `RecipeDirectory::browse()` folds queries at read time and checks `name_fold`, `description_fold`, `ingredients.normalized_name`, `city.name_fold`, and `tags.name_fold`.
- **Canonical `steps` (`RecipeNormalizer::steps()`)**: normalizes legacy flat string arrays, associative phase maps, or object lists into:
  ```json
  [{ "name": "string|null", "items": ["string"] }]
  ```
- **Canonical `time_needed` (`RecipeNormalizer::timeNeeded()`)**: normalizes legacy `null`, raw strings, or associative maps (converting Arabic-Indic numerals to Western digits) into:
  ```json
  [{ "label": "string", "value": "string" }]
  ```
- **City → governorate mapping**: `RecipeCity.governorate_id` stores Syrian Zone governorate keys (`damascus`, `aleppo`, `homs`, `hama`, `latakia`, `tartus`, `daraa`, `deir-ez-zor`, `raqqa`, `idlib`, `hasakah`, `sweida`, `quneitra`, `rural-damascus`, or `null` for non-geographic/general tags like `general`, `shamy`, `coastal`, `ghyr-sory`). `ImportWasfatnaCommand::CITY_GOVERNORATE_MAP` maps legacy slugs at import time.

## 4. PUBLIC PAGES & MARKDOWN EXPORTS (`routes/web.php`)

### 4.1 Inertia Pages

Static sub-paths register before `/recipes/{slug}`:

- `GET /recipes` → `Recipes/Index` (browse, search, filters, stats, `recipeOfTheDay`)
- `GET /recipes/cities` → `Recipes/Cities/Index`
- `GET /recipes/cities/{slug}` → `Recipes/Cities/Show`
- `GET /recipes/randomizer` → `Recipes/Randomizer`. `Domain/recipes/suggestionRound.ts` keeps one round per set of preferences; the API's `pool_count` is what is left to suggest, so the page adds what it already suggested to show the total. With no preferences the total grows once: when every recipe with the default tags was suggested, the server goes on with the rest.
- `GET /recipes/about` → `Recipes/About`
- `GET /recipes/lists` → `Recipes/Lists/Index`
- `GET /recipes/lists/{id}` → `Recipes/Lists/Show`
- `GET /recipes/meal-plans` → `Recipes/MealPlans/Browse`
- `GET /recipes/meal-plans/shared/{token}` → `Recipes/MealPlans/Shared`
- `GET /recipes/meal-plans/create` → `Recipes/MealPlans/Create` (`auth`)
- `GET /recipes/meal-plans/{mealPlan}` → `Recipes/MealPlans/Show` (`auth`, owner-scoped)
- `GET /recipes/authors/{userId}` → `Recipes/Author`
- `GET /recipes/create` → `Recipes/Create` (`auth`)
- `GET /recipes/{slug}/edit` → `Recipes/Edit` (`auth`, owner or `recipes.edit`)
- `GET /recipes/{slug}/variations` → `Recipes/Variations`
- `GET /recipes/{slug}` → `Recipes/Show`

### 4.2 CDN-Cacheable Markdown Exports

Both routes use `->withoutMiddleware('web')` so no `Set-Cookie` header suppresses CDN caching, and return `Content-Type: text/markdown; charset=UTF-8` with `Cache-Control: public, max-age=3600`:

- `GET /recipes/llms-full.txt` → `RecipePageController@llmsFull` (cached under `recipes_llms_full_txt_v1` for 3600s; approved recipes only; invalidated on recipe/taxonomy mutations).
- `GET /recipes/{slug}.md` → `RecipePageController@markdown` (approved recipes only; returns `404` for drafts/pending/rejected/unpublished).

## 5. API v1 SURFACE

All responses use `Envelope` (`{ data, meta?, included? }`) and shared validation rules (`RecipeRules`, `RecipeListRules`, `MealPlanRules`, `RecipeAiRules`).

### 5.1 Public Reads (`routes/api.php`, `throttle:60,1`)

- `GET /api/v1/recipes` — paginated approved recipes (`q`, `city`, `tag`, `difficulty`, `ingredient`, `sort` = `latest|oldest|name`, `page`, `per_page` max 48).
- `GET /api/v1/recipes/today` — deterministic daily pick (`RecipeOfTheDay`, `Cache-Control: public, max-age=1800`; returns `502` when zero approved recipes exist). Also powers the Board `recipe` widget (`resources/js/Pages/Board/_widgets/recipe/`).
- `GET /api/v1/recipes/cities` — all `RecipeCity` entries with approved counts.
- `GET /api/v1/recipes/tags` — all `RecipeTag` entries with approved counts.
- `GET /api/v1/recipes/ingredients` — folded ingredient autocomplete (`q`, `limit` max 30).
- `POST /api/v1/recipes/random` — filtered random approved pick (`city`, `tag_ids`, `difficulty`, `include_ingredients`, `exclude_ingredients`, `exclude_recipe_ids`).
- `GET /api/v1/recipes/authors/{userId}` — public contributor profile + approved recipes.
- `GET /api/v1/recipes/{slug}` (`api_user`) — approved recipe detail; owners and `recipes.review` staff can also view non-approved recipes.
- `GET /api/v1/recipes/{slug}/variations` — `same_name` and `similar_ingredients` variations.
- `GET /api/v1/recipe-lists` and `GET /api/v1/recipe-lists/{id}` (`api_user`).
- `GET /api/v1/meal-plans/presets`, `GET /api/v1/meal-plans/public`, `GET /api/v1/meal-plans/shared/{token}`.

### 5.2 Authenticated Contributor Endpoints (`routes/api.php`, `auth:sanctum`, `throttle:60,1`)

Accepts first-party session cookies or Sanctum Bearer tokens (non-banned human contributors via `RecipePolicy::authorizeContributor()`):

- **Recipes**: `GET /api/v1/me/recipes`, `POST /api/v1/recipes` (JSON or multipart `image`), `PUT /api/v1/recipes/{recipe}`, `POST /api/v1/recipes/{recipe}/unpublish`, `DELETE /api/v1/recipes/{recipe}`, `GET /api/v1/recipes/{recipe}/revisions`, `DELETE /api/v1/recipes/{recipe}/revisions`.
- **Lists**: `GET /api/v1/me/recipe-lists` (auto-creates default `المفضلة` list), `POST /api/v1/recipe-lists`, `PUT /api/v1/recipe-lists/{recipeList}`, `DELETE /api/v1/recipe-lists/{recipeList}`, `POST /api/v1/recipe-lists/{recipeList}/toggle-recipe`, `POST /api/v1/recipe-lists/{recipeList}/publish`, `POST /api/v1/recipe-lists/{recipeList}/unpublish`.
- **Meal Plans**: `GET /api/v1/me/meal-plans`, `POST /api/v1/meal-plans`, `GET|PUT|DELETE /api/v1/meal-plans/{mealPlan}`, `POST /api/v1/meal-plans/{mealPlan}/toggle-public`, `POST /api/v1/meal-plans/{mealPlan}/entries`, `PUT|DELETE /api/v1/meal-plans/{mealPlan}/entries/{entry}`, `POST /api/v1/meal-plans/{mealPlan}/entries/{entry}/toggle`, `POST /api/v1/meal-plans/{mealPlan}/random-fill`.
- **Reports**: `GET /api/v1/me/recipe-reports`, `POST /api/v1/recipe-reports`.

### 5.3 Admin JSON API (`routes/admin.php`, `/api/v1/admin/recipes/*`)

Protected by `auth:sanctum`, `FirstPartyAdminTransport` (refuses Bearer tokens and banned users, forces `Cache-Control: no-store, private`), `AuditAdminWrites` (logs every 2xx and 403 write to `admin_audit_events`), and `recipes_admin:<capability>`:

- **Moderation (`recipes.review` / `recipes.approve` / `recipes.delete`)**: `GET /`, `GET /{recipe}`, `POST /{recipe}/approve`, `POST /{recipe}/reject`, `POST /{recipe}/unpublish`, `DELETE /{recipe}`, `POST /bulk`.
- **Reports (`recipes.review` / `recipes.approve` / `recipes.delete`)**: `GET /reports`, `PUT /reports/{report}`, `DELETE /reports/{report}`, `POST /reports/bulk`.
- **Lists (`recipes.review` / `recipes.approve`)**: `GET /lists`, `POST /lists/{recipeList}/approve`, `POST /lists/{recipeList}/reject`, `POST /lists/bulk`.
- **Taxonomy, Authors, Presets & Settings (`recipes.review` / `recipes.edit` / `recipes.delete`)**: `/cities*`, `/tags*`, `/anonymous-authors*`, `/meal-plan-presets*`, `/settings`.
- **AI & Bulk Import (`recipes.ai` / `recipes.import`)**: `GET /ai/models`, `POST /ai/process`, `POST /ai/bulk-tag`, `POST /bulk-import`.

## 6. CAPABILITIES, MODERATION & ADMIN CONSOLE

Defined in `App\Support\Permissions\PermissionCatalogue` and `resources/data/capabilities.json`:

| Capability | Grants |
|---|---|
| `recipes.review` | Read admin queues, overview counts, reports, lists, taxonomy, settings, and recipe revisions |
| `recipes.approve` | Approve/reject/unpublish recipes & lists, resolve reports, run bulk moderation |
| `recipes.edit` | Create/update cities, tags, anonymous authors, presets, module settings; clear revisions |
| `recipes.delete` | Permanently delete recipes, reports, cities, tags, and meal-plan presets |
| `recipes.ai` | List Gemini models, structure raw recipe text, run batch auto-tagging |
| `recipes.import` | Bulk JSON recipe import with remote image ingestion |

**Moderation & revision workflow**:
- Regular contributor submissions default to `pending` (or `draft` if requested); `recipes.approve` staff auto-approve unless `draft` is requested.
- Editing an approved recipe stores a `RecipeRevision` JSON snapshot beforehand. If edited by a non-approver, `needs_reapproval = true` is set so moderators can review and re-approve without pulling the published page offline.
- `/admin/recipes` (`RecipeAdminPageController@index` → `Pages/Admin/Recipes/Index.tsx`, wrapped by `AdminLayout` / `AdminSubNav`) hosts tabs for moderation queues, reports, public lists, taxonomy, presets, AI assistant, bulk import, and settings.
- Dashboard (`AccountHub` / `AccountDeletion`): shows `myRecipes`, `myRecipeLists`, `myMealPlans`, `myRecipeReports`; account deletion purges private drafts, private lists/plans, and reports while preserving approved recipes under `AccountDeletion::ERASED_NAME`.

## 7. MCP SURFACE

- **Public server (`/mcp/public`, unauthenticated read-only)**:
  - `list-recipes` (`ListRecipesPublicTool`)
  - `get-recipe` (`GetRecipePublicTool`)
  - `random-recipe` (`RandomRecipePublicTool`)
- **Admin server (`/mcp/admin`, Bearer token + `recipes.*` capability ceiling + `AuditedTool` trail)**:
  - Read tools: `ListRecipesAdminTool`, `GetRecipeAdminTool`, `ListRecipeReportsTool`, `ListRecipeListsAdminTool` (`recipes.review`).
  - Catalogue write tools (via `search_tools` / `execute_tools`): `ApproveRecipeTool`, `RejectRecipeTool`, `UnpublishRecipeTool`, `ResolveRecipeReportTool`, `ModerateRecipeListTool` (`recipes.approve`).

## 8. GEMINI AI & BULK JSON IMPORT

- **Gemini client (`App\Support\Ai\GeminiClient`)**:
  - Reads `GEMINI_API_KEY` from `config('services.gemini.api_key')` — never persisted to `site_settings`.
  - Authenticates exclusively via the `x-goog-api-key` HTTP header (never URL query strings).
  - Enforces `App\Support\Ai\GeminiBudget` (`services.gemini.budget_per_minute` default `15`, `services.gemini.budget_per_day` default `300`) before every `:generateContent` call, failing closed with HTTP `429` (`AI_BUDGET_EXCEEDED`) when exhausted and mapping upstream `429` to `AI_QUOTA_EXCEEDED`.
- **AI operations (`RecipeAiService`)**: `process()` structures free-text ingredients/steps and filters suggested tags against existing `RecipeTag` rows; `bulkTag()` batches up to 20 recipes in a single Gemini call.
- **Bulk JSON import (`RecipeBulkImportService`)**: resolves legacy city and difficulty aliases (`CITY_ALIASES`, `DIFFICULTY_ALIASES`), normalizes steps/times, and ingests `image_link` URLs strictly through `App\Support\Security\SafeRemoteImageFetcher` (SSRF protection, private-IP blocking, size/redirect caps) outside the DB transaction before running `RecipeImageService::storeBytes()`.

## 9. IMAGE PIPELINE & SEO

- **Image pipeline (`RecipeImageService`)**: processes uploads with `ImageSanitizer::load()` (max edge `1600px`), writing `recipes/{uuid}_display.webp` (quality `82`) and a `400×400` cover `recipes/{uuid}_thumb.webp` (quality `75`) to `MEDIA_DISK` (`r2` in production, `public` locally). `storeLegacyFile()` preserves `recipes/<filename>` so legacy Wasfatna paths map cleanly to R2.
- **SEO & OG cards**:
  - `RecipePreview`: Schema.org `Recipe` JSON-LD (`recipeIngredient`, `recipeInstructions` `HowToSection`/`HowToStep`, `totalTime` ISO 8601 duration, `recipeCuisine`, `recipeYield`) + `photo` JPG/PNG share cards; `/recipes/{slug}/variations` emits `CollectionPage`; non-approved owner views emit `noindex` and fallback static card.
  - `RecipeCityPreview`: `CollectionPage` + `ItemList` JSON-LD + Syria map highlight share card (`governorate_id`); `noindex` when zero approved recipes exist.
  - `RecipeListPreview`, `RecipeAuthorPreview`, `MealPlanSharedPreview`: canonical meta, `noindex` guards on empty/private resources.
  - `SitemapBuilder` & `ImageSitemapBuilder`: include approved recipes, non-empty recipe cities, public approved non-empty lists, active public authors, and recipe images.
  - `LlmsTxt`: references `/recipes`, `/recipes/{slug}`, `/recipes/{slug}.md`, `/recipes/cities/{slug}`, and `/recipes/llms-full.txt`.

## 10. CUTOVER & `food.syrian.zone` 301 REDIRECT ARCHITECTURE

- **Data migration (`php artisan recipes:import-wasfatna`)**: idempotently imports users (matching by `google_id` then verified email, never auto-granting staff roles/permissions, never copying `gemini_api_key`, supporting `--anonymize-users` for zero-PII rehearsal), anonymous authors, cities (with `CITY_GOVERNORATE_MAP`), tags, ingredients, recipes, revisions, lists, meal plan presets/plans/entries, reports, and non-secret `recipes_config` settings.
- **Author & remapped-list redirect export (`php artisan recipes:export-redirects --output=/opt/caddy/wasfatna-user-redirects.caddy`)**: powered by `WasfatnaRedirectGenerator::renderUserRedirectsSnippet()`, emitting `301` rules strictly for active, non-deleted, non-purged users with at least one approved public non-anonymous recipe, plus public approved lists whose `legacy_id != id`. Private, deleted, purged, and anonymous-only users are omitted and fall back to `https://syrian.zone/recipes`.
- **Caddy config (`deploy/production/Caddyfile.food.syrian.zone`)**:
  - Committed template contains zero user IDs and zero emails (Zero-PII Git invariant).
  - Imports `/opt/caddy/wasfatna-user-redirects.caddy` inside `route { ... }`.
  - Routes every legacy URL class (`/`, `/recipes*`, `/recipes/{slug}.md`, `/recipes/{slug}/variations`, `/recipes/{slug}`, `/cities*`, `/lists*`, `/meal-plans/browse`, `/meal-plans/shared/{token}`, `/search`, `/randomizer`, `/about`, `/privacy`, `/terms`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/storage/recipes/*` → R2, `/my/*`, `/settings*`, `/login` → `https://syrian.zone/auth/google`) in a single `301` hop with no redirect loops and no blanket collapse of content URLs to `/`.
