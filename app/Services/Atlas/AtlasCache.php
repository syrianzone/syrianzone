<?php

namespace App\Services\Atlas;

use Illuminate\Support\Facades\Cache;

/**
 * The atlas's cache keys. Every import clears them, so a reader never serves
 * figures from a release that is no longer current.
 */
final class AtlasCache
{
    public const SUMMARY = 'atlas:summary:v1';

    public static function forget(): void
    {
        Cache::forget(self::SUMMARY);
    }
}
