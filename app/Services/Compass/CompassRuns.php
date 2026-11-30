<?php

namespace App\Services\Compass;

use App\Models\CompassPersona;
use App\Models\CompassResult;
use App\Support\Compass\CompassStats;
use Illuminate\Database\Eloquent\Collection;

/**
 * Compass runs: a signed-in user's saved results, account-independent share
 * links, and anonymous runs submitted (with consent) for the statistics.
 */
class CompassRuns
{
    /** Most saved results a user's history lists. */
    public const HISTORY_LIMIT = 50;

    /**
     * A user's saved results, newest first.
     *
     * @return Collection<int, CompassResult>
     */
    public function ownedBy(int $userId): Collection
    {
        return CompassResult::where('user_id', $userId)
            ->orderByDesc('created_at')
            ->limit(self::HISTORY_LIMIT)
            ->get();
    }

    /**
     * Saves a run to the user's history.
     *
     * @param  array<string, mixed>  $run  validated by CompassRules::savedRun()
     */
    public function save(int $userId, array $run): CompassResult
    {
        return CompassResult::create([
            'user_id' => $userId,
            'version' => $run['version'],
            'answers' => $run['answers'],
            'scores' => $run['scores'],
            'align' => $run['align'],
            'top_figure' => $run['topFigure'] ?? null,
            'top_score' => $run['topScore'] ?? null,
            'spectrum' => $run['spectrum'] ?? null,
            'consistency' => $run['consistency'] ?? null,
            'answered' => $run['answered'] ?? count($run['answers']),
            'stats_consent' => $run['statsConsent'] ?? false,
        ]);
    }

    /** Deletes one of the user's saved results; how many went (0 or 1). */
    public function deleteOwned(int $userId, int|string $id): int
    {
        return CompassResult::where('user_id', $userId)->where('id', $id)->delete();
    }

    /** Deletes all of the user's saved results; how many went. */
    public function deleteAllOwned(int $userId): int
    {
        return CompassResult::where('user_id', $userId)->delete();
    }

    /**
     * The share key for a version and its answers, created once and detached
     * from any account. Identical version and answers always hash to the same
     * key, so everyone with the same result shares the same link.
     *
     * @param  array<string, mixed>  $answers
     */
    public function share(string $version, array $answers): string
    {
        // Canonicalise: sort keys so answer order never changes the hash.
        ksort($answers);
        $shareId = substr(hash('sha256', $version.'|'.json_encode($answers)), 0, 32);

        if (! CompassResult::where('share_id', $shareId)->first()) {
            CompassResult::create([
                'user_id' => null,
                'version' => $version,
                'share_id' => $shareId,
                'answers' => $answers,
                'scores' => [],
                'align' => [],
                'answered' => count($answers),
            ]);
        }

        return $shareId;
    }

    public function findShared(string $shareId): ?CompassResult
    {
        return CompassResult::where('share_id', $shareId)->first();
    }

    /**
     * Stores an anonymous run for the statistics, detached from any account,
     * and clears the cached public numbers.
     *
     * @param  array<string, mixed>  $run  validated by CompassRules::anonymousRun()
     */
    public function recordAnonymous(array $run): CompassResult
    {
        // The public statistics list each persona label they count, so only a
        // real persona's slug is kept. Dropped rather than refused: a persona
        // retired while the visitor was mid-quiz is no fault of theirs.
        $spectrum = $run['spectrum'] ?? null;
        if ($spectrum !== null && ! CompassPersona::where('slug', $spectrum)->exists()) {
            $spectrum = null;
        }

        $row = CompassResult::create([
            'user_id' => null,
            'version' => $run['version'],
            'answers' => $run['answers'],
            'scores' => $run['scores'] ?? [],
            'align' => $run['align'] ?? [],
            'top_figure' => $run['topFigure'] ?? null,
            'top_score' => $run['topScore'] ?? null,
            'spectrum' => $spectrum,
            'consistency' => $run['consistency'] ?? null,
            'answered' => $run['answered'] ?? count($run['answers']),
            'stats_consent' => true,
        ]);

        CompassStats::forgetPublicCache();

        return $row;
    }

    /** Withdraws one anonymous run from the statistics. */
    public function deleteAnonymous(int $id): void
    {
        CompassResult::where('id', $id)->whereNull('user_id')->where('stats_consent', true)->delete();
        CompassStats::forgetPublicCache();
    }
}
