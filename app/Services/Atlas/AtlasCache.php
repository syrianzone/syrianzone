<?php

namespace App\Services\Atlas;

use Illuminate\Support\Facades\Cache;

/**
 * The atlas's cache keys. Every import clears them, so a reader never serves
 * figures from a release that is no longer current. The live layer
 * (AtlasLive) has its own keys and expires on its own.
 */
final class AtlasCache
{
    public const SUMMARY = 'atlas:summary:v1';

    /** The governorates' DTM population, for the governorate pages. */
    public const POPULATION = 'atlas:population:v1';

    public static function forget(): void
    {
        Cache::forget(self::SUMMARY);
        Cache::forget(self::POPULATION);
    }
}
