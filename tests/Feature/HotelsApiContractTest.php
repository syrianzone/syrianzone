<?php

use App\Models\Hotel;
use Illuminate\Support\Str;

/*
|--------------------------------------------------------------------------
| The public hotels API answers its documented shapes in the envelope
|--------------------------------------------------------------------------
*/

function hotel(array $overrides = []): Hotel
{
    $name = $overrides['name'] ?? 'Hotel '.Str::random(6);

    return Hotel::create([
        'hala_syria_id' => (string) Str::uuid(),
        'name' => $name,
        'city' => 'Damascus',
        'city_slug' => 'damascus',
        'slug' => Str::slug($name).'-'.Str::random(4),
        'lat' => 33.51,
        'lng' => 36.29,
        'source_url' => 'https://halasyria.example/hotel',
        ...$overrides,
    ]);
}

beforeEach(function () {
    $this->sham = hotel([
        'name' => 'Sham Palace', 'name_ar' => 'قصر الشام', 'star_rating' => 5, 'now_show_rate' => 120.5,
        'rating' => 8.7, 'review_count' => 42, 'images' => ['https://img.example/1.webp', '', null, 'https://img.example/2.webp'],
        'has_spa' => true,
    ]);
    $this->budget = hotel(['name' => 'Budget 100% Inn', 'star_rating' => 2, 'now_show_rate' => 30]);
    $this->aleppo = hotel(['name' => 'Aleppo Stay', 'city' => 'Aleppo', 'city_slug' => 'aleppo', 'images' => null]);
});

it('lists hotels by name in the paginated envelope', function () {
    $res = $this->getJson('/api/v1/hotels')->assertOk();

    expect(collect($res->json('data'))->pluck('name')->all())->toBe(['Aleppo Stay', 'Budget 100% Inn', 'Sham Palace'])
        ->and($res->json('meta.pagination'))->toBe(['current_page' => 1, 'last_page' => 1, 'per_page' => 20, 'total' => 3])
        ->and($res->json('data.2.thumb_url'))->toBe('https://img.example/1.webp')
        ->and($res->json('data.0.thumb_url'))->toBeNull();
    assertMatchesContract($res, 'GET', '/v1/hotels');
});

it('filters by city, name, stars and price, and a miss returns none', function () {
    $names = fn (string $query) => collect($this->getJson('/api/v1/hotels?'.$query)->assertOk()->json('data'))->pluck('name')->all();

    expect($names('city=Aleppo'))->toBe(['Aleppo Stay'])
        ->and($names('q='.urlencode('الشام')))->toBe(['Sham Palace'])
        ->and($names('min_stars=4'))->toBe(['Sham Palace'])
        ->and($names('max_price=50'))->toBe(['Budget 100% Inn'])
        // `%` and `_` are literal characters, not wildcards.
        ->and($names('q='.urlencode('100%')))->toBe(['Budget 100% Inn'])
        ->and($names('q='.urlencode('%')))->toBe(['Budget 100% Inn'])
        ->and($names('q=_'))->toBe([]);

    $res = $this->getJson('/api/v1/hotels?q=no-such-hotel')->assertOk();
    expect($res->json('data'))->toBe([])
        ->and($res->json('meta.pagination.total'))->toBe(0);
    assertMatchesContract($res, 'GET', '/v1/hotels');
});

it('shows one hotel in the envelope, with only its non-blank images', function () {
    $res = $this->getJson("/api/v1/hotels/{$this->sham->id}")->assertOk();

    expect($res->json('data.images'))->toBe(['https://img.example/1.webp', 'https://img.example/2.webp'])
        ->and($res->json('data.rating'))->toBe(8.7)
        ->and($res->json('data.has_spa'))->toBeTrue()
        ->and($res->json('data.has_bar'))->toBeFalse();
    assertMatchesContract($res, 'GET', '/v1/hotels/{id}');

    $res = $this->getJson("/api/v1/hotels/{$this->aleppo->id}")->assertOk();
    expect($res->json('data.images'))->toBe([])
        ->and($res->json('data.star_rating'))->toBeNull();
    assertMatchesContract($res, 'GET', '/v1/hotels/{id}');
});

it('pages through every hotel exactly once, twenty to a page', function () {
    // 3 from beforeEach + 22 more = 25: a full first page and a second of 5.
    foreach (range(1, 22) as $i) {
        hotel(['name' => sprintf('Paged %02d', $i)]);
    }

    $first = $this->getJson('/api/v1/hotels')->assertOk();
    $second = $this->getJson('/api/v1/hotels?page=2')->assertOk();

    expect($first->json('meta.pagination'))->toBe(['current_page' => 1, 'last_page' => 2, 'per_page' => 20, 'total' => 25])
        ->and($second->json('meta.pagination'))->toBe(['current_page' => 2, 'last_page' => 2, 'per_page' => 20, 'total' => 25])
        ->and($first->json('data'))->toHaveCount(20)
        ->and($second->json('data'))->toHaveCount(5);

    $ids = [...collect($first->json('data'))->pluck('id'), ...collect($second->json('data'))->pluck('id')];
    expect($ids)->toHaveCount(25)
        ->and(array_unique($ids))->toHaveCount(25)
        ->and(collect($second->json('data'))->pluck('name')->all())
        ->toBe(['Paged 19', 'Paged 20', 'Paged 21', 'Paged 22', 'Sham Palace']);
    assertMatchesContract($second, 'GET', '/v1/hotels');
});

it('answers 404 for an unknown hotel', function () {
    $this->getJson('/api/v1/hotels/999999')->assertNotFound();
});
