<?php

namespace App\Services\Compass;

use App\Support\Compass\CompassStats;
use App\Support\JsonMap;
use Illuminate\Support\Facades\Cache;

/**
 * The public aggregate of the anonymous, consented compass runs, as the API
 * answers it. CompassStats computes it; this states its exact shape.
 */
final class CompassPublicStats
{
    private const REMEMBER_MINUTES = 10;

    /**
     * A "scope" is `all` or one quiz length (`short`, `standard`, `full`).
     *
     *   - `byVersion`: quiz length => runs
     *   - `bySpectrum`: scope => personas by how many runs landed on them
     *   - `axisAverages`: scope => axis id => mean, null with no run
     *   - `questions`: statement key (`<axis>#<index>`) => scope => how many
     *     answered it and the count per answer, from -2 to +2
     *
     * @return array{
     *     total: int,
     *     byVersion: array<string, int>,
     *     bySpectrum: array<string, list<array{id: string, count: int}>>,
     *     axisAverages: array<string, array<string, float|null>>,
     *     questions: array<string, array<string, array{n: int, counts: list<int>}>>
     * }
     */
    public function current(): array
    {
        $stats = Cache::remember(
            CompassStats::PUBLIC_CACHE_KEY,
            now()->addMinutes(self::REMEMBER_MINUTES),
            fn () => CompassStats::aggregateAnonymous(),
        );

        // No answered statement yet is an empty map, not an empty list.
        $stats['questions'] = JsonMap::of($stats['questions']);

        return $stats;
    }
}
