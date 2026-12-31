<?php

namespace App\Console\Commands;

use App\Models\AbroadResource;
use App\Support\Security\SafeRemoteImageFetcher;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;

/**
 * Opens every active resource of the Syrians-abroad directory and records
 * whether its link still answers. Scheduled monthly (routes/console.php).
 *
 * - ok:      the page answered (2xx after redirects).
 * - blocked: the site refuses automated requests (401, 403, 429, 503: bot
 *            walls such as Cloudflare). A person opens it in a browser.
 * - broken:      the site answered with an error (404, 410, 500, ...).
 * - unreachable: no answer at all (timeout, DNS, TLS). Some government sites
 *                answer browsers but not this server; a person checks them.
 *
 * It records, it never hides: a resource stays public until an editor acts on
 * the result in the admin queue.
 */
class CheckAbroadLinks extends Command
{
    protected $signature = 'abroad:check-links {--slug=* : Check only these resources}';

    protected $description = 'Check that every link in the Syrians-abroad directory still answers';

    private const BLOCKED = [401, 403, 429, 503];

    private const HEAD_FALLBACK_STATUSES = [400, 403, 405, 501];

    private const MAX_RESPONSE_BYTES = 1_048_576;

    private const USER_AGENT = 'Mozilla/5.0 (compatible; SyrianZoneLinkCheck/1.0; +https://syrian.zone/abroad)';

    public function handle(): int
    {
        $query = AbroadResource::active()->ordered();
        $slugs = (array) $this->option('slug');
        if ($slugs !== []) {
            $query->whereIn('slug', $slugs);
        }

        $counts = ['ok' => 0, 'blocked' => 0, 'broken' => 0, 'unreachable' => 0];

        foreach ($query->get() as $resource) {
            [$status, $code] = $this->check($resource->url);
            $resource->forceFill([
                'link_status' => $status,
                'link_http_status' => $code,
                'link_checked_at' => now(),
            ])->save();

            $counts[$status]++;
            if ($status !== 'ok') {
                $this->line(sprintf('%-11s %s %s', $status, $code ?? '---', $resource->url));
            }
        }

        $this->info(sprintf(
            'ok: %d, blocked: %d, broken: %d, unreachable: %d',
            $counts['ok'], $counts['blocked'], $counts['broken'], $counts['unreachable'],
        ));

        return self::SUCCESS;
    }

    /**
     * Validate and pin each hop to public IPs only (no SSRF via private/reserved
     * addresses or redirects to internal services).
     *
     * @return array{0: 'ok'|'blocked'|'broken'|'unreachable', 1: int|null}
     */
    private function check(string $url): array
    {
        $guard = app(SafeRemoteImageFetcher::class);
        $current = $url;

        for ($hop = 0; $hop <= 6; $hop++) {
            $target = $guard->resolvePublicHttpTarget($current);
            if ($target === null) {
                return ['unreachable', null];
            }

            try {
                $curlOptions = [];
                if ($target['resolve'] !== null && defined('CURLOPT_RESOLVE')) {
                    $curlOptions[CURLOPT_RESOLVE] = [$target['resolve']];
                }

                $baseHeaders = [
                    'User-Agent' => self::USER_AGENT,
                    'Accept-Language' => 'ar,en;q=0.8',
                ];

                $headOptions = $curlOptions !== [] ? ['curl' => $curlOptions] : [];

                $response = Http::withHeaders($baseHeaders)
                    ->timeout(20)
                    ->connectTimeout(10)
                    ->withoutRedirecting()
                    ->withOptions($headOptions)
                    ->head($target['url']);

                if (in_array($response->status(), self::HEAD_FALLBACK_STATUSES, true)) {
                    $getCurlOptions = $curlOptions;
                    if (defined('CURLOPT_PROGRESSFUNCTION') && defined('CURLOPT_NOPROGRESS')) {
                        $maxBytes = self::MAX_RESPONSE_BYTES;
                        $getCurlOptions[CURLOPT_NOPROGRESS] = false;
                        $getCurlOptions[CURLOPT_PROGRESSFUNCTION] = static function (
                            mixed $resource,
                            int|float $downloadSize,
                            int|float $downloaded,
                        ) use ($maxBytes): int {
                            return ($downloadSize > $maxBytes || $downloaded > $maxBytes) ? 1 : 0;
                        };
                    }

                    $response = Http::withHeaders($baseHeaders + [
                        'Range' => 'bytes=0-65535',
                    ])
                        ->timeout(20)
                        ->connectTimeout(10)
                        ->withoutRedirecting()
                        ->withOptions($getCurlOptions !== [] ? ['curl' => $getCurlOptions] : [])
                        ->get($target['url']);
                }
            } catch (\Throwable) {
                return ['unreachable', null];
            }

            $code = $response->status();

            if ($code >= 300 && $code < 400 && $hop < 6) {
                $location = trim((string) $response->header('Location'));
                if ($location === '') {
                    return ['broken', $code];
                }
                $current = $this->resolveRedirectUrl($target['url'], $location);
                if ($current === null) {
                    return ['unreachable', null];
                }

                continue;
            }

            return match (true) {
                $response->successful() => ['ok', $code],
                in_array($code, self::BLOCKED, true) => ['blocked', $code],
                default => ['broken', $code],
            };
        }

        return ['unreachable', null];
    }

    private function resolveRedirectUrl(string $baseUrl, string $location): ?string
    {
        if (preg_match('/^https?:\/\//i', $location)) {
            return $location;
        }

        $base = parse_url($baseUrl);
        if (! is_array($base) || empty($base['scheme']) || empty($base['host'])) {
            return null;
        }

        $origin = $base['scheme'].'://'.$base['host'].(isset($base['port']) ? ':'.$base['port'] : '');

        if (str_starts_with($location, '//')) {
            return $base['scheme'].':'.$location;
        }

        if (str_starts_with($location, '/')) {
            return $origin.$location;
        }

        $basePath = $base['path'] ?? '/';
        $dir = rtrim(substr($basePath, 0, (int) strrpos($basePath, '/') + 1), '/');

        return $origin.$dir.'/'.$location;
    }
}
