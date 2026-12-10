<?php

use App\Models\Atlas\AtlasDataset;
use App\Models\Atlas\AtlasIndicator;
use App\Models\Atlas\AtlasUnit;
use App\Models\Atlas\AtlasValue;
use App\Services\Atlas\AtlasBreaks;
use App\Services\Atlas\AtlasCache;
use App\Services\Atlas\Import\AdminDivisionsImporter;
use App\Services\Atlas\Import\AtlasImportException;
use App\Services\Atlas\Import\ClimateImporter;
use App\Services\Atlas\Import\DtmImporter;
use App\Services\Atlas\Import\RainfallImporter;
use App\Support\Facts;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;

/*
|--------------------------------------------------------------------------
| atlas:import dtm | rainfall | climate, against fixture snapshots
|--------------------------------------------------------------------------
|
| tests/Fixtures/atlas/ holds a DTM round of five locations (Damascus and
| two Aleppo districts, one of them new) and three dekads of rainfall for
| the 14 governorates and two OCHA districts. The climate snapshot is
| written per test: 36 years of months for 14 capitals is too long to read.
|
*/

const DATASET_FIXTURE = __DIR__.'/../../Fixtures/atlas';

/** A throwaway copy of the fixture, changed by `$edit($dir)`. */
function datasetFixture(?callable $edit = null): string
{
    $dir = sys_get_temp_dir().'/atlas-datasets-'.bin2hex(random_bytes(4));
    File::copyDirectory(DATASET_FIXTURE, $dir);
    if ($edit !== null) {
        $edit($dir);
    }

    return $dir;
}

/** Rewrites one CSV of a fixture copy: `$edit` gets and returns the rows (header first). */
function editCsv(string $path, callable $edit): void
{
    $rows = array_map(fn (string $line) => str_getcsv($line, escape: ''), file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES));
    $handle = fopen($path, 'w');
    foreach ($edit($rows) as $row) {
        fputcsv($handle, $row, eol: "\n", escape: '');
    }
    fclose($handle);
}

/** Rewrites one JSON file of a fixture copy. */
function editJson(string $path, callable $edit): void
{
    file_put_contents($path, json_encode($edit(json_decode((string) file_get_contents($path), true)), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
}

/** A second DTM round: the first with every count scaled by `$factor` in the rows `$where` selects. */
function addDtmRound(string $dir, float $factor, callable $where): void
{
    File::copyDirectory("{$dir}/dtm/round-1", "{$dir}/dtm/round-2");
    $totals = [];
    editCsv("{$dir}/dtm/round-2/locations.csv", function (array $rows) use ($factor, $where, &$totals) {
        $header = $rows[0];
        foreach (array_slice($rows, 1, null, true) as $i => $row) {
            $named = array_combine($header, $row);
            if ($where($named)) {
                foreach (['residents', 'idps', 'idp_returnees', 'arrivals_origin', 'arrivals_elsewhere', 'idp_returnees_year', 'arrivals_origin_year', 'arrivals_elsewhere_year'] as $column) {
                    $named[$column] = (string) (int) round((int) $named[$column] * $factor);
                }
                $named['total_population'] = (string) ((int) $named['residents'] + (int) $named['idps'] + (int) $named['idp_returnees'] + (int) $named['arrivals_origin'] + (int) $named['arrivals_elsewhere']);
            }
            foreach (array_slice($header, 11) as $column) {
                $totals[$column] = ($totals[$column] ?? 0) + (int) $named[$column];
            }
            $rows[$i] = array_values($named);
        }

        return $rows;
    });
    editJson("{$dir}/dtm/round-2/provenance.json", fn (array $p) => ['version' => 'round-2', 'round' => 2, 'reference_period' => '2026-02', 'totals' => $totals] + $p);
}

/** Writes a climate snapshot to `$dir`: 1991-01 to `$last`, 15 °C and 30 mm a month, the last 12 months `$warmer` °C warmer and twice as wet. */
function writeClimate(string $dir, string $last = '2026-11', float $warmer = 1.0, array $skip = []): void
{
    $folder = "{$dir}/climate/{$last}";
    File::ensureDirectoryExists($folder);
    $months = [];
    for ($year = 1991, $month = 1; sprintf('%04d-%02d', $year, $month) <= $last; ($month === 12 ? [$year++, $month = 1] : $month++)) {
        $months[] = sprintf('%04d-%02d', $year, $month);
    }
    $recent = array_slice($months, -12);
    $lines = ['governorate_id,month,temperature_mean_c,precipitation_mm,days'];
    foreach (Facts::governorates() as $governorate) {
        foreach ($months as $month) {
            if (in_array("{$governorate['id']} {$month}", $skip, true)) {
                continue;
            }
            $isRecent = in_array($month, $recent, true);
            $lines[] = sprintf('%s,%s,%.2f,%.1f,30', $governorate['id'], $month, 15 + ($isRecent ? $warmer : 0), $isRecent ? 60 : 30);
        }
    }
    file_put_contents("{$folder}/climate.csv", implode("\n", $lines)."\n");
    file_put_contents("{$folder}/provenance.json", json_encode([
        'source' => 'era5-climate', 'version' => $last, 'reference_period' => "1991-01/{$last}", 'publisher' => 'Fixture Open-Meteo',
        'landing_url' => 'https://example.org/era5', 'download_url' => 'https://example.org/era5/archive', 'licence' => 'CC BY 4.0',
        'published_at' => null, 'retrieved_at' => '2026-12-10', 'sha256' => str_repeat('0', 64),
    ]));
}

/** @return array<string, float> unit → value of one measure in the current release of its source */
function currentValues(string $indicator): array
{
    return AtlasValue::query()->where('indicator_key', $indicator)
        ->whereHas('dataset', fn ($q) => $q->where('is_current', true))
        ->pluck('value', 'unit_id')->map(fn ($v) => (float) $v)->all();
}

beforeEach(function () {
    (new AdminDivisionsImporter(DATASET_FIXTURE))->import();
});

describe('dtm', function () {
    it('sums the locations per governorate and per district, with the derived measures', function () {
        $result = (new DtmImporter(DATASET_FIXTURE))->import();

        expect($result)->toMatchArray(['status' => 'imported', 'source' => 'dtm-baseline', 'version' => 'round-1']);

        expect(currentValues('population_total'))->toEqual([
            'gov:damascus' => 1300.0, 'dist:damascus' => 1300.0,
            'gov:aleppo' => 4135.0, 'dist:aleppo/jebel-saman' => 2950.0, 'dist:aleppo/al-atarib' => 1185.0,
        ]);
        expect(currentValues('abroad_arrivals')['gov:aleppo'])->toBe(65.0)
            ->and(currentValues('abroad_arrivals_elsewhere')['gov:aleppo'])->toBe(5.0)
            ->and(currentValues('abroad_arrivals_year')['dist:aleppo/al-atarib'])->toBe(2.0)
            ->and(currentValues('idp_share')['gov:damascus'])->toBe(round(200 / 1300 * 100, 4))
            ->and(currentValues('returns_per_1000')['gov:damascus'])->toBe(round(100 / 1300 * 1000, 4))
            ->and(currentValues('density')['dist:damascus'])->toBe(round(1300 / 116.7, 4))
            // Jebel Saman holds a split piece and the fixture has no official-areas.json: no area, so no density.
            ->and(currentValues('density'))->not->toHaveKey('dist:aleppo/jebel-saman');

        $dataset = AtlasDataset::query()->where('source', 'dtm-baseline')->sole();
        expect($dataset->is_current)->toBeTrue()
            ->and($dataset->title_ar)->toBe('تقييم خط الأساس في سوريا، الجولة 1 (كانون الثاني 2026)')
            ->and($dataset->publisher_en)->toBe('Fixture DTM')
            ->and($dataset->download_url)->toBe('https://example.org/dtm/round-1.xlsx')
            ->and($dataset->published_at->toDateString())->toBe('2026-03-01');
    });

    it('is idempotent, and --force rewrites the release without duplicating it', function () {
        $importer = new DtmImporter(DATASET_FIXTURE);
        $importer->import();
        $count = AtlasValue::query()->count();

        expect($importer->import()['status'])->toBe('unchanged')
            ->and(AtlasValue::query()->count())->toBe($count);
        expect($importer->import(force: true)['status'])->toBe('imported')
            ->and(AtlasValue::query()->count())->toBe($count)
            ->and(AtlasDataset::query()->where('source', 'dtm-baseline')->count())->toBe(1);
    });

    it('keeps the earlier round and makes the newest current', function () {
        (new DtmImporter(DATASET_FIXTURE))->import();
        $dir = datasetFixture(fn (string $dir) => addDtmRound($dir, 1.1, fn (array $row) => true));
        try {
            $result = (new DtmImporter($dir))->import();
        } finally {
            File::deleteDirectory($dir);
        }

        expect($result['version'])->toBe('round-2')
            ->and(collect($result['changes'])->firstWhere('unit', 'gov:aleppo'))->toMatchArray(['old' => 4135.0, 'new' => 4549.0, 'percent' => 10.0]);
        expect(AtlasDataset::query()->where('source', 'dtm-baseline')->orderBy('version')->pluck('is_current', 'version')->all())
            ->toBe(['round-1' => false, 'round-2' => true]);
        expect(currentValues('population_total')['gov:aleppo'])->toBe(4549.0)
            ->and(AtlasValue::query()->whereHas('dataset', fn ($q) => $q->where('version', 'round-1'))->where('unit_id', 'gov:aleppo')->where('indicator_key', 'population_total')->value('value'))->toEqual(4135);
    });

    it('stops at a governorate moving more than 15 % until the change is accepted', function () {
        (new DtmImporter(DATASET_FIXTURE))->import();
        $dir = datasetFixture(fn (string $dir) => addDtmRound($dir, 1.5, fn (array $row) => $row['admin1_pcode'] === 'SY02'));
        try {
            expect(fn () => (new DtmImporter($dir))->import())
                ->toThrow(AtlasImportException::class, 'population_total moved more than 15% in gov:aleppo +50.0%');
            expect(AtlasDataset::query()->where('source', 'dtm-baseline')->count())->toBe(1);

            expect((new DtmImporter($dir))->import(acceptLargeChanges: true)['version'])->toBe('round-2');
        } finally {
            File::deleteDirectory($dir);
        }
    });

    it('rejects a bad snapshot and leaves the current release untouched', function (callable $edit, string $message) {
        (new DtmImporter(DATASET_FIXTURE))->import();
        $dir = datasetFixture($edit);
        try {
            expect(fn () => (new DtmImporter($dir))->import(force: true))->toThrow(AtlasImportException::class, $message);
        } finally {
            File::deleteDirectory($dir);
        }

        expect(currentValues('population_total')['gov:aleppo'])->toBe(4135.0)
            ->and(AtlasDataset::query()->where('source', 'dtm-baseline')->count())->toBe(1);
    })->with([
        'totals that are not the provenance\'s' => [fn (string $dir) => editJson("{$dir}/dtm/round-1/provenance.json", function (array $p) {
            $p['totals']['idps']++;

            return $p;
        }), 'National idps: locations.csv adds up to 350'],
        'parts that do not add up to the total' => [fn (string $dir) => editCsv("{$dir}/dtm/round-1/locations.csv", function (array $rows) {
            $rows[2][19] = '9999';

            return $rows;
        }), 'C1003: its parts do not add up to total_population'],
        'a district in another governorate' => [fn (string $dir) => editCsv("{$dir}/dtm/round-1/locations.csv", function (array $rows) {
            $rows[1][9] = 'aleppo/al-atarib';

            return $rows;
        }), 'C1002: district aleppo/al-atarib is not a district of damascus'],
        'a 1:1 district far from DTM\'s own sum' => [fn (string $dir) => editCsv("{$dir}/dtm/round-1/locations.csv", function (array $rows) {
            $rows[1][4] = 'SY0101';

            return $rows;
        }), 'dist:damascus: 1300 people by location, 0 in DTM\'s SY0100'],
        'a changed header' => [fn (string $dir) => editCsv("{$dir}/dtm/round-1/locations.csv", function (array $rows) {
            $rows[0][12] = 'IDPs';

            return $rows;
        }), 'locations.csv header is'],
        'a negative count' => [fn (string $dir) => editCsv("{$dir}/dtm/round-1/locations.csv", function (array $rows) {
            $rows[1][12] = '-1';

            return $rows;
        }), 'C1002 idps is "-1", not a count'],
        'a version that is not its folder' => [fn (string $dir) => editJson("{$dir}/dtm/round-1/provenance.json", fn (array $p) => ['version' => 'round-9'] + $p), 'provenance version round-9 does not match the folder'],
        'a link that is not https' => [fn (string $dir) => editJson("{$dir}/dtm/round-1/provenance.json", fn (array $p) => ['landing_url' => 'http://example.org'] + $p), 'landing_url must be an https URL'],
    ]);

    it('needs the units first', function () {
        AtlasValue::query()->delete();
        AtlasUnit::query()->delete();

        expect(fn () => (new DtmImporter(DATASET_FIXTURE))->import())->toThrow(AtlasImportException::class, 'run atlas:import admin-divisions first');
    });

    it('clears the atlas cache', function () {
        Cache::put(AtlasCache::SUMMARY, ['stale' => true]);

        (new DtmImporter(DATASET_FIXTURE))->import();

        expect(Cache::has(AtlasCache::SUMMARY))->toBeFalse();
    });
});

describe('rainfall', function () {
    it('takes governorates and 1:1 districts exactly, and the others from their parent', function () {
        $result = (new RainfallImporter(DATASET_FIXTURE))->import();
        expect($result)->toMatchArray(['status' => 'imported', 'version' => '2026-09-21']);

        $season = currentValues('rainfall_season_mm');
        expect($season)->toHaveCount(14 + 3)
            // SY02: 2 + 3 + 4 mm over the three dekads, against 30 mm normal.
            ->and($season['gov:aleppo'])->toBe(9.0)
            ->and(currentValues('rainfall_season_normal_mm')['gov:aleppo'])->toBe(30.0)
            // The newest dekad's r3q.
            ->and(currentValues('rainfall_pct_normal')['gov:aleppo'])->toBe(112.0)
            ->and($season['dist:damascus'])->toBe(33.0)
            ->and($season['dist:aleppo/jebel-saman'])->toBe(63.0)
            ->and($season['dist:aleppo/al-atarib'])->toBe(63.0);

        $estimated = AtlasValue::query()->where('indicator_key', 'rainfall_season_mm')->pluck('estimated_from', 'unit_id');
        expect($estimated['dist:damascus'])->toBeNull()
            ->and($estimated['dist:aleppo/jebel-saman'])->toBe('SY0200')
            ->and($estimated['dist:aleppo/al-atarib'])->toBe('SY0200');

        $dataset = AtlasDataset::query()->where('source', 'wfp-rainfall')->sole();
        expect($dataset->caveat_ar)->toContain('أرقام الدكادات منذ 2026-09-21 أولية');
        expect(AtlasIndicator::query()->findOrFail('rainfall_pct_normal')->breaks)->toBe(['governorate' => [60, 85, 115, 140], 'district' => [60, 85, 115, 140]]);
    });

    it('falls back to the governorate when WFP has no figure for the parent district', function () {
        $dir = datasetFixture(fn (string $dir) => editCsv("{$dir}/rainfall/2026-09-21/rainfall.csv", fn (array $rows) => array_values(array_filter($rows, fn (array $row) => $row[3] !== 'SY0200'))));
        try {
            (new RainfallImporter($dir))->import();
        } finally {
            File::deleteDirectory($dir);
        }

        $estimated = AtlasValue::query()->where('indicator_key', 'rainfall_season_mm')->pluck('estimated_from', 'unit_id');
        expect($estimated['dist:aleppo/al-atarib'])->toBe('SY02')
            ->and(currentValues('rainfall_season_mm')['dist:aleppo/al-atarib'])->toBe(9.0);
    });

    it('rejects a bad snapshot', function (callable $edit, string $message) {
        $dir = datasetFixture($edit);
        try {
            expect(fn () => (new RainfallImporter($dir))->import())->toThrow(AtlasImportException::class, $message);
        } finally {
            File::deleteDirectory($dir);
        }
        expect(AtlasDataset::query()->where('source', 'wfp-rainfall')->exists())->toBeFalse();
    })->with([
        'a 1:1 district WFP does not have' => [fn (string $dir) => editCsv("{$dir}/rainfall/2026-09-21/rainfall.csv", fn (array $rows) => array_values(array_filter($rows, fn (array $row) => $row[3] !== 'SY0100'))), 'No rainfall for dist:damascus'],
        'a governorate missing' => [fn (string $dir) => editCsv("{$dir}/rainfall/2026-09-21/rainfall.csv", fn (array $rows) => array_values(array_filter($rows, fn (array $row) => $row[3] !== 'SY14'))), 'No rainfall for quneitra (SY14)'],
        'a missing dekad' => [fn (string $dir) => editCsv("{$dir}/rainfall/2026-09-21/rainfall.csv", fn (array $rows) => array_values(array_filter($rows, fn (array $row) => ! ($row[3] === 'SY05' && $row[0] === '2026-09-11')))), '1:SY05 has 2 dekads'],
        'a forecast row' => [fn (string $dir) => editCsv("{$dir}/rainfall/2026-09-21/rainfall.csv", function (array $rows) {
            $rows[1][14] = 'forecast';

            return $rows;
        }), 'unknown version forecast'],
    ]);
});

describe('climate', function () {
    it('compares the last 12 months at each capital with 1991–2020', function () {
        $dir = datasetFixture(fn (string $dir) => writeClimate($dir, '2026-11', warmer: 1.5));
        try {
            $result = (new ClimateImporter($dir))->import();
        } finally {
            File::deleteDirectory($dir);
        }

        expect($result)->toMatchArray(['status' => 'imported', 'version' => '2026-11', 'values' => 14 * 4]);
        expect(currentValues('temperature_12m_c')['gov:aleppo'])->toBe(16.5)
            ->and(currentValues('temperature_anomaly_c')['gov:aleppo'])->toBe(1.5)
            ->and(currentValues('precipitation_12m_mm')['gov:aleppo'])->toBe(720.0)
            ->and(currentValues('precipitation_12m_pct_normal')['gov:aleppo'])->toBe(200.0);
    });

    it('allows a colder year (a negative anomaly) and fails on a missing month', function () {
        $dir = datasetFixture(fn (string $dir) => writeClimate($dir, '2026-11', warmer: -0.5));
        try {
            (new ClimateImporter($dir))->import();
        } finally {
            File::deleteDirectory($dir);
        }
        expect(currentValues('temperature_anomaly_c')['gov:homs'])->toBe(-0.5);

        $dir = datasetFixture(fn (string $dir) => writeClimate($dir, '2026-12', skip: ['homs 2003-07']));
        try {
            expect(fn () => (new ClimateImporter($dir))->import())->toThrow(AtlasImportException::class, 'homs: 1 months missing, first 2003-07');
        } finally {
            File::deleteDirectory($dir);
        }
    });
});

it('breaks: five quantile classes, rounded, never an empty class', function () {
    expect(AtlasBreaks::quantiles([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))->toBe([2.8, 4.6, 6.4, 8.2])
        ->and(AtlasBreaks::quantiles([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], whole: true))->toBe([3, 5, 6, 8])
        ->and(AtlasBreaks::quantiles([3, 3, 3, 3, 3, 4, 6], whole: true))->toBe([4])
        ->and(AtlasBreaks::quantiles([1, 2, 3]))->toBe([])
        ->and(AtlasBreaks::nice(5876543))->toBe(5900000)
        ->and(AtlasBreaks::nice(0.4567))->toBe(0.46);
});

it('runs every source through artisan and prints the change report', function () {
    $this->app->bind(AdminDivisionsImporter::class, fn () => new AdminDivisionsImporter(DATASET_FIXTURE));
    $this->app->bind(DtmImporter::class, fn () => new DtmImporter(DATASET_FIXTURE));
    $this->app->bind(RainfallImporter::class, fn () => new RainfallImporter(DATASET_FIXTURE));
    $dir = datasetFixture(fn (string $dir) => writeClimate($dir));
    $this->app->bind(ClimateImporter::class, fn () => new ClimateImporter($dir));

    try {
        $this->artisan('atlas:import', ['source' => 'all'])
            ->expectsOutputToContain('dtm round-1: imported')
            ->expectsOutputToContain('rainfall 2026-09-21: imported')
            ->expectsOutputToContain('climate 2026-11: imported')
            ->assertSuccessful();
        $this->artisan('atlas:import', ['source' => 'dtm'])
            ->expectsOutputToContain('dtm round-1: already imported, unchanged')
            ->assertSuccessful();
    } finally {
        File::deleteDirectory($dir);
    }
});
