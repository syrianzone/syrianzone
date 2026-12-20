<?php

namespace App\Services\Promises;

use App\Services\Edge\CloudflareEdgePurge;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Cache for the public /promises payload.
 *
 * The page ships every published promise, so an uncached render hydrates the
 * whole tracker and its relations on each visit. The payload only changes when
 * the tracker is edited or the Syrian calendar day rolls over (the countdowns
 * are whole days), so it is cached per day and dropped on any write.
 *
 * Invalidation is driven by model events on the promise tables (registered
 * in AppServiceProvider) and deferred to commit, because an edit writes the
 * promise first and its tags, governorates and sources afterwards in the same
 * transaction. The TTL is the backstop for the two things events cannot see:
 * rows written through the query builder, and speaker photos that come from
 * the candidates and official entities tables.
 */
class PromiseIndexCache
{
    public const TTL_SECONDS = 300;

    private const KEY = 'promises:index:v2:';

    /**
     * The current generation of the payload; every flush replaces it.
     *
     * Forgetting the day's key is not enough on its own: a render that began
     * before an unpublish committed finishes after the flush and would store
     * its stale payload for a full TTL. Because the generation is part of the
     * key, that late write lands under a key nobody reads any more.
     */
    private const GENERATION_KEY = 'promises:index:generation';

    /**
     * @param  Closure(): array<string, mixed>  $build
     * @return array<string, mixed>
     */
    public static function remember(CarbonImmutable $today, Closure $build): array
    {
        return Cache::flexible(
            self::key($today, (string) Cache::get(self::GENERATION_KEY, '')),
            [self::TTL_SECONDS, self::TTL_SECONDS * 2],
            $build,
        );
    }

    public static function flush(): void
    {
        DB::afterCommit(function () {
            $stale = (string) Cache::get(self::GENERATION_KEY, '');
            Cache::forever(self::GENERATION_KEY, Str::random(12));

            // The old generation's payloads would only expire; drop them now.
            // Either side of midnight in Syria: the key is dated in Syrian time.
            $today = CarbonImmutable::now('UTC');
            foreach ([$today->subDay(), $today, $today->addDay()] as $day) {
                Cache::forget(self::key($day, $stale));
            }

            CloudflareEdgePurge::purgePaths(['/promises', '/api/v1/promises']);
        });
    }

    private static function key(CarbonImmutable $day, string $generation): string
    {
        return self::KEY.$day->format('Y-m-d').($generation === '' ? '' : ':'.$generation);
    }
}
