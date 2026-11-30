<?php

namespace App\Services\FakeNews;

use App\Support\Facts;
use App\Support\JsonMap;
use Illuminate\Support\Facades\DB;

/**
 * The fake news game's anonymous counters: how often each claim was answered
 * true or false, and how many rounds ended on each score.
 */
class FakeNewsStats
{
    public const ROUND_SIZE = 12;

    /**
     * @return array<int, string>
     */
    public static function claimIds(): array
    {
        /** @var array<int, array{id: string}> $claims */
        $claims = Facts::json('fake-news-claims');

        return array_values(array_map(
            static fn (array $claim): string => (string) $claim['id'],
            $claims
        ));
    }

    /** Counts one answer to a claim; `$column` is `true_count` or `false_count`. */
    public function recordAnswer(string $claimId, string $column): void
    {
        DB::transaction(function () use ($claimId, $column): void {
            DB::table('fake_news_claim_stats')->insertOrIgnore([
                'claim_id' => $claimId,
                'true_count' => 0,
                'false_count' => 0,
            ]);

            DB::table('fake_news_claim_stats')
                ->where('claim_id', $claimId)
                ->increment($column);
        });
    }

    /** Counts one finished round with this score. */
    public function recordResult(int $score): void
    {
        DB::transaction(function () use ($score): void {
            DB::table('fake_news_score_stats')->insertOrIgnore([
                'score' => $score,
                'runs_count' => 0,
            ]);

            DB::table('fake_news_score_stats')
                ->where('score', $score)
                ->increment('runs_count');
        });
    }

    /**
     * `claims` is keyed by claim id and `scores` by score (`"0"` to `"12"`);
     * both are JSON objects.
     *
     * @return array{
     *     claims: array<string, array{true: int, false: int}>,
     *     scores: array<string, int>,
     *     total_runs: int,
     *     average_score: float|null
     * }
     */
    public function snapshot(): array
    {
        $claimIds = self::claimIds();
        $maxScore = self::ROUND_SIZE;

        $claimRows = DB::table('fake_news_claim_stats')
            ->get(['claim_id', 'true_count', 'false_count'])
            ->keyBy('claim_id');

        $claims = [];
        foreach ($claimIds as $claimId) {
            $row = $claimRows->get($claimId);
            $claims[$claimId] = [
                'true' => $row !== null ? (int) $row->true_count : 0,
                'false' => $row !== null ? (int) $row->false_count : 0,
            ];
        }

        $scoreRows = DB::table('fake_news_score_stats')
            ->get(['score', 'runs_count'])
            ->keyBy('score');

        $scores = [];
        $totalRuns = 0;
        $weightedSum = 0;

        for ($score = 0; $score <= $maxScore; $score++) {
            $row = $scoreRows->get($score);
            $runs = $row !== null ? (int) $row->runs_count : 0;
            $scores[(string) $score] = $runs;
            $totalRuns += $runs;
            $weightedSum += $score * $runs;
        }

        return [
            'claims' => JsonMap::of($claims),
            // keyed "0".."12": PHP would send a list without the wrapper
            'scores' => JsonMap::of($scores),
            'total_runs' => $totalRuns,
            'average_score' => $totalRuns > 0 ? round($weightedSum / $totalRuns, 2) : null,
        ];
    }
}
