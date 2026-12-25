<?php

namespace App\Services\Codex;

use App\Models\CodexProject;
use App\Models\SiteSetting;
use App\Support\Facts;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Pagination\LengthAwarePaginator as ConcretePaginator;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

/**
 * Read layer for Codex (`/codex`, `/codex/projects`, `/codex/projects/{slug}`),
 * the public `/api/v1/codex/*` endpoints, and SEO/sitemap builders.
 */
final class CodexData
{
    private const CACHE_KEY_PROJECTS = 'codex:published_projects:v2';

    private const CACHE_KEY_DEVELOPERS = 'codex:developers:v3';

    private const CACHE_KEY_GITHUB_CONTRIBUTORS = 'codex:github_contributors:v1';

    private const CACHE_KEY_CONTRIBUTORS_DOC = 'codex:contributors_doc:v2';

    private const CACHE_TTL_SECONDS = 3600;

    private const DEVELOPERS_CACHE_TTL_SECONDS = 21600;

    public function __construct(
        private readonly CodexPresenter $presenter,
    ) {}

    public function forget(): void
    {
        Cache::forget(self::CACHE_KEY_PROJECTS);
        Cache::forget(self::CACHE_KEY_DEVELOPERS);
        Cache::forget(self::CACHE_KEY_GITHUB_CONTRIBUTORS);
        Cache::forget(self::CACHE_KEY_CONTRIBUTORS_DOC);
    }

    /**
     * All published projects ordered for display. Falls back cleanly to the
     * committed seed file if the database table is not yet migrated.
     *
     * @return list<array<string, mixed>>
     */
    public function allProjects(): array
    {
        return Cache::remember(self::CACHE_KEY_PROJECTS, self::CACHE_TTL_SECONDS, function (): array {
            if (Schema::hasTable('codex_projects')) {
                return $this->presenter->projects(CodexProject::published()->ordered()->get());
            }

            return $this->seedProjects();
        });
    }

    /**
     * All projects for admin management (including hidden rows).
     *
     * @param  array<string, mixed>  $filters
     * @return list<array{id: int, slug: string, name: string, name_ar: string, tagline_ar: string, description_ar: string, category: string, status: string, github_repo: string|null, github_url: string|null, homepage_url: string|null, docs_url: string|null, license: string|null, primary_language: string|null, languages: list<string>, topics: list<string>, maintainers: list<array{github: string, name: string, role_ar: string|null}>, stars_count: int, forks_count: int, open_issues_count: int, repo_pushed_at: string|null, github_synced_at: string|null, looking_for_contributors: bool, contribution_guide_ar: string|null, is_featured: bool, is_own_repo: bool, is_hidden: bool, sort_order: int, version: int, updated_at: string|null}>
     */
    public function adminProjects(array $filters = []): array
    {
        $query = CodexProject::query()->ordered();

        if (! ($filters['include_hidden'] ?? true)) {
            $query->where('is_hidden', false);
        }
        if (! empty($filters['category'])) {
            $query->where('category', (string) $filters['category']);
        }
        if (! empty($filters['status'])) {
            $query->where('status', (string) $filters['status']);
        }
        if (! empty($filters['q'])) {
            $escaped = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], mb_strtolower(trim((string) $filters['q'])));
            $needle = '%'.$escaped.'%';
            $query->where(function ($q) use ($needle) {
                $q->whereRaw('LOWER(name) LIKE ? ESCAPE \'\\\'', [$needle])
                    ->orWhereRaw('LOWER(name_ar) LIKE ? ESCAPE \'\\\'', [$needle])
                    ->orWhereRaw('LOWER(slug) LIKE ? ESCAPE \'\\\'', [$needle])
                    ->orWhereRaw('LOWER(COALESCE(github_repo, \'\')) LIKE ? ESCAPE \'\\\'', [$needle]);
            });
        }

        return $this->presenter->projects($query->get());
    }

    /**
     * Filter published projects for the public API.
     *
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, array{id: int, slug: string, name: string, name_ar: string, tagline_ar: string, description_ar: string, category: string, status: string, github_repo: string|null, github_url: string|null, homepage_url: string|null, docs_url: string|null, license: string|null, primary_language: string|null, languages: list<string>, topics: list<string>, maintainers: list<array{github: string, name: string, role_ar: string|null}>, stars_count: int, forks_count: int, open_issues_count: int, repo_pushed_at: string|null, github_synced_at: string|null, looking_for_contributors: bool, contribution_guide_ar: string|null, is_featured: bool, is_own_repo: bool, is_hidden: bool, sort_order: int, version: int, updated_at: string|null}>
     */
    public function paginateProjects(array $filters = []): LengthAwarePaginator
    {
        $items = $this->filterProjects($this->allProjects(), $filters);
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 24)));
        $page = max(1, (int) ($filters['page'] ?? request()->integer('page', 1)));
        $slice = $page - 1 <= intdiv(count($items), $perPage)
            ? array_slice($items, ($page - 1) * $perPage, $perPage)
            : [];

        return new ConcretePaginator(
            $slice,
            count($items),
            $perPage,
            $page,
            ['path' => request()->url(), 'query' => request()->query()],
        );
    }

    /**
     * @return array{id: int, slug: string, name: string, name_ar: string, tagline_ar: string, description_ar: string, category: string, status: string, github_repo: string|null, github_url: string|null, homepage_url: string|null, docs_url: string|null, license: string|null, primary_language: string|null, languages: list<string>, topics: list<string>, maintainers: list<array{github: string, name: string, role_ar: string|null}>, stars_count: int, forks_count: int, open_issues_count: int, repo_pushed_at: string|null, github_synced_at: string|null, looking_for_contributors: bool, contribution_guide_ar: string|null, is_featured: bool, is_own_repo: bool, is_hidden: bool, sort_order: int, version: int, updated_at: string|null}|null
     */
    public function findProject(string $slug): ?array
    {
        foreach ($this->allProjects() as $project) {
            if (($project['slug'] ?? null) === $slug) {
                return $project;
            }
        }

        return null;
    }

    /**
     * @return list<array{id: int, slug: string, name: string, name_ar: string, tagline_ar: string, description_ar: string, category: string, status: string, github_repo: string|null, github_url: string|null, homepage_url: string|null, docs_url: string|null, license: string|null, primary_language: string|null, languages: list<string>, topics: list<string>, maintainers: list<array{github: string, name: string, role_ar: string|null}>, stars_count: int, forks_count: int, open_issues_count: int, repo_pushed_at: string|null, github_synced_at: string|null, looking_for_contributors: bool, contribution_guide_ar: string|null, is_featured: bool, is_own_repo: bool, is_hidden: bool, sort_order: int, version: int, updated_at: string|null}>
     */
    public function relatedProjects(array $project, int $limit = 4): array
    {
        $slug = (string) ($project['slug'] ?? '');
        $category = (string) ($project['category'] ?? '');
        $language = (string) ($project['primary_language'] ?? '');

        $scored = [];
        foreach ($this->allProjects() as $candidate) {
            if (($candidate['slug'] ?? '') === $slug) {
                continue;
            }
            $score = 0;
            if (($candidate['category'] ?? '') === $category) {
                $score += 3;
            }
            if ($language !== '' && ($candidate['primary_language'] ?? '') === $language) {
                $score += 2;
            }
            if (! empty($candidate['looking_for_contributors'])) {
                $score += 1;
            }
            $scored[] = ['score' => $score, 'project' => $candidate];
        }

        usort($scored, static function (array $a, array $b): int {
            if ($a['score'] !== $b['score']) {
                return $b['score'] <=> $a['score'];
            }

            return ((int) ($b['project']['stars_count'] ?? 0)) <=> ((int) ($a['project']['stars_count'] ?? 0));
        });

        return array_map(
            static fn (array $entry): array => $entry['project'],
            array_slice($scored, 0, $limit),
        );
    }

    /**
     * Community charter, Discord channels, getting-started steps, and resources.
     *
     * @return array<string, mixed>
     */
    public function community(): array
    {
        return Facts::json('codex-community');
    }

    /**
     * Real public contributors across the Syrian open-source repositories
     * listed in Codex (`resources/data/codex-contributors.json`), enriched with
     * maintainer roles from `codex_projects`.
     *
     * @return list<array{
     *     username: string,
     *     display_name: string|null,
     *     avatar_url: string,
     *     github_url: string,
     *     weekly_contributions: int,
     *     monthly_contributions: int,
     *     yearly_contributions: int,
     *     total_contributions: int,
     *     is_maintainer: bool,
     *     projects: list<array{slug: string, name_ar: string, commits: int, weekly_contributions: int|null, monthly_contributions: int|null, yearly_contributions: int|null, role_ar: string|null}>,
     * }>
     */
    public function developers(): array
    {
        return Cache::remember(self::CACHE_KEY_DEVELOPERS, self::DEVELOPERS_CACHE_TTL_SECONDS, function (): array {
            $published = $this->allProjects();
            $projectsBySlug = array_column($published, 'name_ar', 'slug');
            $slugsByRepo = [];
            foreach ($published as $project) {
                if (! empty($project['github_repo'])) {
                    $slugsByRepo[strtolower($project['github_repo'])] = $project['slug'];
                }
            }
            $projectsByHandle = $this->maintainerIndex($published);
            $raw = $this->contributorsFromSnapshot();
            $seen = [];
            $developers = [];

            foreach ($raw as $entry) {
                $username = trim((string) ($entry['username'] ?? ''));
                if ($username === '') {
                    continue;
                }
                $key = strtolower($username);
                $seen[$key] = true;
                $linked = $projectsByHandle[$key] ?? null;

                $projects = [];
                $rawProjects = is_array($entry['projects'] ?? null) ? $entry['projects'] : [];
                $maintained = array_column($linked['projects'] ?? [], null, 'slug');

                foreach ($rawProjects as $rp) {
                    if (! is_array($rp) || empty($rp['slug'])) {
                        continue;
                    }
                    $repo = $rp['github_repo'] ?? null;
                    $slug = is_string($repo)
                        ? ($slugsByRepo[strtolower($repo)] ?? null)
                        : (string) $rp['slug'];
                    if ($slug === null || ! isset($projectsBySlug[$slug])) {
                        continue;
                    }
                    $projects[$slug] = [
                        'slug' => $slug,
                        'name_ar' => $projectsBySlug[$slug],
                        'commits' => max(0, (int) ($rp['commits'] ?? 0)),
                        'weekly_contributions' => isset($rp['weekly_contributions']) ? max(0, (int) $rp['weekly_contributions']) : null,
                        'monthly_contributions' => isset($rp['monthly_contributions']) ? max(0, (int) $rp['monthly_contributions']) : null,
                        'yearly_contributions' => isset($rp['yearly_contributions']) ? max(0, (int) $rp['yearly_contributions']) : null,
                        'role_ar' => $maintained[$slug]['role_ar'] ?? null,
                    ];
                }
                foreach ($maintained as $slug => $project) {
                    $projects[$slug] ??= $project;
                }
                if ($projects === []) {
                    continue;
                }

                $developers[] = [
                    'username' => $username,
                    'display_name' => $linked['name'] ?? (isset($entry['display_name']) && is_string($entry['display_name']) ? $entry['display_name'] : null),
                    'avatar_url' => (string) ($entry['avatar_url'] ?? "https://github.com/{$username}.png"),
                    'github_url' => "https://github.com/{$username}",
                    'weekly_contributions' => max(0, (int) ($entry['weekly_contributions'] ?? 0)),
                    'monthly_contributions' => max(0, (int) ($entry['monthly_contributions'] ?? 0)),
                    'yearly_contributions' => max(0, (int) ($entry['yearly_contributions'] ?? 0)),
                    'total_contributions' => max(0, (int) ($entry['total_contributions'] ?? 0)),
                    'is_maintainer' => $linked !== null,
                    'projects' => array_values($projects),
                ];
            }

            foreach ($projectsByHandle as $key => $info) {
                if (isset($seen[$key])) {
                    continue;
                }
                $handle = $info['github'];
                $developers[] = [
                    'username' => $handle,
                    'display_name' => $info['name'],
                    'avatar_url' => "https://github.com/{$handle}.png",
                    'github_url' => "https://github.com/{$handle}",
                    'weekly_contributions' => 0,
                    'monthly_contributions' => 0,
                    'yearly_contributions' => 0,
                    'total_contributions' => 0,
                    'is_maintainer' => true,
                    'projects' => $info['projects'],
                ];
            }

            return $developers;
        });
    }

    /**
     * Legacy global Syrian GitHub contributors roster (`public/contributors.json`)
     * preserved as a secondary view on `/codex/explore` so no prior feature is lost.
     *
     * @return list<array{
     *     username: string,
     *     avatar_url: string,
     *     github_url: string,
     *     daily_contributions: int,
     *     monthly_contributions: int,
     *     yearly_contributions: int,
     *     total_contributions: int,
     * }>
     */
    public function githubContributors(): array
    {
        return Cache::remember(self::CACHE_KEY_GITHUB_CONTRIBUTORS, self::DEVELOPERS_CACHE_TTL_SECONDS, function (): array {
            $file = public_path('contributors.json');
            $decoded = is_file($file) ? json_decode((string) file_get_contents($file), true) : null;
            if (! is_array($decoded) || ! array_is_list($decoded)) {
                return [];
            }

            $list = [];
            foreach ($decoded as $entry) {
                if (! is_array($entry)) {
                    continue;
                }
                $username = trim((string) ($entry['username'] ?? ''));
                if ($username === '') {
                    continue;
                }
                $list[] = [
                    'username' => $username,
                    'avatar_url' => (string) ($entry['avatar_url'] ?? "https://github.com/{$username}.png"),
                    'github_url' => "https://github.com/{$username}",
                    'daily_contributions' => max(0, (int) ($entry['daily_contributions'] ?? 0)),
                    'monthly_contributions' => max(0, (int) ($entry['monthly_contributions'] ?? 0)),
                    'yearly_contributions' => max(0, (int) ($entry['yearly_contributions'] ?? 0)),
                    'total_contributions' => max(0, (int) ($entry['total_contributions'] ?? 0)),
                ];
            }

            return $list;
        });
    }

    /**
     * Last recorded sync timestamp for the Codex repository contributors snapshot.
     */
    public function contributorsSyncedAt(): ?string
    {
        $doc = $this->contributorsSnapshotDocument();
        $ts = $doc['meta']['synced_at'] ?? null;

        return is_string($ts) && $ts !== '' ? $ts : null;
    }

    public function githubContributorsSyncedAt(): ?string
    {
        $doc = $this->contributorsSnapshotDocument();
        $ts = $doc['meta']['github_synced_at'] ?? null;

        if (is_string($ts) && $ts !== '') {
            return $ts;
        }

        $seedTs = Facts::json('codex-contributors')['meta']['github_synced_at'] ?? null;

        return is_string($seedTs) && $seedTs !== '' ? $seedTs : null;
    }

    /**
     * Paginated developers for GET /api/v1/codex/developers.
     *
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, array{username: string, display_name: string|null, avatar_url: string, github_url: string, weekly_contributions: int, monthly_contributions: int, yearly_contributions: int, total_contributions: int, is_maintainer: bool, projects: list<array{slug: string, name_ar: string, commits: int, weekly_contributions: int|null, monthly_contributions: int|null, yearly_contributions: int|null, role_ar: string|null}>}>
     */
    public function paginateDevelopers(array $filters = []): LengthAwarePaginator
    {
        $developers = $this->developers();

        if (! empty($filters['maintainers_only'])) {
            $developers = array_values(array_filter(
                $developers,
                static fn (array $d): bool => $d['is_maintainer'],
            ));
        }

        if (! empty($filters['q'])) {
            $needle = mb_strtolower(trim((string) $filters['q']));
            $developers = array_values(array_filter(
                $developers,
                static function (array $d) use ($needle): bool {
                    if (str_contains(mb_strtolower($d['username']), $needle)) {
                        return true;
                    }
                    if ($d['display_name'] !== null && str_contains(mb_strtolower($d['display_name']), $needle)) {
                        return true;
                    }
                    foreach ($d['projects'] as $p) {
                        if (str_contains(mb_strtolower($p['name_ar']), $needle)) {
                            return true;
                        }
                    }

                    return false;
                },
            ));
        }

        $metricKey = match ($filters['metric'] ?? 'total') {
            'weekly' => 'weekly_contributions',
            'monthly' => 'monthly_contributions',
            'yearly' => 'yearly_contributions',
            default => 'total_contributions',
        };

        usort($developers, static function (array $a, array $b) use ($metricKey): int {
            if ($a[$metricKey] !== $b[$metricKey]) {
                return $b[$metricKey] <=> $a[$metricKey];
            }

            return $b['total_contributions'] <=> $a['total_contributions'];
        });

        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 24)));
        $page = max(1, (int) ($filters['page'] ?? request()->integer('page', 1)));
        $slice = $page - 1 <= intdiv(count($developers), $perPage)
            ? array_slice($developers, ($page - 1) * $perPage, $perPage)
            : [];

        return new ConcretePaginator(
            $slice,
            count($developers),
            $perPage,
            $page,
            ['path' => request()->url(), 'query' => request()->query()],
        );
    }

    /**
     * Props for `/codex` and `/codex/projects`.
     *
     * @return array<string, mixed>
     */
    public function forHub(): array
    {
        $projects = $this->allProjects();
        $developers = $this->developers();

        $topDevelopers = $developers;
        usort($topDevelopers, static fn (array $a, array $b): int => $b['total_contributions'] <=> $a['total_contributions']);

        $languages = [];
        $lookingCount = 0;
        $totalStars = 0;

        foreach ($projects as $project) {
            if (! empty($project['primary_language'])) {
                $languages[(string) $project['primary_language']] = true;
            }
            if (! empty($project['looking_for_contributors'])) {
                $lookingCount++;
            }
            $totalStars += (int) ($project['stars_count'] ?? 0);
        }

        return [
            'projects' => $projects,
            'community' => $this->community(),
            'top_developers' => array_slice($topDevelopers, 0, 8),
            'stats' => [
                'projects_count' => count($projects),
                'developers_count' => count($developers),
                'looking_for_contributors_count' => $lookingCount,
                'languages_count' => count($languages),
                'total_stars' => $totalStars,
            ],
            'synced_at' => $this->latestSyncedAt($projects),
        ];
    }

    /**
     * Lightweight props for `/codex/projects` without loading contributors or community charter.
     *
     * @return array<string, mixed>
     */
    public function forProjects(): array
    {
        $projects = $this->allProjects();

        return [
            'projects' => $projects,
            'synced_at' => $this->latestSyncedAt($projects),
        ];
    }

    /**
     * Props for `/codex/explore` (Codex/Explore).
     *
     * @return array<string, mixed>
     */
    public function forExplore(): array
    {
        $developers = $this->developers();
        $githubContributors = $this->githubContributors();
        $projects = $this->allProjects();
        $community = $this->community();

        return [
            'developers' => $developers,
            'github_contributors' => $githubContributors,
            'stats' => [
                'developers_count' => count($developers),
                'github_contributors_count' => count($githubContributors),
                'projects_count' => count($projects),
                'maintainers_count' => count(array_filter(
                    $developers,
                    static fn (array $d): bool => $d['is_maintainer'],
                )),
            ],
            'discord_invite_url' => (string) ($community['discord']['invite_url'] ?? 'https://discord.gg/NqE8849VzA'),
            'synced_at' => $this->contributorsSyncedAt(),
            'github_synced_at' => $this->githubContributorsSyncedAt(),
        ];
    }

    /**
     * Props for `/codex/projects/{slug}` (Codex/Show).
     *
     * @return array<string, mixed>|null
     */
    public function forProject(string $slug): ?array
    {
        $project = $this->findProject($slug);
        if ($project === null) {
            return null;
        }

        $community = $this->community();
        $projectContributorsCount = 0;
        foreach ($this->developers() as $developer) {
            foreach ($developer['projects'] as $ref) {
                if ($ref['slug'] === $slug) {
                    $projectContributorsCount++;
                    break;
                }
            }
        }

        return [
            'project' => $project,
            'related' => $this->relatedProjects($project),
            'project_contributors_count' => $projectContributorsCount,
            'discord_invite_url' => (string) ($community['discord']['invite_url'] ?? 'https://discord.gg/NqE8849VzA'),
        ];
    }

    /**
     * Latest modified timestamp for sitemap freshness.
     */
    public function latestUpdatedAt(): ?string
    {
        if (! Schema::hasTable('codex_projects')) {
            return null;
        }

        $ts = CodexProject::published()->max('updated_at');

        return $ts ? (string) $ts : null;
    }

    /**
     * @param  list<array<string, mixed>>  $projects
     * @param  array<string, mixed>  $filters
     * @return list<array<string, mixed>>
     */
    private function filterProjects(array $projects, array $filters): array
    {
        $filtered = array_values(array_filter($projects, static function (array $p) use ($filters): bool {
            if (! empty($filters['category']) && ($p['category'] ?? '') !== $filters['category']) {
                return false;
            }
            if (! empty($filters['status']) && ($p['status'] ?? '') !== $filters['status']) {
                return false;
            }
            if (! empty($filters['language'])) {
                $lang = mb_strtolower((string) $filters['language']);
                $langs = array_map('mb_strtolower', array_filter([
                    $p['primary_language'] ?? null,
                    ...(is_array($p['languages'] ?? null) ? $p['languages'] : []),
                ]));
                if (! in_array($lang, $langs, true)) {
                    return false;
                }
            }
            if (array_key_exists('looking_for_contributors', $filters) && $filters['looking_for_contributors'] !== null) {
                if ((bool) ($p['looking_for_contributors'] ?? false) !== (bool) $filters['looking_for_contributors']) {
                    return false;
                }
            }
            if (array_key_exists('featured', $filters) && $filters['featured'] !== null) {
                if ((bool) ($p['is_featured'] ?? false) !== (bool) $filters['featured']) {
                    return false;
                }
            }
            if (! empty($filters['q'])) {
                $needle = mb_strtolower(trim((string) $filters['q']));
                $haystack = mb_strtolower(implode(' ', array_filter([
                    $p['name'] ?? '',
                    $p['name_ar'] ?? '',
                    $p['tagline_ar'] ?? '',
                    $p['description_ar'] ?? '',
                    $p['github_repo'] ?? '',
                    $p['primary_language'] ?? '',
                    implode(' ', is_array($p['topics'] ?? null) ? $p['topics'] : []),
                ])));
                if (! str_contains($haystack, $needle)) {
                    return false;
                }
            }

            return true;
        }));

        $sort = (string) ($filters['sort'] ?? 'featured');
        usort($filtered, static function (array $a, array $b) use ($sort): int {
            return match ($sort) {
                'stars' => ((int) ($b['stars_count'] ?? 0)) <=> ((int) ($a['stars_count'] ?? 0)),
                'recent' => strcmp((string) ($b['repo_pushed_at'] ?? ''), (string) ($a['repo_pushed_at'] ?? '')),
                'name' => strcmp((string) ($a['name_ar'] ?? ''), (string) ($b['name_ar'] ?? '')),
                default => (((bool) ($b['is_featured'] ?? false)) <=> ((bool) ($a['is_featured'] ?? false)))
                    ?: (((int) ($a['sort_order'] ?? 0)) <=> ((int) ($b['sort_order'] ?? 0)))
                    ?: (((int) ($b['stars_count'] ?? 0)) <=> ((int) ($a['stars_count'] ?? 0))),
            };
        });

        return $filtered;
    }

    /**
     * @param  list<array<string, mixed>>  $projects
     * @return array<string, array{github: string, name: string, projects: list<array{slug: string, name_ar: string, commits: int, weekly_contributions: int, monthly_contributions: int, yearly_contributions: int, role_ar: string|null}>}>
     */
    private function maintainerIndex(array $projects): array
    {
        $index = [];

        foreach ($projects as $project) {
            foreach (is_array($project['maintainers'] ?? null) ? $project['maintainers'] : [] as $maintainer) {
                $handle = trim((string) ($maintainer['github'] ?? ''));
                if ($handle === '') {
                    continue;
                }
                $key = strtolower($handle);
                if (! isset($index[$key])) {
                    $index[$key] = [
                        'github' => $handle,
                        'name' => (string) ($maintainer['name'] ?? $handle),
                        'projects' => [],
                    ];
                }
                $index[$key]['projects'][] = [
                    'slug' => (string) $project['slug'],
                    'name_ar' => (string) $project['name_ar'],
                    'commits' => 0,
                    'weekly_contributions' => 0,
                    'monthly_contributions' => 0,
                    'yearly_contributions' => 0,
                    'role_ar' => isset($maintainer['role_ar']) && $maintainer['role_ar'] !== '' ? (string) $maintainer['role_ar'] : null,
                ];
            }
        }

        return $index;
    }

    /**
     * Prefer the live DB snapshot written by `codex:sync-contributors` (persisted
     * in `site_settings` so it survives blue/green deploys), falling back cleanly
     * to the committed seed `resources/data/codex-contributors.json`.
     *
     * @return array<string, mixed>
     */
    private function contributorsSnapshotDocument(): array
    {
        return Cache::remember(self::CACHE_KEY_CONTRIBUTORS_DOC, self::CACHE_TTL_SECONDS, function (): array {
            try {
                if (Schema::hasTable('site_settings')) {
                    $row = SiteSetting::where('key', SiteSetting::CODEX_CONTRIBUTORS_SNAPSHOT_KEY)->first();
                    if ($row && is_array($row->value) && is_array($row->value['contributors'] ?? null)) {
                        return $row->value;
                    }
                }
            } catch (\Throwable) {
                // Fall back to committed seed file.
            }

            $seed = Facts::json('codex-contributors');

            return is_array($seed) ? $seed : [];
        });
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function contributorsFromSnapshot(): array
    {
        $doc = $this->contributorsSnapshotDocument();
        $list = $doc['contributors'] ?? [];

        return is_array($list) && array_is_list($list) ? $list : [];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function seedProjects(): array
    {
        $raw = Facts::json('codex-projects')['projects'] ?? [];
        if (! is_array($raw)) {
            return [];
        }

        $out = [];
        foreach (array_values($raw) as $i => $item) {
            if (! is_array($item)) {
                continue;
            }
            $out[] = array_merge([
                'id' => $i + 1,
                'status' => 'active',
                'github_repo' => null,
                'github_url' => null,
                'homepage_url' => null,
                'docs_url' => null,
                'license' => null,
                'primary_language' => null,
                'languages' => [],
                'topics' => [],
                'maintainers' => [],
                'stars_count' => 0,
                'forks_count' => 0,
                'open_issues_count' => 0,
                'repo_pushed_at' => null,
                'github_synced_at' => null,
                'looking_for_contributors' => false,
                'contribution_guide_ar' => null,
                'is_featured' => false,
                'is_own_repo' => true,
                'is_hidden' => false,
                'sort_order' => $i + 1,
                'version' => 1,
                'updated_at' => null,
            ], $item);
        }

        return $out;
    }

    /**
     * @param  list<array<string, mixed>>  $projects
     */
    private function latestSyncedAt(array $projects): ?string
    {
        $latest = null;
        foreach ($projects as $project) {
            $ts = $project['github_synced_at'] ?? null;
            if (is_string($ts) && ($latest === null || $ts > $latest)) {
                $latest = $ts;
            }
        }

        if ($latest !== null) {
            return $latest;
        }

        $fallback = Facts::json('codex-projects')['meta']['synced_at'] ?? null;

        return is_string($fallback) && $fallback !== '' ? $fallback : null;
    }
}
