<?php

use App\Models\Route;
use App\Models\Stop;
use App\Models\User;
use App\Services\Transit\TransitAdminService;
use App\Services\Transit\TransitPresenter;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use Illuminate\Support\Facades\DB;

/*
 * A contributor may put an existing stop on their line instead of drawing a
 * second one beside it. The draft only names the stop; approval decides.
 */

beforeEach(function () {
    if (DB::connection()->getDriverName() === 'sqlite') {
        $pdo = DB::connection()->getPdo();
        $pdo->sqliteCreateFunction('ST_AsGeoJSON', fn ($value) => $value, 1);
        $pdo->sqliteCreateFunction('ST_GeomFromGeoJSON', fn ($value) => $value, 1);
    }

    seedCity('homs', ['name_ar' => 'حمص', 'name_en' => 'Homs']);
    seedCity('hama', ['name_ar' => 'حماة', 'name_en' => 'Hama']);
    $this->service = app(TransitAdminService::class);
    $this->actor = Actor::system(User::factory()->create());

    sharedStop('stop-clock', 'homs', 'الساعة', [36.7132, 34.7308]);
    transitRoute('route-old', 'homs');
    DB::table('route_stop')->insert(['route_id' => 'route-old', 'stop_id' => 'stop-clock', 'order' => 1]);
});

function sharedStop(string $id, string $cityId, string $name, array $at): void
{
    DB::table('stops')->insert([
        'id' => $id, 'city_id' => $cityId, 'name_ar' => $name,
        'geometry' => spatialValue(['type' => 'Point', 'coordinates' => $at]),
    ]);
}

/** @param  list<array{0: string, 1: array{0: float, 1: float}, 2?: mixed}>  $stops */
function draftWithStops(array $stops, array $overrides = [])
{
    return transitDraft('homs', $overrides + ['geojson' => ['type' => 'FeatureCollection', 'features' => array_map(fn (array $stop) => [
        'type' => 'Feature',
        'properties' => ['nameAr' => $stop[0]] + (isset($stop[2]) ? ['stopId' => $stop[2]] : []),
        'geometry' => ['type' => 'Point', 'coordinates' => $stop[1]],
    ], $stops)]]);
}

function stopIdsOf(string $routeId): array
{
    return DB::table('route_stop')->where('route_id', $routeId)->orderBy('order')->pluck('stop_id')->all();
}

test('approval attaches the stop a draft names and creates the others', function () {
    $route = $this->service->approveDraft($this->actor, draftWithStops([
        ['الجامعة', [36.71, 34.72]],
        ['الساعة', [36.7132, 34.7308], 'stop-clock'],
    ]), null);

    [$new, $shared] = stopIdsOf($route->id);
    expect($shared)->toBe('stop-clock')
        ->and($new)->toStartWith('stop-homs-')
        ->and(Stop::count())->toBe(2)
        ->and(stopIdsOf('route-old'))->toBe(['stop-clock'])
        // Search reads the folded name, so a new stop must have one.
        ->and(Stop::find($new)->name_ar_fold)->toBe(ArabicSearch::fold('الجامعة'));
});

test('a point that no longer matches the stop it names becomes a new stop', function (string $name, array $at, mixed $id) {
    sharedStop('stop-hama', 'hama', 'العاصي', [36.7132, 34.7308]);

    $route = $this->service->approveDraft($this->actor, draftWithStops([[$name, $at, $id]]), null);

    expect(stopIdsOf($route->id)[0])->toStartWith('stop-homs-')
        ->and(Stop::find('stop-clock')->name_ar)->toBe('الساعة');
})->with([
    'renamed' => ['ساحة أخرى', [36.7132, 34.7308], 'stop-clock'],
    'moved' => ['الساعة', [36.7200, 34.7308], 'stop-clock'],
    'on another map' => ['العاصي', [36.7132, 34.7308], 'stop-hama'],
    'unknown' => ['الساعة', [36.7132, 34.7308], 'stop-none'],
    'not an id' => ['الساعة', [36.7132, 34.7308], ['stop-clock']],
]);

test('editing a line keeps the stops it shares with others', function () {
    $draft = draftWithStops([], ['route_id' => 'route-old']);
    transitRoute('route-other', 'homs');
    DB::table('route_stop')->insert(['route_id' => 'route-other', 'stop_id' => 'stop-clock', 'order' => 1]);

    // What the editor opens is what it sends back.
    $features = app(TransitPresenter::class)->editableFeatures(Route::find('route-old'));
    expect($features[0]['properties']['stopId'])->toBe('stop-clock');
    $draft->update(['geojson' => ['type' => 'FeatureCollection', 'features' => $features]]);

    $this->service->approveDraft($this->actor, $draft->fresh(), null);

    expect(stopIdsOf('route-old'))->toBe(['stop-clock'])
        ->and(stopIdsOf('route-other'))->toBe(['stop-clock'])
        ->and(Stop::count())->toBe(1);
});

test('moving a line leaves behind the stops a line of a sibling city calls at', function () {
    seedCity('damascus', ['name_ar' => 'دمشق', 'name_en' => 'Damascus']);
    seedCity('rif-dimashq', ['name_ar' => 'ريف دمشق', 'name_en' => 'Rif Dimashq']);
    sharedStop('stop-shared', 'damascus', 'البرامكة', [36.29, 33.51]);
    sharedStop('stop-own', 'damascus', 'المزة', [36.25, 33.5]);
    $moved = transitRoute('route-damascus', 'damascus');
    transitRoute('route-rif', 'rif-dimashq');
    DB::table('route_stop')->insert([
        ['route_id' => 'route-damascus', 'stop_id' => 'stop-shared', 'order' => 1],
        ['route_id' => 'route-damascus', 'stop_id' => 'stop-own', 'order' => 2],
        ['route_id' => 'route-rif', 'stop_id' => 'stop-shared', 'order' => 1],
    ]);

    // Inside the shared map there is nothing to copy.
    $this->service->moveRoute($this->actor, $moved, 'rif-dimashq');
    expect(stopIdsOf('route-damascus'))->toBe(['stop-shared', 'stop-own'])
        ->and(Stop::find('stop-shared')->city_id)->toBe('damascus');

    $this->service->moveRoute($this->actor, $moved, 'homs');
    [$copy, $own] = stopIdsOf('route-damascus');
    expect($own)->toBe('stop-own')
        ->and($copy)->not->toBe('stop-shared')
        ->and(Stop::find($copy)->city_id)->toBe('homs')
        ->and(Stop::find('stop-shared')->city_id)->toBe('damascus')
        ->and(stopIdsOf('route-rif'))->toBe(['stop-shared']);
});

test('editing a published line opens in its own colour', function () {
    Route::whereKey('route-old')->update(['color_index' => 5]);

    $this->actingAs(User::factory()->create())
        ->getJson('/api/v1/transit/studio/routes/route-old/from-route')
        ->assertOk()
        ->assertJsonPath('data.color_index', 5);
});
