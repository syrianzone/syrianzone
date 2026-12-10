<?php

namespace App\Services\Atlas;

use App\Models\Atlas\AtlasIndicator;
use App\Models\Atlas\AtlasUnit;
use App\Models\Atlas\AtlasValue;

/**
 * The class breaks of each measure, per level: the one table the legend, the
 * map fills and the list's bars all read, so they cannot disagree.
 *
 * A value v falls in class 1 + |{ b ∈ breaks : v ≥ b }|, so four breaks give
 * five classes. Counts, densities and ratios take five quantile classes,
 * rounded to two significant figures (and to whole numbers for counts,
 * densities, areas and millimetres); percent of normal and the AQI have
 * fixed breaks (AtlasIndicators). Nothing is recomputed at render time.
 */
final class AtlasBreaks
{
    public const CLASSES = 5;

    /** Kinds whose breaks are whole numbers (a class boundary of 3.6 sub-districts means nothing). */
    public const WHOLE_KINDS = ['count', 'density', 'km2', 'mm', 'per_1000'];

    /** Recomputes the breaks of every mapped measure a source feeds, from its current values. */
    public static function recompute(string $source): void
    {
        $levels = AtlasUnit::query()->pluck('level', 'id')->all();

        foreach (AtlasIndicator::query()->where('source', $source)->get() as $indicator) {
            $fixed = AtlasIndicators::fixedBreaks($indicator->kind);
            if ($indicator->scale === 'none') {
                $breaks = null;
            } elseif ($fixed !== null) {
                $breaks = ['governorate' => $fixed, 'district' => $fixed];
            } else {
                $byLevel = [AtlasUnit::LEVEL_GOVERNORATE => [], AtlasUnit::LEVEL_DISTRICT => []];
                $values = AtlasValue::query()
                    ->where('indicator_key', $indicator->key)
                    ->whereHas('dataset', fn ($query) => $query->where('is_current', true))
                    ->get(['unit_id', 'value']);
                foreach ($values as $value) {
                    $level = $levels[$value->unit_id] ?? null;
                    if ($level !== null) {
                        $byLevel[$level][] = (float) $value->value;
                    }
                }
                $whole = in_array($indicator->kind, self::WHOLE_KINDS, true);
                $breaks = [
                    'governorate' => self::quantiles($byLevel[AtlasUnit::LEVEL_GOVERNORATE], whole: $whole),
                    'district' => self::quantiles($byLevel[AtlasUnit::LEVEL_DISTRICT], whole: $whole),
                ];
            }
            $indicator->forceFill(['breaks' => $breaks])->save();
        }
    }

    /**
     * Breaks between quantile classes, rounded to nice numbers and strictly
     * increasing (a break that rounds onto the one before it is dropped, so a
     * lumpy distribution gets fewer classes rather than an empty one).
     *
     * @param  list<float>  $values
     * @return list<int|float>
     */
    public static function quantiles(array $values, int $classes = self::CLASSES, bool $whole = false): array
    {
        if (count($values) < $classes) {
            return [];
        }
        sort($values);
        $breaks = [];
        for ($i = 1; $i < $classes; $i++) {
            $break = self::nice(self::quantile($values, $i / $classes));
            if ($whole) {
                $break = (int) round($break);
            }
            if ($break > $values[0] && ($breaks === [] || $break > end($breaks))) {
                $breaks[] = $break;
            }
        }

        return $breaks;
    }

    /** @param  list<float>  $sorted */
    private static function quantile(array $sorted, float $q): float
    {
        $position = $q * (count($sorted) - 1);
        $below = (int) floor($position);
        $above = min($below + 1, count($sorted) - 1);

        return $sorted[$below] + ($position - $below) * ($sorted[$above] - $sorted[$below]);
    }

    /** Rounds to two significant figures: 5,876,543 → 5,900,000; 0.4567 → 0.46. */
    public static function nice(float $value): int|float
    {
        if ($value == 0.0) {
            return 0;
        }
        $magnitude = 10 ** (floor(log10(abs($value))) - 1);
        $rounded = round($value / $magnitude) * $magnitude;
        // Strip float noise (0.46000000000000002) and return whole numbers as int.
        $rounded = (float) sprintf('%.12g', $rounded);

        return floor($rounded) == $rounded ? (int) $rounded : $rounded;
    }
}
