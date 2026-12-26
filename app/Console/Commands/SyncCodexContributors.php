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
 * Designed to run weekly in production:
 *  - Uses conditional `If-None-Match` (`ETag`) headers cached for 7 days so
 *    unchanged repos return HTTP 304 and reuse their cached contributor rows.
 *  - Reuses cached display names from the existing snapshot and caps brand-new
 *    `/users/{login}` lookups per run.
 *  - Automatically includes new projects added via `/admin/codex`.
 */
class SyncCodexContributors extends Command
{
    protected $signature = 'codex:sync-contributors
        {--limit= : Maximum repositories to scan for a dry run}
        {--dry-run : Fetch and report counts without writing to the database}';

    protected $description = 'Refresh Codex directory repository contributors from GitHub REST API with ETag caching';

    private const ETAG_TTL_SECONDS = 604800; // 7 days

    private const BODY_TTL_SECONDS = 1209600; // 14 days

    private const MAX_NEW_PROFILE_LOOKUPS = 10;

    private const WEEK_SECONDS = 7 * 86400;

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
        $limit = $this->option('limit');
        $dryRun = (bool) $this->option('dry-run');

        $projects = CodexProject::query()
            ->published()
            ->where('is_own_repo', true)
            ->whereNotNull('github_repo')
            ->where('github_repo', '!=', '')
            ->ordered()
            ->get();

        if ($limit !== null && (! ctype_digit($limit) || (int) $limit < 1)) {
            $this->error('--limit must be a positive integer.');

            return self::FAILURE;
        }
        if ($limit !== null && $projects->count() > (int) $limit) {
            if (! $dryRun) {
                $this->error('A limited scan would omit repositories. Use --dry-run or remove --limit to publish a complete snapshot.');

                return self::FAILURE;
            }
            $projects = $projects->take((int) $limit);
        }

        $knownNames = $this->loadKnownDisplayNames();
        $token = config('services.github.token');
        $nowTs = now()->timestamp;
        $weekCutoff = $nowTs - self::WEEK_SECONDS;
        $monthCutoff = $nowTs - 30 * 86400;
        $yearCutoff = $nowTs - 365 * 86400;

        /** @var array<string, array{username: string, display_name: string|null, avatar_url: string, weekly: int, monthly: int, yearly: int, total: int, projects: array<string, array{slug: string, name_ar: string, github_repo: string, commits: int, weekly_contributions: int, monthly_contributions: int, yearly_contributions: int}>}> $byUser */
        $byUser = [];
        $scanned = 0;
        $cachedHits = 0;
        $failed = 0;

        foreach ($projects as $project) {
            $repo = trim((string) $project->github_repo);
            $result = $this->fetchRepoContributors($repo, is_string($token) ? $token : null);

            if ($result['rate_limited']) {
                $this->error("GitHub rate limit reached at {$repo}. The previous snapshot was retained.");

                return self::FAILURE;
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
                $repoWeekly = 0;
                $repoMonthly = 0;
                $repoYearly = 0;
                if ($row['weeks'] !== []) {
                    foreach ($row['weeks'] as $w) {
                        $c = (int) ($w['c'] ?? 0);
                        $start = (int) ($w['w'] ?? 0);
                        if ($c <= 0) {
                            continue;
                        }
                        $repoTotal += $c;
                        // GitHub reports whole weeks starting Sunday at 00:00 UTC.
                        $end = $start + self::WEEK_SECONDS;
                        if ($start > $nowTs) {
                            continue;
                        }
                        if ($end > $weekCutoff) {
                            $repoWeekly += $c;
                        }
                        if ($end > $monthCutoff) {
                            $repoMonthly += $c;
                        }
                        if ($end > $yearCutoff) {
                            $repoYearly += $c;
                        }
                    }
                } else {
                    $repoTotal = max(0, (int) $row['total']);
                }

                if ($repoTotal <= 0) {
                    continue;
                }

                $byUser[$key]['total'] += $repoTotal;
                $byUser[$key]['weekly'] += $repoWeekly;
                $byUser[$key]['monthly'] += $repoMonthly;
                $byUser[$key]['yearly'] += $repoYearly;
                $slug = (string) $project->slug;
                $existing = $byUser[$key]['projects'][$slug] ?? [];
                $byUser[$key]['projects'][$slug] = [
                    'slug' => $slug,
                    'name_ar' => (string) $project->name_ar,
                    'github_repo' => $repo,
                    'commits' => ($existing['commits'] ?? 0) + $repoTotal,
                    'weekly_contributions' => ($existing['weekly_contributions'] ?? 0) + $repoWeekly,
                    'monthly_contributions' => ($existing['monthly_contributions'] ?? 0) + $repoMonthly,
                    'yearly_contributions' => ($existing['yearly_contributions'] ?? 0) + $repoYearly,
                ];
            }
        }

        if ($failed > 0) {
            $this->error("Contributor stats could not be read for {$failed} repos. The previous snapshot was retained.");

            return self::FAILURE;
        }

        // Resolve display names for newly discovered contributors (capped per run).
        $lookups = 0;
        foreach ($byUser as &$entry) {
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
            'Codex contributors sync complete: %d contributors across %d repos (%d cached 304).',
            count($contributors),
            $scanned,
            $cachedHits,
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
                if (! is_array($payload) || ! array_is_list($payload)) {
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

        Log::warning('Codex contributor stats are still being computed by GitHub', ['repo' => $repo]);

        return ['entries' => [], 'cached' => false, 'error' => true, 'rate_limited' => false];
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
