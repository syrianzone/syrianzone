<?php

/*
|--------------------------------------------------------------------------
| Transit admin API: the {data, meta} envelope
|--------------------------------------------------------------------------
|
| A write returns the record it wrote as `data` and its confirmation as
| `meta.message`; a write with nothing to return answers `data: null`. The
| old top-level keys (message, route, draft_id, ...) were kept beside them
| for one release (expand, then contract) and are gone now, and the lists
| that answered a bare array now answer `{data: [...]}`.
|
*/

beforeEach(function () {
    seedCity('homs');
    $this->staff = moduleStaff('transit');
});

it('returns an approved draft\'s route as data, without the old keys beside it', function () {
    $draft = transitDraft('homs');

    $res = $this->actingAs($this->staff)->postJson("/api/v1/admin/route-drafts/{$draft->id}/approve")->assertOk();

    expect($res->json('data.id'))->not->toBeNull()
        ->and($res->json('meta.message'))->toBe('Draft approved')
        ->and($res->json())->not->toHaveKey('route')
        ->and($res->json())->not->toHaveKey('message');
    assertMatchesContract($res, 'POST', '/v1/admin/route-drafts/{id}/approve');
});

it('returns null data for a rejection', function (string $method, Closure $url, string $path, string $message) {
    $route = transitRoute('r-1', 'homs');
    $draft = transitDraft('homs');

    $res = $this->actingAs($this->staff)->json($method, $url($draft, $route), ['reason' => 'لا'])->assertOk();

    expect($res->json())->toHaveKey('data')
        ->and($res->json('data'))->toBeNull()
        ->and($res->json('meta.message'))->toBe($message)
        ->and($res->json())->not->toHaveKey('message');
    assertMatchesContract($res, $method, $path);
})->with([
    'reject' => ['POST', fn ($d) => "/api/v1/admin/route-drafts/{$d->id}/reject", '/v1/admin/route-drafts/{id}/reject', 'Draft rejected'],
]);

it('answers a route delete with no body', function () {
    $route = transitRoute('r-1', 'homs');

    $res = $this->actingAs($this->staff)->deleteJson("/api/v1/admin/routes/{$route->id}")->assertNoContent();

    expect($res->getContent())->toBe('');
    $this->assertDatabaseMissing('routes', ['id' => 'r-1']);
});

it('returns the written route as data for status changes and edits', function (string $method, string $url, array $body, string $path) {
    transitRoute('r-1', 'homs', ['status' => 'published']);

    $res = $this->actingAs($this->staff)->json($method, $url, $body)->assertOk();

    expect($res->json('data.id'))->toBe('r-1')
        ->and($res->json())->not->toHaveKey('route')
        ->and($res->json())->not->toHaveKey('message');
    assertMatchesContract($res, $method, $path);
})->with([
    'status' => ['PATCH', '/api/v1/admin/routes/r-1/status', ['status' => 'hidden'], '/v1/admin/routes/{id}/status'],
    'edit' => ['PUT', '/api/v1/admin/routes/r-1', ['name_ar' => 'اسم جديد'], '/v1/admin/routes/{id}'],
]);

it('answers a status that is already set with the route as data and the notice in meta', function () {
    transitRoute('r-1', 'homs', ['status' => 'published']);

    $res = $this->actingAs($this->staff)->patchJson('/api/v1/admin/routes/r-1/status', ['status' => 'published'])->assertOk();

    expect($res->json('data.id'))->toBe('r-1')
        ->and($res->json('meta.message'))->toBe('Route r-1 is already published.')
        ->and($res->json())->not->toHaveKey('message')
        ->and($res->json())->not->toHaveKey('route');
});

it('returns an imported draft as data', function () {
    $res = $this->actingAs($this->staff)->postJson('/api/v1/admin/routes/import-publish', [
        'city_id' => 'homs', 'name_ar' => 'خط مستورد', 'mode' => 'draft',
        'geojson' => ['type' => 'FeatureCollection', 'features' => [
            ['type' => 'Feature', 'properties' => [], 'geometry' => ['type' => 'LineString', 'coordinates' => [[36.66, 34.73], [36.68, 34.735], [36.71, 34.732]]]],
        ]],
    ])->assertCreated();

    expect($res->json('data.id'))->toBeInt()->toBeGreaterThan(0)
        ->and($res->json())->not->toHaveKey('draft_id')
        ->and($res->json())->not->toHaveKey('draft')
        ->and($res->json())->not->toHaveKey('message')
        ->and($res->json('meta.message'))->not->toBeEmpty();
    assertMatchesContract($res, 'POST', '/v1/admin/routes/import-publish');
});
