<?php

use App\Exceptions\Directories\DirectoryActionException;
use App\Models\GovApp;
use App\Services\GovApps\GovAppService;
use App\Support\Auth\Actor;
use Illuminate\Support\Facades\Cache;

/*
|--------------------------------------------------------------------------
| Government apps service
|--------------------------------------------------------------------------
|
| The behaviour that matters here and differs from SyOfficial: GovApp soft
| deletes, so a removed app keeps its row and its id. Two tests below pin that
| down, because an agent tool that lets a caller recreate a deleted id would
| hit an opaque unique-key violation instead of a clean refusal.
|
*/

beforeEach(function () {
    $this->service = app(GovAppService::class);
    $this->actor = Actor::system();
});

it('appends a new app to the end of the ordering', function () {
    GovApp::factory()->create(['order_column' => 9]);

    $created = $this->service->create($this->actor, [
        'id' => 'services',
        'name' => 'Services',
        'name_ar' => 'الخدمات',
    ]);

    expect($created->order_column)->toBe(10)
        ->and($created->is_active)->toBeTrue()
        ->and($created->icon)->toBeNull();
});

it('seeds an empty gallery, preserves channel keys, and drops non-http links', function () {
    $created = $this->service->create(
        $this->actor,
        ['id' => 'apps', 'name' => 'Apps', 'name_ar' => 'تطبيقات'],
        [
            'official' => 'https://example.com',
            'android' => 'javascript:alert(1)',
            'apple' => '  https://apps.apple.com/us/app/test/id123  ',
            'broken' => 'data:text/html,x',
        ],
    );

    expect($created->images)->toBe([])
        ->and($created->links)->toBe([
            'official' => 'https://example.com',
            'apple' => 'https://apps.apple.com/us/app/test/id123',
        ]);
});

it('refuses a list-shaped links payload instead of flattening the map', function () {
    $this->service->create(
        $this->actor,
        ['id' => 'list-apps', 'name' => 'Apps', 'name_ar' => 'تطبيقات'],
        ['https://example.com', 'https://apps.apple.com/us/app/test/id123'],
    );
})->throws(DirectoryActionException::class, 'links must be an object keyed by platform');

it('refuses a duplicate id', function () {
    GovApp::factory()->create(['id' => 'services']);

    $this->service->create($this->actor, ['id' => 'services', 'name' => 'x', 'name_ar' => 'x']);
})->throws(DirectoryActionException::class, 'already in use');

it('still owns the id after a soft delete, so it cannot be recreated', function () {
    $app = $this->service->create($this->actor, ['id' => 'services', 'name' => 'S', 'name_ar' => 'س']);

    $this->service->delete($this->actor, $app->id);

    // The row is gone from the normal scope...
    expect(GovApp::find($app->id))->toBeNull()
        // ...but the id is taken, and refusing cleanly beats a driver-level
        // unique-key error surfacing as a 500.
        ->and(GovApp::withTrashed()->where('id', $app->id)->exists())->toBeTrue();

    $this->service->create($this->actor, ['id' => 'services', 'name' => 'x', 'name_ar' => 'x']);
})->throws(DirectoryActionException::class, 'already in use');

it('restores a soft-deleted app and forgets the cache', function () {
    $app = $this->service->create($this->actor, ['id' => 'services', 'name' => 'S', 'name_ar' => 'س']);
    $this->service->delete($this->actor, $app->id);

    Cache::put(GovAppService::APPS_CACHE_KEY, 'stale', 600);

    $restored = $this->service->restore($this->actor, $app->id);

    expect($restored->trashed())->toBeFalse()
        ->and(GovApp::find($app->id))->not->toBeNull()
        ->and(Cache::has(GovAppService::APPS_CACHE_KEY))->toBeFalse();
});

it('toggles activity without touching the other fields', function () {
    $app = GovApp::factory()->inactive()->create(['name' => 'Original', 'links' => ['official' => 'https://keep.me']]);

    $toggled = $this->service->setActive($this->actor, $app->id, true);

    expect($toggled->is_active)->toBeTrue()
        ->and($toggled->name)->toBe('Original')
        ->and($toggled->links)->toBe(['official' => 'https://keep.me']);
});

it('leaves links untouched on update when none are supplied', function () {
    $app = GovApp::factory()->create(['links' => ['official' => 'https://keep.me']]);

    $this->service->update($this->actor, $app->id, ['name' => 'Renamed']);

    expect($app->fresh()->links)->toBe(['official' => 'https://keep.me'])
        ->and($app->fresh()->name)->toBe('Renamed');
});

it('never touches the images gallery on update', function () {
    $app = GovApp::factory()->create(['images' => ['https://cdn/one.jpg']]);

    $this->service->update($this->actor, $app->id, ['name' => 'Renamed']);

    expect($app->fresh()->images)->toBe(['https://cdn/one.jpg']);
});

it('flushes the public cache on every write', function () {
    Cache::put(GovAppService::APPS_CACHE_KEY, 'stale', 600);

    $app = GovApp::factory()->create();
    $this->service->setActive($this->actor, $app->id, false);

    expect(Cache::has(GovAppService::APPS_CACHE_KEY))->toBeFalse();
});

it('applies a reorder', function () {
    $first = GovApp::factory()->create(['order_column' => 1]);
    $second = GovApp::factory()->create(['order_column' => 2]);

    $written = $this->service->reorder($this->actor, [
        ['id' => $second->id, 'order_column' => 1],
        ['id' => $first->id, 'order_column' => 2],
    ]);

    expect($written)->toBe(2)
        ->and($first->fresh()->order_column)->toBe(2)
        ->and($second->fresh()->order_column)->toBe(1);
});

it('excludes soft-deleted apps from the default listing', function () {
    GovApp::factory()->count(2)->create();
    $gone = GovApp::factory()->create();
    $this->service->delete($this->actor, $gone->id);

    expect($this->service->apps())->toHaveCount(2);
});
