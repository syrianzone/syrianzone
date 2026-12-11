<?php

namespace App\Services\Atlas\Import;

use App\Models\Atlas\AtlasAdmin3;
use App\Models\Atlas\AtlasDataset;
use App\Models\Atlas\AtlasUnit;
use App\Models\Atlas\AtlasValue;
use App\Services\Atlas\AtlasBreaks;
use App\Services\Atlas\AtlasCache;
use App\Services\Atlas\AtlasIndicators;
use App\Support\Facts;
use Illuminate\Support\Facades\DB;

/**
 * Loads the official administrative divisions into the atlas tables: the 14
 * governorates, the 70 official districts plus Damascus, the OCHA sub-district
 * crosswalk, and each unit's administrative counts.
 *
 * It reads only committed files under `storage/app/seed_data/atlas/`:
 *
 *   districts.json                                 the hand-reviewed crosswalk
 *   admin-divisions/<as_of>/report.json            the report's national table
 *   admin-divisions/<as_of>/official-areas.json    each district's drawn area (optional;
 *                                                  scripts/atlas/build-geometry.mjs --report)
 *   cod-ab/admin3.csv                              OCHA's admin-3 list
 *
 * Its measures (administrative units, sub-districts, area) are values of the
 * report's dataset, like any other source's, so their breaks come from the
 * same table.
 *
 * Every check runs before anything is written, and the writes share one
 * transaction, so a bad file leaves the database as it was. A release that is
 * already imported is left alone unless `$force`.
 */
class AdminDivisionsImporter
{
    public const SOURCE = 'admin-divisions';

    private const STATUSES = ['1:1', 'reduced', 'grown', 'new', 'reconstituted'];

    private const COUNT_KEYS = ['cities', 'towns', 'municipalities'];

    public function __construct(private readonly ?string $directory = null) {}

    public function directory(): string
    {
        return $this->directory ?? storage_path('app/seed_data/atlas');
    }

    /**
     * @return array{status: 'imported'|'unchanged', version: string, governorates: int, districts: int, admin3: int}
     */
    public function import(bool $force = false): array
    {
        $crosswalk = $this->readJson($this->directory().'/districts.json');
        $version = $this->string($crosswalk, 'as_of');
        $report = $this->readJson($this->directory()."/admin-divisions/{$version}/report.json");
        $admin3 = $this->readAdmin3($this->directory().'/cod-ab/admin3.csv');

        $areasPath = $this->directory()."/admin-divisions/{$version}/official-areas.json";
        $drawn = is_file($areasPath) ? $this->readJson($areasPath)['districts'] ?? [] : [];

        $plan = $this->plan($crosswalk, $report, $admin3, is_array($drawn) ? $drawn : []);

        $existing = AtlasDataset::query()->where('source', self::SOURCE)->where('version', $version)->first();
        if ($existing !== null && ! $force) {
            return ['status' => 'unchanged', 'version' => $version] + $plan['summary'];
        }

        AtlasIndicators::sync();
        DB::transaction(function () use ($plan, $crosswalk, $report, $version) {
            $keep = array_column($plan['units'], 'id');
            foreach ($plan['units'] as $unit) {
                AtlasUnit::query()->updateOrCreate(['id' => $unit['id']], $unit);
            }
            // A unit dropped from the file loses its crosswalk rows; its values (other sources) stay until re-imported.
            AtlasAdmin3::query()->delete();
            foreach (array_chunk($plan['admin3'], 200) as $chunk) {
                AtlasAdmin3::query()->insert($chunk);
            }
            AtlasUnit::query()->whereNotIn('id', $keep)->whereDoesntHave('values')->delete();

            $source = is_array($crosswalk['source'] ?? null) ? $crosswalk['source'] : [];
            $dataset = AtlasDataset::query()->updateOrCreate(
                ['source' => self::SOURCE, 'version' => $version],
                [
                    'publisher_ar' => $source['publisher_ar'] ?? null,
                    'publisher_en' => $source['publisher_en'] ?? null,
                    'title_ar' => $source['title_ar'] ?? null,
                    'landing_url' => $source['url'] ?? null,
                    'download_url' => null,
                    'licence' => $source['licence'] ?? null,
                    'reference_period' => $version,
                    'published_at' => $version,
                    'retrieved_at' => $source['retrieved_at'] ?? null,
                    'sha256' => $report['localities_sha256'] ?? null,
                    'method_ar' => $source['method_ar'] ?? null,
                    'caveat_ar' => $source['caveat_ar'] ?? null,
                ],
            );
            AtlasDataset::query()->where('source', self::SOURCE)->whereKeyNot($dataset->getKey())->update(['is_current' => false]);
            $dataset->forceFill(['is_current' => true])->save();

            AtlasValue::query()->where('dataset_id', $dataset->getKey())->delete();
            $values = array_map(fn (array $value) => ['dataset_id' => $dataset->getKey(), 'estimated_from' => null] + $value, $this->values($plan['units']));
            foreach (array_chunk($values, 500) as $chunk) {
                AtlasValue::query()->insert($chunk);
            }
            AtlasBreaks::recompute(self::SOURCE);
        });

        AtlasCache::forget();

        return ['status' => 'imported', 'version' => $version] + $plan['summary'];
    }

    /**
     * Validates the inputs against each other and returns the rows to write.
     *
     * @param  array<string, mixed>  $crosswalk
     * @param  array<string, mixed>  $report
     * @param  array<string, array{adm2_pcode: string, adm1_pcode: string, area_km2: float}>  $admin3
     * @param  array<string, mixed>  $drawn  official-areas.json `districts`: district id → `drawn_km2`
     * @return array{units: list<array<string, mixed>>, admin3: list<array<string, mixed>>, summary: array{governorates: int, districts: int, admin3: int}}
     */
    private function plan(array $crosswalk, array $report, array $admin3, array $drawn = []): array
    {
        $version = $this->string($crosswalk, 'as_of');
        $national = is_array($report['national'] ?? null) ? $report['national'] : [];
        $districts = is_array($crosswalk['districts'] ?? null) ? $crosswalk['districts'] : [];
        $assignments = is_array($crosswalk['admin3'] ?? null) ? $crosswalk['admin3'] : [];
        $splits = is_array($crosswalk['splits'] ?? null) ? $crosswalk['splits'] : [];
        $displaced = is_array($crosswalk['displaced_units'] ?? null) ? $crosswalk['displaced_units'] : [];
        $adm2Codes = array_flip(array_column($admin3, 'adm2_pcode'));

        $governorates = [];
        foreach (Facts::governorates() as $governorate) {
            $governorates[$governorate['id']] = $governorate;
        }

        // Districts.
        $districtRows = [];
        $districtIds = ['damascus' => true];
        $perGovernorate = [];
        $totals = ['subdistricts' => 0, 'cities' => 0, 'towns' => 0, 'municipalities' => 0];
        foreach ($districts as $index => $district) {
            if (! is_array($district)) {
                throw new AtlasImportException("districts[{$index}] is not an object");
            }
            $id = $this->string($district, 'id');
            $governorate = $this->string($district, 'governorate');
            if (! isset($governorates[$governorate]) || $governorate === 'damascus') {
                throw new AtlasImportException("District {$id}: unknown governorate {$governorate}");
            }
            if (! str_starts_with($id, "{$governorate}/") || ! preg_match('/^[a-z0-9-]+\/[a-z0-9-]+$/', $id)) {
                throw new AtlasImportException("District id {$id} must be <governorate>/<slug>");
            }
            if (isset($districtIds[$id])) {
                throw new AtlasImportException("Duplicate district id {$id}");
            }
            $districtIds[$id] = true;

            $status = $this->string($district, 'status');
            if (! in_array($status, self::STATUSES, true)) {
                throw new AtlasImportException("District {$id}: unknown status {$status}");
            }
            $ochaPcode = $district['ocha_pcode'] ?? null;
            $carvedFrom = is_array($district['carved_from'] ?? null) ? array_values($district['carved_from']) : [];
            foreach (array_filter([$ochaPcode, ...$carvedFrom]) as $pcode) {
                if (! isset($adm2Codes[$pcode])) {
                    throw new AtlasImportException("District {$id}: {$pcode} is not an OCHA admin-2 pcode");
                }
            }
            if (in_array($status, ['new', 'reconstituted'], true) === ($ochaPcode !== null)) {
                throw new AtlasImportException("District {$id}: a {$status} district ".($ochaPcode === null ? 'needs' : 'has no').' ocha_pcode');
            }

            $nahiyas = is_array($district['nahiyas'] ?? null) ? array_values($district['nahiyas']) : [];
            $counts = is_array($district['counts'] ?? null) ? $district['counts'] : [];
            if ($nahiyas === []) {
                throw new AtlasImportException("District {$id} lists no sub-districts");
            }
            $totals['subdistricts'] += count($nahiyas);
            foreach (self::COUNT_KEYS as $key) {
                $totals[$key] += (int) ($counts[$key] ?? 0);
            }
            $perGovernorate[$governorate] = ($perGovernorate[$governorate] ?? 0) + 1;

            $districtRows[] = [
                'id' => AtlasUnit::districtId($id),
                'level' => AtlasUnit::LEVEL_DISTRICT,
                'governorate_id' => $governorate,
                'name_ar' => $this->string($district, 'name_ar'),
                'name_en' => $this->string($district, 'name_en'),
                'status' => $status,
                'ocha_pcode' => $ochaPcode,
                'carved_from' => $carvedFrom === [] ? null : $carvedFrom,
                'sort_order' => (int) ($district['sort_order'] ?? $index + 1),
                'area_km2' => null,
                'admin' => array_filter([
                    'nahiyas' => $nahiyas,
                    'counts' => $counts,
                    'notes_ar' => $district['notes_ar'] ?? null,
                    'area_note' => $district['area_note'] ?? null,
                ], fn ($value) => $value !== null),
                'admin_as_of' => $version,
            ];
        }

        // The national table: districts per governorate, and the totals with the Golan displaced units.
        foreach ($governorates as $id => $governorate) {
            $row = $national[$governorate['national_id_prefix']] ?? null;
            if (! is_array($row)) {
                throw new AtlasImportException("report.json has no row for {$id} ({$governorate['national_id_prefix']})");
            }
            if ((int) $row['districts'] !== ($perGovernorate[$id] ?? 0)) {
                throw new AtlasImportException("{$id}: districts.json has ".($perGovernorate[$id] ?? 0)." districts, the report {$row['districts']}");
            }
        }
        $totalRow = is_array($national['00'] ?? null) ? $national['00'] : [];
        $displacedCounts = ['cities' => 0, 'towns' => 0, 'municipalities' => 0];
        $classKeys = ['city' => 'cities', 'town' => 'towns', 'municipality' => 'municipalities'];
        foreach ($displaced as $unit) {
            $class = is_array($unit) ? ($unit['class'] ?? null) : null;
            if (! is_string($class) || ! isset($classKeys[$class])) {
                throw new AtlasImportException('A displaced unit has no class (city, town or municipality)');
            }
            $displacedCounts[$classKeys[$class]]++;
        }
        $expected = ['districts' => count($districts)] + $totals;
        foreach (self::COUNT_KEYS as $key) {
            $expected[$key] += $displacedCounts[$key];
        }
        foreach ($expected as $key => $value) {
            if ((int) ($totalRow[$key] ?? -1) !== $value) {
                throw new AtlasImportException("National {$key}: districts.json adds up to {$value}, the report says ".($totalRow[$key] ?? 'nothing'));
            }
        }

        // The crosswalk: every OCHA admin 3 exactly once, to a known district.
        $admin3Rows = [];
        $splitPcodes = [];
        foreach ($splits as $split) {
            $pcode = is_array($split) ? ($split['admin3'] ?? null) : null;
            $targets = is_array($split) && is_array($split['districts'] ?? null) ? array_values($split['districts']) : [];
            if (! is_string($pcode) || count($targets) < 2) {
                throw new AtlasImportException('A split needs admin3 and at least two districts');
            }
            if (isset($splitPcodes[$pcode]) || array_key_exists($pcode, $assignments)) {
                throw new AtlasImportException("{$pcode} is assigned more than once");
            }
            $splitPcodes[$pcode] = true;
            foreach ($targets as $target) {
                if (! isset($districtIds[$target])) {
                    throw new AtlasImportException("Split {$pcode}: unknown district {$target}");
                }
            }
            $admin3Rows[] = [
                'pcode' => $pcode,
                'district_id' => AtlasUnit::districtId($targets[0]),
                'split' => true,
                'split_with' => json_encode(array_map(fn ($t) => AtlasUnit::districtId($t), array_slice($targets, 1))),
            ];
        }
        foreach ($assignments as $pcode => $target) {
            if (! is_string($target) || ! isset($districtIds[$target])) {
                throw new AtlasImportException("{$pcode}: unknown district ".json_encode($target));
            }
            $admin3Rows[] = ['pcode' => (string) $pcode, 'district_id' => AtlasUnit::districtId($target), 'split' => false, 'split_with' => null];
        }
        $assigned = array_column($admin3Rows, 'pcode');
        if ($missing = array_diff(array_keys($admin3), $assigned)) {
            throw new AtlasImportException('OCHA admin 3 not assigned: '.implode(', ', array_slice($missing, 0, 10)));
        }
        if ($unknown = array_diff($assigned, array_keys($admin3))) {
            throw new AtlasImportException('Not an OCHA admin-3 pcode: '.implode(', ', array_slice($unknown, 0, 10)));
        }
        foreach ($admin3Rows as $row) {
            $target = substr($row['district_id'], 5);
            $governorate = $target === 'damascus' ? 'damascus' : explode('/', $target)[0];
            $expectedPrefix = $governorates[$governorate]['pcode'];
            if ($admin3[$row['pcode']]['adm1_pcode'] !== $expectedPrefix) {
                throw new AtlasImportException("{$row['pcode']} is in {$admin3[$row['pcode']]['adm1_pcode']}, not in {$governorate}");
            }
        }

        // District areas: the OCHA sub-districts each one is made of. A district with a split piece waits for the geometry.
        $areas = [];
        $hasSplit = [];
        foreach ($admin3Rows as $row) {
            $ids = $row['split'] ? [$row['district_id'], ...json_decode((string) $row['split_with'], true)] : [$row['district_id']];
            foreach ($ids as $id) {
                $areas[$id] = ($areas[$id] ?? 0) + ($row['split'] ? 0 : $admin3[$row['pcode']]['area_km2']);
                if ($row['split']) {
                    $hasSplit[$id] = true;
                }
            }
        }
        // The drawn area (official-areas.json) wins: it is the geometry the map shows, split pieces included.
        foreach ($districtRows as &$districtRow) {
            $drawnKm2 = $drawn[substr($districtRow['id'], 5)]['drawn_km2'] ?? null;
            $districtRow['area_km2'] = is_numeric($drawnKm2)
                ? (float) $drawnKm2
                : (isset($hasSplit[$districtRow['id']]) ? null : round($areas[$districtRow['id']] ?? 0, 1));
        }
        unset($districtRow);

        // Governorates, and Damascus as its own district-level unit.
        $displacedBy = [];
        foreach ($displaced as $unit) {
            $displacedBy[$unit['governorate'] ?? ''][] = $unit;
        }
        $governorateAreas = [];
        foreach ($admin3 as $row) {
            $governorateAreas[$row['adm1_pcode']] = ($governorateAreas[$row['adm1_pcode']] ?? 0) + $row['area_km2'];
        }
        $governorateRows = [];
        foreach ($governorates as $id => $governorate) {
            $row = $national[$governorate['national_id_prefix']];
            $governorateRows[] = [
                'id' => AtlasUnit::governorateId($id),
                'level' => AtlasUnit::LEVEL_GOVERNORATE,
                'governorate_id' => $id,
                'name_ar' => $governorate['name_ar'],
                'name_en' => $governorate['name_en'],
                'status' => null,
                'ocha_pcode' => $governorate['pcode'],
                'carved_from' => null,
                'sort_order' => (int) $governorate['sort_order'],
                'area_km2' => round($governorateAreas[$governorate['pcode']] ?? 0, 1),
                'admin' => array_filter([
                    'counts' => [
                        'districts' => (int) $row['districts'],
                        'subdistricts' => (int) $row['subdistricts'],
                        'cities' => (int) $row['cities'],
                        'towns' => (int) $row['towns'],
                        'municipalities' => (int) $row['municipalities'],
                        'units' => (int) $row['total'],
                    ],
                    'displaced_units' => $displacedBy[$id] ?? null,
                ], fn ($value) => $value !== null),
                'admin_as_of' => $version,
            ];
        }
        $damascus = $governorates['damascus'];
        $governorateRows[] = [
            'id' => AtlasUnit::districtId('damascus'),
            'level' => AtlasUnit::LEVEL_DISTRICT,
            'governorate_id' => 'damascus',
            'name_ar' => $damascus['name_ar'],
            'name_en' => $damascus['name_en'],
            'status' => null,
            'ocha_pcode' => 'SY0100',
            'carved_from' => null,
            'sort_order' => 0,
            'area_km2' => round($governorateAreas[$damascus['pcode']] ?? 0, 1),
            'admin' => ['notes_ar' => ['دمشق محافظة بلا مناطق؛ تقسيمها الإداري دوائر خدمات وأحياء.']],
            'admin_as_of' => $version,
        ];

        return [
            'units' => [...$governorateRows, ...$districtRows],
            'admin3' => $admin3Rows,
            'summary' => ['governorates' => count($governorates), 'districts' => count($districtRows) + 1, 'admin3' => count($admin3Rows)],
        ];
    }

    /**
     * The report's measures for each unit: administrative units (cities, towns
     * and municipalities), sub-districts and area. Damascus has no
     * sub-districts or units in the report's sense, so it has only an area.
     *
     * @param  list<array<string, mixed>>  $units
     * @return list<array{indicator_key: string, unit_id: string, value: float}>
     */
    private function values(array $units): array
    {
        $values = [];
        foreach ($units as $unit) {
            $measures = [];
            if ($unit['area_km2'] !== null) {
                $measures['area_km2'] = $unit['area_km2'];
            }
            $counts = $unit['admin']['counts'] ?? null;
            if ($unit['governorate_id'] !== 'damascus' && is_array($counts)) {
                if ($unit['level'] === AtlasUnit::LEVEL_GOVERNORATE) {
                    $measures['admin_units'] = $counts['units'];
                    $measures['subdistricts'] = $counts['subdistricts'];
                } else {
                    $measures['admin_units'] = array_sum(array_map(fn (string $key) => (int) ($counts[$key] ?? 0), self::COUNT_KEYS));
                    $measures['subdistricts'] = count($unit['admin']['nahiyas']);
                }
            }
            foreach ($measures as $indicator => $value) {
                $values[] = ['indicator_key' => $indicator, 'unit_id' => $unit['id'], 'value' => (float) $value];
            }
        }

        return $values;
    }

    /** @return array<string, mixed> */
    private function readJson(string $path): array
    {
        if (! is_file($path)) {
            throw new AtlasImportException("Missing {$path}");
        }
        $decoded = json_decode((string) file_get_contents($path), true);
        if (! is_array($decoded)) {
            throw new AtlasImportException("Not valid JSON: {$path}");
        }

        return $decoded;
    }

    /** @return array<string, array{adm2_pcode: string, adm1_pcode: string, area_km2: float}> */
    private function readAdmin3(string $path): array
    {
        if (! is_file($path)) {
            throw new AtlasImportException("Missing {$path}");
        }
        $handle = fopen($path, 'r');
        $header = $handle === false ? false : fgetcsv($handle, escape: '');
        if ($handle === false || $header === false) {
            throw new AtlasImportException("Could not read {$path}");
        }
        $rows = [];
        while (($values = fgetcsv($handle, escape: '')) !== false) {
            $row = array_combine($header, $values);
            $rows[$row['pcode']] = [
                'adm2_pcode' => $row['adm2_pcode'],
                'adm1_pcode' => $row['adm1_pcode'],
                'area_km2' => (float) $row['area_km2'],
            ];
        }
        fclose($handle);

        return $rows;
    }

    /** @param  array<string, mixed>  $data */
    private function string(array $data, string $key): string
    {
        $value = $data[$key] ?? null;
        if (! is_string($value) || $value === '') {
            throw new AtlasImportException("Missing {$key}");
        }

        return $value;
    }
}
