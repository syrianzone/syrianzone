<?php

namespace App\Services\Edge;

use App\Jobs\PurgeCloudflareUrlsJob;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Runtime Cloudflare edge cache invalidation for public HTML and API routes.
 *
 * Rapid admin/content writes are debounced via a cache-backed pending URL set
 * and flushed asynchronously by {@see PurgeCloudflareUrlsJob} in batches of up
 * to 30 URLs (Cloudflare's per-request `files` purge limit). Failures are logged
 * and never propagate to the caller.
 */
final class CloudflareEdgePurge
{
    public const PENDING_URLS_KEY = 'cloudflare:purge:pending_urls';

    public const SCHEDULED_KEY = 'cloudflare:purge:scheduled';

    public const LOCK_KEY = 'cloudflare:purge:lock';

    public const DEBOUNCE_SECONDS = 5;

    public const MAX_BATCH_SIZE = 30;

    private const API_BASE = 'https://api.cloudflare.com/client/v4';

    /**
     * Convenience entrypoint for cache-invalidation helpers.
     *
     * @param  list<string>  $paths
     */
    public static function purgePaths(array $paths): void
    {
        try {
            app(self::class)->queuePaths($paths);
        } catch (Throwable $e) {
            Log::warning('Cloudflare edge cache purge queueing failed.', [
                'error' => $e->getMessage(),
                'paths' => $paths,
            ]);
        }
    }

    public function isEnabled(): bool
    {
        return (bool) config('services.cloudflare.purge_enabled', false)
            && $this->zoneId() !== ''
            && $this->apiToken() !== '';
    }

    /**
     * Queue relative paths (or full URLs) for debounced edge purge.
     *
     * @param  list<string>  $paths
     */
    public function queuePaths(array $paths): void
    {
        if (! $this->isEnabled() || $paths === []) {
            return;
        }

        $urls = $this->normalizePaths($paths);
        if ($urls === []) {
            return;
        }

        $enqueue = function () use ($urls): void {
            $existing = Cache::get(self::PENDING_URLS_KEY, []);
            $merged = array_values(array_unique([
                ...(is_array($existing) ? array_filter($existing, 'is_string') : []),
                ...$urls,
            ]));

            Cache::put(self::PENDING_URLS_KEY, $merged, 300);

            if (Cache::add(self::SCHEDULED_KEY, true, self::DEBOUNCE_SECONDS + 15)) {
                PurgeCloudflareUrlsJob::dispatch()->delay(now()->addSeconds(self::DEBOUNCE_SECONDS));
            }
        };

        try {
            Cache::lock(self::LOCK_KEY, 5)->block(2, $enqueue);
        } catch (Throwable) {
            // Fallback without lock if lock store is momentarily unavailable.
            $enqueue();
        }
    }

    /**
     * Drain all queued pending URLs and send purge requests to Cloudflare.
     *
     * Any failed batches are merged back into the pending set so the queued job
     * retry (or the next write) can re-attempt them without ever failing the
     * original content write.
     *
     * @throws \RuntimeException when one or more batches fail, so the queued job retries.
     */
    public function drainAndPurge(): void
    {
        if (! $this->isEnabled()) {
            return;
        }

        $urls = [];

        $drain = static function () use (&$urls): void {
            $pending = Cache::pull(self::PENDING_URLS_KEY, []);
            Cache::forget(self::SCHEDULED_KEY);
            $urls = is_array($pending) ? array_values(array_filter($pending, 'is_string')) : [];
        };

        try {
            Cache::lock(self::LOCK_KEY, 5)->block(2, $drain);
        } catch (Throwable) {
            $drain();
        }

        if ($urls === []) {
            return;
        }

        $failed = $this->purgeUrlsNow($urls);
        if ($failed !== []) {
            $requeue = static function () use ($failed): void {
                $existing = Cache::get(self::PENDING_URLS_KEY, []);
                $merged = array_values(array_unique([
                    ...(is_array($existing) ? array_filter($existing, 'is_string') : []),
                    ...$failed,
                ]));
                Cache::put(self::PENDING_URLS_KEY, $merged, 300);
            };

            try {
                Cache::lock(self::LOCK_KEY, 5)->block(2, $requeue);
            } catch (Throwable) {
                $requeue();
            }

            throw new \RuntimeException(sprintf('Cloudflare edge cache purge failed for %d URL(s).', count($failed)));
        }
    }

    /**
     * Immediately purge absolute URLs in Cloudflare-compliant batches (<= 30).
     *
     * @param  list<string>  $urls
     * @return list<string> URLs whose batch failed to purge.
     */
    public function purgeUrlsNow(array $urls): array
    {
        if (! $this->isEnabled()) {
            return [];
        }

        $unique = array_values(array_unique(array_filter(
            array_map('trim', $urls),
            static fn (string $url): bool => $url !== '',
        )));

        if ($unique === []) {
            return [];
        }

        $endpoint = self::API_BASE.'/zones/'.$this->zoneId().'/purge_cache';
        $token = $this->apiToken();
        $failed = [];

        foreach (array_chunk($unique, self::MAX_BATCH_SIZE) as $batch) {
            try {
                $response = Http::withToken($token)
                    ->acceptJson()
                    ->timeout(5)
                    ->connectTimeout(3)
                    ->post($endpoint, ['files' => $batch]);

                if (! $response->successful() || $response->json('success') !== true) {
                    $failed = [...$failed, ...$batch];
                    Log::warning('Cloudflare edge cache purge returned non-success response.', [
                        'status' => $response->status(),
                        'count' => count($batch),
                        'errors' => $response->json('errors'),
                    ]);
                }
            } catch (Throwable $e) {
                $failed = [...$failed, ...$batch];
                Log::warning('Cloudflare edge cache purge request failed.', [
                    'error' => $e->getMessage(),
                    'count' => count($batch),
                ]);
            }
        }

        return $failed;
    }

    /**
     * Convert relative paths into canonical absolute URLs.
     *
     * @param  list<string>  $paths
     * @return list<string>
     */
    public function normalizePaths(array $paths): array
    {
        $base = rtrim((string) config('seo.base_url', config('app.url', 'https://syrian.zone')), '/');
        $urls = [];

        foreach ($paths as $path) {
            $trimmed = trim($path);
            if ($trimmed === '') {
                continue;
            }

            if (preg_match('/^https?:\/\//i', $trimmed)) {
                $urls[] = $trimmed;

                continue;
            }

            $normalizedPath = '/'.ltrim($trimmed, '/');
            $urls[] = $normalizedPath === '/' ? $base.'/' : $base.$normalizedPath;
        }

        return array_values(array_unique($urls));
    }

    private function zoneId(): string
    {
        return trim((string) config('services.cloudflare.zone_id', ''));
    }

    private function apiToken(): string
    {
        return trim((string) config('services.cloudflare.api_token', ''));
    }
}
