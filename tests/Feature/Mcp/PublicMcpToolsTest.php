<?php

use App\Mcp\Tools\Public\GetAnswersTool;
use App\Mcp\Tools\Public\GetAtlasTool;
use App\Mcp\Tools\Public\GetPrayerTimesTool;
use App\Mcp\Tools\Public\GlobalSearchTool;
use App\Mcp\Tools\Public\ListAbroadResourcesTool;
use App\Mcp\Tools\Public\ListCrossingsTool;
use App\Mcp\Tools\Public\ListGovAppsTool;
use App\Mcp\Tools\Public\ListGovernoratesTool;
use App\Mcp\Tools\Public\ListGovWebSitesTool;
use App\Mcp\Tools\Public\ListHouseMembersTool;
use App\Mcp\Tools\Public\ListJobsTool;
use App\Mcp\Tools\Public\ListJusticeTool;
use App\Mcp\Tools\Public\ListMinistriesTool;
use App\Mcp\Tools\Public\ListPollsTool;
use App\Mcp\Tools\Public\ListPrioritiesTool;
use App\Mcp\Tools\Public\ListPromisesTool;
use App\Mcp\Tools\Public\ListSyrianSitesTool;
use App\Mcp\Tools\Public\ListTransitTool;
use App\Mcp\Tools\Public\ListWildlifeTool;
use App\Mcp\Tools\Public\SearchOfficialAccountsTool;
use App\Mcp\Tools\Public\SearchOfficialsTool;
use App\Mcp\Tools\Public\SearchPhonebookTool;
use App\Mcp\Tools\Public\SearchPlacesTool;
use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Models\Place;
use App\Models\Poll;
use App\Models\User;
use App\Services\Phonebook\PhonebookCache;
use App\Support\Facts;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/*
|--------------------------------------------------------------------------
| The public MCP tools answer without a token
|--------------------------------------------------------------------------
|
| The public server has no token, so these tools run under the anonymous
| context. Each declares no capability, validates against its module's Rules
| class, and answers its documented keys.
|
*/

dataset('public tools', [
    'list-abroad-resources' => [ListAbroadResourcesTool::class, ['countries', 'total', 'count', 'truncated', 'resources']],
    'list-crossings' => [ListCrossingsTool::class, ['meta', 'total', 'count', 'truncated', 'crossings']],
    'list-governorates' => [ListGovernoratesTool::class, ['count', 'governorates']],
    'list-jobs' => [ListJobsTool::class, ['checked_at', 'total', 'count', 'truncated', 'jobs']],
    'list-ministries' => [ListMinistriesTool::class, ['count', 'stats', 'ministries']],
    'list-promises' => [ListPromisesTool::class, ['total', 'count', 'stats', 'promises']],
    'list-wildlife' => [ListWildlifeTool::class, ['total', 'count', 'species']],
    'search-official-accounts' => [SearchOfficialAccountsTool::class, ['total', 'count', 'categories', 'entities']],
    'search-officials' => [SearchOfficialsTool::class, ['total', 'count', 'stats', 'officials']],
    'search-phonebook' => [SearchPhonebookTool::class, ['total', 'count', 'categories', 'entries']],
    'list-gov-apps' => [ListGovAppsTool::class, ['total', 'count', 'truncated', 'apps']],
    'list-gov-web-sites' => [ListGovWebSitesTool::class, ['total', 'count', 'truncated', 'summary', 'sites']],
    'list-syrian-sites' => [ListSyrianSitesTool::class, ['total', 'count', 'truncated', 'sites']],
    'list-house-members' => [ListHouseMembersTool::class, ['source_url', 'total', 'count', 'truncated', 'members']],
    'search-places' => [SearchPlacesTool::class, ['total', 'offset', 'count', 'truncated', 'places']],
    'list-transit' => [ListTransitTool::class, ['total', 'count', 'truncated', 'cities']],
    'get-atlas' => [GetAtlasTool::class, ['as_of', 'datasets', 'indicators', 'units', 'values', 'estimated']],
    'list-polls' => [ListPollsTool::class, ['total', 'count', 'truncated', 'polls']],
    'global-search' => [GlobalSearchTool::class, ['query', 'results']],
    'list-priorities' => [ListPrioritiesTool::class, ['budget', 'max_sub_files', 'topics', 'comparisons']],
    'list-justice' => [ListJusticeTool::class, ['meta', 'ranks', 'individuals', 'hierarchy']],
]);

it('answers an anonymous call with its documented keys', function (string $tool, array $keys) {
    $response = callTool($tool);

    expect(toolPayload($response))->toHaveKeys($keys);
})->with('public tools');

it('rejects arguments its rules refuse, without an audit row', function () {
    // A public read answers with the plain validation messages and writes
    // nothing: PublicTool has no audit trail, unlike the admin tools.
    $wildlife = callTool(ListWildlifeTool::class, ['limit' => 0]);
    $ministries = callTool(ListMinistriesTool::class, ['kind' => 'embassy']);
    $promises = callTool(ListPromisesTool::class, ['governorate' => 'atlantis']);

    expect($wildlife->isError())->toBeTrue()
        ->and(toolText($wildlife))->not->toBe('')
        ->and($ministries->isError())->toBeTrue()
        ->and(toolText($ministries))->not->toBe('')
        ->and($promises->isError())->toBeTrue()
        ->and(DB::table('mcp_tool_calls')->count())->toBe(0);
});

it('narrows the published wildlife by group and limit', function () {
    $mammals = collect(Facts::json('wildlife')['species'])->where('group', 'mammal')->count();

    $payload = toolPayload(callTool(ListWildlifeTool::class, ['group' => 'mammal', 'limit' => 1]));

    expect($payload['total'])->toBe($mammals)
        ->and($payload['count'])->toBe(min(1, $mammals))
        ->and(collect($payload['species'])->pluck('group')->unique()->all())->toBe($mammals > 0 ? ['mammal'] : []);
});

it('reads one governorate and refuses an unknown one', function () {
    expect(toolPayload(callTool(ListGovernoratesTool::class, ['id' => 'damascus'])))->not->toBeNull()
        ->and(toolText(callTool(ListGovernoratesTool::class, ['id' => 'atlantis'])))->toContain("Governorate 'atlantis' was not found.");
});

it('filters search-official-accounts and search-phonebook by canonical governorate_id', function () {
    OfficialCategory::create([
        'id' => 'governorates',
        'label_ar' => 'المحافظات',
        'label_en' => 'Governorates',
        'order_column' => 1,
        'is_active' => true,
    ]);
    OfficialEntity::create([
        'id' => 'gov-damascus',
        'category_id' => 'governorates',
        'governorate_id' => 'damascus',
        'name' => 'Damascus Governorate',
        'name_ar' => 'محافظة دمشق',
        'order_column' => 1,
        'is_active' => true,
    ]);
    OfficialEntity::create([
        'id' => 'gov-aleppo',
        'category_id' => 'governorates',
        'governorate_id' => 'aleppo',
        'name' => 'Aleppo Governorate',
        'name_ar' => 'محافظة حلب',
        'order_column' => 2,
        'is_active' => true,
    ]);
    Cache::flush();

    PhonebookCategory::create([
        'id' => 'emergency',
        'label_ar' => 'الطوارئ',
        'label_en' => 'Emergency',
        'order_column' => 1,
        'is_active' => true,
    ]);
    PhonebookEntry::create([
        'id' => 'pb-damascus',
        'category_id' => 'emergency',
        'governorate_id' => 'damascus',
        'name_ar' => 'إسعاف دمشق',
        'number' => '110',
        'order_column' => 1,
        'is_active' => true,
    ]);
    PhonebookEntry::create([
        'id' => 'pb-aleppo',
        'category_id' => 'emergency',
        'governorate_id' => 'aleppo',
        'name_ar' => 'إسعاف حلب',
        'number' => '112',
        'order_column' => 2,
        'is_active' => true,
    ]);
    PhonebookCache::forget();

    $officialPayload = toolPayload(callTool(SearchOfficialAccountsTool::class, ['governorate_id' => 'damascus']));
    expect($officialPayload['count'])->toBe(1)
        ->and($officialPayload['entities'][0]['id'])->toBe('gov-damascus');

    $phonePayload = toolPayload(callTool(SearchPhonebookTool::class, ['governorate_id' => 'aleppo']));
    expect($phonePayload['count'])->toBe(1)
        ->and($phonePayload['entries'][0]['id'])->toBe('pb-aleppo');

    expect(callTool(SearchOfficialAccountsTool::class, ['governorate_id' => 'atlantis'])->isError())->toBeTrue()
        ->and(callTool(SearchPhonebookTool::class, ['governorate_id' => 'atlantis'])->isError())->toBeTrue();
});

it('supports single-record detail lookups and movements on public tools', function () {
    $official = GovtOfficial::create([
        'id' => (string) Str::uuid(),
        'slug' => 'public-minister-test',
        'full_name_ar' => 'وزير تجريبي',
        'display_name_ar' => 'وزير تجريبي',
        'publish_status' => 'published',
        'office_status' => 'current',
        'highest_tier' => 'minister',
    ]);

    $detail = toolPayload(callTool(SearchOfficialsTool::class, ['slug' => $official->slug]));
    expect($detail['official']['slug'])->toBe($official->slug);

    $movements = toolPayload(callTool(SearchOfficialsTool::class, ['movements' => true]));
    expect($movements)->toHaveKeys(['total', 'count', 'truncated', 'stats', 'movements']);

    expect(callTool(SearchOfficialsTool::class, ['slug' => 'nonexistent-official-xyz'])->isError())->toBeTrue()
        ->and(callTool(ListPromisesTool::class, ['number' => 999999])->isError())->toBeTrue()
        ->and(callTool(ListCrossingsTool::class, ['slug' => 'nonexistent-crossing-xyz'])->isError())->toBeTrue();

    GovApp::create([
        'id' => 'test-public-app',
        'name' => 'Test Public App',
        'name_ar' => 'تطبيق تجريبي',
        'is_active' => true,
        'order_column' => 1,
    ]);
    Cache::flush();

    $appDetail = toolPayload(callTool(ListGovAppsTool::class, ['id' => 'test-public-app']));
    expect($appDetail['app']['id'])->toBe('test-public-app')
        ->and($appDetail)->toHaveKey('related');
    expect(callTool(ListGovAppsTool::class, ['id' => 'missing-app-xyz'])->isError())->toBeTrue();
});

it('never leaks unapproved places or inactive polls via public MCP tools', function () {
    $owner = User::factory()->create();
    $pending = Place::create([
        'user_id' => $owner->id,
        'name' => 'Pending Secret Place',
        'category' => 'nature',
        'description' => 'Should not leak',
        'lat' => 33.5138,
        'lng' => 36.2765,
        'status' => 'pending',
    ]);
    $approved = Place::create([
        'user_id' => $owner->id,
        'name' => 'Approved Public Place',
        'category' => 'nature',
        'description' => 'Visible to all',
        'lat' => 33.5138,
        'lng' => 36.2765,
        'status' => 'approved',
    ]);

    expect(callTool(SearchPlacesTool::class, ['id' => $pending->id])->isError())->toBeTrue();
    $approvedPayload = toolPayload(callTool(SearchPlacesTool::class, ['id' => $approved->id]));
    expect($approvedPayload['place']['id'])->toBe($approved->id);

    // Seed 24 more approved places (25 total) and verify offset fetches past the first 20 rows.
    for ($i = 2; $i <= 25; $i++) {
        Place::create([
            'user_id' => $owner->id,
            'name' => "Approved Place {$i}",
            'category' => 'nature',
            'description' => "Description {$i}",
            'lat' => 33.5138,
            'lng' => 36.2765,
            'status' => 'approved',
        ]);
    }

    $batch1 = toolPayload(callTool(SearchPlacesTool::class, ['limit' => 20, 'offset' => 0]));
    expect($batch1['total'])->toBe(25)
        ->and($batch1['offset'])->toBe(0)
        ->and($batch1['count'])->toBe(20)
        ->and($batch1['truncated'])->toBeTrue();

    $batch2 = toolPayload(callTool(SearchPlacesTool::class, ['limit' => 20, 'offset' => 20]));
    expect($batch2['total'])->toBe(25)
        ->and($batch2['offset'])->toBe(20)
        ->and($batch2['count'])->toBe(5)
        ->and($batch2['truncated'])->toBeFalse();

    $inactivePoll = Poll::create([
        'id' => (string) Str::uuid(),
        'slug' => 'hidden-draft-poll',
        'title' => 'Hidden Poll',
        'timezone' => 'Asia/Damascus',
        'is_active' => false,
    ]);
    $activePoll = Poll::create([
        'id' => (string) Str::uuid(),
        'slug' => 'visible-public-poll',
        'title' => 'Visible Poll',
        'timezone' => 'Asia/Damascus',
        'is_active' => true,
    ]);

    expect(callTool(ListPollsTool::class, ['slug' => $inactivePoll->slug])->isError())->toBeTrue();
    $pollDetail = toolPayload(callTool(ListPollsTool::class, ['slug' => $activePoll->slug, 'include_scores' => false]));
    expect($pollDetail['poll']['slug'])->toBe($activePoll->slug)
        ->and($pollDetail)->not->toHaveKey('history');
});

it('returns prayer times and answers with mocked upstream responses', function () {
    Http::fake([
        '*aladhan.com/*' => Http::response([
            'code' => 200,
            'data' => [
                'timings' => [
                    'Fajr' => '04:30',
                    'Sunrise' => '06:00',
                    'Dhuhr' => '12:30',
                    'Asr' => '16:00',
                    'Maghrib' => '19:00',
                    'Isha' => '20:30',
                ],
                'date' => [
                    'hijri' => ['day' => '10', 'month' => ['ar' => 'رمضان'], 'year' => '1447'],
                ],
            ],
        ]),
        '*answers.syrian.zone/*' => Http::response([
            'code' => 200,
            'data' => [
                'list' => [
                    [
                        'id' => '101',
                        'title' => 'سؤال تجريبي',
                        'url_title' => 'test-question',
                        'answer_count' => 2,
                        'vote_count' => 5,
                        'created_at' => time(),
                    ],
                ],
            ],
        ]),
    ]);
    Cache::flush();

    $prayer = toolPayload(callTool(GetPrayerTimesTool::class, ['governorate' => 'damascus']));
    expect($prayer['governorate'])->toBe('damascus')
        ->and($prayer['timings']['Fajr'])->toBe('04:30');

    $answers = toolPayload(callTool(GetAnswersTool::class, ['limit' => 5]));
    expect($answers)->toHaveKeys(['count', 'questions'])
        ->and($answers['count'])->toBe(1);
});
