<?php

use App\Console\Commands\SeedDatasetsOnce;
use App\Models\Crossing;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\SiteSetting;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/*
|--------------------------------------------------------------------------
| Reads never seed; `datasets:seed-once` does, once per installation
|--------------------------------------------------------------------------
|
| A public GET of SyOfficial used to run its seeder (a third-party sheet
| fetch and 150 writes) whenever the table was empty, and an empty crossings
| table was answered from the bundled JSON, so a dataset an admin emptied
| came back. The first rows now come from the deploy step, which records
| each dataset it has handled and never seeds it a second time.
|
*/

/** A one-row SyOfficial sheet, as the published CSV has it. */
const SYOFFICIAL_SHEET = "ID,Category,Name (English),Name (Arabic)\nmoi,ministries,Ministry of Interior,وزارة الداخلية\n";

beforeEach(function () {
    // Each download takes the next queued answer, or the sheet when none is
    // queued. (Laravel keeps the first matching fake, so a test cannot
    // replace this one; it queues answers instead.)
    $this->sheetAnswers = [];
    Http::fake(['docs.google.com/*' => fn () => array_shift($this->sheetAnswers) ?? Http::response(SYOFFICIAL_SHEET, 200)]);
    Cache::flush();
});

it('serves an empty SyOfficial directory without writing or calling out', function () {
    $this->get('/syofficial')->assertOk();
    $this->getJson('/api/v1/syofficial')
        ->assertOk()
        ->assertJsonPath('data.categories', [])
        ->assertJsonPath('data.entities', []);

    expect(OfficialCategory::count())->toBe(0)->and(OfficialEntity::count())->toBe(0);
    Http::assertNothingSent();
});

it('seeds both datasets on a fresh install and records them', function () {
    $this->artisan('datasets:seed-once')->assertSuccessful();

    expect(Crossing::count())->toBe(20)
        ->and(OfficialCategory::count())->toBeGreaterThan(0)
        ->and(SiteSetting::where('key', SeedDatasetsOnce::MARKER_PREFIX.'crossings')->exists())->toBeTrue()
        ->and(SiteSetting::where('key', SeedDatasetsOnce::MARKER_PREFIX.'syofficial')->exists())->toBeTrue();

    $this->getJson('/api/v1/crossings')->assertOk()->assertJsonPath('meta.total', 20);
});

it('shows seeded rows straight away even after an empty read was cached', function () {
    $this->getJson('/api/v1/crossings')->assertOk()->assertJsonPath('meta.total', 0);
    $this->getJson('/api/v1/syofficial')->assertOk()->assertJsonPath('meta.categories_count', 0);

    $this->artisan('datasets:seed-once')->assertSuccessful();

    $this->getJson('/api/v1/crossings')->assertOk()->assertJsonPath('meta.total', 20);
    expect($this->getJson('/api/v1/syofficial')->assertOk()->json('meta.categories_count'))->toBeGreaterThan(0);
});

it('never seeds a dataset again once an admin has emptied it', function () {
    $this->artisan('datasets:seed-once')->assertSuccessful();

    Crossing::query()->delete();
    OfficialCategory::query()->delete();

    $this->artisan('datasets:seed-once')->assertSuccessful();
    $this->artisan('datasets:seed-once', ['dataset' => ['crossings']])->assertSuccessful();

    expect(Crossing::count())->toBe(0)->and(OfficialCategory::count())->toBe(0);
    $this->getJson('/api/v1/crossings')->assertOk()->assertJsonPath('meta.total', 0);
});

it('records a dataset that already has rows and leaves them alone', function () {
    Crossing::create(['slug' => 'only', 'name_ar' => 'الوحيد', 'type' => 'crossing', 'status' => 'closed', 'sort_order' => 1, 'is_active' => true]);

    $this->artisan('datasets:seed-once', ['dataset' => ['crossings']])->assertSuccessful();

    expect(Crossing::pluck('slug')->all())->toBe(['only'])
        ->and(Crossing::first()->status)->toBe('closed');

    // Emptied later: the record made above still stops a reseed.
    Crossing::query()->delete();
    $this->artisan('datasets:seed-once', ['dataset' => ['crossings']])->assertSuccessful();
    expect(Crossing::count())->toBe(0);
});

it('fails without recording when the seeder wrote nothing, so the next deploy retries', function () {
    $datasets = new ReflectionMethod(SeedDatasetsOnce::class, 'seedOnce');
    $command = app(SeedDatasetsOnce::class);

    $attempt = fn () => $datasets->invoke($command, 'crossings', [
        'atomic' => true,
        'empty' => fn () => ! Crossing::query()->exists(),
        'seed' => fn () => null,
        'flush' => fn () => null,
    ]);

    expect($attempt)->toThrow(RuntimeException::class)
        ->and(SiteSetting::where('key', SeedDatasetsOnce::MARKER_PREFIX.'crossings')->exists())->toBeFalse();

    $this->artisan('datasets:seed-once', ['dataset' => ['crossings']])->assertSuccessful();
    expect(Crossing::count())->toBe(20);
});

it('refuses an unknown dataset name', function () {
    $this->artisan('datasets:seed-once', ['dataset' => ['nope']])->assertFailed();
});

it('runs at deploy: crossings before serving, SyOfficial after', function () {
    expect(file_get_contents(base_path('docker/10-startup.sh')))->toContain('artisan datasets:seed-once crossings')
        ->and(file_get_contents(base_path('docker/s6/post-boot-run')))->toContain('artisan datasets:seed-once syofficial');
});

it('retries SyOfficial on the next run when the sheet could not be downloaded', function () {
    $this->sheetAnswers = [Http::response('', 500)];

    // The seeder writes its fixed categories and only logs the failed
    // download: that is not a seeded directory, so the claim is released.
    $this->artisan('datasets:seed-once', ['dataset' => ['syofficial']])->assertFailed();
    expect(OfficialEntity::count())->toBe(0)
        ->and(SiteSetting::where('key', SeedDatasetsOnce::MARKER_PREFIX.'syofficial')->exists())->toBeFalse();

    $this->artisan('datasets:seed-once', ['dataset' => ['syofficial']])->assertSuccessful();
    expect(OfficialEntity::pluck('id')->all())->toBe(['moi'])
        ->and(SiteSetting::where('key', SeedDatasetsOnce::MARKER_PREFIX.'syofficial')->exists())->toBeTrue();
});
