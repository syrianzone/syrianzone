<?php

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/*
|--------------------------------------------------------------------------
| GET /api/v1/app-icon: capped inputs, and a miss is remembered
|--------------------------------------------------------------------------
|
| The lookup is public. A miss used to be fetched again on every call (the
| cache does not store null), so each unknown id cost a 10-second upstream
| request, and the id and package had no length limit.
|
*/

beforeEach(fn () => Cache::flush());

it('answers the icon of a known Apple id from one upstream call', function () {
    Http::fake(['itunes.apple.com/*' => Http::response(['results' => [['artworkUrl512' => 'https://cdn.example/icon.png']]])]);

    $this->getJson('/api/v1/app-icon?store=apple&id=123456789')->assertOk()->assertJsonPath('data.icon', 'https://cdn.example/icon.png')
        // the pre-envelope key: removed with the previous-release keys
        ->assertJsonPath('icon', 'https://cdn.example/icon.png');
    $this->getJson('/api/v1/app-icon?store=apple&id=123456789')->assertOk()->assertJsonPath('data.icon', 'https://cdn.example/icon.png');

    Http::assertSentCount(1);
});

it('remembers a miss instead of asking the store again', function () {
    Http::fake([
        'itunes.apple.com/*' => Http::response(['results' => []]),
        'play.google.com/*' => Http::response('', 404),
    ]);

    foreach (range(1, 3) as $_) {
        $this->getJson('/api/v1/app-icon?store=apple&id=999')->assertOk()->assertJsonPath('data', ['icon' => null]);
        $this->getJson('/api/v1/app-icon?store=play&package=com.nope.app')->assertOk()->assertJsonPath('data', ['icon' => null]);
    }

    Http::assertSentCount(2);

    // A miss does not stick for long: the listing may appear later.
    $this->travel(11)->minutes();
    $this->getJson('/api/v1/app-icon?store=apple&id=999')->assertOk();
    Http::assertSentCount(3);
});

it('answers null, not 500, when the store cannot be reached', function () {
    Http::fake(fn () => throw new ConnectionException('timeout'));

    $this->getJson('/api/v1/app-icon?store=apple&id=42')->assertOk()->assertJsonPath('data', ['icon' => null]);
});

it('refuses an oversized or malformed id or package without calling the store', function (string $query) {
    Http::fake();

    $this->getJson('/api/v1/app-icon?'.$query)->assertStatus(400)->assertJsonPath('icon', null);

    Http::assertNothingSent();
})->with([
    'apple id too long' => 'store=apple&id='.str_repeat('1', 21),
    'apple id not digits' => 'store=apple&id=12a',
    'apple id array' => 'store=apple&id[]=1',
    'apple id missing' => 'store=apple',
    'play package too long' => 'store=play&package='.str_repeat('a', 256),
    'play package bad characters' => 'store=play&package=com.x/../y',
    'play package array' => 'store=play&package[]=com.x',
    'store array' => 'store[]=apple',
]);
