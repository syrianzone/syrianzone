<?php

use App\Services\Transit\TransitCache;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    if (DB::connection()->getDriverName() === 'sqlite') {
        DB::connection()->getPdo()->sqliteCreateFunction('ST_AsGeoJSON', fn ($value) => $value, 1);
    }
    Storage::fake('r2');
    Http::preventStrayRequests();
    Cache::forget(TransitCache::CITIES);
    seedCity('damascus', ['name_ar' => 'دمشق', 'name_en' => 'Damascus']);
    seedCity('rif-dimashq', ['name_ar' => 'ريف دمشق', 'name_en' => 'Rif Dimashq']);
    seedCity('homs', ['name_ar' => 'حمص', 'name_en' => 'Homs']);
});

afterEach(fn () => File::deleteDirectory(storage_path('app/basemap/20260101')));

test('it uploads the country and one file per map, cutting the cities from the local copy', function () {
    Http::fake(['build.protomaps.com/*' => Http::response('', 200)]);
    Process::fake(function ($process) {
        File::put($process->command[3], 'tiles');

        return Process::result();
    });

    $this->travelTo('2026-01-02 09:30:05');
    $this->artisan('transit:basemap', ['--build' => '20260101'])
        ->expectsOutputToContain('maps/transit/20260101-093005/syria.pmtiles')
        ->assertSuccessful();

    // Damascus and its countryside are one map, so they are one file.
    expect(Storage::disk('r2')->allFiles('maps/transit'))->toEqualCanonicalizing([
        'maps/transit/20260101-093005/syria.pmtiles',
        'maps/transit/20260101-093005/cities/damascus.pmtiles',
        'maps/transit/20260101-093005/cities/homs.pmtiles',
    ])->and(File::exists(storage_path('app/basemap/20260101')))->toBeFalse();

    // The files are cached for a year: a second run of a build leaves the first alone.
    $this->travelTo('2026-01-02 10:00:00');
    $this->artisan('transit:basemap', ['--build' => '20260101'])->assertSuccessful();
    expect(Storage::disk('r2')->allFiles('maps/transit'))->toHaveCount(6);

    Process::assertRan(fn ($process) => str_starts_with($process->command[2], 'https://build.protomaps.com/20260101'));
    Process::assertRan(fn ($process) => str_ends_with($process->command[2], '20260101/syria.pmtiles') && str_ends_with($process->command[3], 'homs.pmtiles'));
});

test('a dry run uploads nothing', function () {
    Http::fake(['build.protomaps.com/*' => Http::response('', 200)]);
    Process::fake(['*' => Process::result(errorOutput: 'Extract transferred 5.3 MB (overfetch 0.05) for an archive size of 5.1 MB')]);

    $this->artisan('transit:basemap', ['--build' => '20260101', '--dry-run' => true])
        ->expectsOutputToContain('5.1 MB')
        ->assertSuccessful();

    expect(Storage::disk('r2')->allFiles())->toBe([]);
});

test('it stops on a missing build and on a failed extract', function () {
    Http::fake(['build.protomaps.com/20260101*' => Http::response('', 404), 'build.protomaps.com/*' => Http::response('', 200)]);
    Process::fake(['*' => Process::result(errorOutput: 'no space left', exitCode: 1)]);

    $this->artisan('transit:basemap', ['--build' => '20260101'])->assertFailed();
    $this->artisan('transit:basemap', ['--build' => 'today'])->assertFailed();
    $this->artisan('transit:basemap', ['--build' => '20260102'])->expectsOutputToContain('no space left')->assertFailed();

    expect(Storage::disk('r2')->allFiles())->toBe([]);
    File::deleteDirectory(storage_path('app/basemap/20260102'));
});
