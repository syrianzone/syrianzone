<?php

use App\Models\CompassFigure;
use App\Models\CompassPersona;
use App\Models\CompassResult;
use App\Models\User;

/*
|--------------------------------------------------------------------------
| Compass public API: the {data, meta?} envelope
|--------------------------------------------------------------------------
|
| A saved run, a shared run and an anonymous submission each answer in the
| envelope, and every answer matches the generated contract. Scores, blocs
| and answers are keyed maps, so they are JSON objects even when empty.
|
*/

function compassRunPayload(): array
{
    return [
        'version' => 'short',
        'answers' => ['auth_lib#0' => 2, 'rel_sec#3' => -1],
        'scores' => ['auth_lib' => 0.4, 'rel_sec' => null],
        'align' => ['west' => 1.5, 'neutral' => -3],
        'topFigure' => 'شخصية', 'topScore' => 0.8, 'spectrum' => 'civic', 'consistency' => 0.9, 'answered' => 2,
    ];
}

it('answers saved runs in the envelope', function () {
    $user = User::factory()->create();

    $saved = $this->actingAs($user)->postJson('/api/v1/compass/results', compassRunPayload())->assertCreated();
    expect($saved->json('data.version'))->toBe('short');
    assertMatchesContract($saved, 'POST', '/v1/compass/results');

    $list = $this->actingAs($user)->getJson('/api/v1/compass/results')->assertOk();
    expect($list->json('data.0.id'))->toBe($saved->json('data.id'));
    assertMatchesContract($list, 'GET', '/v1/compass/results');

    $one = $this->actingAs($user)->deleteJson('/api/v1/compass/results/'.$saved->json('data.id'))->assertOk();
    expect($one->json())->toBe(['data' => null, 'meta' => ['deleted' => 1]]);
    assertMatchesContract($one, 'DELETE', '/v1/compass/results/{id}');

    $this->actingAs($user)->postJson('/api/v1/compass/results', compassRunPayload())->assertCreated();
    $all = $this->actingAs($user)->deleteJson('/api/v1/compass/results')->assertOk();
    expect($all->json())->toBe(['data' => null, 'meta' => ['deleted' => 1]]);
    assertMatchesContract($all, 'DELETE', '/v1/compass/results');
});

it('answers a share and an anonymous submission in the envelope', function () {
    $share = $this->postJson('/api/v1/compass/shares', ['version' => 'short', 'answers' => ['rel_sec#3' => -1, 'auth_lib#0' => 2]])->assertOk();
    $shareId = $share->json('data.share_id');
    expect($shareId)->toBeString();
    assertMatchesContract($share, 'POST', '/v1/compass/shares');

    $shown = $this->getJson("/api/v1/compass/shares/{$shareId}")->assertOk();
    expect($shown->json('data.answers'))->toBe(['auth_lib#0' => 2, 'rel_sec#3' => -1]);
    assertMatchesContract($shown, 'GET', '/v1/compass/shares/{shareId}');

    $submitted = $this->postJson('/api/v1/compass/stats', compassRunPayload())->assertOk();
    $token = $submitted->json('data.token');
    expect($token)->toBeString()->and($submitted->json())->not->toHaveKey('ok');
    assertMatchesContract($submitted, 'POST', '/v1/compass/stats');

    $withdrawn = $this->deleteJson('/api/v1/compass/stats', ['token' => $token])->assertOk();
    expect($withdrawn->json())->toBe(['data' => null]);
    assertMatchesContract($withdrawn, 'DELETE', '/v1/compass/stats');
});

it('answers an unknown share with a documented 404', function () {
    $missing = $this->getJson('/api/v1/compass/shares/does-not-exist')->assertNotFound();

    expect($missing->json('message'))->toBe('العنصر غير موجود.');
    assertMatchesContract($missing, 'GET', '/v1/compass/shares/{shareId}');
});

it('sends empty keyed maps as objects, never lists', function () {
    $user = User::factory()->create();
    CompassResult::create(['user_id' => $user->id, 'version' => 'short', 'answers' => [], 'scores' => [], 'align' => [], 'answered' => 0]);
    CompassFigure::create(['name' => 'بلا مواقف', 'category' => 'civ', 'align' => 'neutral', 'positions' => [], 'enabled' => true, 'sort_order' => 99]);
    CompassPersona::create(['slug' => 'empty-axes', 'name' => 'فارغ', 'icon' => 'Shield', 'short' => '', 'stances' => [], 'factoid' => '', 'center' => [], 'ranges' => [], 'enabled' => true, 'sort_order' => 99]);

    // The raw bodies, since a decoded PHP array cannot tell {} from [].
    $results = $this->actingAs($user)->getJson('/api/v1/compass/results')->assertOk()->getContent();
    expect($results)->toContain('"scores":{}')->toContain('"align":{}')->toContain('"answers":{}');

    $response = $this->getJson('/api/v1/compass/config')->assertOk();
    expect($response->getContent())->toContain('"positions":{}')->toContain('"center":{}')->toContain('"ranges":{}');
    // The roster's documented shape (it was documented as a string before).
    assertMatchesContract($response, 'GET', '/v1/compass/config');
});
