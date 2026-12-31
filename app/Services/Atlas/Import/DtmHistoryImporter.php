<?php

namespace App\Services\Atlas\Import;

use App\Models\Atlas\AtlasDataset;
use App\Models\Atlas\AtlasUnit;
use App\Services\Atlas\AtlasIndicators;
use App\Support\Seo\Preview\Arabic;
use Illuminate\Support\Facades\DB;

/**
 * IOM DTM's earlier Baseline Assessment rounds, as earlier releases of the
 * DTM dataset: every `dtm-history/round-N/` folder (units.csv and its
 * provenance, scripts/atlas/fetch-dtm-history.mjs) becomes one dataset row
 * that is never current, so the map keeps showing the newest round while
 * `AtlasData::history()` charts a unit across all of them.
 *
 * Only per-unit sums are committed for these rounds, so the checks are
 * lighter than DtmImporter's: the governorates add up to the round's national
 * totals, every unit exists, and no count is negative. The districts of a
 * governorate may add up to less than it when a location could not be placed.
 */
class DtmHistoryImporter extends DtmImporter
{
    public const UNITS_COLUMNS = ['unit_id', 'residents', 'idps', 'idp_returnees', 'arrivals_origin', 'arrivals_elsewhere', 'total_population'];

    protected function folder(): string
    {
        return 'dtm-history';
    }

    protected function citation(array $provenance): array
    {
        $round = (int) ($provenance['round'] ?? 0);
        $locations = number_format((int) ($provenance['locations'] ?? 0));

        return [
            'publisher_ar' => 'مصفوفة تتبع النزوح في المنظمة الدولية للهجرة',
            'title_ar' => "تقييم خط الأساس في سوريا، الجولة {$round} (".Arabic::yearMonth($this->string($provenance, 'reference_period')).')',
            'method_ar' => "تقديرات المخبرين الرئيسيين في {$locations} موقعاً. جولة سابقة تُعرض في تطوّر الأرقام عبر الجولات، والمحافظات والمناطق محسوبة كما في الجولة الحالية.",
            'caveat_ar' => 'تقديرات وليست تعداداً سكانياً. تغيّرت قائمة المواقع بين الجولات (شملت بعض الجولات المخيمات)، فالفرق بين جولتين لا يعني حركة سكان بالضرورة.',
        ];
    }

    /**
     * Imports every round in the folder that is not in the database yet (or
     * all of them, forced). A round already imported as the current release
     * is left alone even when forced: the current release belongs to `dtm`.
     *
     * @return list<array{status: 'imported'|'unchanged', version: string, values: int}>
     */
    public function importAll(bool $force = false): array
    {
        $root = $this->directory().'/'.$this->folder();
        $folders = array_values(array_filter(glob("{$root}/round-*", GLOB_ONLYDIR) ?: [], fn (string $path) => is_file("{$path}/provenance.json")));
        usort($folders, fn (string $a, string $b) => strcmp($this->sortKey(basename($a)), $this->sortKey(basename($b))));
        if ($folders !== [] && ! AtlasUnit::query()->exists()) {
            throw new AtlasImportException('No atlas units: run atlas:import admin-divisions first');
        }
        AtlasIndicators::sync();

        $results = [];
        foreach ($folders as $snapshot) {
            $provenance = $this->provenance($snapshot);
            $version = $provenance['version'];
            $existing = AtlasDataset::query()->where('source', $this->source())->where('version', $version)->first();
            if ($existing !== null && (! $force || $existing->is_current)) {
                $results[] = ['status' => 'unchanged', 'version' => $version, 'values' => $existing->values()->count()];

                continue;
            }
            $values = $this->values($snapshot, $provenance);
            $this->check($values);
            DB::transaction(fn () => $this->write($provenance, $version, $values, current: false));
            $results[] = ['status' => 'imported', 'version' => $version, 'values' => count($values)];
        }

        return $results;
    }

    public function import(bool $force = false, bool $acceptLargeChanges = false): array
    {
        throw new AtlasImportException('The DTM history has no current release: use importAll()');
    }

    protected function values(string $snapshot, array $provenance): array
    {
        $where = basename($snapshot).'/units.csv';
        $rows = $this->readCsv("{$snapshot}/units.csv", self::UNITS_COLUMNS);
        $units = AtlasUnit::query()->get(['id', 'level', 'area_km2'])->keyBy('id');
        $groups = array_slice(self::UNITS_COLUMNS, 1);
        $national = array_fill_keys($groups, 0);

        $values = [];
        foreach ($rows as $row) {
            $unit = $units[$row['unit_id']] ?? null;
            if ($unit === null) {
                throw new AtlasImportException("{$where}: unknown unit {$row['unit_id']}");
            }
            $sum = [];
            foreach ($groups as $column) {
                $sum[$column] = $this->count($row[$column], "{$where} {$row['unit_id']} {$column}");
                if ($unit->level === AtlasUnit::LEVEL_GOVERNORATE) {
                    $national[$column] += $sum[$column];
                }
            }
            foreach (self::measures($sum, $unit->area_km2) as $indicator => $value) {
                $values[] = ['indicator' => $indicator, 'unit' => $unit->id, 'value' => (float) $value];
            }
        }

        foreach ($groups as $column) {
            $expected = $provenance['totals'][$column] ?? null;
            if ($expected !== $national[$column]) {
                throw new AtlasImportException("{$where}: the governorates' {$column} add up to {$national[$column]}, provenance.json says ".json_encode($expected));
            }
        }

        return $values;
    }
}
