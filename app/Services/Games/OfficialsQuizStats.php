<?php

namespace App\Services\Games;

use App\Support\JsonMap;
use Illuminate\Support\Facades\DB;

/**
 * Anonymous aggregate counters for «وجوه الدولة» (/games/officials):
 *  - per-question (mode × round × official_slug) correct/wrong counts,
 *  - per-mode completed run counts and score sums.
 */
class OfficialsQuizStats
{
    /** @var list<string> */
    public const ROUNDS = ['positions', 'governorates', 'roles', 'names'];

    /** @var list<string> */
    public const MODES = ['full', 'positions', 'governorates', 'roles', 'names'];

    /** Record one answered question for a mode, round, and official. */
    public function recordAnswer(string $mode, string $round, string $officialSlug, bool $correct): void
    {
        DB::transaction(function () use ($mode, $round, $officialSlug, $correct): void {
            DB::table('officials_quiz_question_stats')->insertOrIgnore([
                'mode' => $mode,
                'round' => $round,
                'official_slug' => $officialSlug,
                'correct_count' => 0,
                'wrong_count' => 0,
            ]);

            DB::table('officials_quiz_question_stats')
                ->where('mode', $mode)
                ->where('round', $round)
                ->where('official_slug', $officialSlug)
                ->increment($correct ? 'correct_count' : 'wrong_count');
        });
    }

    /** Record one completed run for a mode. */
    public function recordResult(string $mode, int $correct, int $total): void
    {
        $percentage = (int) round(($correct / $total) * 100);

        DB::transaction(function () use ($mode, $correct, $total, $percentage): void {
            DB::table('officials_quiz_mode_stats')->insertOrIgnore([
                'mode' => $mode,
                'runs_count' => 0,
                'correct_sum' => 0,
                'total_sum' => 0,
                'percentage_sum' => 0,
            ]);

            DB::table('officials_quiz_mode_stats')
                ->where('mode', $mode)
                ->incrementEach([
                    'runs_count' => 1,
                    'correct_sum' => $correct,
                    'total_sum' => $total,
                    'percentage_sum' => $percentage,
                ]);
        });
    }

    /**
     * Community averages keyed by mode and by round.
     *
     * @return array{
     *     modes: array<string, array{runs: int, average_percentage: float|null}>,
     *     rounds: array<string, array{answers: int, average_percentage: float|null}>
     * }
     */
    public function snapshot(): array
    {
        $modeRows = DB::table('officials_quiz_mode_stats')
            ->get(['mode', 'runs_count', 'percentage_sum'])
            ->keyBy('mode');

        $modes = [];
        foreach (self::MODES as $mode) {
            $row = $modeRows->get($mode);
            $runs = $row !== null ? (int) $row->runs_count : 0;
            $percentageSum = $row !== null ? (int) $row->percentage_sum : 0;
            $modes[$mode] = [
                'runs' => $runs,
                'average_percentage' => $runs > 0 ? round($percentageSum / $runs, 1) : null,
            ];
        }

        $roundRows = DB::table('officials_quiz_question_stats')
            ->selectRaw('round, SUM(correct_count) as correct_sum, SUM(wrong_count) as wrong_sum')
            ->groupBy('round')
            ->get()
            ->keyBy('round');

        $rounds = [];
        foreach (self::ROUNDS as $round) {
            $row = $roundRows->get($round);
            $correctSum = $row !== null ? (int) $row->correct_sum : 0;
            $wrongSum = $row !== null ? (int) $row->wrong_sum : 0;
            $answers = $correctSum + $wrongSum;
            $rounds[$round] = [
                'answers' => $answers,
                'average_percentage' => $answers > 0 ? round(($correctSum / $answers) * 100, 1) : null,
            ];
        }

        return [
            'modes' => JsonMap::of($modes),
            'rounds' => JsonMap::of($rounds),
        ];
    }
}
