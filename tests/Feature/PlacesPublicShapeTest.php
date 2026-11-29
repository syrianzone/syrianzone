<?php

use App\Models\Place;
use App\Models\PlacePhoto;
use App\Models\User;

/*
| The public mishwar endpoints serve fixed key sets, and the presenters that
| build them are shared with the admin and agent surfaces. A moderation change
| must not reshape what the map, the web app and the mobile client read.
*/

test('list rows expose exactly the public list keys', function () {
    Place::factory()->approved()->create();

    $response = $this->getJson('/api/v1/places')->assertOk();

    expect(array_keys($response->json('data.0')))->toBe([
        'id', 'name', 'category', 'description', 'lat', 'lng', 'thumb_url', 'saves_count', 'url',
    ]);
});

test('detail exposes exactly the public detail keys', function () {
    $owner = User::factory()->create();
    $place = Place::factory()->approved()->create(['user_id' => $owner->id]);
    PlacePhoto::factory()->create(['place_id' => $place->id]);

    $response = $this->getJson("/api/v1/places/{$place->id}")->assertOk();

    expect(array_keys($response->json('data')))->toBe([
        'id', 'name', 'category', 'description', 'lat', 'lng', 'thumb_url', 'saves_count', 'url',
        'status', 'user', 'photos', 'saved_by_me', 'created_at',
    ]);
    expect(array_keys($response->json('data.user')))->toBe(['id', 'name', 'avatar_url', 'level', 'points']);
    expect(array_keys($response->json('data.photos.0')))->toBe(['id', 'thumb_url', 'display_url', 'sort']);
    // The old top-level keys stay beside `data` for one release.
    expect(array_diff_key($response->json(), ['data' => true]))->toBe($response->json('data'));
});

test('owner rows expose exactly the my-places keys', function () {
    $owner = User::factory()->create();
    Place::factory()->approved()->create(['user_id' => $owner->id]);

    $response = $this->actingAs($owner)->getJson('/api/v1/my/places')->assertOk();

    expect(array_keys($response->json('data.0')))->toBe([
        'id', 'name', 'category', 'description', 'lat', 'lng', 'thumb_url', 'saves_count', 'url',
        'status', 'rejection_reason', 'created_at',
    ]);
});

test('nearby rows are the public list row plus the distance', function () {
    Place::factory()->approved()->create(['lat' => 33.5, 'lng' => 36.3]);

    $response = $this->getJson('/api/v1/places/nearby?lat=33.5&lng=36.3')->assertOk();

    expect(array_keys($response->json('places.0')))->toBe([
        'id', 'name', 'category', 'description', 'lat', 'lng', 'thumb_url', 'saves_count', 'url',
        'distance_m',
    ]);
});
