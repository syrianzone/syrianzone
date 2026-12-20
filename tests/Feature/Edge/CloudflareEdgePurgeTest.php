<?php

use App\Jobs\PurgeCloudflareUrlsJob;
use App\Models\SiteSetting;
use App\Services\Edge\CloudflareEdgePurge;
use App\Services\Jobs\JobDirectory;
use App\Services\Transit\TransitCache;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;

beforeEach(function () {
    Cache::flush();
    config([
        'seo.base_url' => 'https://syrian.zone',
        'services.cloudflare.purge_enabled' => false,
        'services.cloudflare.zone_id' => null,
        'services.cloudflare.api_token' => null,
    ]);
});

test('edge purge is a clean no-op when disabled or credentials are missing', function () {
    Queue::fake();
    Http::fake();

    CloudflareEdgePurge::purgePaths(['/', '/mishwar']);

    Queue::assertNothingPushed();
    Http::assertNothingSent();

    // Enabled without credentials is still a no-op.
    config([
        'services.cloudflare.purge_enabled' => true,
        'services.cloudflare.zone_id' => 'zone-123',
        'services.cloudflare.api_token' => '',
    ]);

    CloudflareEdgePurge::purgePaths(['/']);
    app(CloudflareEdgePurge::class)->drainAndPurge();

    Queue::assertNothingPushed();
    Http::assertNothingSent();
});

test('rapid admin writes coalesce into a single debounced purge job with deduplicated urls', function () {
    Queue::fake();

    config([
        'services.cloudflare.purge_enabled' => true,
        'services.cloudflare.zone_id' => 'zone-123',
        'services.cloudflare.api_token' => 'cf-token-secret',
    ]);

    CloudflareEdgePurge::purgePaths(['/', '/mishwar']);
    CloudflareEdgePurge::purgePaths(['/mishwar', '/jobs', 'https://syrian.zone/promises']);

    Queue::assertPushed(PurgeCloudflareUrlsJob::class, 1);

    $pending = Cache::get(CloudflareEdgePurge::PENDING_URLS_KEY);
    expect($pending)->toBe([
        'https://syrian.zone/',
        'https://syrian.zone/mishwar',
        'https://syrian.zone/jobs',
        'https://syrian.zone/promises',
    ]);
});

test('purge job drains pending urls and calls cloudflare in batches of at most 30', function () {
    Queue::fake();
    Http::fake([
        'https://api.cloudflare.com/client/v4/zones/zone-abc/purge_cache' => Http::response(['success' => true], 200),
    ]);

    config([
        'services.cloudflare.purge_enabled' => true,
        'services.cloudflare.zone_id' => 'zone-abc',
        'services.cloudflare.api_token' => 'cf-token-123',
    ]);

    $paths = array_map(static fn (int $i): string => "/places/{$i}", range(1, 35));
    CloudflareEdgePurge::purgePaths($paths);

    Queue::assertPushed(PurgeCloudflareUrlsJob::class, 1);

    (new PurgeCloudflareUrlsJob)->handle(app(CloudflareEdgePurge::class));

    $batches = [];
    Http::assertSentCount(2);
    Http::assertSent(function (Request $request) use (&$batches): bool {
        if ($request->url() !== 'https://api.cloudflare.com/client/v4/zones/zone-abc/purge_cache') {
            return false;
        }
        if ($request->header('Authorization') !== ['Bearer cf-token-123']) {
            return false;
        }
        $files = $request['files'] ?? [];
        $batches[] = count($files);

        return count($files) <= CloudflareEdgePurge::MAX_BATCH_SIZE;
    });

    expect($batches)->toBe([30, 5])
        ->and(Cache::get(CloudflareEdgePurge::PENDING_URLS_KEY))->toBeNull()
        ->and(Cache::get(CloudflareEdgePurge::SCHEDULED_KEY))->toBeNull();
});

test('cloudflare api failures are logged and never fail the caller', function () {
    Log::spy();
    Http::fake([
        'https://api.cloudflare.com/client/v4/zones/zone-err/purge_cache' => fn () => throw new ConnectionException('network down'),
    ]);

    config([
        'services.cloudflare.purge_enabled' => true,
        'services.cloudflare.zone_id' => 'zone-err',
        'services.cloudflare.api_token' => 'cf-token-err',
    ]);

    $failed = app(CloudflareEdgePurge::class)->purgeUrlsNow(['https://syrian.zone/']);

    expect($failed)->toBe(['https://syrian.zone/']);
    Log::shouldHaveReceived('warning')->once();
});

test('failed purge batches are retained in cache so the job retry succeeds', function () {
    Queue::fake();
    $attempt = 0;
    Http::fake([
        'https://api.cloudflare.com/client/v4/zones/zone-retry/purge_cache' => function () use (&$attempt) {
            $attempt++;

            return $attempt === 1
                ? Http::response(['success' => false, 'errors' => [['message' => 'rate limited']]], 429)
                : Http::response(['success' => true], 200);
        },
    ]);

    config([
        'services.cloudflare.purge_enabled' => true,
        'services.cloudflare.zone_id' => 'zone-retry',
        'services.cloudflare.api_token' => 'cf-token-retry',
    ]);

    CloudflareEdgePurge::purgePaths(['/mishwar', '/jobs']);

    expect(fn () => (new PurgeCloudflareUrlsJob)->handle(app(CloudflareEdgePurge::class)))
        ->toThrow(RuntimeException::class);

    // Failed URLs remain queued for the retry attempt.
    expect(Cache::get(CloudflareEdgePurge::PENDING_URLS_KEY))->toBe([
        'https://syrian.zone/mishwar',
        'https://syrian.zone/jobs',
    ]);

    // Second attempt drains and clears them cleanly.
    (new PurgeCloudflareUrlsJob)->handle(app(CloudflareEdgePurge::class));

    expect(Cache::get(CloudflareEdgePurge::PENDING_URLS_KEY))->toBeNull()
        ->and($attempt)->toBe(2);
});

test('core cache invalidation helpers queue edge purge paths when enabled', function () {
    Queue::fake();

    config([
        'services.cloudflare.purge_enabled' => true,
        'services.cloudflare.zone_id' => 'zone-hook',
        'services.cloudflare.api_token' => 'cf-token-hook',
    ]);

    SiteSetting::flushNavigationCache();
    JobDirectory::forgetCache();
    app(TransitCache::class)->forgetCity('aleppo');

    Queue::assertPushed(PurgeCloudflareUrlsJob::class, 1);

    expect(Cache::get(CloudflareEdgePurge::PENDING_URLS_KEY))->toContain(
        'https://syrian.zone/',
        'https://syrian.zone/jobs',
        'https://syrian.zone/api/v1/jobs',
        'https://syrian.zone/transit/city/aleppo',
        'https://syrian.zone/api/v1/transit/cities/aleppo/routes',
        'https://syrian.zone/api/v1/transit/cities/aleppo/map-data',
    );
});
