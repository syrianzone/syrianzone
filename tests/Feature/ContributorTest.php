<?php

use App\Models\Contributor;

test('can list contributors', function () {
    Contributor::factory()->count(5)->create();

    $this->getJson('/api/v1/contributors')
        ->assertOk()
        ->assertJsonCount(5, 'data')
        ->assertJsonPath('meta.pagination.total', 5)
        ->assertJsonPath('meta.pagination.per_page', 20)
        // The paginator's own top-level keys are gone: no release of the
        // web app called this endpoint.
        ->assertJsonMissingPath('current_page')
        ->assertJsonMissingPath('links');
});

test('contributors ordered by total contributions', function () {
    Contributor::factory()->create(['total_contributions' => 10]);
    Contributor::factory()->create(['total_contributions' => 50]);
    Contributor::factory()->create(['total_contributions' => 30]);

    $response = $this->getJson('/api/v1/contributors')->assertOk();

    expect($response->json('data.0.total_contributions'))->toBe(50);
    expect($response->json('data.1.total_contributions'))->toBe(30);
});

test('can show contributor', function () {
    $contributor = Contributor::factory()->create();

    $this->getJson("/api/v1/contributors/{$contributor->id}")
        ->assertOk()
        ->assertJsonPath('data.id', $contributor->id)
        ->assertJsonPath('data.contributions', []);
});

test('contributors are cached with an ETag and pages are validated', function () {
    Contributor::factory()->count(3)->create();

    $etag = $this->getJson('/api/v1/contributors')
        ->assertOk()
        ->assertHeader('ETag')
        ->headers->get('ETag');
    $this->getJson('/api/v1/contributors', ['If-None-Match' => $etag])->assertStatus(304);

    $this->getJson('/api/v1/contributors?page=2')->assertOk()->assertJsonPath('meta.pagination.current_page', 2);
    $this->getJson('/api/v1/contributors?page=0')->assertStatus(422);
});
