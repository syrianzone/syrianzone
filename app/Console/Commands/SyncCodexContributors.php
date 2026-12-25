<?php

namespace App\Console\Commands;

use App\Models\CodexProject;
use App\Models\SiteSetting;
use App\Services\Codex\CodexData;
use App\Support\Facts;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Aggregate real public commit contributions across the Syrian open-source
 * repositories listed in `codex_projects` (where `is_own_repo = true`) and
 * persist the refreshed snapshot in `site_settings`.
 *
 * Designed to run weekly on production with zero manual tokens/secrets:
 *  - Uses conditional `If-None-Match` (`ETag`) headers cached for 7 days so
 *    unchanged repos return HTTP 304 and reuse their cached contributor rows
 *    without consuming GitHub's unauthenticated 60 req/hr quota.
 *  - Reuses cached display names from the existing snapshot and caps brand-new
 *    `/users/{login}` lookups per run.
 *  - Automatically includes new projects added via `/admin/codex`.
 */
class SyncCodexContributors extends Command
{
    protected $signature = 'codex:sync-contributors
        {--limit=40 : Maximum repositories to scan in one run}
        {--dry-run : Fetch and report counts without writing to the database}';

    protected $description = 'Refresh Codex directory repository contributors from GitHub REST API with ETag caching';

    private const ETAG_TTL_SECONDS = 604800; // 7 days

    private const BODY_TTL_SECONDS = 1209600; // 14 days

    private const MAX_NEW_PROFILE_LOOKUPS = 10;

    /** @var list<string> */
    private const BOT_USERNAMES = [
        'dependabot',
        'dependabot-preview',
        'github-actions',
        'renovate',
        'renovate-bot',
        'allcontributors',
        'codecov',
        'greenkeeper',
        'snyk-bot',
        'imgbot',
        'mergify',
        'actions-user',
        'pre-commit-ci',
        'copilot',
        'copilot-swe-agent',
        'claude',
    ];

    public function handle(CodexData $data): int
    {
        $limit = max(1, min(100, (int) $this->option('limit')));
        $dryRun = (bool) $this->option('dry-run');

        $projects = CodexProject::query()
            ->published()
            ->where('is_own_repo', true)
            ->whereNotNull('github_repo')
            ->where('github_repo', '!=', '')
            ->ordered()
            ->limit($limit)
            ->get();

        if ($projects->isEmpty()) {
            $this->info('No published Codex projects with is_own_repo=true found.');

            return self::SUCCESS;
        }

        $knownNames = $this->loadKnownDisplayNames();
        $token = config('services.github.token');
        $nowTs = now()->timestamp;
        $weekCutoff = $nowTs - 7 * 86400;
        $monthCutoff = $nowTs - 30 * 86400;
        $yearCutoff = $nowTs - 365 * 86400;

        /** @var array<string, array{username: string, display_name: string|null, avatar_url: string, weekly: int, monthly: int, yearly: int, total: int, projects: array<string, array{slug: string, name_ar: string, commits: int}>}> $byUser */
        $byUser = [];
        $scanned = 0;
        $cachedHits = 0;
        $failed = 0;
        $rateLimited = false;

        foreach ($projects as $project) {
            $repo = trim((string) $project->github_repo);
            $result = $this->fetchRepoContributors($repo, is_string($token) ? $token : null);

            if ($result['rate_limited']) {
                $rateLimited = true;
                $this->warn("GitHub rate limit reached at {$repo}; aborting snapshot write to avoid partial data.");
                break;
            }

            if ($result['error']) {
                $failed++;

                continue;
            }

            if ($result['cached']) {
                $cachedHits++;
            }

            $scanned++;

            foreach ($result['entries'] as $row) {
                $login = (string) $row['login'];
                if ($this->isBot($login, $row['type'])) {
                    continue;
                }

                $key = strtolower($login);
                if (! isset($byUser[$key])) {
                    $byUser[$key] = [
                        'username' => $login,
                        'display_name' => $knownNames[$key] ?? null,
                        'avatar_url' => $row['avatar_url'] !== '' ? $row['avatar_url'] : "https://github.com/{$login}.png",
                        'weekly' => 0,
                        'monthly' => 0,
                        'yearly' => 0,
                        'total' => 0,
                        'projects' => [],
                    ];
                }

                $repoTotal = 0;
                if ($row['weeks'] !== []) {
                    foreach ($row['weeks'] as $w) {
                        $c = (int) ($w['c'] ?? 0);
                        $ts = (int) ($w['w'] ?? 0);
                        if ($c <= 0) {
                            continue;
                        }
                        $repoTotal += $c;
                        if ($ts >= $weekCutoff) {
                            $byUser[$key]['weekly'] += $c;
                        }
                        if ($ts >= $monthCutoff) {
                            $byUser[$key]['monthly'] += $c;
                        }
                        if ($ts >= $yearCutoff) {
                            $byUser[$key]['yearly'] += $c;
                        }
                    }
                } else {
                    $repoTotal = max(0, (int) $row['total']);
                }

                if ($repoTotal <= 0) {
                    continue;
                }

                $byUser[$key]['total'] += $repoTotal;
                $slug = (string) $project->slug;
                $byUser[$key]['projects'][$slug] = [
                    'slug' => $slug,
                    'name_ar' => (string) $project->name_ar,
                    'commits' => ($byUser[$key]['projects'][$slug]['commits'] ?? 0) + $repoTotal,
                ];
            }
        }

        if ($rateLimited || $scanned === 0) {
            return $rateLimited ? self::SUCCESS : self::FAILURE;
        }

        // Resolve display names for newly discovered contributors (capped per run).
        $lookups = 0;
        foreach ($byUser as $key => &$entry) {
            if ($entry['display_name'] !== null || $lookups >= self::MAX_NEW_PROFILE_LOOKUPS) {
                continue;
            }
            $name = $this->fetchUserDisplayName($entry['username'], is_string($token) ? $token : null);
            $lookups++;
            if ($name !== null) {
                $entry['display_name'] = $name;
            }
        }
        unset($entry);

        $contributors = [];
        foreach ($byUser as $entry) {
            if ($entry['total'] <= 0) {
                continue;
            }
            $projectRefs = array_values($entry['projects']);
            usort($projectRefs, static fn (array $a, array $b): int => $b['commits'] <=> $a['commits']);

            $contributors[] = [
                'username' => $entry['username'],
                'display_name' => $entry['display_name'],
                'avatar_url' => $entry['avatar_url'],
                'weekly_contributions' => $entry['weekly'],
                'monthly_contributions' => $entry['monthly'],
                'yearly_contributions' => $entry['yearly'],
                'total_contributions' => $entry['total'],
                'projects' => $projectRefs,
            ];
        }

        usort($contributors, static function (array $a, array $b): int {
            if ($a['total_contributions'] !== $b['total_contributions']) {
                return $b['total_contributions'] <=> $a['total_contributions'];
            }

            return strcasecmp($a['username'], $b['username']);
        });

        $githubSyncedAt = $this->preserveGithubSyncedAt();

        $snapshot = [
            'meta' => [
                'version' => 1,
                'synced_at' => now()->utc()->toIso8601ZuluString(),
                'projects_scanned' => $scanned,
                'contributors_count' => count($contributors),
                'source' => 'codex-projects-github-rest',
                ...($githubSyncedAt !== null ? ['github_synced_at' => $githubSyncedAt] : []),
            ],
            'contributors' => $contributors,
        ];

        if (! $dryRun) {
            SiteSetting::updateOrCreate(
                ['key' => SiteSetting::CODEX_CONTRIBUTORS_SNAPSHOT_KEY],
                ['value' => $snapshot],
            );
            $data->forget();
        }

        $this->info(sprintf(
            'Codex contributors sync complete: %d contributors across %d repos (%d cached 304, %d failed).',
            count($contributors),
            $scanned,
            $cachedHits,
            $failed,
        ));

        return self::SUCCESS;
    }

    /**
     * @return array{entries: list<array{login: string, type: string, avatar_url: string, total: int, weeks: list<array{w: int, c: int}>}>, cached: bool, error: bool, rate_limited: bool}
     */
    private function fetchRepoContributors(string $repo, ?string $token): array
    {
        $slugKey = strtolower($repo);
        $etagKey = 'codex:gh-contrib-etag:'.$slugKey;
        $bodyKey = 'codex:gh-contrib-body:'.$slugKey;
        $cachedEtag = Cache::get($etagKey);
        $cachedBody = Cache::get($bodyKey);

        $headers = $this->githubHeaders($token);
        if (is_string($cachedEtag) && $cachedEtag !== '' && is_array($cachedBody)) {
            $headers['If-None-Match'] = $cachedEtag;
        }

        $url = "https://api.github.com/repos/{$repo}/stats/contributors";

        for ($attempt = 0; $attempt < 2; $attempt++) {
            try {
                $response = Http::withHeaders($headers)->timeout(12)->get($url);
            } catch (\Throwable $e) {
                Log::warning('Codex contributors sync network error', ['repo' => $repo, 'error' => $e->getMessage()]);

                return ['entries' => [], 'cached' => false, 'error' => true, 'rate_limited' => false];
            }

            if ($response->status() === 304 && is_array($cachedBody)) {
                return ['entries' => $cachedBody, 'cached' => true, 'error' => false, 'rate_limited' => false];
            }

            if (in_array($response->status(), [403, 429], true)) {
                return ['entries' => [], 'cached' => false, 'error' => true, 'rate_limited' => true];
            }

            if ($response->status() === 202) {
                if ($attempt === 0) {
                    sleep(2);

                    continue;
                }
                break;
            }

            if ($response->status() === 204) {
                return ['entries' => [], 'cached' => false, 'error' => false, 'rate_limited' => false];
            }

            if ($response->successful()) {
                $payload = $response->json();
                if (! is_array($payload)) {
                    return ['entries' => [], 'cached' => false, 'error' => true, 'rate_limited' => false];
                }

                $entries = $this->normalizeStatsPayload($payload);
                $etag = $response->header('ETag');
                if ($etag !== '') {
                    Cache::put($etagKey, $etag, self::ETAG_TTL_SECONDS);
                    Cache::put($bodyKey, $entries, self::BODY_TTL_SECONDS);
                }

                return ['entries' => $entries, 'cached' => false, 'error' => false, 'rate_limited' => false];
            }

            Log::warning('Codex contributors stats failed', ['repo' => $repo, 'status' => $response->status()]);

            return ['entries' => [], 'cached' => false, 'error' => true, 'rate_limited' => false];
        }

        // Fallback when GitHub keeps returning HTTP 202 for stats computation.
        try {
            $fallback = Http::withHeaders($this->githubHeaders($token))
                ->timeout(12)
                ->get("https://api.github.com/repos/{$repo}/contributors", ['per_page' => 100]);
        } catch (\Throwable $e) {
            Log::warning('Codex contributors fallback network error', ['repo' => $repo, 'error' => $e->getMessage()]);

            return ['entries' => [], 'cached' => false, 'error' => true, 'rate_limited' => false];
        }

        if (in_array($fallback->status(), [403, 429], true)) {
            return ['entries' => [], 'cached' => false, 'error' => true, 'rate_limited' => true];
        }

        if (! $fallback->successful() || ! is_array($fallback->json())) {
            return ['entries' => [], 'cached' => false, 'error' => true, 'rate_limited' => false];
        }

        $entries = [];
        foreach ($fallback->json() as $row) {
            if (! is_array($row) || empty($row['login'])) {
                continue;
            }
            $entries[] = [
                'login' => (string) $row['login'],
                'type' => (string) ($row['type'] ?? 'User'),
                'avatar_url' => (string) ($row['avatar_url'] ?? ''),
                'total' => max(0, (int) ($row['contributions'] ?? 0)),
                'weeks' => [],
            ];
        }

        return ['entries' => $entries, 'cached' => false, 'error' => false, 'rate_limited' => false];
    }

    /**
     * @param  array<mixed>  $payload
     * @return list<array{login: string, type: string, avatar_url: string, total: int, weeks: list<array{w: int, c: int}>}>
     */
    private function normalizeStatsPayload(array $payload): array
    {
        $entries = [];
        foreach ($payload as $row) {
            if (! is_array($row)) {
                continue;
            }
            $author = $row['author'] ?? null;
            if (! is_array($author) || empty($author['login'])) {
                continue;
            }
            $weeks = [];
            foreach (is_array($row['weeks'] ?? null) ? $row['weeks'] : [] as $w) {
                if (! is_array($w)) {
                    continue;
                }
                $c = (int) ($w['c'] ?? 0);
                if ($c > 0) {
                    $weeks[] = ['w' => (int) ($w['w'] ?? 0), 'c' => $c];
                }
            }
            $entries[] = [
                'login' => (string) $author['login'],
                'type' => (string) ($author['type'] ?? 'User'),
                'avatar_url' => (string) ($author['avatar_url'] ?? ''),
                'total' => max(0, (int) ($row['total'] ?? 0)),
                'weeks' => $weeks,
            ];
        }

        return $entries;
    }

    private function fetchUserDisplayName(string $login, ?string $token): ?string
    {
        try {
            $response = Http::withHeaders($this->githubHeaders($token))
                ->timeout(8)
                ->get("https://api.github.com/users/{$login}");
            if (! $response->successful()) {
                return null;
            }
            $name = $response->json('name');

            return is_string($name) && trim($name) !== '' ? trim($name) : null;
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * @return array<string, string>
     */
    private function loadKnownDisplayNames(): array
    {
        $names = [];
        $seed = Facts::json('codex-contributors');
        foreach (is_array($seed['contributors'] ?? null) ? $seed['contributors'] : [] as $entry) {
            if (is_array($entry) && ! empty($entry['username']) && is_string($entry['display_name'] ?? null) && trim($entry['display_name']) !== '') {
                $names[strtolower((string) $entry['username'])] = trim($entry['display_name']);
            }
        }

        try {
            $row = SiteSetting::where('key', SiteSetting::CODEX_CONTRIBUTORS_SNAPSHOT_KEY)->first();
            $stored = is_array($row?->value['contributors'] ?? null) ? $row->value['contributors'] : [];
            foreach ($stored as $entry) {
                if (is_array($entry) && ! empty($entry['username']) && is_string($entry['display_name'] ?? null) && trim($entry['display_name']) !== '') {
                    $names[strtolower((string) $entry['username'])] = trim($entry['display_name']);
                }
            }
        } catch (\Throwable) {
            // Ignore DB errors when loading cached names.
        }

        return $names;
    }

    private function preserveGithubSyncedAt(): ?string
    {
        try {
            $row = SiteSetting::where('key', SiteSetting::CODEX_CONTRIBUTORS_SNAPSHOT_KEY)->first();
            $stored = $row?->value['meta']['github_synced_at'] ?? null;
            if (is_string($stored) && $stored !== '') {
                return $stored;
            }
        } catch (\Throwable) {
            // Fall through to seed.
        }

        $seed = Facts::json('codex-contributors')['meta']['github_synced_at'] ?? null;

        return is_string($seed) && $seed !== '' ? $seed : null;
    }

    private function isBot(string $login, string $type): bool
    {
        if ($type !== '' && $type !== 'User') {
            return true;
        }
        $lower = strtolower($login);
        if (str_ends_with($lower, '[bot]') || str_ends_with($lower, '-bot')) {
            return true;
        }

        return in_array($lower, self::BOT_USERNAMES, true);
    }

    /**
     * @return array<string, string>
     */
    private function githubHeaders(?string $token): array
    {
        $headers = [
            'Accept' => 'application/vnd.github+json',
            'User-Agent' => 'syrian.zone-codex-sync',
        ];
        if (is_string($token) && $token !== '') {
            $headers['Authorization'] = 'Bearer '.$token;
        }

        return $headers;
    }
}
