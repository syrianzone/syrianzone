<?php

use App\Models\AbroadCountry;
use App\Models\AbroadResource;
use App\Services\Abroad\AbroadDirectory;
use App\Services\Abroad\AbroadRules;
use App\Support\Facts;
use App\Support\Seo\Preview\Resolvers\AbroadCountryPreview;
use Database\Seeders\AbroadSeeder;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;

/*
|--------------------------------------------------------------------------
| Syrians abroad (/abroad): a directory of sources, never of rules
|--------------------------------------------------------------------------
*/

/**
 * Domains a review found unsafe to list. A record pointing at one fails the
 * suite, so a re-import or an agent cannot bring it back.
 * - syrianembassy.co.uk: a parked domain offered for sale (checked 2026-11-30),
 *   not a Syrian mission; the ministry lists no mission in the UK.
 */
const ABROAD_BLOCKED_HOSTS = ['syrianembassy.co.uk'];

describe('the committed dataset', function () {
    beforeEach(function () {
        $this->data = Facts::json('abroad');
    });

    it('uses only the vocabulary keys', function () {
        $countries = array_column($this->data['countries'], 'slug');

        foreach ($this->data['resources'] as $r) {
            expect($r['kind'])->toBeIn(AbroadRules::kinds(), $r['slug'])
                ->and($r['verified_via'])->toBeIn(AbroadRules::verifiedVia(), $r['slug'])
                ->and($r['topics'])->not->toBeEmpty();
            foreach ($r['topics'] as $topic) {
                expect($topic)->toBeIn(AbroadRules::topics(), $r['slug']);
            }
            foreach ($r['languages'] as $language) {
                expect($language)->toBeIn(AbroadRules::languages(), $r['slug']);
            }
            foreach ($r['channels'] as $channel) {
                expect($channel['platform'])->toBeIn(AbroadRules::channels(), $r['slug'])
                    ->and($channel['url'])->toStartWith('https://');
            }
            if ($r['country'] !== null) {
                expect($r['country'])->toBeIn($countries, $r['slug']);
            }
            // An original name says which language it is in, so screen readers pronounce it.
            if ($r['name_original'] !== null) {
                expect($r['name_original_lang'])->toBeIn(AbroadRules::languages(), $r['slug']);
            }
        }
    });

    it('gives every resource a unique slug, an https link, a source and a past check date', function () {
        $slugs = array_column($this->data['resources'], 'slug');
        expect($slugs)->toBe(array_values(array_unique($slugs)));

        foreach ($this->data['resources'] as $r) {
            expect($r['url'])->toStartWith('https://', $r['slug'])
                ->and($r['source_url'])->toStartWith('https://', $r['slug'])
                ->and(Carbon::parse($r['verified_at'])->isFuture())->toBeFalse($r['slug']);
        }
    });

    it('describes resources without numbers, so no fee, date or deadline creeps into the copy', function () {
        foreach ($this->data['resources'] as $r) {
            $description = $r['description_ar'];
            expect($description)->not->toBe('')
                ->and(mb_strlen($description))->toBeLessThanOrEqual(220, $r['slug'])
                ->and(preg_match('/[0-9\x{0660}-\x{0669}]/u', $description))->toBe(0, $r['slug']);
        }
    });

    it('takes every Syrian mission from the ministry missions page', function () {
        $missions = array_filter($this->data['resources'], fn (array $r) => $r['kind'] === 'mission');

        expect($missions)->not->toBeEmpty();
        foreach ($missions as $mission) {
            expect($mission['country'])->not->toBeNull()
                ->and($mission['source_url'])->toBe($this->data['meta']['missions_source_url'])
                ->and($mission['url'])->toBe($this->data['meta']['missions_source_url']);
        }
    });

    it('never lists a host a review found unsafe', function () {
        foreach ($this->data['resources'] as $r) {
            $links = [$r['url'], $r['source_url'], ...array_column($r['channels'], 'url')];
            foreach ($links as $link) {
                $host = preg_replace('/^www\./', '', (string) parse_url($link, PHP_URL_HOST));
                expect($host)->not->toBeIn(ABROAD_BLOCKED_HOSTS, $r['slug']);
            }
        }
    });
});

describe('the directory', function () {
    beforeEach(function () {
        (new AbroadSeeder)->run();
    });

    it('seeds every country and resource, and seeding again changes nothing', function () {
        $data = Facts::json('abroad');
        (new AbroadSeeder)->run();

        expect(AbroadCountry::count())->toBe(count($data['countries']))
            ->and(AbroadResource::count())->toBe(count($data['resources']));
    });

    it('counts resources and missions per country', function () {
        $germany = app(AbroadDirectory::class)->country('germany');

        expect($germany['mission_count'])->toBe(2)
            ->and($germany['resource_count'])->toBe(count(app(AbroadDirectory::class)->resources('germany')));
    });

    it('hides an inactive country with its resources', function () {
        AbroadCountry::where('slug', 'germany')->update(['is_active' => false]);
        AbroadDirectory::forgetCache();

        expect(app(AbroadDirectory::class)->country('germany'))->toBeNull()
            ->and(collect(app(AbroadDirectory::class)->resources())->where('country', 'germany'))->toBeEmpty();
    });
});

describe('the pages', function () {
    beforeEach(function () {
        (new AbroadSeeder)->run();
    });

    it('renders the hub with every country and the resources for all countries', function () {
        $this->get('/abroad')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Abroad/Index')
                ->has('countries', count(Facts::json('abroad')['countries']))
                ->where('globalResources.0.country', null)
                ->where('missionsSourceUrl', 'https://mofaex.gov.sy/diplomatic-missions'));
    });

    it('renders a country with its own resources', function () {
        $this->get('/abroad/germany')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Abroad/Show')
                ->where('country.slug', 'germany')
                ->where('resources.0.country', 'germany')
                ->whereNot('missionsCheckedAt', null));
    });

    it('answers an unknown country with a 404', function () {
        $this->get('/abroad/atlantis')->assertNotFound();
    });

    it('gives a country page its own title and canonical', function () {
        $this->get('/abroad/germany')
            ->assertOk()
            ->assertSee('السوريون في ألمانيا', escape: false)
            ->assertSee('<link rel="canonical" href="https://syrian.zone/abroad/germany"', escape: false);
    });

    it('names the Syrian missions by city in the description, or leaves them out', function () {
        $this->get('/abroad/germany')
            ->assertSee('السفارة السورية في برلين والقنصلية في بون', escape: false);
        $this->get('/abroad/turkey')
            ->assertSee('القنصليتان السوريتان في إسطنبول وغازي عنتاب', escape: false);
        $this->get('/abroad/netherlands')
            ->assertSee('السوريون في هولندا: الجهات الرسمية ومنظمات المساعدة', escape: false)
            ->assertDontSee('السفارة السورية في', escape: false);
    });

    it('keeps every country description within a search snippet', function () {
        foreach (Facts::json('abroad')['countries'] as $country) {
            $html = $this->get('/abroad/'.$country['slug'])->assertOk()->getContent();
            preg_match('/<meta name="description" content="([^"]*)"/u', $html, $m);
            expect(mb_strlen(html_entity_decode($m[1])))->toBeLessThanOrEqual(160, $country['slug']);
        }
    });

    it('lists the countries and each country\'s resources as structured data', function () {
        $this->get('/abroad')
            ->assertSee('"@type":"ItemList"', escape: false)
            ->assertSee('https://syrian.zone/abroad/germany', escape: false);
        $this->get('/abroad/sweden')
            ->assertSee('"@type":"ItemList"', escape: false)
            ->assertSee('https:\/\/www.migrationsverket.se', escape: false);
    });

    it('draws a share card for each country', function () {
        $this->get('/abroad/germany')->assertSee('/og/r/abroad/germany.png?v=', escape: false);

        $card = app(AbroadCountryPreview::class)->card('germany');
        expect($card->model['title'])->toBe('السوريون في ألمانيا')
            ->and($card->model['art']['value'])->toBe(count(app(AbroadDirectory::class)->resources('germany')))
            ->and(app(AbroadCountryPreview::class)->card('atlantis'))->toBeNull();
    });

    it('lists the hub and every country in the sitemap', function () {
        $response = $this->get('/sitemap.xml')->assertOk();

        $response->assertSee('https://syrian.zone/abroad</loc>', escape: false);
        foreach (Facts::json('abroad')['countries'] as $country) {
            $response->assertSee('https://syrian.zone/abroad/'.$country['slug'].'</loc>', escape: false);
        }
    });
});

describe('the public API', function () {
    beforeEach(function () {
        (new AbroadSeeder)->run();
    });

    it('lists the countries in the envelope', function () {
        $this->getJson('/api/v1/abroad/countries')
            ->assertOk()
            ->assertJsonPath('meta.total', count(Facts::json('abroad')['countries']))
            ->assertJsonPath('data.0.slug', 'turkey')
            ->assertHeader('ETag');
    });

    it('answers one country with its resources', function () {
        $this->getJson('/api/v1/abroad/countries/sweden')
            ->assertOk()
            ->assertJsonPath('data.slug', 'sweden')
            ->assertJsonPath('data.resources.0.country', 'sweden');

        $this->getJson('/api/v1/abroad/countries/atlantis')->assertNotFound();
    });

    it('filters resources by country, kind, topic, language and text', function () {
        $global = $this->getJson('/api/v1/abroad/resources?country=global')->assertOk()->json('data');
        expect(collect($global)->pluck('country')->unique()->all())->toBe([null]);

        $missions = $this->getJson('/api/v1/abroad/resources?kind=mission')->assertOk()->json('data');
        expect(collect($missions)->pluck('kind')->unique()->all())->toBe(['mission']);

        $arabicLegal = $this->getJson('/api/v1/abroad/resources?topic=legal_aid&language=ar')->assertOk()->json('data');
        foreach ($arabicLegal as $r) {
            expect($r['topics'])->toContain('legal_aid')->and($r['languages'])->toContain('ar');
        }

        $missing = $this->getJson('/api/v1/abroad/resources?q='.urlencode('المفقودين'))->assertOk()->json('data');
        expect(array_column($missing, 'slug'))->toContain('iimp', 'ncmp');
    });

    it('refuses a kind outside the vocabulary', function () {
        $this->getJson('/api/v1/abroad/resources?kind=broker')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('kind');
    });
});

describe('the monthly link check', function () {
    beforeEach(function () {
        (new AbroadSeeder)->run();
    });

    it('records ok, blocked, broken and unreachable links without hiding any', function () {
        Http::fake([
            'mofaex.gov.sy/*' => Http::response('ok'),
            'www.bamf.de/*' => Http::response('', 403),
            'ind.nl/*' => Http::response('', 404),
            'mohe.gov.sy/*' => fn () => throw new ConnectionException('timeout'),
            '*' => Http::response('ok'),
        ]);

        $this->artisan('abroad:check-links', ['--slug' => ['mofa-portal', 'de-bamf', 'nl-ind', 'mohe']])
            ->assertSuccessful();

        $status = AbroadResource::whereIn('slug', ['mofa-portal', 'de-bamf', 'nl-ind', 'mohe'])
            ->pluck('link_status', 'slug')->all();
        ksort($status);
        expect($status)->toBe(['de-bamf' => 'blocked', 'mofa-portal' => 'ok', 'mohe' => 'unreachable', 'nl-ind' => 'broken'])
            ->and(AbroadResource::where('slug', 'nl-ind')->value('link_http_status'))->toBe(404)
            ->and(app(AbroadDirectory::class)->resources('netherlands'))->not->toBeEmpty();
    });

    it('rejects private and loopback URLs and redirects to private addresses', function () {
        AbroadResource::where('slug', 'mofa-portal')->update([
            'url' => 'http://127.0.0.1/admin',
        ]);
        AbroadResource::where('slug', 'de-bamf')->update([
            'url' => 'https://1.1.1.1/start',
        ]);

        Http::fake([
            'https://1.1.1.1/start' => Http::response('', 302, ['Location' => 'http://169.254.169.254/latest/meta-data/']),
            '*' => Http::response('should-not-be-called', 200),
        ]);

        $this->artisan('abroad:check-links', ['--slug' => ['mofa-portal', 'de-bamf']])
            ->assertSuccessful();

        expect(AbroadResource::where('slug', 'mofa-portal')->value('link_status'))->toBe('unreachable')
            ->and(AbroadResource::where('slug', 'de-bamf')->value('link_status'))->toBe('unreachable');

        Http::assertNotSent(fn ($request) => str_contains($request->url(), '127.0.0.1') || str_contains($request->url(), '169.254.169.254'));
    });

    it('is scheduled once a month in production', function () {
        $source = file_get_contents(base_path('routes/console.php'));

        expect($source)->toContain("Schedule::command('abroad:check-links')")
            ->and($source)->toContain('->monthlyOn(1,');
    });
});
