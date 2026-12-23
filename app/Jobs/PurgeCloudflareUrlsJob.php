<?php

namespace App\Jobs;

use App\Services\Edge\CloudflareEdgePurge;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Drains the debounced pending URL set and purges them from Cloudflare's edge cache.
 */
final class PurgeCloudflareUrlsJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 2;

    /** @var list<int> */
    public array $backoff = [10, 30];

    public int $timeout = 30;

    public function handle(CloudflareEdgePurge $purge): void
    {
        $purge->drainAndPurge();
    }
}
