# Syrian Universities (`/universities`)

Interactive campus map, searchable directory, and side-by-side comparison tool
covering Syrian public universities, private universities, higher institutes,
and the Syrian Virtual University (29 institutions across 36 campuses and 11
governorates). Adapted with permission from the open-source
[EduSyria](https://github.com/xSnipy/edusyria) project by `@xSnipy`.

## Data model

| Table | Holds |
|---|---|
| `universities` | Parent institution: `slug`, nullable `official_entity_id` (SSoT link to `official_entities`), `sector` (`public` \| `private` \| `higher_institute` \| `virtual`), bilingual names, `short_name`, `aliases`, `founded_year`, `website_url`, briefing, highlights, `fee_tier`, MOHE tuition summary/ranges/notes + academic year/source, `languages`, `admission_note_ar`, `order_column`, `is_active`, `name_fold` |
| `university_campuses` | Individual physical campus pins: `university_id` FK, `slug`, `is_primary`, `campus_label_ar/en`, bilingual names, canonical `governorate_id`, `city_ar/en`, `lat`/`lng`, `google_maps_query_ar`, `address_ar`, `phones`, `email`, campus-specific `briefing_ar`/`highlights`/`majors`/`facilities`/`fees_notes_ar`, `order_column`, `is_active`, `search_fold` |

- **Seed snapshot**: `resources/data/universities.json`, imported once via
  `UniversityImporter::importIfEmpty()` (`2026_12_31_100100_import_universities`).
- **Single reader**: `App\Services\Universities\UniversityDirectory` (generation-keyed
  cache). Pages, the public API, SEO previews, sitemap, governorates, and the
  Ministry of Higher Education page all read through it.

## Cross-directory SSoT reuse

1. **SyOfficial (`official_entities`)**: 25 of 29 institutions link to their
   canonical `official_entity_id` so logos (R2) and verified social channels
   inherit live without duplication.
2. **GovWeb Observatory (`gov_web_sites`)**: Matched by `official_entity_id` or
   canonical host to surface live website compliance scores on university cards
   and detail pages.
3. **Governorates (`/governorates/{id}`)**: `GovernorateDataService` pulls
   campuses per governorate via `UniversityDirectory::forGovernorate()`.
4. **Ministry of Higher Education (`/ministries/higher-education`)**: Surfaces
   headline counts and quick links to public universities, higher institutes,
   and `/universities`.
5. **Transit & Jobs**: Detail pages link to the campus governorate's `/transit`
   city map when available and to matching university career portals listed in
   `resources/data/job-sources.json`.
6. **Community suggestions**: Wired into `DirectorySuggestion`
   (`module: 'universities'`, capability `universities.edit`) so student
   corrections flow directly into `/admin/suggestions` and `/dashboard`.

## Surfaces

| Surface | Path |
|---|---|
| Interactive hub | `/universities` (`Pages/Universities/Index.tsx`) — MapLibre `MapCanvas`, filters, quick-detail panel/sheet, 4-campus comparison modal (`?compare=`) |
| University detail | `/universities/{slug}` (`Pages/Universities/Show.tsx`) — multi-campus switcher, mini-map, majors table, tuition & admission notes, official socials; campus slugs 301-redirect to `?campus=` |
| Public API | `GET /api/v1/universities`, `GET /api/v1/universities/{slug}` (`UniversitiesApiController`, envelope + ETag) |
| SEO & OG | `/universities` in `resources/data/seo.json`, `UniversityPreview` (`CollegeOrUniversity` + `ItemList` JSON-LD + dynamic OG cards), sitemap & `llms.txt` |
| Navigation | Module `universities` in `resources/data/site-modules.json` (group «اليوم والخدمات», icon `universities`) |
