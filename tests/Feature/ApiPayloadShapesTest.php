<?php

use App\Models\Place;
use App\Models\User;

/*
|--------------------------------------------------------------------------
| Payload shapes the TypeScript types describe
|--------------------------------------------------------------------------
|
| `AuthUser` (resources/js/types/auth.ts) and `AdminPlace`
| (resources/js/Domain/places/types.ts) are written by hand against
| `User::toAuthPayload()` and `PlacePresenter::item()`. They had drifted:
| AdminPlace expected fields the server never sends, and `permission_scopes`
| came back as `[]` when empty but `{}` when set. These tests pin the exact
| keys, so a change on either side has to update the other.
|
*/

it('sends the auth user with exactly the AuthUser keys', function () {
    $user = User::factory()->create();

    $response = $this->actingAs($user)->getJson('/api/v1/user')->assertOk();

    expect(array_keys($response->json('data')))->toEqualCanonicalizing([
        'id', 'name', 'email', 'role', 'is_banned', 'avatar_url', 'permissions',
        'effective_permissions', 'permission_scopes', 'transit_scope', 'settings',
    ]);
});

it('encodes permission_scopes as an object whether or not it is empty', function (?array $scopes, string $json) {
    $user = User::factory()->create(['permission_scopes' => $scopes]);

    $body = $this->actingAs($user)->getJson('/api/v1/user')->assertOk()->getContent();
    $body = json_encode(['permission_scopes' => json_decode($body)->data->permission_scopes]);

    expect($body)->toContain('"permission_scopes":'.$json);
})->with([
    'none' => [null, '{}'],
    'empty' => [[], '{}'],
    'transit' => [['transit' => ['homs']], '{"transit":["homs"]}'],
]);

it('sends each admin place row with exactly the AdminPlace keys', function () {
    Place::factory()->create(['status' => 'pending']);

    $row = $this->actingAs(capabilityUser('places.review'))
        ->getJson('/api/v1/admin/places?status=pending')
        ->assertOk()
        ->json('data.0');

    expect(array_keys($row))->toEqualCanonicalizing([
        'id', 'name', 'category', 'description', 'lat', 'lng', 'thumb_url',
        'saves_count', 'status', 'user', 'photos', 'saved_by_me', 'created_at',
        'rejection_reason', 'merged_into_id',
    ])->and(array_keys($row['user']))->toEqualCanonicalizing(['id', 'name', 'avatar_url']);
});
