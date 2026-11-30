<?php

use App\Models\User;
use App\Services\Transit\TransitCache;
use App\Services\TransitKmlImportService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

function transitAdmin(): User
{
    return moduleStaff('transit');
}

function singleKml(): string
{
    return file_get_contents(base_path('tests/Fixtures/transit-single.kml'));
}

test('extractMid accepts share urls and bare mids', function () {
    $s = new TransitKmlImportService;

    expect($s->extractMid('https://www.google.com/maps/d/u/0/edit?mid=1eldQB_s9AbKbJ2-4NITj3DqkzDKQtL4&usp=sharing'))
        ->toBe('1eldQB_s9AbKbJ2-4NITj3DqkzDKQtL4')
        ->and($s->extractMid('1eldQB_s9AbKbJ2-4NITj3DqkzDKQtL4'))
        ->toBe('1eldQB_s9AbKbJ2-4NITj3DqkzDKQtL4')
        ->and($s->extractMid('https://google.com/maps?q=damascus'))
        ->toBeNull()
        ->and($s->extractMid('https://evil.com/maps/d/kml?mid=short'))
        ->toBeNull();
});

test('parseKml maps the homs fixture to one candidate with deduped stops', function () {
    $candidates = (new TransitKmlImportService)->parseKml(singleKml());

    expect($candidates)->toHaveCount(1);
    $c = $candidates[0];
    expect($c['name_ar'])->toBe('خط وعر قصر عدلي (المحكمة) - غوطة - السوق')
        ->and($c['price'])->toBe(30)
        ->and($c['vertex_count'])->toBe(4)
        ->and($c['stop_count'])->toBe(3)
        ->and($c['geojson']['type'])->toBe('FeatureCollection')
        ->and($c['geojson']['features'][0]['geometry']['type'])->toBe('LineString')
        ->and($c['bounds'][0])->toBeGreaterThanOrEqual(36.66)
        ->and(implode(' ', $c['warnings']))->toContain('مكررة');
});

test('parseKml splits multi-line maps and assigns each stop once', function () {
    $kml = file_get_contents(base_path('tests/Fixtures/transit-multi.kml'));
    $candidates = (new TransitKmlImportService)->parseKml($kml);

    expect($candidates)->toHaveCount(2);
    $totalStops = $candidates[0]['stop_count'] + $candidates[1]['stop_count'];
    expect($totalStops)->toBe(2)
        ->and($candidates[0]['name_ar'])->toBe('خط الوعر')
        ->and($candidates[1]['name_ar'])->toBe('خط الإنشاءات');
});

test('parseKml rejects maps without drawable geometry', function () {
    expect(fn () => (new TransitKmlImportService)->parseKml(
        '<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>empty</name></Document></kml>'
    ))->toThrow(RuntimeException::class);
});

test('parsePrice handles arabic-indic digits', function () {
    $s = new TransitKmlImportService;

    expect($s->parsePrice('التعرفة ٣٠ ليرة'))->toBe(30)
        ->and($s->parsePrice('price: 1,500'))->toBe(1500)
        ->and($s->parsePrice('مجاناً'))->toBeNull()
        ->and($s->parsePrice(null))->toBeNull();
});

test('import-preview rejects guests and non-admins', function () {
    $user = User::factory()->create();

    $this->postJson('/api/v1/admin/routes/import-preview', ['url' => 'https://www.google.com/maps/d/?mid=abc'])
        ->assertUnauthorized();

    $this->actingAs($user)
        ->postJson('/api/v1/admin/routes/import-preview', ['url' => 'https://www.google.com/maps/d/?mid=abc'])
        ->assertForbidden();
});

test('import-preview requires a url, mid, or file', function () {
    $this->actingAs(transitAdmin())
        ->postJson('/api/v1/admin/routes/import-preview', [])
        ->assertStatus(422);
});

test('import-preview rejects an invalid maps url', function () {
    $this->actingAs(transitAdmin())
        ->postJson('/api/v1/admin/routes/import-preview', ['url' => 'https://google.com/maps?q=damascus'])
        ->assertStatus(422)
        ->assertJsonPath('message', 'رابط غير صالح — انسخ رابط My Maps الذي يحتوي mid= (مثال: google.com/maps/d/...?mid=...)');
});

test('import-preview parses a faked google kml response', function () {
    seedCity('homs', ['name_ar' => 'حمص', 'name_en' => 'Homs']);
    Http::fake(['https://www.google.com/maps/d/kml*' => Http::response(singleKml(), 200)]);

    $this->actingAs(transitAdmin())
        ->postJson('/api/v1/admin/routes/import-preview', [
            'url' => 'https://www.google.com/maps/d/u/0/edit?mid=1eldQB_s9AbKbJ2-4NITj3DqkzDKQtL4&usp=sharing',
        ])
        ->assertOk()
        ->assertJsonPath('meta.mid', '1eldQB_s9AbKbJ2-4NITj3DqkzDKQtL4')
        ->assertJsonPath('data.0.name_ar', 'خط وعر قصر عدلي (المحكمة) - غوطة - السوق')
        ->assertJsonPath('data.0.price', 30)
        ->assertJsonPath('data.0.stop_count', 3)
        ->assertJsonPath('data.0.suggested_city_id', 'homs');
});

test('import-preview surfaces a private-map error as 422', function () {
    Http::fake(['https://www.google.com/maps/d/kml*' => Http::response('<html>login</html>', 200)]);

    $this->actingAs(transitAdmin())
        ->postJson('/api/v1/admin/routes/import-preview', ['mid' => '1eldQB_s9AbKbJ2-4NITj3DqkzDKQtL4'])
        ->assertStatus(422)
        ->assertJsonStructure(['message']);
});

test('import-preview accepts a kml file upload', function () {
    seedCity('homs', ['name_ar' => 'حمص', 'name_en' => 'Homs']);
    $file = new UploadedFile(
        base_path('tests/Fixtures/transit-single.kml'),
        'homs-line.kml',
        'application/vnd.google-earth.kml+xml',
        null,
        true
    );

    $this->actingAs(transitAdmin())
        ->post('/api/v1/admin/routes/import-preview', ['file' => $file])
        ->assertOk()
        ->assertJsonPath('data.0.stop_count', 3);
});

test('import-publish rejects guests and non-admins', function () {
    $user = User::factory()->create();
    $payload = ['city_id' => 'homs', 'name_ar' => 'x', 'geojson' => ['type' => 'FeatureCollection', 'features' => []]];

    $this->postJson('/api/v1/admin/routes/import-publish', $payload)->assertUnauthorized();
    $this->actingAs($user)->postJson('/api/v1/admin/routes/import-publish', $payload)->assertForbidden();
});

test('import-publish creates a pending draft reusing the studio contract', function () {
    seedCity('homs', ['name_ar' => 'حمص', 'name_en' => 'Homs']);

    $geojson = [
        'type' => 'FeatureCollection',
        'features' => [
            ['type' => 'Feature', 'properties' => [], 'geometry' => ['type' => 'LineString', 'coordinates' => [[36.66, 34.73], [36.68, 34.735], [36.71, 34.732]]]],
            ['type' => 'Feature', 'properties' => ['nameAr' => 'موقف 1'], 'geometry' => ['type' => 'Point', 'coordinates' => [36.66, 34.73]]],
        ],
    ];

    $res = $this->actingAs(transitAdmin())
        ->postJson('/api/v1/admin/routes/import-publish', [
            'city_id' => 'homs',
            'name_ar' => 'خط مستورد تجريبي',
            'price' => 30,
            'color_index' => 2,
            'notes' => 'من الاستيراد',
            'geojson' => $geojson,
            'mode' => 'draft',
            'source_mid' => '1eldQB_s9AbKbJ2-4NITj3DqkzDKQtL4',
        ])
        ->assertCreated()
        ->assertJsonPath('data.id', fn ($id) => $id > 0);

    $this->assertDatabaseHas('route_drafts', [
        'id' => $res->json('data.id'),
        'city_id' => 'homs',
        'name_ar' => 'خط مستورد تجريبي',
        'status' => 'pending',
    ]);
});

test('import-publish rejects degenerate geometry', function () {
    seedCity('homs', ['name_ar' => 'حمص', 'name_en' => 'Homs']);

    $this->actingAs(transitAdmin())
        ->postJson('/api/v1/admin/routes/import-publish', [
            'city_id' => 'homs',
            'name_ar' => 'خط ناقص',
            'geojson' => [
                'type' => 'FeatureCollection',
                'features' => [
                    ['type' => 'Feature', 'properties' => [], 'geometry' => ['type' => 'LineString', 'coordinates' => [[36.66, 34.73]]]],
                ],
            ],
        ])
        ->assertStatus(422);
});

test('a studio edit submission busts the public cities cache as well as the map caches', function () {
    seedCity('homs', ['name_ar' => 'حمص', 'name_en' => 'Homs']);

    $route = transitRoute('route-homs-1', 'homs', ['name_ar' => 'خط منشور']);

    // The public API's city list is a separate cache entry from the page's: the
    // studio used to forget only the latter, leaving the API stale for an hour.
    $cache = app(TransitCache::class);

    Cache::put(TransitCache::CITIES, 'stale', 600);
    Cache::put(TransitCache::CITIES_API, 'stale', 600);
    Cache::put($cache->mapDataKey('homs'), 'stale', 600);
    Cache::put($cache->routesKey(['homs']), 'stale', 600);

    // A transit editor's edit takes the live route offline (an ordinary
    // user's suggestion does not), which is what busts the caches.
    $this->actingAs(moduleStaff('transit'))
        ->postJson('/api/v1/transit/studio/routes', [
            'city_id' => 'homs',
            'name_ar' => 'تعديل مقترح على الخط المنشور',
            'route_id' => $route->id,
            'geojson' => [
                'type' => 'FeatureCollection',
                'features' => [
                    ['type' => 'Feature', 'properties' => [], 'geometry' => ['type' => 'LineString', 'coordinates' => [[36.66, 34.73], [36.68, 34.735]]]],
                ],
            ],
        ])
        ->assertCreated();

    expect($route->fresh()->status)->toBe('disapproved')
        ->and(Cache::has(TransitCache::CITIES))->toBeFalse()
        ->and(Cache::has(TransitCache::CITIES_API))->toBeFalse()
        ->and(Cache::has($cache->mapDataKey('homs')))->toBeFalse()
        ->and(Cache::has($cache->routesKey(['homs'])))->toBeFalse();
});
