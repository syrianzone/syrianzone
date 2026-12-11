<?php

use App\Models\Atlas\AtlasAdmin3;
use App\Models\Atlas\AtlasDataset;
use App\Models\Atlas\AtlasUnit;
use App\Services\Atlas\AtlasCache;
use App\Services\Atlas\Import\AdminDivisionsImporter;
use App\Services\Atlas\Import\AtlasImportException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;

/*
|--------------------------------------------------------------------------
| atlas:import admin-divisions, against a two-district fixture
|--------------------------------------------------------------------------
|
| tests/Fixtures/atlas/ is a tiny country: Aleppo with one reduced district
| and one new one carved from it, an OCHA sub-district split between them,
| and two Golan displaced units. Every check runs before a write, so a bad
| file must leave the previous import untouched.
|
*/

const ATLAS_FIXTURE = __DIR__.'/../../Fixtures/atlas';

/** A copy of the fixture with `districts.json` changed by `$edit`. */
function atlasFixtureWith(callable $edit): string
{
    $dir = sys_get_temp_dir().'/atlas-fixture-'.bin2hex(random_bytes(4));
    File::copyDirectory(ATLAS_FIXTURE, $dir);
    $crosswalk = json_decode((string) file_get_contents("{$dir}/districts.json"), true);
    file_put_contents("{$dir}/districts.json", json_encode($edit($crosswalk), JSON_UNESCAPED_UNICODE));

    return $dir;
}

it('imports governorates, districts, the crosswalk and the dataset', function () {
    $result = (new AdminDivisionsImporter(ATLAS_FIXTURE))->import();

    expect($result)->toMatchArray(['status' => 'imported', 'version' => '2025-07-30', 'governorates' => 14, 'districts' => 3, 'admin3' => 4]);

    expect(AtlasUnit::query()->where('level', 'governorate')->count())->toBe(14)
        ->and(AtlasUnit::query()->where('level', 'district')->pluck('id')->sort()->values()->all())
        ->toBe(['dist:aleppo/al-atarib', 'dist:aleppo/jebel-saman', 'dist:damascus']);

    $new = AtlasUnit::query()->findOrFail('dist:aleppo/al-atarib');
    expect($new->status)->toBe('new')
        ->and($new->carved_from)->toBe(['SY0200'])
        ->and($new->ocha_pcode)->toBeNull()
        ->and($new->admin['nahiyas'])->toBe(['مركز منطقة الأتارب'])
        ->and($new->admin_as_of->toDateString())->toBe('2025-07-30')
        // It holds a split piece, so its area waits for the geometry.
        ->and($new->area_km2)->toBeNull();

    $aleppo = AtlasUnit::query()->findOrFail('gov:aleppo');
    expect($aleppo->admin['counts'])->toMatchArray(['districts' => 2, 'subdistricts' => 3])
        ->and($aleppo->area_km2)->toBe(2119.1);

    expect(AtlasUnit::query()->findOrFail('gov:quneitra')->admin['displaced_units'])->toHaveCount(2);

    $split = AtlasAdmin3::query()->findOrFail('SY020002');
    expect($split->split)->toBeTrue()
        ->and($split->district_id)->toBe('dist:aleppo/jebel-saman')
        ->and($split->split_with)->toBe(['dist:aleppo/al-atarib']);
    expect(AtlasAdmin3::query()->findOrFail('SY010000')->district_id)->toBe('dist:damascus');

    $dataset = AtlasDataset::query()->sole();
    expect($dataset->source)->toBe('admin-divisions')
        ->and($dataset->is_current)->toBeTrue()
        ->and($dataset->publisher_en)->toBe('Fixture publisher')
        ->and($dataset->landing_url)->toBe('https://example.org/report');
});

it('is idempotent: a second run changes nothing, --force re-imports', function () {
    $importer = new AdminDivisionsImporter(ATLAS_FIXTURE);
    $importer->import();
    $before = AtlasUnit::query()->orderBy('id')->get()->map->only(['id', 'name_ar', 'admin', 'updated_at'])->all();

    expect($importer->import()['status'])->toBe('unchanged')
        ->and(AtlasUnit::query()->orderBy('id')->get()->map->only(['id', 'name_ar', 'admin', 'updated_at'])->all())->toEqual($before)
        ->and(AtlasDataset::query()->count())->toBe(1);

    expect($importer->import(force: true)['status'])->toBe('imported')
        ->and(AtlasDataset::query()->count())->toBe(1)
        ->and(AtlasUnit::query()->count())->toBe(17)
        ->and(AtlasAdmin3::query()->count())->toBe(4);
});

it('clears the atlas cache on import', function () {
    Cache::put(AtlasCache::SUMMARY, ['stale' => true]);

    (new AdminDivisionsImporter(ATLAS_FIXTURE))->import();

    expect(Cache::has(AtlasCache::SUMMARY))->toBeFalse();
});

it('rejects a bad file and leaves the previous import untouched', function (callable $edit, string $message) {
    (new AdminDivisionsImporter(ATLAS_FIXTURE))->import();
    $units = AtlasUnit::query()->orderBy('id')->pluck('name_ar', 'id')->all();

    $dir = atlasFixtureWith($edit);
    try {
        expect(fn () => (new AdminDivisionsImporter($dir))->import(force: true))
            ->toThrow(AtlasImportException::class, $message);
    } finally {
        File::deleteDirectory($dir);
    }

    expect(AtlasUnit::query()->orderBy('id')->pluck('name_ar', 'id')->all())->toBe($units)
        ->and(AtlasAdmin3::query()->count())->toBe(4)
        ->and(AtlasDataset::query()->count())->toBe(1);
})->with([
    'an OCHA sub-district left out' => [function (array $c) {
        unset($c['admin3']['SY020001']);

        return $c;
    }, 'OCHA admin 3 not assigned: SY020001'],
    'an OCHA sub-district assigned twice' => [function (array $c) {
        $c['admin3']['SY020002'] = 'aleppo/al-atarib';

        return $c;
    }, 'SY020002 is assigned more than once'],
    'a crosswalk entry to an unknown district' => [function (array $c) {
        $c['admin3']['SY020001'] = 'aleppo/nowhere';

        return $c;
    }, 'SY020001: unknown district'],
    'a district too many for the report' => [function (array $c) {
        $c['districts'][] = ['id' => 'aleppo/extra', 'governorate' => 'aleppo', 'name_ar' => 'زائدة', 'name_en' => 'Extra', 'status' => 'new', 'carved_from' => ['SY0200'], 'nahiyas' => ['ناحية'], 'counts' => []];

        return $c;
    }, 'aleppo: districts.json has 3 districts, the report 2'],
    'counts that do not add up to the national row' => [function (array $c) {
        $c['districts'][0]['counts']['cities'] = 5;

        return $c;
    }, 'National cities'],
    'a duplicate district id' => [function (array $c) {
        $c['districts'][1]['id'] = 'aleppo/jebel-saman';

        return $c;
    }, 'Duplicate district id aleppo/jebel-saman'],
    'an unknown OCHA district pcode' => [function (array $c) {
        $c['districts'][1]['carved_from'] = ['SY9999'];

        return $c;
    }, 'SY9999 is not an OCHA admin-2 pcode'],
    'a new district with an OCHA pcode' => [function (array $c) {
        $c['districts'][1]['ocha_pcode'] = 'SY0200';

        return $c;
    }, 'a new district has no ocha_pcode'],
    'a sub-district in another governorate' => [function (array $c) {
        $c['admin3']['SY010000'] = 'aleppo/jebel-saman';

        return $c;
    }, 'SY010000 is in SY01, not in aleppo'],
]);

it('runs through artisan and reports an already-imported release', function () {
    $this->app->bind(AdminDivisionsImporter::class, fn () => new AdminDivisionsImporter(ATLAS_FIXTURE));

    $this->artisan('atlas:import', ['source' => 'admin-divisions'])
        ->expectsOutputToContain('admin-divisions 2025-07-30: imported (14 governorates, 3 district units, 4 OCHA sub-districts)')
        ->assertSuccessful();
    $this->artisan('atlas:import', ['source' => 'admin-divisions'])
        ->expectsOutputToContain('already imported, unchanged')
        ->assertSuccessful();
    $this->artisan('atlas:import', ['source' => 'nope'])->assertFailed();
});
