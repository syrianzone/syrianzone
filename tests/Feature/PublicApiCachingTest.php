<?php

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
