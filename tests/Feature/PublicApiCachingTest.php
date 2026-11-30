<?php

use App\Models\User;
use Illuminate\Support\Facades\Http;

/*
|--------------------------------------------------------------------------
| Public read endpoints cache the same way
|--------------------------------------------------------------------------
|
| Every read-only public dataset endpoint answers through
| App\Http\Responses\CachedJson: public, five minutes for browsers and shared
| caches, an ETag, and 304 Not Modified when the client already holds it,
| including the weak and multi-value If-None-Match forms clients send.
|
*/

beforeEach(fn () => Http::fake());

dataset('public dataset endpoints', [
    '/api/v1/phonebook',
    '/api/v1/syofficial',
    '/api/v1/govapps',
    '/api/v1/ministries',
    '/api/v1/governorates',
    '/api/v1/compass/config',
    '/api/v1/crossings',
    '/api/v1/sites',
    '/api/v1/house/members',
    '/api/v1/wildlife',
]);

it('answers with a public, cacheable ETag response', function (string $url) {
    $response = $this->getJson($url)->assertOk();

    expect($response->headers->get('ETag'))->toMatch('/^"[0-9a-f]{40}"$/')
        ->and($response->headers->get('Cache-Control'))->toContain('public')->toContain('max-age=300')->toContain('s-maxage=300');
})->with('public dataset endpoints');

it('answers 304 when the client holds the same payload', function (string $url) {
    $etag = $this->getJson($url)->assertOk()->headers->get('ETag');

    foreach ([$etag, 'W/'.$etag, '"stale", '.$etag] as $ifNoneMatch) {
        $this->withHeaders(['If-None-Match' => $ifNoneMatch])->getJson($url)->assertStatus(304);
    }

    $this->withHeaders(['If-None-Match' => '"stale"'])->getJson($url)->assertOk();
})->with('public dataset endpoints');

/*
| A first-party request (Origin/Referer on a stateful domain) runs the session
| pipeline, which attaches the session and XSRF cookies after the controller
| returns. A response a shared cache may store must not carry them.
*/

dataset('publicly cacheable endpoints', [
    '/api/v1/phonebook',
    '/api/v1/syofficial',
    '/api/v1/govapps',
    '/api/v1/ministries',
    '/api/v1/governorates',
    '/api/v1/crossings',
    '/api/v1/sites',
    '/api/v1/house/members',
    '/api/v1/wildlife',
    '/api/v1/bootstrap',
    '/api/v1/promises',
    '/api/v1/promises/options',
    '/api/v1/places/map',
    '/api/v1/hotels/map',
]);

it('sets no cookie on a public response to a stateful guest or signed-in request', function (string $url) {
    $firstParty = ['Origin' => 'http://localhost', 'Referer' => 'http://localhost/'];

    $guest = $this->withHeaders($firstParty)->getJson($url)->assertOk();
    expect($guest->headers->get('Cache-Control'))->toContain('public')
        ->and($guest->headers->getCookies())->toBe([])
        ->and($guest->headers->has('Set-Cookie'))->toBeFalse();

    $member = $this->actingAs(User::factory()->create())->withHeaders($firstParty)->getJson($url)->assertOk();
    expect($member->headers->get('Cache-Control'))->toContain('public')
        ->and($member->headers->getCookies())->toBe([])
        ->and($member->getContent())->toBe($guest->getContent());
})->with('publicly cacheable endpoints');

it('keeps the session cookies on a private stateful response', function () {
    $response = $this->actingAs(User::factory()->create())
        ->withHeaders(['Origin' => 'http://localhost', 'Referer' => 'http://localhost/'])
        ->getJson('/api/v1/user')->assertOk();

    $names = array_map(fn ($cookie) => $cookie->getName(), $response->headers->getCookies());

    expect($names)->toContain('XSRF-TOKEN')->toContain(config('session.cookie'));
});
