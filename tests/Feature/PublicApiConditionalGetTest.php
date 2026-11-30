<?php

use App\Models\Promise;
use Illuminate\Support\Facades\Cache;

/*
|--------------------------------------------------------------------------
| Large public lists answer 304 when nothing changed
|--------------------------------------------------------------------------
|
| The officials directory, its movements and options, and the promises list
| and detail are tens of kilobytes each and used to be sent whole on every
| request. They are the same for every caller, so they carry an ETag and a
| short public max-age: an unchanged list costs a 304 with no body.
|
*/

beforeEach(function () {
    Cache::flush();
    $this->promise = Promise::factory()->published()->create(['title' => 'وعد منشور']);
});

dataset('revalidated lists', [
    '/api/v1/govtcvs',
    '/api/v1/govtcvs/movements',
    '/api/v1/govtcvs/options',
    '/api/v1/promises',
]);

it('carries an ETag and a short public max-age', function (string $url) {
    $response = $this->getJson($url)->assertOk();

    expect($response->headers->get('ETag'))->toMatch('/^"[0-9a-f]{40}"$/')
        ->and($response->headers->get('Cache-Control'))->toContain('public')->toContain('max-age=60');
})->with('revalidated lists');

it('answers 304 with no body to a client that holds the same list', function (string $url) {
    $etag = $this->getJson($url)->assertOk()->headers->get('ETag');

    foreach ([$etag, 'W/'.$etag, '"stale", '.$etag] as $ifNoneMatch) {
        $notModified = $this->withHeaders(['If-None-Match' => $ifNoneMatch])->getJson($url)->assertStatus(304);
        expect($notModified->getContent())->toBe('');
    }

    $this->withHeaders(['If-None-Match' => '"stale"'])->getJson($url)->assertOk();
})->with('revalidated lists');

it('does the same for one promise, and sends the body again once it changes', function () {
    $url = "/api/v1/promises/{$this->promise->number}";
    $etag = $this->getJson($url)->assertOk()->headers->get('ETag');

    $this->withHeaders(['If-None-Match' => $etag])->getJson($url)->assertStatus(304);

    $this->promise->update(['title' => 'وعد معدّل']);
    Cache::flush();

    $changed = $this->withHeaders(['If-None-Match' => $etag])->getJson($url)->assertOk();
    expect($changed->headers->get('ETag'))->not->toBe($etag)
        ->and($changed->json('data.title'))->toBe('وعد معدّل');
});

it('keeps the list envelopes whole: options stay in meta', function () {
    $this->getJson('/api/v1/govtcvs')->assertOk()->assertJsonStructure(['data', 'included' => ['institutions'], 'meta' => ['stats', 'filters', 'options']]);
    $this->getJson('/api/v1/govtcvs/movements')->assertOk()->assertJsonStructure(['data', 'meta' => ['stats', 'filters', 'options']]);
    $this->getJson('/api/v1/promises')->assertOk()->assertJsonStructure(['data' => ['promises', 'stats', 'filters', 'due_soon_days'], 'meta' => ['count', 'total', 'filters']]);
});

it('does not crash the officials lists on an array filter', function () {
    foreach (['q', 'status', 'tier', 'institution_id', 'phase', 'cv_completeness', 'end_reason', 'event_kind'] as $filter) {
        expect($this->getJson("/api/v1/govtcvs?{$filter}[]=x")->status())->toBeLessThan(500)
            ->and($this->getJson("/api/v1/govtcvs/movements?{$filter}[]=x")->status())->toBeLessThan(500);
    }
});
