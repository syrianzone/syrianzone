<?php

namespace App\Services\Aman;

use App\Support\Facts;
use App\Support\JsonMap;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * The Aman digital safety hub's anonymous counters: how often each reel or
 * simulator scenario ended safely or in a trap, and how many simulator runs
 * ended on each score.
 */
class AmanStats
{
    public const ROUND_SIZE = 8;

    /**
     * @return array<int, string>
     */
    public static function itemIds(): array
    {
        /** @var array<int, array{id: string}> $reels */
        $reels = Facts::json('aman-reels');
        /** @var array<int, array{id: string}> $simulator */
        $simulator = Facts::json('aman-simulator');

        return array_values(array_map(
            static fn (array $item): string => (string) $item['id'],
            array_merge($reels, $simulator)
        ));
    }

    /** Counts one outcome (`safe` or `trapped`) for a reel or simulator item. */
    public function recordAnswer(string $itemId, string $outcome): void
    {
        $column = match ($outcome) {
            'safe' => 'safe_count',
            'trapped' => 'trapped_count',
            default => throw new InvalidArgumentException("Invalid outcome: {$outcome}"),
        };

        DB::transaction(function () use ($itemId, $column): void {
            DB::table('aman_item_stats')->insertOrIgnore([
                'item_id' => $itemId,
                'safe_count' => 0,
                'trapped_count' => 0,
            ]);

            DB::table('aman_item_stats')
                ->where('item_id', $itemId)
                ->increment($column);
        });
    }

    /** Counts one finished simulator run with this score. */
    public function recordResult(int $score): void
    {
        DB::transaction(function () use ($score): void {
            DB::table('aman_simulator_score_stats')->insertOrIgnore([
                'score' => $score,
                'runs_count' => 0,
            ]);

            DB::table('aman_simulator_score_stats')
                ->where('score', $score)
                ->increment('runs_count');
        });
    }

    /**
     * `items` is keyed by item id and `simulator_scores` by score (`"0"` to `"8"`);
     * both are JSON objects.
     *
     * @return array{
     *     items: array<string, array{safe: int, trapped: int}>,
     *     simulator_scores: array<string, int>,
     *     total_runs: int,
     *     average_score: float|null
     * }
     */
    public function snapshot(): array
    {
        $itemIds = self::itemIds();
        $maxScore = self::ROUND_SIZE;

        $itemRows = DB::table('aman_item_stats')
            ->get(['item_id', 'safe_count', 'trapped_count'])
            ->keyBy('item_id');

        $items = [];
        foreach ($itemIds as $itemId) {
            $row = $itemRows->get($itemId);
            $items[$itemId] = [
                'safe' => $row !== null ? (int) $row->safe_count : 0,
                'trapped' => $row !== null ? (int) $row->trapped_count : 0,
            ];
        }

        $scoreRows = DB::table('aman_simulator_score_stats')
            ->get(['score', 'runs_count'])
            ->keyBy('score');

        $simulatorScores = [];
        $totalRuns = 0;
        $weightedSum = 0;

        for ($score = 0; $score <= $maxScore; $score++) {
            $row = $scoreRows->get($score);
            $runs = $row !== null ? (int) $row->runs_count : 0;
            $simulatorScores[(string) $score] = $runs;
            $totalRuns += $runs;
            $weightedSum += $score * $runs;
        }

        return [
            'items' => JsonMap::of($items),
            // keyed "0".."8": PHP would send a list without the wrapper
            'simulator_scores' => JsonMap::of($simulatorScores),
            'total_runs' => $totalRuns,
            'average_score' => $totalRuns > 0 ? round($weightedSum / $totalRuns, 2) : null,
        ];
    }
}
