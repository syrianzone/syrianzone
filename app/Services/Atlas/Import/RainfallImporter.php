<?php

namespace App\Services\Atlas\Import;

use App\Models\Atlas\AtlasAdmin3;
use App\Models\Atlas\AtlasUnit;
use App\Services\Atlas\AtlasIndicators;
use App\Support\Facts;

/**
 * WFP's subnational rainfall indicators (CHIRPS) for the current rainy season,
 * from the committed `rainfall/<dekad>/rainfall.csv`
 * (scripts/atlas/fetch-rainfall.mjs). Three measures: the season's rainfall
 * since 1 September, the normal for the same dekads, and the newest dekad's
 * three-month rainfall in % of normal.
 *
 * Governorates are WFP's admin-1 figures. A district that maps 1:1 to an OCHA
 * district takes WFP's admin-2 figure. Every other district (doc 03: reduced,
 * grown, new, reconstituted) takes its own figure from the snapshot's
 * `chirps-districts.csv` (scripts/atlas/fetch-chirps.mjs: the CHIRPS cells
 * WFP uses, averaged over the official polygon and scaled by WFP's figure for
 * the 2020 district it is mostly made of, so it reads like its neighbours). A snapshot without that file falls back to the figure
 * of the OCHA district it is mostly made of, or its governorate's when WFP
 * has no figure for that district (Banyas, SY1002), with `estimated_from`
 * naming that parent (doc 04 § E).
 */
class RainfallImporter extends DatasetImporter
{
    public const COLUMNS = ['date', 'adm_level', 'adm_id', 'PCODE', 'n_pixels', 'rfh', 'rfh_avg', 'r1h', 'r1h_avg', 'r3h', 'r3h_avg', 'rfq', 'r1q', 'r3q', 'version'];

    public const VERSIONS = ['final', 'prelim'];

    public const CHIRPS_COLUMNS = ['district_id', 'parent', 'cells', 'season_mm', 'season_normal_mm', 'pct_normal', 'chirps_season_mm', 'chirps_normal_mm', 'chirps_pct_normal'];

    /** The snapshot's per-district CHIRPS figures, keyed by unit id; empty when it has none. Set by values(), read by citation(). */
    private array $chirps = [];

    public function source(): string
    {
        return AtlasIndicators::RAINFALL;
    }

    protected function folder(): string
    {
        return 'rainfall';
    }

    protected function reportedIndicator(): string
    {
        return 'rainfall_pct_normal';
    }

    protected function citation(array $provenance): array
    {
        $prelim = $provenance['season']['prelim_from'] ?? null;

        return [
            'publisher_ar' => 'برنامج الأغذية العالمي، اعتماداً على بيانات CHIRPS من مركز مخاطر المناخ (جامعة كاليفورنيا، سانتا باربرا)',
            'title_ar' => 'مؤشرات الهطول المطري على مستوى المحافظات والمناطق في سوريا',
            'method_ar' => 'هطول الموسم مجموع الهطول منذ 1 أيلول، ويُقارن بمعدل الفترة نفسها. والهطول مقارنةً بالمعدل هو هطول آخر ثلاثة أشهر نسبةً إلى معدلها.',
            'caveat_ar' => 'تقديرات من الأقمار الصناعية ومحطات الرصد (CHIRPS)، وليست قياساً مباشراً. '
                .($this->chirps !== []
                    ? 'المناطق التي تغيّرت في تقسيم 2025 محسوبة من خلايا CHIRPS نفسها ضمن حدودها الرسمية، ومعايَرة على رقم البرنامج للمنطقة التي كانت تضم معظمها في تقسيم 2020.'
                    : 'المناطق التي تغيّرت في تقسيم 2025 تأخذ قيمة المنطقة الأم في تقسيم 2020.')
                .($prelim ? ' أرقام الدكادات منذ '.$prelim.' أولية.' : ''),
        ];
    }

    protected function values(string $snapshot, array $provenance): array
    {
        $rows = $this->readCsv("{$snapshot}/rainfall.csv", self::COLUMNS);
        $season = is_array($provenance['season'] ?? null) ? $provenance['season'] : [];
        $start = (string) ($season['start'] ?? '');
        $dekads = (int) ($season['dekads'] ?? 0);

        // Per WFP unit: the season's sums and the newest dekad's three-month anomaly.
        $series = [];
        foreach ($rows as $index => $row) {
            $where = 'rainfall.csv line '.($index + 2);
            if (! in_array($row['version'], self::VERSIONS, true)) {
                throw new AtlasImportException("{$where}: unknown version {$row['version']}");
            }
            if ($row['date'] < $start) {
                throw new AtlasImportException("{$where}: {$row['date']} is before the season ({$start})");
            }
            $key = "{$row['adm_level']}:{$row['PCODE']}";
            $unit = $series[$key] ?? ['rfh' => 0.0, 'rfh_avg' => 0.0, 'dates' => [], 'latest' => '', 'r3q' => null];
            $unit['rfh'] += $this->number($row['rfh'], "{$where} rfh");
            $unit['rfh_avg'] += $this->number($row['rfh_avg'], "{$where} rfh_avg");
            $unit['dates'][$row['date']] = true;
            if ($row['date'] > $unit['latest']) {
                $unit['latest'] = $row['date'];
                $unit['r3q'] = $this->number($row['r3q'], "{$where} r3q");
            }
            $series[$key] = $unit;
        }
        foreach ($series as $key => $unit) {
            if (count($unit['dates']) !== $dekads || $unit['latest'] !== ($season['latest_dekad'] ?? null)) {
                throw new AtlasImportException("{$key} has ".count($unit['dates'])." dekads to {$unit['latest']}, the season {$dekads} to ".json_encode($season['latest_dekad'] ?? null));
            }
        }

        $measures = fn (array $unit) => [
            'rainfall_season_mm' => $unit['rfh'],
            'rainfall_season_normal_mm' => $unit['rfh_avg'],
            'rainfall_pct_normal' => $unit['r3q'],
        ];
        $values = [];
        $push = function (string $unitId, array $unit, ?string $estimatedFrom) use (&$values, $measures) {
            foreach ($measures($unit) as $indicator => $value) {
                $values[] = ['indicator' => $indicator, 'unit' => $unitId, 'value' => (float) $value, 'estimated_from' => $estimatedFrom];
            }
        };

        $governoratePcode = [];
        foreach (Facts::governorates() as $governorate) {
            $governoratePcode[$governorate['id']] = $governorate['pcode'];
            $unit = $series["1:{$governorate['pcode']}"] ?? null;
            if ($unit === null) {
                throw new AtlasImportException("No rainfall for {$governorate['id']} ({$governorate['pcode']})");
            }
            $push(AtlasUnit::governorateId($governorate['id']), $unit, null);
        }

        $this->chirps = $this->readChirps($snapshot, $provenance);
        $shares = $this->admin2Shares();
        $districts = AtlasUnit::query()->where('level', AtlasUnit::LEVEL_DISTRICT)->get(['id', 'governorate_id', 'status', 'ocha_pcode', 'carved_from']);
        foreach ($districts as $district) {
            if (in_array($district->status, ['1:1', null], true)) {
                $unit = $series["2:{$district->ocha_pcode}"] ?? null;
                if ($unit === null) {
                    throw new AtlasImportException("No rainfall for {$district->id}, which is OCHA's {$district->ocha_pcode}");
                }
                $push($district->id, $unit, null);

                continue;
            }
            if (isset($this->chirps[$district->id])) {
                $push($district->id, $this->chirps[$district->id], null);

                continue;
            }
            // The parent: the OCHA district it is mostly made of, or the governorate when WFP has no figure for that one.
            $candidates = $shares[$district->id] ?? [];
            arsort($candidates);
            $parent = (string) array_key_first($candidates);
            if (! isset($series["2:{$parent}"])) {
                $parent = $governoratePcode[$district->governorate_id];
            }
            $push($district->id, $series[(strlen($parent) === 4 ? '1:' : '2:').$parent], $parent);
        }

        return $values;
    }

    /**
     * The snapshot's per-district CHIRPS figures in the shape of a WFP unit
     * (`rfh`, `rfh_avg`, `r3q`), or none when the snapshot has no file, or
     * when the file was calculated from a different WFP release: a refresh
     * that replaced the WFP input but did not get as far as re-running CHIRPS
     * must not mix the two. A sidecar with no `wfp` stamp predates the check.
     *
     * @param  array<string, mixed>  $provenance
     * @return array<string, array{rfh: float, rfh_avg: float, r3q: float}>
     */
    private function readChirps(string $snapshot, array $provenance): array
    {
        $path = "{$snapshot}/chirps-districts.csv";
        if (! is_file($path)) {
            return [];
        }
        $metaPath = "{$snapshot}/chirps.json";
        if (is_file($metaPath)) {
            $meta = json_decode((string) file_get_contents($metaPath), true);
            $wfp = is_array($meta) && is_array($meta['wfp'] ?? null) ? $meta['wfp'] : null;
            if ($wfp !== null) {
                $stale = ($wfp['sha256'] ?? null) !== ($provenance['sha256'] ?? null)
                    || (isset($wfp['version']) && $wfp['version'] !== ($provenance['version'] ?? null));
                if ($stale) {
                    return [];
                }
            }
        }
        $figures = [];
        foreach ($this->readCsv($path, self::CHIRPS_COLUMNS) as $row) {
            $where = "chirps-districts.csv {$row['district_id']}";
            $figures[AtlasUnit::districtId($row['district_id'])] = [
                'rfh' => $this->number($row['season_mm'], "{$where} season_mm"),
                'rfh_avg' => $this->number($row['season_normal_mm'], "{$where} season_normal_mm"),
                'r3q' => $this->number($row['pct_normal'], "{$where} pct_normal"),
            ];
        }

        return $figures;
    }

    /**
     * For each district, the area (km²) each OCHA district contributes to it,
     * through the crosswalk's sub-districts (a split sub-district counts whole
     * for each side; this only ranks the candidates).
     *
     * @return array<string, array<string, float>>
     */
    private function admin2Shares(): array
    {
        $areas = [];
        $path = $this->directory().'/cod-ab/admin3.csv';
        foreach ($this->readCsv($path, ['pcode', 'new_pcode', 'name_en', 'name_ar', 'adm2_pcode', 'adm2_name_en', 'adm1_pcode', 'area_km2']) as $row) {
            $areas[$row['pcode']] = [$row['adm2_pcode'], (float) $row['area_km2']];
        }
        $shares = [];
        foreach (AtlasAdmin3::query()->get() as $admin3) {
            [$adm2, $area] = $areas[$admin3->pcode] ?? [substr($admin3->pcode, 0, 6), 0.0];
            foreach ([$admin3->district_id, ...($admin3->split_with ?? [])] as $district) {
                $shares[$district][$adm2] = ($shares[$district][$adm2] ?? 0) + $area;
            }
        }

        return $shares;
    }
}
