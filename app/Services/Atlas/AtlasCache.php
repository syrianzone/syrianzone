<?php

namespace App\Services\Atlas;

use Illuminate\Support\Facades\Cache;

/**
 * The atlas's cache keys. Every import clears them and bumps a generation, so
 * a reader never serves figures from a release that is no longer current, and
 * a build that started before the import cannot put them back. The live layer
 * (AtlasLive) has its own keys and expires on its own.
 */
final class AtlasCache
{
    public const SUMMARY = 'atlas:summary:v1';

    /** The governorates' DTM population, for the governorate pages. */
    public const POPULATION = 'atlas:population:v1';

    /** Bumped by every import: a build that started before it must not repopulate the cache. */
    public const GENERATION = 'atlas:generation';

    public static function generation(): int
    {
        return (int) Cache::get(self::GENERATION, 0);
    }

    public static function forget(): void
    {
        // The generation first: a reader holding the old one then sees the
        // change and refuses to write its (possibly superseded) result.
        Cache::forever(self::GENERATION, self::generation() + 1);
        Cache::forget(self::SUMMARY);
        Cache::forget(self::POPULATION);
    }
}
