<?php

use App\Models\Place;
use App\Models\PlacePhoto;
use App\Models\User;
use App\Services\GuideLevelService;
use App\Services\Places\GuideLeaderboard;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;

// guides

test('guides aggregates approved places per user with the exact shape', function () {
    $guide = User::factory()->create(['name' => 'ليلى', 'avatar_url' => null]);
    Place::factory()->approved()->create(['user_id' => $guide->id, 'saves_count' => 3]);
    Place::factory()->approved()->create(['user_id' => $guide->id, 'saves_count' => 4]);
    Place::factory()->create(['user_id' => $guide->id, 'saves_count' => 99]); // pending, ignored

    $response = $this->getJson('/api/v1/guides')
        ->assertOk()
        ->assertJsonPath('meta.sort', 'points')
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.rank', 1)
        ->assertJsonPath('data.0.user_id', $guide->id)
        ->assertJsonPath('data.0.name', 'ليلى')
        ->assertJsonPath('data.0.avatar_url', null)
        ->assertJsonPath('data.0.approved_count', 2)
        ->assertJsonPath('data.0.saves_total', 7)
        ->assertJsonPath('data.0.recent_count', 2)
      // 2 approved places at 15 each, saves 3 + 4, short factory descriptions, no photos
        ->assertJsonPath('data.0.points', 37)
        ->assertJsonPath('data.0.level', 2);

    // The envelope: guides are `data`, the sort is `meta.sort`; the old `sort`/`guides` keys
    // were kept for one release and are gone now.
    expect(array_keys($response->json()))->toBe(['data', 'meta'])
        ->and($response->json())->not->toHaveKey('guides')
        ->and($response->json('meta.sort'))->toBe('points');
    expect(array_keys($response->json('data.0')))
        ->toBe(['rank', 'user_id', 'name', 'avatar_url', 'approved_count', 'saves_total', 'recent_count', 'points', 'level']);
    assertMatchesContract($response, 'GET', '/v1/guides');
});

test('guides rank in order for every sort, and an empty board answers an empty list', function () {
    $this->getJson('/api/v1/guides?sort=recent')->assertOk()->assertExactJson(['data' => [], 'meta' => ['sort' => 'recent']]);

    $few = User::factory()->create();
    $many = User::factory()->create();
    Place::factory()->approved()->create(['user_id' => $few->id, 'saves_count' => 50]);
    Place::factory()->approved()->count(2)->create(['user_id' => $many->id, 'saves_count' => 0]);

    foreach (['points' => [$few->id, $many->id], 'submissions' => [$many->id, $few->id], 'saves' => [$few->id, $many->id]] as $sort => $order) {
        cache()->flush();
        $response = $this->getJson("/api/v1/guides?sort={$sort}")->assertOk();
        expect(collect($response->json('data'))->pluck('user_id')->all())->toBe($order)
            ->and(collect($response->json('data'))->pluck('rank')->all())->toBe([1, 2]);
        assertMatchesContract($response, 'GET', '/v1/guides');
    }

    $this->getJson('/api/v1/guides?sort=nope')->assertStatus(422);
});

test('forgetting the leaderboard drops the cached board of every sort', function () {
    $guide = User::factory()->create();
    Place::factory()->approved()->create(['user_id' => $guide->id, 'saves_count' => 0]);
    foreach (GuideLeaderboard::SORTS as $sort) {
        $this->getJson("/api/v1/guides?sort={$sort}")->assertOk()->assertJsonCount(1, 'data');
    }

    Place::factory()->approved()->create(['user_id' => User::factory()->create()->id]);
    GuideLeaderboard::forget();

    foreach (GuideLeaderboard::SORTS as $sort) {
        $this->getJson("/api/v1/guides?sort={$sort}")->assertOk()->assertJsonCount(2, 'data');
    }
});

test('guides points follow the formula: place, photos, long description, saves', function () {
    $guide = User::factory()->create();
    $place = Place::factory()->approved()->create([
        'user_id' => $guide->id,
        'description' => str_repeat('م', 200), // mb 200 chars exactly hits the bonus
        'saves_count' => 4,
    ]);
    PlacePhoto::factory()->count(2)->create(['place_id' => $place->id]);

    // 15 place + 2*5 photos + 5 description + 4 saves = 34 => level 2
    $this->getJson('/api/v1/guides')
        ->assertOk()
        ->assertJsonPath('data.0.points', 34)
        ->assertJsonPath('data.0.level', 2);
});

test('guides description one char short of 200 misses the bonus', function () {
    $guide = User::factory()->create();
    Place::factory()->approved()->create([
        'user_id' => $guide->id,
        'description' => str_repeat('م', 199),
        'saves_count' => 0,
    ]);

    $this->getJson('/api/v1/guides')
        ->assertOk()
        ->assertJsonPath('data.0.points', 15);
});

/**
 * The level thresholds the milestones sheet draws, read from its own table.
 *
 * The sheet mirrors GuideLevelService::LEVELS because the browser cannot import
 * the PHP constant; this is the drift check that keeps the two honest, in place
 * of an assertion that only repeated the PHP array back to itself.
 *
 * @return array<int, int> level => points required
 */
function milestoneSheetThresholds(): array
{
    $source = (string) file_get_contents(resource_path('js/Pages/Places/_components/MilestonesSheet.tsx'));

    preg_match_all('/\{\s*level:\s*(\d+),\s*points:\s*(\d+)\s*\}/', $source, $rows, PREG_SET_ORDER);

    $levels = [];
    foreach ($rows as $row) {
        $levels[(int) $row[1]] = (int) $row[2];
    }

    return $levels;
}

test('level boundaries: 14 is L1, exactly 15 is L2, 74 is L2, 75 is L3', function () {
    $levels = app(GuideLevelService::class);

    // The milestone sheet the visitor reads ranks on the same thresholds the API
    // awards, or a profile can show a badge the points do not support.
    expect(milestoneSheetThresholds())->toBe(GuideLevelService::LEVELS);

    expect($levels->levelFor(0))->toBe(1);
    expect($levels->levelFor(14))->toBe(1); // unreachable via one approved place (base 15) but the math holds
    expect($levels->levelFor(15))->toBe(2);
    expect($levels->levelFor(74))->toBe(2);
    expect($levels->levelFor(75))->toBe(3);
    expect($levels->levelFor(100000))->toBe(10);
    expect($levels->levelFor(999999))->toBe(10);

    // and through the API, crafted via saves_count on a single bare place
    $l2 = User::factory()->create();
    $l3 = User::factory()->create();
    Place::factory()->approved()->create(['user_id' => $l2->id, 'saves_count' => 59]); // 74
    Place::factory()->approved()->create(['user_id' => $l3->id, 'saves_count' => 60]); // 75

    $response = $this->getJson('/api/v1/guides?sort=saves')->assertOk();
    $byUser = collect($response->json('data'))->keyBy('user_id');
    expect($byUser[$l3->id]['points'])->toBe(75);
    expect($byUser[$l3->id]['level'])->toBe(3);
    expect($byUser[$l2->id]['points'])->toBe(74);
    expect($byUser[$l2->id]['level'])->toBe(2);
});

test('guides points ignore pending and rejected places entirely', function () {
    $guide = User::factory()->create();
    Place::factory()->approved()->create(['user_id' => $guide->id, 'saves_count' => 1]);
    $pending = Place::factory()->create([
        'user_id' => $guide->id,
        'description' => str_repeat('م', 300),
        'saves_count' => 50,
    ]);
    $rejected = Place::factory()->rejected()->create(['user_id' => $guide->id, 'saves_count' => 50]);
    PlacePhoto::factory()->count(3)->create(['place_id' => $pending->id]);
    PlacePhoto::factory()->count(3)->create(['place_id' => $rejected->id]);

    $this->getJson('/api/v1/guides')
        ->assertOk()
        ->assertJsonPath('data.0.points', 16)
        ->assertJsonPath('data.0.level', 2);
});

test('guides points are computed inside the guides cache', function () {
    $guide = User::factory()->create();
    $place = Place::factory()->approved()->create(['user_id' => $guide->id, 'saves_count' => 0]);

    $this->getJson('/api/v1/guides')->assertOk()->assertJsonPath('data.0.points', 15);

    // fresh photos are invisible until the cached board expires (5-minute staleness accepted)
    PlacePhoto::factory()->create(['place_id' => $place->id]);
    $this->getJson('/api/v1/guides')->assertOk()->assertJsonPath('data.0.points', 15);

    Cache::flush();
    $this->getJson('/api/v1/guides')->assertOk()->assertJsonPath('data.0.points', 20);
});

test('guides default sort orders by points, not submission count', function () {
    $fewPlacesManySaves = User::factory()->create();
    $manyPlaces = User::factory()->create();
    // one place with 60 saves: 15 + 60 = 75 points, beating three bare places at 45
    Place::factory()->approved()->create(['user_id' => $fewPlacesManySaves->id, 'saves_count' => 60, 'description' => 'قصير']);
    Place::factory()->approved()->count(3)->create(['user_id' => $manyPlaces->id, 'description' => 'قصير']);

    $this->getJson('/api/v1/guides')
        ->assertOk()
        ->assertJsonPath('meta.sort', 'points')
        ->assertJsonPath('data.0.user_id', $fewPlacesManySaves->id)
        ->assertJsonPath('data.0.points', 75)
        ->assertJsonPath('data.1.user_id', $manyPlaces->id)
        ->assertJsonPath('data.1.points', 45);
});

test('guides still sorts by submissions when asked', function () {
    $one = User::factory()->create();
    $three = User::factory()->create();
    Place::factory()->approved()->create(['user_id' => $one->id, 'saves_count' => 60]);
    Place::factory()->approved()->count(3)->create(['user_id' => $three->id]);

    $this->getJson('/api/v1/guides?sort=submissions')
        ->assertOk()
        ->assertJsonPath('data.0.user_id', $three->id);
});

test('guides sorts by saves', function () {
    $saved = User::factory()->create();
    $prolific = User::factory()->create();
    Place::factory()->approved()->create(['user_id' => $saved->id, 'saves_count' => 10]);
    Place::factory()->approved()->count(2)->create(['user_id' => $prolific->id, 'saves_count' => 2]);

    $this->getJson('/api/v1/guides?sort=saves')
        ->assertOk()
        ->assertJsonPath('meta.sort', 'saves')
        ->assertJsonPath('data.0.user_id', $saved->id)
        ->assertJsonPath('data.0.saves_total', 10)
        ->assertJsonPath('data.1.user_id', $prolific->id)
        ->assertJsonPath('data.1.saves_total', 4);
});

test('guides sorts by recent activity in the last 30 days', function () {
    $veteran = User::factory()->create();
    $active = User::factory()->create();
    Place::factory()->count(2)->create([
        'user_id' => $veteran->id,
        'status' => 'approved',
        'approved_at' => now()->subDays(60),
    ]);
    Place::factory()->approved()->create(['user_id' => $active->id]);

    $this->getJson('/api/v1/guides?sort=recent')
        ->assertOk()
        ->assertJsonPath('data.0.user_id', $active->id)
        ->assertJsonPath('data.0.recent_count', 1)
        ->assertJsonPath('data.1.user_id', $veteran->id)
        ->assertJsonPath('data.1.recent_count', 0);
});

test('guides excludes banned and soft deleted users', function () {
    $banned = User::factory()->create(['is_banned' => true]);
    $deleted = User::factory()->create();
    $visible = User::factory()->create();
    Place::factory()->approved()->create(['user_id' => $banned->id]);
    Place::factory()->approved()->create(['user_id' => $deleted->id]);
    Place::factory()->approved()->create(['user_id' => $visible->id]);
    $deleted->delete();

    $this->getJson('/api/v1/guides')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.user_id', $visible->id);
});

test('guides omits users with no approved places', function () {
    $unapproved = User::factory()->create();
    Place::factory()->create(['user_id' => $unapproved->id]);
    Place::factory()->rejected()->create(['user_id' => $unapproved->id]);

    $this->getJson('/api/v1/guides')
        ->assertOk()
        ->assertJsonCount(0, 'data');
});

test('guides limits to 20', function () {
    Place::factory()->approved()->count(21)->create();

    $this->getJson('/api/v1/guides')
        ->assertOk()
        ->assertJsonCount(20, 'data')
        ->assertJsonPath('data.19.rank', 20);
});

test('guides rejects unknown sort', function () {
    $this->getJson('/api/v1/guides?sort=followers')->assertStatus(422);
});

test('guides caches per sort for five minutes', function () {
    $guide = User::factory()->create();
    Place::factory()->approved()->create(['user_id' => $guide->id]);

    $this->getJson('/api/v1/guides')->assertOk()->assertJsonCount(1, 'data');

    // new data is invisible until the 5-minute cache expires
    Place::factory()->approved()->create(['user_id' => User::factory()->create()->id]);
    $this->getJson('/api/v1/guides')->assertOk()->assertJsonCount(1, 'data');

    // a different sort has its own cache key and sees the fresh state
    $this->getJson('/api/v1/guides?sort=saves')->assertOk()->assertJsonCount(2, 'data');
});

// photo grid

test('photo grid returns only approved places photos', function () {
    $approved = Place::factory()->approved()->create();
    $pending = Place::factory()->create();
    $rejected = Place::factory()->rejected()->create();
    $visible = PlacePhoto::factory()->create(['place_id' => $approved->id]);
    PlacePhoto::factory()->create(['place_id' => $pending->id]);
    PlacePhoto::factory()->create(['place_id' => $rejected->id]);

    $response = $this->getJson('/api/v1/places/photos')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $visible->id)
        ->assertJsonPath('meta.pagination.total', 1);

    expect(collect($response->json('data'))->pluck('place.id')->all())->toBe([$approved->id]);
});

test('photo grid orders newest photo first', function () {
    $place = Place::factory()->approved()->create();
    $old = PlacePhoto::factory()->create(['place_id' => $place->id]);
    $new = PlacePhoto::factory()->create(['place_id' => $place->id, 'sort' => 1]);

    $this->getJson('/api/v1/places/photos')
        ->assertOk()
        ->assertJsonPath('data.0.id', $new->id)
        ->assertJsonPath('data.1.id', $old->id);
});

test('photo grid paginates at 24', function () {
    $place = Place::factory()->approved()->create();
    PlacePhoto::factory()->count(30)->create(['place_id' => $place->id]);

    $this->getJson('/api/v1/places/photos')
        ->assertOk()
        ->assertJsonCount(24, 'data')
        ->assertJsonPath('meta.pagination.current_page', 1)
        ->assertJsonPath('meta.pagination.last_page', 2)
        ->assertJsonPath('meta.pagination.total', 30);

    $this->getJson('/api/v1/places/photos?page=2')
        ->assertOk()
        ->assertJsonCount(6, 'data')
        ->assertJsonPath('meta.pagination.current_page', 2);
});

test('photo grid entries carry versioned urls and the place sub shape', function () {
    $place = Place::factory()->approved()->create(['lat' => 33.5104, 'lng' => 36.2913]);
    $photo = PlacePhoto::factory()->create([
        'place_id' => $place->id,
        'thumb_path' => "places/{$place->id}/abc_thumb.webp",
        'display_path' => "places/{$place->id}/abc_display.webp",
    ]);

    $response = $this->getJson('/api/v1/places/photos')
        ->assertOk()
        ->assertJsonPath('data.0.id', $photo->id)
        ->assertJsonPath('data.0.place.id', $place->id)
        ->assertJsonPath('data.0.place.name', $place->name)
        ->assertJsonPath('data.0.place.category', $place->category)
        ->assertJsonPath('data.0.place.lat', 33.5104)
        ->assertJsonPath('data.0.place.lng', 36.2913);

    expect(array_keys($response->json('data.0')))->toBe(['id', 'thumb_url', 'display_url', 'place']);
    expect(array_keys($response->json('data.0.place')))->toBe(['id', 'name', 'category', 'lat', 'lng']);

    $thumbPrefix = Storage::disk(config('filesystems.media_disk'))->url("places/{$place->id}/abc_thumb.webp").'?v=';
    expect($response->json('data.0.thumb_url'))->toStartWith($thumbPrefix)->not->toEndWith('v=0');
    $displayPrefix = Storage::disk(config('filesystems.media_disk'))->url("places/{$place->id}/abc_display.webp").'?v=';
    expect($response->json('data.0.display_url'))->toStartWith($displayPrefix);
});

test('photo grid filters to one guide', function () {
    $guide = User::factory()->create();
    $other = User::factory()->create();
    $mine = Place::factory()->approved()->create(['user_id' => $guide->id]);
    $theirs = Place::factory()->approved()->create(['user_id' => $other->id]);
    PlacePhoto::factory()->create(['place_id' => $mine->id]);
    PlacePhoto::factory()->create(['place_id' => $theirs->id]);

    $this->getJson('/api/v1/places/photos')->assertOk()->assertJsonCount(2, 'data');

    $this->getJson("/api/v1/places/photos?user_id={$guide->id}")
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.place.id', $mine->id);
});
