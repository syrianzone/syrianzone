<?php

namespace App\Console\Commands;

use App\Models\AbroadResource;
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
     * @return array{0: 'ok'|'blocked'|'broken'|'unreachable', 1: int|null}
     */
    private function check(string $url): array
    {
        try {
            $response = Http::withHeaders([
                'User-Agent' => self::USER_AGENT,
                'Accept-Language' => 'ar,en;q=0.8',
            ])->timeout(20)->connectTimeout(10)->withOptions(['allow_redirects' => ['max' => 6]])->get($url);
        } catch (\Throwable) {
            return ['unreachable', null];
        }

        $code = $response->status();

        return match (true) {
            $response->successful() => ['ok', $code],
            in_array($code, self::BLOCKED, true) => ['blocked', $code],
            default => ['broken', $code],
        };
    }
}
