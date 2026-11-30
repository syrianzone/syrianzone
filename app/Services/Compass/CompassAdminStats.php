<?php

namespace App\Services\Compass;

use App\Models\CompassResult;
use App\Support\Compass\CompassStats;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * The compass statistics the admin dashboard reads. Only rows explicitly
 * submitted for statistics count (`stats_consent` true, `user_id` null), so
 * the numbers cannot be traced back to a person.
 */
class CompassAdminStats
{
    private const BLOCS = ['west', 'gulf', 'turkish', 'east', 'neutral'];

    /**
     * The admin dashboard's numbers: the shared public tally, plus the
     * trailing 7- and 30-day counts, the alignment totals, the averages, a
     * zero-filled 30-day series and the 20 most recent anonymous runs.
     *
     * @return array<string, mixed>
     */
    public function summary(): array
    {
        $base = fn () => CompassResult::query()
            ->whereNull('user_id')
            ->where('stats_consent', true);

        // Shared with the public page: totals, per-scope axis averages, persona
        // distribution and per-question answer counts, all read from the one
        // running tally (CompassStats::tally) rather than by walking every run.
        $tally = CompassStats::tally();
        $core = CompassStats::present($tally);

        // One pass for the averages and both trailing windows.
        $summary = $base()
            ->selectRaw(
                'avg(consistency) as consistency, avg(answered) as answered, '
                .'sum(case when created_at >= ? then 1 else 0 end) as last7, '
                .'sum(case when created_at >= ? then 1 else 0 end) as last30',
                [now()->subDays(7), now()->subDays(30)]
            )
            ->toBase()
            ->first();
        $avg = $summary;

        return array_merge($core, [
            'last7' => (int) ($summary->last7 ?? 0),
            'last30' => (int) ($summary->last30 ?? 0),
            'alignTotals' => $this->alignTotals($tally['align']),
            'avgConsistency' => $avg?->consistency !== null ? round((float) $avg->consistency, 3) : null,
            'avgAnswered' => $avg?->answered !== null ? round((float) $avg->answered, 1) : null,
            'daily' => $this->daily($base),
            'recent' => $base()
                ->latest('id')
                ->limit(20)
                ->get(['id', 'created_at', 'version', 'spectrum', 'consistency', 'answered', 'top_score'])
                ->map(fn ($row) => [
                    'id' => $row->id,
                    'createdAt' => $row->created_at?->toIso8601String(),
                    'version' => $row->version,
                    'spectrum' => $row->spectrum,
                    'consistency' => $row->consistency,
                    'answered' => $row->answered,
                    'topScore' => $row->top_score,
                ])
                ->all(),
        ]);
    }

    /**
     * Summed per-bloc alignment weight across every anonymous run.
     *
     * @param  array<string, float>  $summed  Every key seen in a run's `align`, summed.
     * @return array<string, float>
     */
    private function alignTotals(array $summed): array
    {
        $totals = array_fill_keys(self::BLOCS, 0.0);

        foreach (self::BLOCS as $bloc) {
            $totals[$bloc] = (float) ($summed[$bloc] ?? 0.0);
        }

        return $totals;
    }

    /**
     * A zero-filled daily series for the trailing 30 days, so the chart has a
     * point for quiet days too.
     *
     * @param  callable(): Builder  $base
     * @return array<int, array{date: string, count: int}>
     */
    private function daily(callable $base): array
    {
        $column = DB::connection()->getDriverName() === 'sqlite'
            ? "strftime('%Y-%m-%d', created_at)"
            : 'date(created_at)';

        $raw = $base()
            ->where('created_at', '>=', now()->subDays(29)->startOfDay())
            ->selectRaw("{$column} as d, count(*) as c")
            ->groupBy('d')
            ->pluck('c', 'd');

        $series = [];
        for ($i = 29; $i >= 0; $i--) {
            $date = now()->subDays($i)->toDateString();
            $series[] = ['date' => $date, 'count' => (int) ($raw[$date] ?? 0)];
        }

        return $series;
    }
}
