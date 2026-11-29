<?php

use App\Models\Place;
use App\Models\PlacePhoto;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| Places admin API: the {data, meta} envelope
|--------------------------------------------------------------------------
|
| Lists put their rows in `data` and their position in `meta.pagination`;
| a write returns what it wrote as `data`. The old keys (the paginator's
| current_page, ...; a write's own fields at the top level) were kept beside
| them for one release so a page running the previous release's JavaScript
| kept working (expand, then contract); they are gone now.
|
*/

beforeEach(function () {
    Storage::fake('public');
    $this->staff = moduleStaff('places');
});

it('pages the moderation queue with its position in meta', function () {
    Place::factory()->count(3)->create(['status' => 'pending']);

    $res = $this->actingAs($this->staff)->getJson('/api/v1/admin/places?status=pending')->assertOk();

    expect($res->json('data'))->toHaveCount(3)
        ->and($res->json('meta.pagination'))->toBe(['current_page' => 1, 'last_page' => 1, 'per_page' => 20, 'total' => 3])
        ->and($res->json())->not->toHaveKey('current_page')
        ->and($res->json())->not->toHaveKey('total');
});

it('documents both lists and every write in the contract', function () {
    $place = Place::factory()->create(['status' => 'pending']);
    $photo = placePhoto($place->id, 0, 'a.jpg');
    placePhoto($place->id, 1, 'b.jpg');
    $reported = Place::factory()->approved()->create();
    $report = $reported->reports()->create(['reason' => 'spam', 'status' => 'open', 'user_id' => User::factory()->create()->id]);
    $as = $this->actingAs($this->staff);

    assertMatchesContract($as->getJson('/api/v1/admin/places?status=all')->assertOk(), 'GET', '/v1/admin/places');
    assertMatchesContract($as->getJson('/api/v1/admin/place-reports')->assertOk(), 'GET', '/v1/admin/place-reports');
    assertMatchesContract($as->patchJson("/api/v1/admin/places/{$place->id}", ['name' => 'اسم جديد'])->assertOk(), 'PATCH', '/v1/admin/places/{id}');
    assertMatchesContract($as->postJson("/api/v1/admin/places/{$place->id}/photos", ['photo' => UploadedFile::fake()->image('c.jpg', 800, 600)])->assertCreated(), 'POST', '/v1/admin/places/{id}/photos');
    assertMatchesContract($as->postJson("/api/v1/admin/place-photos/{$photo->id}/rotate")->assertOk(), 'POST', '/v1/admin/place-photos/{id}/rotate');
    assertMatchesContract($as->postJson("/api/v1/admin/place-photos/{$photo->id}/replace", ['photo' => UploadedFile::fake()->image('d.jpg', 800, 600)])->assertOk(), 'POST', '/v1/admin/place-photos/{id}/replace');
    assertMatchesContract($as->postJson("/api/v1/admin/places/{$place->id}/approve")->assertOk(), 'POST', '/v1/admin/places/{id}/approve');
    assertMatchesContract($as->postJson("/api/v1/admin/place-reports/{$report->id}/resolve", ['action' => 'dismiss'])->assertOk(), 'POST', '/v1/admin/place-reports/{id}/resolve');

    $other = Place::factory()->create(['status' => 'pending']);
    assertMatchesContract($as->postJson("/api/v1/admin/places/{$other->id}/reject", ['reason' => 'مكرر'])->assertOk(), 'POST', '/v1/admin/places/{id}/reject');
});

it('pages the reports the same way', function () {
    $place = Place::factory()->approved()->create();
    $place->reports()->create(['reason' => 'spam', 'status' => 'open', 'user_id' => User::factory()->create()->id]);

    $res = $this->actingAs($this->staff)->getJson('/api/v1/admin/place-reports')->assertOk();

    expect($res->json('data.0.place.id'))->toBe($place->id)
        ->and($res->json('meta.pagination.total'))->toBe(1)
        ->and($res->json())->not->toHaveKey('total');
});

it('returns what each write wrote as data, without the old keys beside it', function (string $method, Closure $url, Closure $body, int $status, string $key) {
    $place = Place::factory()->create(['status' => 'pending']);
    $photo = placePhoto($place->id, 0, 'a.jpg');
    placePhoto($place->id, 1, 'b.jpg');

    $res = $this->actingAs($this->staff)->json($method, $url($place, $photo), $body())->assertStatus($status);

    expect($res->json('data'))->toBeArray()->toHaveKey($key)
        ->and($res->json())->not->toHaveKey($key);
})->with([
    'approve' => ['POST', fn (Place $p) => "/api/v1/admin/places/{$p->id}/approve", fn () => [], 200, 'status'],
    'reject' => ['POST', fn (Place $p) => "/api/v1/admin/places/{$p->id}/reject", fn () => ['reason' => 'مكرر'], 200, 'status'],
    'edit' => ['PATCH', fn (Place $p) => "/api/v1/admin/places/{$p->id}", fn () => ['name' => 'اسم جديد'], 200, 'name'],
    'add a photo' => ['POST', fn (Place $p) => "/api/v1/admin/places/{$p->id}/photos", fn () => ['photo' => UploadedFile::fake()->image('c.jpg', 800, 600)], 201, 'thumb_url'],
    'rotate a photo' => ['POST', fn (Place $p, PlacePhoto $ph) => "/api/v1/admin/place-photos/{$ph->id}/rotate", fn () => [], 200, 'thumb_url'],
    'replace a photo' => ['POST', fn (Place $p, PlacePhoto $ph) => "/api/v1/admin/place-photos/{$ph->id}/replace", fn () => ['photo' => UploadedFile::fake()->image('d.jpg', 800, 600)], 200, 'display_url'],
]);

it('returns a resolved report as data', function () {
    $place = Place::factory()->approved()->create();
    $report = $place->reports()->create(['reason' => 'spam', 'status' => 'open', 'user_id' => User::factory()->create()->id]);

    $res = $this->actingAs($this->staff)
        ->postJson("/api/v1/admin/place-reports/{$report->id}/resolve", ['action' => 'dismiss'])
        ->assertOk();

    expect($res->json('data'))->toBe(['id' => $report->id, 'status' => 'dismissed'])
        ->and($res->json())->not->toHaveKey('status');
});

it('still answers a delete with no content', function () {
    $place = Place::factory()->create(['status' => 'pending']);

    $this->actingAs($this->staff)->deleteJson("/api/v1/admin/places/{$place->id}")->assertNoContent();
});
