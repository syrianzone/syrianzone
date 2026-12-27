<?php

use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Support\Facts;
use Database\Seeders\PhonebookSeeder;
use Illuminate\Support\Facades\Http;

/*
|--------------------------------------------------------------------------
| Reading the phonebook never seeds it
|--------------------------------------------------------------------------
|
| The cached read used to run PhonebookSeeder whenever the categories table
| was empty: a public GET fetched a Google Sheet and wrote rows, concurrent
| cold requests could seed twice, and an admin who deleted every category saw
| them come back on the next visit. Seeding now belongs to db:seed and the
| staging seeder only.
|
*/

beforeEach(function () {
    Http::fake();
});

it('serves an empty directory from the page, the API and the MCP-shared cache without writing', function () {
    $this->get('/phonebook')->assertOk()
        ->assertInertia(fn ($page) => $page->where('verifiedAt', Facts::phonebookVerifiedAt()));
    $this->getJson('/api/v1/phonebook')
        ->assertOk()
        ->assertJsonPath('data.categories', [])
        ->assertJsonPath('data.entries', []);

    expect(PhonebookCategory::count())->toBe(0)
        ->and(PhonebookEntry::count())->toBe(0);
    Http::assertNothingSent();
});

it('keeps categories an admin deleted deleted', function () {
    PhonebookCategory::create(['id' => 'emergency', 'label_ar' => 'طوارئ', 'label_en' => 'Emergency', 'order_column' => 1, 'is_active' => true]);
    PhonebookCategory::query()->delete();

    $this->getJson('/api/v1/phonebook')->assertOk()->assertJsonPath('data.categories', []);

    expect(PhonebookCategory::count())->toBe(0);
});

it('is seeded by the seeder, which db:seed and the staging seeder both run', function () {
    Http::fake(['docs.google.com/*' => Http::response('', 500)]);

    $this->seed(PhonebookSeeder::class);

    expect(PhonebookCategory::count())->toBeGreaterThan(0)
        ->and(PhonebookEntry::count())->toBeGreaterThan(0);

    $this->getJson('/api/v1/phonebook')->assertOk()->assertJsonPath('meta.categories_count', PhonebookCategory::where('is_active', true)->count());
});

it('shows seeded rows straight away even after an empty read was cached', function () {
    Http::fake(['docs.google.com/*' => Http::response('', 500)]);

    $this->getJson('/api/v1/phonebook')->assertOk()->assertJsonPath('meta.entries_count', 0);

    $this->seed(PhonebookSeeder::class);

    expect($this->getJson('/api/v1/phonebook')->assertOk()->json('meta.entries_count'))
        ->toBe(PhonebookEntry::where('is_active', true)->count())
        ->toBeGreaterThan(0);
});

it('is registered in the local and staging seeders', function (string $seeder) {
    expect(file_get_contents(database_path("seeders/{$seeder}.php")))->toContain('PhonebookSeeder::class');
})->with(['DatabaseSeeder', 'StagingSeeder']);
