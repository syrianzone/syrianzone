<?php

use App\Models\Atlas\AtlasIndicator;
use App\Services\Weather\AirQualityService;
use App\Services\Weather\WeatherService;
use App\Services\Atlas\AtlasData;
use App\Services\Atlas\AtlasLive;
use App\Services\Atlas\Import\AdminDivisionsImporter;
use App\Services\Atlas\Import\DtmHistoryImporter;
use App\Services\Atlas\Import\DtmImporter;
use App\Services\Atlas\Import\RainfallImporter;
use App\Support\Facts;
use App\Support\Seo\Preview\Previews;
use App\Support\Seo\Preview\Resolvers\AtlasPreview;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/*
|--------------------------------------------------------------------------
| /atlas and /api/v1/atlas
|--------------------------------------------------------------------------
|
| The page and the API read the same AtlasData::summary(): the page as its
| one Inertia prop, the API in the envelope. Against tests/Fixtures/atlas/
| (Aleppo with two districts, Damascus, one DTM round, three dekads of rain).
| Open-Meteo is faked: no test reaches the network.
|
*/

function importAtlasApiFixture(): void
{
    (new AdminDivisionsImporter(DATASET_FIXTURE))->import();
    (new DtmImporter(DATASET_FIXTURE))->import();
    (new RainfallImporter(DATASET_FIXTURE))->import();
}

/** Open-Meteo answering every governorate capital, or failing when `$fail`. */
function fakeAtlasOpenMeteo(bool $fail = false): void
{
    $count = count(Facts::governorates());
    $forecast = [
        'utc_offset_seconds' => 10800,
        'current' => [
            'time' => '2026-12-10T22:45', 'temperature_2m' => 5.1, 'apparent_temperature' => 2.6, 'relative_humidity_2m' => 92,
            'weather_code' => 1, 'wind_speed_10m' => 7.4, 'wind_direction_10m' => 256, 'is_day' => 0,
        ],
        'daily' => [
            'time' => ['2026-12-10', '2026-12-11'], 'temperature_2m_max' => [13.2, 13.4], 'temperature_2m_min' => [0.8, 2.5],
            'precipitation_sum' => [0.0, 1.2], 'weather_code' => [45, 3],
        ],
    ];
    $air = ['utc_offset_seconds' => 10800, 'current' => ['time' => '2026-12-10T22:00', 'us_aqi' => 33, 'pm2_5' => 6.5, 'pm10' => 7.5, 'dust' => 0.0]];

    Http::fake([
        'air-quality-api.open-meteo.com/*' => $fail ? Http::response('', 500) : Http::response(array_fill(0, $count, $air)),
        'api.open-meteo.com/*' => $fail ? Http::response('', 500) : Http::response(array_fill(0, $count, $forecast)),
    ]);
}

beforeEach(function () {
    Cache::flush();
    Http::preventStrayRequests();
});

describe('the page', function () {
    it('renders Atlas/Index with the whole summary as its one prop', function () {
        importAtlasApiFixture();

        $this->get('/atlas')->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Atlas/Index')
                ->has('atlas.units', 17)
                ->where('atlas.units.0.id', 'gov:damascus')
                ->has('atlas.datasets', 3)
                ->has('atlas.values.population_total')
                ->has('atlas.indicators')
            );
    });

    it('renders with an empty summary before anything is imported', function () {
        $this->get('/atlas')->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Atlas/Index')
                ->where('atlas.units', [])
                ->where('atlas.datasets', [])
            );
    });

    it('keeps /population redirecting to /atlas', function () {
        $this->get('/population')->assertRedirect('/atlas')->assertStatus(301);
    });

    it('describes the releases it shows as a Dataset, with the API as its distribution', function () {
        importAtlasApiFixture();

        $meta = SeoMeta::resolve(Request::create('/atlas', 'GET'));
        $graph = json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph'];
        $page = collect($graph)->firstWhere('@type', 'WebPage');
        $dataset = $page['mainEntity'] ?? [];

        expect($dataset['@type'] ?? null)->toBe('Dataset')
            ->and($dataset['spatialCoverage']['name'])->toBe('سوريا')
            ->and($dataset['distribution'][0]['contentUrl'])->toEndWith('/api/v1/atlas')
            ->and($dataset['isBasedOn'])->toHaveCount(3)
            ->and(collect($dataset['isBasedOn'])->pluck('url')->filter()->every(fn (string $url) => str_starts_with($url, 'https://')))->toBeTrue()
            ->and($dataset['temporalCoverage'])->toMatch('#^\d{4}-\d{2}(-\d{2})?/\d{4}-\d{2}(-\d{2})?$#');
    });
});

describe('a shared link to one unit', function () {
    it('previews as that unit, with its figures and its own card', function () {
        importAtlasApiFixture();

        $meta = seoMetaFor('/atlas?u=gov:aleppo');
        $card = Previews::cardSource('atlas-unit')->card('gov_aleppo');

        expect($meta['title'])->toBe('حلب — السكان والنزوح والمناخ | أطلس سوريا')
            ->and($meta['description'])->toContain('عدد السكان نحو 4,135')
            ->and($meta['description'])->toContain('والنازحون داخلياً 150')
            ->and($meta['url'])->toBe('https://syrian.zone/atlas?u=gov:aleppo')
            ->and($meta['canonical'])->toBe('https://syrian.zone/atlas')
            ->and($meta['image'])->toBe('https://syrian.zone/og/r/atlas-unit/gov_aleppo.png?v='.$card->version());

        expect($card->model)->toMatchArray(['kind' => 'split', 'title' => 'حلب'])
            ->and($card->model['art'])->toBe(['type' => 'map', 'highlight' => 'aleppo'])
            ->and($card->model['meta']['value'])->toBe('4,135')
            ->and(array_column($card->model['pills'], 'label'))->toBe(['محافظة', 'النازحون 150', 'العائدون 385']);
    });

    it('names a district\'s governorate and marks its main town', function () {
        importAtlasApiFixture();
        app()->bind(AtlasLive::class, fn () => new AtlasLive(app(WeatherService::class), app(AirQualityService::class), DATASET_FIXTURE));

        $card = Previews::cardSource('atlas-unit')->card('dist_aleppo_jebel-saman');
        expect($card->model['subtitle'])->toBe('منطقة في محافظة حلب')
            ->and($card->model['art']['highlight'])->toBe('aleppo')
            ->and($card->model['art']['point'])->toBe([36.31, 37.2057]);
    });

    it('falls back to the page for an unknown unit or key', function () {
        importAtlasApiFixture();

        expect(seoMetaFor('/atlas?u=gov:atlantis')['title'])->toBe(seoMetaFor('/atlas')['title'])
            ->and(Previews::cardSource('atlas-unit')->card('gov_atlantis'))->toBeNull()
            ->and(Previews::cardSource('atlas-unit')->card('nonsense'))->toBeNull()
            ->and(AtlasPreview::unitIdOf('dist_aleppo_dayr-hafir'))->toBe('dist:aleppo/dayr-hafir')
            ->and(AtlasPreview::cardKey('dist:aleppo/dayr-hafir'))->toBe('dist_aleppo_dayr-hafir');
    });
});

it('writes the measures on every import run, so re-running it after a deploy adds a new one', function () {
    importAtlasApiFixture();
    AtlasIndicator::query()->whereKey('temperature_now_c')->delete();
    app()->bind(DtmImporter::class, fn () => new DtmImporter(DATASET_FIXTURE));

    $this->artisan('atlas:import', ['source' => 'dtm'])->assertSuccessful();

    expect(AtlasIndicator::query()->find('temperature_now_c')?->breaks)->toBe(['governorate' => [5, 15, 25, 35], 'district' => [5, 15, 25, 35]])
        ->and(collect(app(AtlasData::class)->summary()['indicators'])->pluck('key'))->toContain('temperature_now_c');
});

describe('GET /api/v1/atlas', function () {
    it('serves the summary in the envelope, cached with an ETag', function () {
        importAtlasApiFixture();

        $response = $this->getJson('/api/v1/atlas')->assertOk();

        expect($response->json('data.units'))->toHaveCount(17)
            ->and($response->json('data.values.population_total'))->toHaveKey('gov:aleppo')
            ->and($response->headers->get('ETag'))->not->toBeNull()
            ->and($response->headers->get('Cache-Control'))->toContain('public');

        $this->getJson('/api/v1/atlas', ['If-None-Match' => $response->headers->get('ETag')])->assertStatus(304);
    });

    it('keeps one level of units and their values', function () {
        importAtlasApiFixture();

        $districts = $this->getJson('/api/v1/atlas?level=district')->assertOk();
        $ids = array_column($districts->json('data.units'), 'id');

        expect($ids)->each->toStartWith('dist:')
            ->and(array_keys($districts->json('data.values.population_total')))->each->toStartWith('dist:')
            // breaks for both levels stay with the measures
            ->and($districts->json('data.indicators.0.breaks'))->toHaveKeys(['governorate', 'district']);

        $governorates = $this->getJson('/api/v1/atlas?level=governorate')->assertOk();
        expect(array_column($governorates->json('data.units'), 'id'))->each->toStartWith('gov:');
    });

    it('refuses an unknown level', function () {
        $this->getJson('/api/v1/atlas?level=city')->assertStatus(422)->assertJsonPath('code', 'validation_failed');
    });
});

describe('GET /api/v1/atlas/units/{unit}', function () {
    it('serves one unit with its figures and the datasets they cite', function () {
        importAtlasApiFixture();

        $unit = $this->getJson('/api/v1/atlas/units/gov:aleppo')->assertOk();

        expect($unit->json('data.unit.id'))->toBe('gov:aleppo')
            ->and(array_column($unit->json('data.values'), 'indicator'))->toContain('population_total')
            ->and($unit->json('data.datasets'))->not->toBeEmpty();

        // A district id carries a slash.
        $first = collect($this->getJson('/api/v1/atlas?level=district')->json('data.units'))->firstWhere('governorate_id', 'aleppo');
        $this->getJson('/api/v1/atlas/units/'.$first['id'])->assertOk()->assertJsonPath('data.unit.id', $first['id']);
    });

    it('answers 404 for an unknown unit', function () {
        importAtlasApiFixture();

        $this->getJson('/api/v1/atlas/units/gov:atlantis')->assertNotFound()->assertJsonPath('code', 'not_found');
        $this->getJson('/api/v1/atlas/units/aleppo')->assertNotFound();
    });
});

describe('GET /api/v1/atlas/units/{unit}/history', function () {
    it('serves a unit\'s DTM figures in every round, oldest first', function () {
        importAtlasApiFixture();
        (new DtmHistoryImporter(DATASET_FIXTURE))->importAll();

        $history = $this->getJson('/api/v1/atlas/units/gov:aleppo/history')->assertOk();
        expect($history->json('data.unit_id'))->toBe('gov:aleppo')
            ->and($history->json('data.indicators'))->toBe(['population_total', 'idps', 'idp_returnees', 'abroad_arrivals'])
            ->and(array_column($history->json('data.releases'), 'version'))->toBe(['round-0', 'round-1'])
            ->and($history->json('data.releases.0.values.population_total'))->toBe(3315)
            ->and($history->json('data.releases.1.is_current'))->toBeTrue();

        // A district id carries a slash, and the history route is matched before the unit's.
        $this->getJson('/api/v1/atlas/units/dist:aleppo/jebel-saman/history')->assertOk()
            ->assertJsonPath('data.releases.0.values.idp_returnees', 200);
        $this->getJson('/api/v1/atlas/units/dist:damascus/history')->assertOk()->assertJsonPath('data.unit_id', 'dist:damascus');
    });

    it('answers 404 for an unknown unit', function () {
        importAtlasApiFixture();

        $this->getJson('/api/v1/atlas/units/gov:atlantis/history')->assertNotFound()->assertJsonPath('code', 'not_found');
    });
});

describe('GET /api/v1/atlas/environment', function () {
    it('serves the live readings of the 14 capitals', function () {
        fakeAtlasOpenMeteo();

        $live = $this->getJson('/api/v1/atlas/environment')->assertOk();

        expect($live->json('data.units'))->toHaveCount(14)
            ->and($live->json('data.units.gov:aleppo.weather.temperature_c'))->toBe(5.1)
            ->and($live->json('data.units.gov:aleppo.air.us_aqi'))->toBe(33)
            ->and($live->json('data.stale'))->toBeFalse()
            ->and($live->headers->get('Cache-Control'))->toContain('max-age=600');
    });

    it('answers 503 with an Arabic message, and invents nothing, when Open-Meteo fails', function () {
        fakeAtlasOpenMeteo(fail: true);

        $this->getJson('/api/v1/atlas/environment')
            ->assertStatus(503)
            ->assertJsonPath('code', 'unavailable')
            ->assertJsonPath('message', 'تعذّر جلب الطقس وجودة الهواء الآن.')
            ->assertJsonMissingPath('data');
    });

    it('answers 404 for an unknown unit and 422 for a malformed one', function () {
        fakeAtlasOpenMeteo();

        $this->getJson('/api/v1/atlas/environment?unit=gov:atlantis')->assertNotFound();
        $this->getJson('/api/v1/atlas/environment?unit=aleppo')->assertStatus(422);
    });
});
