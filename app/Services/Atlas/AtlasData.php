<?php

namespace App\Services\Atlas;

use App\Models\Atlas\AtlasDataset;
use App\Models\Atlas\AtlasIndicator;
use App\Models\Atlas\AtlasUnit;
use App\Models\Atlas\AtlasValue;
use App\Support\JsonMap;
use Illuminate\Support\Facades\Cache;

/**
 * What the atlas's pages and API read: the current release of each source,
 * from the atlas tables (doc 05 § Server). It replaces PopulationAtlas.
 *
 * `summary()` and the governorates' populations are cached until the next
 * `atlas:import`, which forgets them (AtlasCache). A database without the
 * atlas tables, or with nothing imported, gives empty answers, never an
 * error: the governorate pages already handle a missing population.
 */
final class AtlasData
{
    /** A safety net only: every import forgets the keys. */
    private const TTL = 86400;

    /** The DTM measures the history charts: what every round from round 2 reports. */
    public const HISTORY_INDICATORS = ['population_total', 'idps', 'idp_returnees', 'abroad_arrivals'];

    private const EMPTY_SUMMARY = ['as_of' => null, 'datasets' => [], 'indicators' => [], 'units' => [], 'values' => [], 'estimated' => []];

    private const DATASET_COLUMNS = [
        'id', 'source', 'version', 'publisher_ar', 'publisher_en', 'title_ar', 'landing_url', 'download_url',
        'licence', 'reference_period', 'published_at', 'retrieved_at', 'method_ar', 'caveat_ar',
    ];

    /**
     * Everything the atlas page draws: the current datasets, the measures with
     * their breaks, the units at both levels, and every current value.
     *
     * `values` and `estimated` are keyed by measure, then by unit; a unit
     * missing from a measure has no data. Values are rounded to the measure's
     * `decimals`, the precision the page shows (`unit()` keeps the stored
     * precision). `estimated` names the parent pcode whose value a unit
     * carries (rainfall in the changed districts). A unit's `admin` leaves out
     * its list of nahiyas, which `unit()` gives: the page shows their count.
     *
     * `$level` (`governorate` or `district`) keeps only that level's units and
     * their values; datasets and indicators (with both levels' breaks) stay.
     *
     * @return array{
     *     as_of: string|null,
     *     datasets: list<array{id: int, source: string, version: string, publisher_ar: string|null, publisher_en: string|null, title_ar: string|null, landing_url: string|null, download_url: string|null, licence: string|null, reference_period: string|null, published_at: string|null, retrieved_at: string|null, method_ar: string|null, caveat_ar: string|null}>,
     *     indicators: list<array{key: string, group: string, source: string, label_ar: string, unit_ar: string|null, kind: string, scale: string, breaks: array{governorate: list<int|float>, district: list<int|float>}|null, decimals: int}>,
     *     units: list<array{id: string, level: string, governorate_id: string, name_ar: string, name_en: string|null, status: string|null, ocha_pcode: string|null, carved_from: list<string>|null, area_km2: float|null, admin: array{counts?: array<string, int>, notes_ar?: list<string>, area_note?: string, displaced_units?: list<array{governorate: string, name_ar: string, class: string, host_district: string, host_nahia_ar?: string}>}}>,
     *     values: array<string, array<string, int|float>>,
     *     estimated: array<string, array<string, string>>
     * }
     */
    public function summary(?string $level = null): array
    {
        $summary = $this->remember(AtlasCache::SUMMARY, fn () => $this->buildSummary(), self::EMPTY_SUMMARY, fn (array $built) => $built['units'] === []);

        if ($level !== null) {
            $summary['units'] = array_values(array_filter($summary['units'], fn (array $unit) => $unit['level'] === $level));
            $kept = array_flip(array_column($summary['units'], 'id'));
            $only = fn (array $byMeasure) => array_filter(
                array_map(fn (array $byUnit) => array_intersect_key($byUnit, $kept), $byMeasure),
                fn (array $byUnit) => $byUnit !== [],
            );
            $summary['values'] = $only($summary['values']);
            $summary['estimated'] = $only($summary['estimated']);
        }

        $summary['values'] = JsonMap::of(array_map(fn (array $byUnit) => JsonMap::of($byUnit), $summary['values']));
        $summary['estimated'] = JsonMap::of(array_map(fn (array $byUnit) => JsonMap::of($byUnit), $summary['estimated']));

        return $summary;
    }

    /**
     * A governorate's population from the current DTM round, for the
     * governorate pages: the figure, the month it describes, and its dataset.
     * Null when the governorate has no figure (or nothing is imported).
     *
     * @return array{value: int, as_of: string|null, dataset: array{source: string, version: string, publisher_ar: string|null, title_ar: string|null, landing_url: string|null, licence: string|null, reference_period: string|null, published_at: string|null, caveat_ar: string|null}}|null
     */
    public function population(string $governorateId): ?array
    {
        return $this->populations()[$governorateId] ?? null;
    }

    /**
     * Every governorate's population, keyed by governorate id (`aleppo`).
     *
     * @return array<string, array{value: int, as_of: string|null, dataset: array{source: string, version: string, publisher_ar: string|null, title_ar: string|null, landing_url: string|null, licence: string|null, reference_period: string|null, published_at: string|null, caveat_ar: string|null}}>
     */
    public function populations(): array
    {
        return $this->remember(AtlasCache::POPULATION, fn () => $this->buildPopulations(), [], fn (array $built) => $built === []);
    }

    /**
     * One unit with every current figure and the dataset each comes from,
     * for the API and the MCP tool. Null for an unknown unit.
     *
     * @return array{
     *     unit: array{id: string, level: string, governorate_id: string, name_ar: string, name_en: string|null, status: string|null, ocha_pcode: string|null, carved_from: list<string>|null, area_km2: float|null, admin: array{counts?: array<string, int>, nahiyas?: list<string>, notes_ar?: list<string>, area_note?: string, displaced_units?: list<array{governorate: string, name_ar: string, class: string, host_district: string, host_nahia_ar?: string}>}},
     *     values: list<array{indicator: string, group: string, label_ar: string, unit_ar: string|null, kind: string, value: int|float, estimated_from: string|null, dataset_id: int}>,
     *     datasets: list<array{id: int, source: string, version: string, publisher_ar: string|null, publisher_en: string|null, title_ar: string|null, landing_url: string|null, download_url: string|null, licence: string|null, reference_period: string|null, published_at: string|null, retrieved_at: string|null, method_ar: string|null, caveat_ar: string|null}>
     * }|null
     */
    public function unit(string $unitId): ?array
    {
        $unit = rescue(fn () => AtlasUnit::query()->find($unitId), report: false);
        if (! $unit instanceof AtlasUnit) {
            return null;
        }

        $datasets = $this->currentDatasets();
        $indicators = AtlasIndicator::query()->orderBy('sort_order')->get()->keyBy('key');
        $values = AtlasValue::query()
            ->where('unit_id', $unitId)
            ->whereIn('dataset_id', array_keys($datasets))
            ->get(['dataset_id', 'indicator_key', 'value', 'estimated_from'])
            ->filter(fn (AtlasValue $value) => $indicators->has($value->indicator_key))
            ->sortBy(fn (AtlasValue $value) => $indicators[$value->indicator_key]->sort_order)
            ->map(function (AtlasValue $value) use ($indicators) {
                $indicator = $indicators[$value->indicator_key];

                return [
                    'indicator' => $indicator->key,
                    'group' => $indicator->group,
                    'label_ar' => $indicator->label_ar,
                    'unit_ar' => $indicator->unit_ar,
                    'kind' => $indicator->kind,
                    'value' => self::number((float) $value->value),
                    'estimated_from' => $value->estimated_from,
                    'dataset_id' => (int) $value->dataset_id,
                ];
            })
            ->values()->all();

        $cited = array_unique(array_column($values, 'dataset_id'));

        return [
            'unit' => $this->unitRow($unit),
            'values' => $values,
            'datasets' => array_values(array_filter($datasets, fn (array $dataset) => in_array($dataset['id'], $cited, true))),
        ];
    }

    /**
     * One measure of one unit across every release of its source, oldest
     * first.
     *
     * @return list<array{version: string, reference_period: string|null, published_at: string|null, is_current: bool, value: int|float, estimated_from: string|null}>
     */
    public function history(string $indicator, string $unitId): array
    {
        $rows = rescue(fn () => AtlasValue::query()
            ->join('atlas_datasets', 'atlas_datasets.id', '=', 'atlas_values.dataset_id')
            ->where('atlas_values.indicator_key', $indicator)
            ->where('atlas_values.unit_id', $unitId)
            ->orderBy('atlas_datasets.reference_period')
            ->orderBy('atlas_datasets.id')
            ->get([
                'atlas_datasets.version', 'atlas_datasets.reference_period', 'atlas_datasets.published_at', 'atlas_datasets.is_current',
                'atlas_values.value', 'atlas_values.estimated_from',
            ]), [], report: false);

        return collect($rows)->map(fn ($row) => [
            'version' => (string) $row->version,
            'reference_period' => $row->reference_period,
            'published_at' => $row->published_at === null ? null : substr((string) $row->published_at, 0, 10),
            'is_current' => (bool) $row->is_current,
            'value' => self::number((float) $row->value),
            'estimated_from' => $row->estimated_from,
        ])->values()->all();
    }

    /**
     * One unit's DTM figures in every round, oldest first, for the card's
     * chart: the measures of HISTORY_INDICATORS per release. A round without
     * a figure for the unit is left out. Null for an unknown unit.
     *
     * @return array{unit_id: string, indicators: list<string>, releases: list<array{version: string, reference_period: string|null, published_at: string|null, is_current: bool, values: array<string, int|float>}>}|null
     */
    public function unitHistory(string $unitId): ?array
    {
        $unit = rescue(fn () => AtlasUnit::query()->find($unitId), report: false);
        if (! $unit instanceof AtlasUnit) {
            return null;
        }

        $rows = AtlasValue::query()
            ->join('atlas_datasets', 'atlas_datasets.id', '=', 'atlas_values.dataset_id')
            ->where('atlas_datasets.source', AtlasIndicators::DTM)
            ->where('atlas_values.unit_id', $unitId)
            ->whereIn('atlas_values.indicator_key', self::HISTORY_INDICATORS)
            ->orderBy('atlas_datasets.reference_period')
            ->orderBy('atlas_datasets.id')
            ->get([
                'atlas_datasets.id', 'atlas_datasets.version', 'atlas_datasets.reference_period', 'atlas_datasets.published_at', 'atlas_datasets.is_current',
                'atlas_values.indicator_key', 'atlas_values.value',
            ]);

        $releases = [];
        foreach ($rows as $row) {
            $id = (int) $row->id;
            $releases[$id] ??= [
                'version' => (string) $row->version,
                'reference_period' => $row->reference_period,
                'published_at' => $row->published_at === null ? null : substr((string) $row->published_at, 0, 10),
                'is_current' => (bool) $row->is_current,
                'values' => [],
            ];
            $releases[$id]['values'][(string) $row->indicator_key] = self::number((float) $row->value);
        }

        return [
            'unit_id' => $unit->id,
            'indicators' => self::HISTORY_INDICATORS,
            'releases' => array_values($releases),
        ];
    }

    /** @return array<string, mixed> */
    private function buildSummary(): array
    {
        $datasets = $this->currentDatasets();
        $units = AtlasUnit::query()
            ->orderByRaw('case when level = ? then 0 else 1 end', [AtlasUnit::LEVEL_GOVERNORATE])
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get()
            ->map(fn (AtlasUnit $unit) => $this->unitRow($unit, withNahiyas: false))
            ->values()->all();

        $indicators = AtlasIndicator::query()->orderBy('sort_order')->get()
            ->map(fn (AtlasIndicator $indicator) => [
                'key' => $indicator->key,
                'group' => $indicator->group,
                'source' => $indicator->source,
                'label_ar' => $indicator->label_ar,
                'unit_ar' => $indicator->unit_ar,
                'kind' => $indicator->kind,
                'scale' => $indicator->scale,
                'breaks' => $indicator->breaks,
                'decimals' => $indicator->decimals,
            ])
            ->values()->all();

        $decimals = array_column($indicators, 'decimals', 'key');
        $values = [];
        $estimated = [];
        $rows = AtlasValue::query()
            ->whereIn('dataset_id', array_keys($datasets))
            ->orderBy('indicator_key')
            ->orderBy('unit_id')
            ->get(['indicator_key', 'unit_id', 'value', 'estimated_from']);
        foreach ($rows as $row) {
            $values[$row->indicator_key][$row->unit_id] = self::number(round((float) $row->value, $decimals[$row->indicator_key] ?? 4));
            if ($row->estimated_from !== null) {
                $estimated[$row->indicator_key][$row->unit_id] = $row->estimated_from;
            }
        }

        $retrieved = array_filter(array_column($datasets, 'retrieved_at'));

        return [
            'as_of' => $retrieved === [] ? null : max($retrieved),
            'datasets' => array_values($datasets),
            'indicators' => $indicators,
            'units' => $units,
            'values' => $values,
            'estimated' => $estimated,
        ];
    }

    /** @return array<string, array<string, mixed>> */
    private function buildPopulations(): array
    {
        $dataset = AtlasDataset::query()->current()->where('source', AtlasIndicators::DTM)->first();
        if ($dataset === null) {
            return [];
        }

        $citation = [
            'source' => $dataset->source,
            'version' => $dataset->version,
            'publisher_ar' => $dataset->publisher_ar,
            'title_ar' => $dataset->title_ar,
            'landing_url' => $dataset->landing_url,
            'licence' => $dataset->licence,
            'reference_period' => $dataset->reference_period,
            'published_at' => $dataset->published_at?->toDateString(),
            'caveat_ar' => $dataset->caveat_ar,
        ];

        $populations = [];
        $rows = AtlasValue::query()
            ->join('atlas_units', 'atlas_units.id', '=', 'atlas_values.unit_id')
            ->where('atlas_values.dataset_id', $dataset->getKey())
            ->where('atlas_values.indicator_key', 'population_total')
            ->where('atlas_units.level', AtlasUnit::LEVEL_GOVERNORATE)
            ->get(['atlas_units.governorate_id', 'atlas_values.value']);
        foreach ($rows as $row) {
            $value = (int) round((float) $row->value);
            if ($value > 0) {
                $populations[(string) $row->governorate_id] = [
                    'value' => $value,
                    'as_of' => $dataset->reference_period,
                    'dataset' => $citation,
                ];
            }
        }

        return $populations;
    }

    /** @return array<int, array<string, mixed>> keyed by dataset id */
    private function currentDatasets(): array
    {
        return AtlasDataset::query()->current()->orderBy('source')->get(self::DATASET_COLUMNS)
            ->mapWithKeys(fn (AtlasDataset $dataset) => [$dataset->getKey() => [
                'id' => (int) $dataset->getKey(),
                'source' => $dataset->source,
                'version' => $dataset->version,
                'publisher_ar' => $dataset->publisher_ar,
                'publisher_en' => $dataset->publisher_en,
                'title_ar' => $dataset->title_ar,
                'landing_url' => $dataset->landing_url,
                'download_url' => $dataset->download_url,
                'licence' => $dataset->licence,
                'reference_period' => $dataset->reference_period,
                'published_at' => $dataset->published_at?->toDateString(),
                'retrieved_at' => $dataset->retrieved_at?->toDateString(),
                'method_ar' => $dataset->method_ar,
                'caveat_ar' => $dataset->caveat_ar,
            ]])
            ->all();
    }

    /** @return array{id: string, level: string, governorate_id: string, name_ar: string, name_en: string|null, status: string|null, ocha_pcode: string|null, carved_from: list<string>|null, area_km2: float|null, admin: array{counts?: array<string, int>, nahiyas?: list<string>, notes_ar?: list<string>, area_note?: string, displaced_units?: list<array{governorate: string, name_ar: string, class: string, host_district: string, host_nahia_ar?: string}>}} */
    private function unitRow(AtlasUnit $unit, bool $withNahiyas = true): array
    {
        $admin = $unit->admin ?? [];
        if (! $withNahiyas) {
            unset($admin['nahiyas']);
        }

        return [
            'id' => $unit->id,
            'level' => $unit->level,
            'governorate_id' => $unit->governorate_id,
            'name_ar' => $unit->name_ar,
            'name_en' => $unit->name_en,
            'status' => $unit->status,
            'ocha_pcode' => $unit->ocha_pcode,
            'carved_from' => $unit->carved_from,
            'area_km2' => $unit->area_km2,
            'admin' => $admin,
        ];
    }

    /**
     * Cached until the next import. An empty answer (nothing imported yet) is
     * not cached, so the first import shows at once; a failure (no atlas
     * tables) is reported and answers `$none`.
     *
     * @template T of array
     *
     * @param  callable(): T  $build
     * @param  T  $none
     * @param  callable(T): bool  $isEmpty
     * @return T
     */
    private function remember(string $key, callable $build, array $none, callable $isEmpty): array
    {
        $generation = AtlasCache::generation();
        $cached = Cache::get($key);
        if (is_array($cached)) {
            return $cached;
        }

        try {
            $built = $build();
        } catch (\Throwable $e) {
            report($e);

            return $none;
        }

        // An import between the read and the write has already forgotten the
        // keys; this build is of the old release, so it must not put them back.
        if (! $isEmpty($built) && AtlasCache::generation() === $generation) {
            Cache::put($key, $built, self::TTL);
        }

        return $built;
    }

    /** A whole number as an int, so the JSON reads `1300`, not `1300.0`. */
    private static function number(float $value): int|float
    {
        return floor($value) === $value && abs($value) < PHP_INT_MAX ? (int) $value : $value;
    }
}
