<?php

namespace App\Console\Commands;

use App\Models\CodexProject;
use App\Services\Codex\CodexData;
use App\Services\Codex\CodexRules;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Refresh GitHub repository statistics (stars, forks, open issues, license,
 * primary language, last push date) for published Codex projects.
 *
 * Designed to require zero secrets or extra packages:
 *  - Uses conditional `If-None-Match` (`ETag`) headers cached for 7 days so
 *    unchanged repositories can return HTTP 304.
 *  - Rotates oldest-synced projects first (default limit 40) and stops cleanly
 *    if GitHub reports rate limiting (403/429).
 */
class SyncCodexProjects extends Command
{
    protected $signature = 'codex:sync-projects
        {--limit=40 : Maximum repositories to check in one run}
        {--dry-run : Fetch and report changes without writing to the database}';

    protected $description = 'Refresh Codex open-source project metadata from GitHub REST API with ETag caching';

    private const ETAG_TTL_SECONDS = 604800; // 7 days

    private const ATTEMPT_TTL_SECONDS = 604800;

    /** Auto-disable `looking_for_contributors` when a repo has no push for this many months. */
    private const INACTIVE_CONTRIBUTORS_MONTHS = 12;

    public function handle(CodexData $data): int
    {
        $limit = max(1, min(100, (int) $this->option('limit')));
        $dryRun = (bool) $this->option('dry-run');

        $projects = CodexProject::query()
            ->whereNotNull('github_repo')
            ->where('github_repo', '!=', '')
            ->where('is_hidden', false)
            ->get();

        if ($projects->isEmpty()) {
            $this->info('No Codex projects with a github_repo found.');

            return self::SUCCESS;
        }

        $attemptKeys = $projects->mapWithKeys(fn (CodexProject $project): array => [
            $project->id => 'codex:gh-failed-at:'.$project->id.':'.strtolower((string) $project->github_repo),
        ])->all();
        $lastFailures = Cache::many(array_values($attemptKeys));
        $projects = $projects->sortBy(fn (CodexProject $project): array => [
            max($project->github_synced_at?->timestamp ?? 0, (int) ($lastFailures[$attemptKeys[$project->id]] ?? 0)),
            $project->id,
        ])->take($limit);

        $token = config('services.github.token');
        $updated = 0;
        $unchanged = 0;
        $failed = 0;

        foreach ($projects as $project) {
            $repo = trim((string) $project->github_repo);
            if (! preg_match(CodexRules::GITHUB_REPO_REGEX, $repo)) {
                $failed++;
                $this->recordFailure($attemptKeys[$project->id], $dryRun);
                Log::warning('Codex GitHub sync skipped invalid github_repo', ['id' => $project->id, 'repo' => $repo]);

                continue;
            }
            $etagKey = 'codex:gh-etag:v2:'.$project->id.':'.strtolower($repo);
            $cachedEtag = Cache::get($etagKey);

            $headers = [
                'Accept' => 'application/vnd.github+json',
                'User-Agent' => 'syrian.zone-codex-sync',
            ];
            if (is_string($token) && $token !== '') {
                $headers['Authorization'] = 'Bearer '.$token;
            }
            if ($project->github_synced_at !== null && is_string($cachedEtag) && $cachedEtag !== '') {
                $headers['If-None-Match'] = $cachedEtag;
            }

            try {
                $response = Http::withHeaders($headers)
                    ->timeout(10)
                    ->get("https://api.github.com/repos/{$repo}");
            } catch (\Throwable $e) {
                $failed++;
                $this->recordFailure($attemptKeys[$project->id], $dryRun);
                Log::warning('Codex GitHub sync network error', ['repo' => $repo, 'error' => $e->getMessage()]);

                continue;
            }

            if ($response->status() === 304) {
                $patch = ['github_synced_at' => now()];
                if ($project->looking_for_contributors && $this->shouldDisableContributions($project, $project->repo_pushed_at)) {
                    $patch['looking_for_contributors'] = false;
                }
                if ($dryRun || $this->saveChanges($project, $patch)) {
                    $unchanged++;
                }

                continue;
            }

            if (in_array($response->status(), [403, 429], true)) {
                $this->warn("GitHub rate limit reached at {$repo} (HTTP {$response->status()}); stopping cleanly.");
                break;
            }

            if (! $response->successful()) {
                $failed++;
                $this->recordFailure($attemptKeys[$project->id], $dryRun);
                Log::warning('Codex GitHub sync failed', ['repo' => $repo, 'status' => $response->status()]);

                continue;
            }

            $payload = $response->json();
            if (! is_array($payload)) {
                $failed++;
                $this->recordFailure($attemptKeys[$project->id], $dryRun);

                continue;
            }

            $changes = [
                'stars_count' => (int) ($payload['stargazers_count'] ?? $project->stars_count),
                'forks_count' => (int) ($payload['forks_count'] ?? $project->forks_count),
                'open_issues_count' => (int) ($payload['open_issues_count'] ?? $project->open_issues_count),
                'github_synced_at' => now(),
            ];

            if (! $project->hasCustomGithubUrl() && ! empty($payload['html_url']) && is_string($payload['html_url'])) {
                $changes['github_url'] = $payload['html_url'];
            }
            $pushedAt = $project->repo_pushed_at;
            if (! empty($payload['pushed_at']) && is_string($payload['pushed_at'])) {
                $pushedAt = Carbon::parse($payload['pushed_at']);
                $changes['repo_pushed_at'] = $pushedAt;
            }
            $spdx = $payload['license']['spdx_id'] ?? null;
            if (is_string($spdx) && $spdx !== '' && $spdx !== 'NOASSERTION') {
                $changes['license'] = $spdx;
            }
            if (! $project->primary_language && ! empty($payload['language']) && is_string($payload['language'])) {
                $changes['primary_language'] = $payload['language'];
            }
            if (! empty($payload['archived'])) {
                $changes['status'] = 'archived';
                $changes['looking_for_contributors'] = false;
            } elseif ($project->looking_for_contributors && $this->shouldDisableContributions($project, $pushedAt)) {
                $changes['looking_for_contributors'] = false;
            }

            if (! $dryRun) {
                if (! $this->saveChanges($project, $changes)) {
                    continue;
                }
                $etag = $response->header('ETag');
                if ($etag !== '') {
                    Cache::put($etagKey, $etag, self::ETAG_TTL_SECONDS);
                } else {
                    Cache::forget($etagKey);
                }
            }

            $updated++;
        }

        if (! $dryRun && ($updated > 0 || $unchanged > 0)) {
            $data->forget();
        }

        $this->info("Codex GitHub sync complete: {$updated} updated, {$unchanged} unchanged (304), {$failed} failed.");

        return self::SUCCESS;
    }

    private function shouldDisableContributions(CodexProject $project, ?Carbon $pushedAt): bool
    {
        return $project->status === 'archived'
            || ($pushedAt !== null && $pushedAt->lt(now()->subMonths(self::INACTIVE_CONTRIBUTORS_MONTHS)));
    }

    private function recordFailure(string $key, bool $dryRun): void
    {
        if (! $dryRun) {
            Cache::put($key, now()->timestamp, self::ATTEMPT_TTL_SECONDS);
        }
    }

    /** @param array<string, mixed> $changes */
    private function saveChanges(CodexProject $project, array $changes): bool
    {
        return CodexProject::query()
            ->whereKey($project->id)
            ->where('github_repo', $project->github_repo)
            ->where('version', $project->version)
            ->where('github_synced_at', $project->github_synced_at)
            ->update($changes) > 0;
    }
}
