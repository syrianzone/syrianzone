<?php

namespace App\Services\Atlas\Import;

use App\Models\Atlas\AtlasUnit;
use App\Services\Atlas\AtlasIndicators;
use App\Support\Facts;
use App\Support\Seo\Preview\Arabic;

/**
 * IOM DTM Syria, Baseline Assessment: population, IDPs, IDP returnees and
 * arrivals from abroad per governorate and official district, from the
 * committed `dtm/round-N/locations.csv` (scripts/atlas/fetch-dtm.mjs).
 *
 * Governorates sum the locations by DTM's own `admin1_pcode`; districts by the
 * `district_id` the fetch script found for each location. Before anything is
 * written it checks that the file's totals are the provenance's, that the
 * districts of each governorate add up to it exactly, and that each district
 * that maps 1:1 to an OCHA district is within 0.5 % of DTM's own sum for it.
 */
class DtmImporter extends DatasetImporter
{
    public const COLUMNS = [
        'location_pcode', 'location_type', 'name_en', 'admin1_pcode', 'admin2_pcode', 'admin3_pcode', 'admin4_pcode',
        'lon', 'lat', 'district_id', 'district_match',
        'residents', 'idps', 'idp_returnees', 'arrivals_origin', 'arrivals_elsewhere',
        'idp_returnees_year', 'arrivals_origin_year', 'arrivals_elsewhere_year', 'total_population',
    ];

    /** The parts of `total_population`. */
    private const COMPONENTS = ['residents', 'idps', 'idp_returnees', 'arrivals_origin', 'arrivals_elsewhere'];

    private const COUNTS = [...self::COMPONENTS, 'idp_returnees_year', 'arrivals_origin_year', 'arrivals_elsewhere_year', 'total_population'];

    /** How far a 1:1 district may be from DTM's own admin-2 sum, in %. Locations on a boundary fall on either side of it. */
    public const ONE_TO_ONE_TOLERANCE_PERCENT = 0.5;

    public function source(): string
    {
        return AtlasIndicators::DTM;
    }

    protected function folder(): string
    {
        return 'dtm';
    }

    protected function sortKey(string $name): string
    {
        return str_pad((string) (int) preg_replace('/\D/', '', $name), 6, '0', STR_PAD_LEFT);
    }

    protected function reportedIndicator(): string
    {
        return 'population_total';
    }

    protected function guardedIndicator(): ?string
    {
        return 'population_total';
    }

    protected function citation(array $provenance): array
    {
        $round = (int) ($provenance['round'] ?? 0);
        $locations = number_format((int) ($provenance['locations'] ?? 0));

        return [
            'publisher_ar' => 'مصفوفة تتبع النزوح في المنظمة الدولية للهجرة',
            'title_ar' => "تقييم خط الأساس في سوريا، الجولة {$round} (".Arabic::yearMonth($this->string($provenance, 'reference_period')).')',
            'method_ar' => "تقديرات المخبرين الرئيسيين في {$locations} تجمعاً وحياً، تجمعها المنظمة الدولية للهجرة شهرياً. المحافظات بحسب ترميز المنظمة، والمناطق بحسب موقع كل تجمع ضمن حدود المناطق الرسمية.",
            'caveat_ar' => 'تقديرات وليست تعداداً سكانياً، والمجموع الوطني أعلى من تقدير الأمم المتحدة لعدد السكان.',
        ];
    }

    protected function values(string $snapshot, array $provenance): array
    {
        $rows = $this->readCsv("{$snapshot}/locations.csv", self::COLUMNS);

        $governorateOf = [];
        foreach (Facts::governorates() as $governorate) {
            $governorateOf[$governorate['pcode']] = $governorate['id'];
        }
        $units = AtlasUnit::query()->get(['id', 'level', 'governorate_id', 'status', 'ocha_pcode', 'area_km2'])->keyBy('id');

        $sums = [];
        $national = array_fill_keys(self::COUNTS, 0);
        $admin2 = [];
        foreach ($rows as $index => $row) {
            $where = 'locations.csv '.($row['location_pcode'] ?: 'line '.($index + 2));
            $counts = [];
            foreach (self::COUNTS as $column) {
                $counts[$column] = $this->count($row[$column], "{$where} {$column}");
            }
            if (array_sum(array_intersect_key($counts, array_flip(self::COMPONENTS))) !== $counts['total_population']) {
                throw new AtlasImportException("{$where}: its parts do not add up to total_population");
            }
            $governorate = $governorateOf[$row['admin1_pcode']] ?? null;
            if ($governorate === null) {
                throw new AtlasImportException("{$where}: unknown governorate {$row['admin1_pcode']}");
            }
            $district = AtlasUnit::districtId($row['district_id']);
            if (($units[$district]->governorate_id ?? null) !== $governorate) {
                throw new AtlasImportException("{$where}: district {$row['district_id']} is not a district of {$governorate}");
            }
            foreach ([AtlasUnit::governorateId($governorate), $district] as $unit) {
                foreach ($counts as $column => $count) {
                    $sums[$unit][$column] = ($sums[$unit][$column] ?? 0) + $count;
                }
            }
            foreach ($counts as $column => $count) {
                $national[$column] += $count;
            }
            $admin2[$row['admin2_pcode']] = ($admin2[$row['admin2_pcode']] ?? 0) + $counts['total_population'];
        }

        // The file is the whole round.
        foreach (self::COUNTS as $column) {
            $expected = $provenance['totals'][$column] ?? null;
            if ($expected !== $national[$column]) {
                throw new AtlasImportException("National {$column}: locations.csv adds up to {$national[$column]}, provenance.json says ".json_encode($expected));
            }
        }

        // The districts of a governorate add up to it.
        foreach ($units as $unit) {
            if ($unit->level !== AtlasUnit::LEVEL_GOVERNORATE || ! isset($sums[$unit->id])) {
                continue;
            }
            $districts = 0;
            foreach ($units as $district) {
                if ($district->level === AtlasUnit::LEVEL_DISTRICT && $district->governorate_id === $unit->governorate_id) {
                    $districts += $sums[$district->id]['total_population'] ?? 0;
                }
            }
            if ($districts !== $sums[$unit->id]['total_population']) {
                throw new AtlasImportException("{$unit->id}: its districts add up to {$districts}, the governorate to {$sums[$unit->id]['total_population']}");
            }
        }

        // A 1:1 district is DTM's own admin-2 sum, give or take the locations on its boundary.
        foreach ($units as $unit) {
            if ($unit->level !== AtlasUnit::LEVEL_DISTRICT || ! in_array($unit->status, ['1:1', null], true) || $unit->ocha_pcode === null) {
                continue;
            }
            $theirs = $admin2[$unit->ocha_pcode] ?? 0;
            $ours = $sums[$unit->id]['total_population'] ?? 0;
            $off = $theirs === 0 ? ($ours === 0 ? 0.0 : INF) : abs($ours - $theirs) / $theirs * 100;
            if ($off > self::ONE_TO_ONE_TOLERANCE_PERCENT) {
                throw new AtlasImportException(sprintf('%s: %d people by location, %d in DTM\'s %s (%.2f%% apart)', $unit->id, $ours, $theirs, $unit->ocha_pcode, $off));
            }
        }

        $values = [];
        foreach ($sums as $unit => $sum) {
            foreach (self::measures($sum, $units[$unit]->area_km2 ?? null) as $indicator => $value) {
                $values[] = ['indicator' => $indicator, 'unit' => $unit, 'value' => (float) $value];
            }
        }

        return $values;
    }

    /**
     * A unit's measures from its summed groups. The year-to-date groups are
     * optional: the earlier rounds of the history do not report them.
     *
     * @param  array<string, int>  $sum
     * @return array<string, int|float>
     */
    public static function measures(array $sum, ?float $area): array
    {
        $total = $sum['total_population'];
        $arrivals = $sum['arrivals_origin'] + $sum['arrivals_elsewhere'];
        $measures = [
            'population_total' => $total,
            'residents' => $sum['residents'],
            'idps' => $sum['idps'],
            'idp_returnees' => $sum['idp_returnees'],
            'abroad_arrivals' => $arrivals,
            'abroad_arrivals_origin' => $sum['arrivals_origin'],
            'abroad_arrivals_elsewhere' => $sum['arrivals_elsewhere'],
        ];
        if (isset($sum['idp_returnees_year'], $sum['arrivals_origin_year'], $sum['arrivals_elsewhere_year'])) {
            $measures['idp_returnees_year'] = $sum['idp_returnees_year'];
            $measures['abroad_arrivals_year'] = $sum['arrivals_origin_year'] + $sum['arrivals_elsewhere_year'];
        }
        if ($total > 0) {
            $measures['idp_share'] = $sum['idps'] / $total * 100;
            $measures['returns_per_1000'] = ($sum['idp_returnees'] + $arrivals) / $total * 1000;
        }
        if ($area !== null && $area > 0) {
            $measures['density'] = $total / $area;
        }

        return $measures;
    }
}
