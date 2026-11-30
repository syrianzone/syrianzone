<?php

use Illuminate\Support\Facades\Http;

/*
|--------------------------------------------------------------------------
| Public dataset endpoints refuse a malformed query instead of crashing
|--------------------------------------------------------------------------
|
| The list endpoints read their filters with a string cast, so an array
| (`?q[]=x`) was a 500 "Array to string conversion" anyone could trigger at
| the throttle rate. Each now validates through its module's Rules class: an
| array or an oversized value is a 422, and a normal search still works.
|
*/

beforeEach(fn () => Http::fake());

dataset('filterable endpoints', [
    ['/api/v1/phonebook', ['q', 'category_id']],
    ['/api/v1/syofficial', ['q', 'category_id']],
    ['/api/v1/govapps', ['q']],
    ['/api/v1/wildlife', ['q', 'group', 'status']],
    ['/api/v1/ministries', ['q', 'kind', 'status']],
    ['/api/v1/crossings', ['q', 'type', 'country', 'governorate', 'status', 'direction']],
    ['/api/v1/sites', ['q', 'category', 'tag']],
    ['/api/v1/house/members', ['q', 'governorate', 'status', 'gender']],
]);

it('answers 422, not 500, to an array filter', function (string $url, array $filters) {
    foreach ($filters as $filter) {
        $this->getJson("{$url}?{$filter}[]=x")->assertStatus(422)->assertJsonValidationErrors($filter);
    }
})->with('filterable endpoints');

it('answers 422 to an oversized search text', function (string $url) {
    $this->getJson($url.'?q='.str_repeat('a', 121))->assertStatus(422)->assertJsonValidationErrors('q');
    $this->getJson($url.'?q='.str_repeat('a', 120))->assertOk();
})->with('filterable endpoints');

it('still answers a plain, an Arabic and an empty search', function (string $url) {
    $this->getJson($url.'?q=abc')->assertOk();
    $this->getJson($url.'?q='.urlencode('دمشق'))->assertOk();
    $this->getJson($url.'?q=')->assertOk();
})->with('filterable endpoints');

it('ignores array filters the promises list does not understand without crashing', function () {
    foreach (['q', 'state', 'status', 'sector', 'governorate', 'speaker_id', 'institution_id'] as $filter) {
        expect($this->getJson("/api/v1/promises?{$filter}[]=x")->status())->toBeLessThan(500);
    }
});
