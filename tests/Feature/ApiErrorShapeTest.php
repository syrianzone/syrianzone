<?php

use App\Models\User;

/*
|--------------------------------------------------------------------------
| One error shape on /api: {message, code, errors?}
|--------------------------------------------------------------------------
|
| ApiErrorShape decides it for every source of an error: the exception
| handler, a guard middleware answering by itself, a controller's refusal.
|
*/

beforeEach(fn () => config(['app.debug' => false]));

it('answers every kind of 404 with one body that names no class and no route', function (string $url) {
    $this->getJson($url)
        ->assertNotFound()
        ->assertExactJson(['message' => 'Not found.', 'code' => 'not_found']);
})->with([
    'a missing model' => '/api/v1/places/999999',
    'a missing model by slug' => '/api/v1/polls/nope',
    'an aborted lookup' => '/api/v1/govtcvs/nope',
    'an unknown path' => '/api/v1/nope/nope',
]);

it('keeps the product copy an endpoint wrote for its own 404', function () {
    $this->getJson('/api/v1/compass/shares/nope')
        ->assertNotFound()
        ->assertJsonPath('code', 'not_found')
        ->assertJsonPath('message', 'العنصر غير موجود.');
});

it('answers JSON on an /api path whatever Accept says', function () {
    $this->get('/api/v1/user')
        ->assertUnauthorized()
        ->assertExactJson(['message' => 'Unauthenticated.', 'code' => 'unauthenticated']);

    $this->post('/api/v1/places', [])->assertUnauthorized()->assertJsonPath('code', 'unauthenticated');

    $this->actingAs(User::factory()->create())
        ->post('/api/v1/places', [])
        ->assertUnprocessable()
        ->assertJsonPath('code', 'validation_failed')
        ->assertJsonStructure(['message', 'code', 'errors' => ['name']]);
});

it('gives each status its code', function () {
    $user = User::factory()->create();

    $this->actingAs($user)->getJson('/api/v1/admin/crossings')->assertForbidden()->assertJsonPath('code', 'forbidden');
    $this->actingAs($user)->getJson('/api/v1/admin/places')->assertForbidden()->assertJsonPath('code', 'forbidden');

    $this->actingAs($user)->putJson('/api/v1/user', [])
        ->assertStatus(405)
        ->assertExactJson(['message' => 'Method not allowed.', 'code' => 'method_not_allowed']);

    foreach (range(1, 10) as $_) {
        $this->getJson('/api/v1/metrics');
    }
    $this->getJson('/api/v1/metrics')
        ->assertTooManyRequests()
        ->assertJsonPath('code', 'too_many_requests')
        ->assertHeader('Retry-After');
});

it('keeps a standard message out of Arabic, so the web client words it itself', function () {
    // Lib/api.ts shows an Arabic message as it is; a standard sentence in
    // Arabic would replace its action-specific wording and retry countdown.
    foreach (\App\Http\Middleware\ApiErrorShape::STATUSES as [, $message]) {
        expect(preg_match('/[\x{0600}-\x{06FF}]/u', $message))->toBe(0);
    }
});

it('leaves pages outside /api alone', function () {
    $this->get('/dashboard')->assertRedirect();
});
