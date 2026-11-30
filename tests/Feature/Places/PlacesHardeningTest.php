<?php

use App\Models\Hotel;
use App\Models\Place;
use App\Models\PlacePhoto;
use App\Models\User;
use App\Services\PlaceImageService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| Mishwar: uploads, paid lookups and closed places
|--------------------------------------------------------------------------
|
| A photo is never stored as sent, a merged place stays closed, the geocoder
| cannot be used to spend the Google quota, and the map answers a revalidation
| with a 304.
|
*/

/** A real JPEG carrying an EXIF block and a script after the image data. */
function jpegWithExifAndScript(): string
{
    $img = imagecreatetruecolor(640, 480);
    imagefill($img, 0, 0, imagecolorallocate($img, 200, 50, 50));
    ob_start();
    imagejpeg($img);
    $jpeg = (string) ob_get_clean();
    $exif = "Exif\x00\x00".'II'.pack('v', 42).pack('V', 8)
        .pack('v', 1)
        .pack('v', 0x0112).pack('v', 3).pack('V', 1).pack('v', 1).pack('v', 0)
        .pack('V', 0);

    return substr($jpeg, 0, 2)."\xFF\xE1".pack('n', strlen($exif) + 2).$exif.substr($jpeg, 2).'<script>alert(1)</script>';
}

function uploadNamed(string $bytes, string $clientName): UploadedFile
{
    $path = tempnam(sys_get_temp_dir(), 'upl');
    file_put_contents($path, $bytes);

    return new UploadedFile($path, $clientName, null, null, true);
}

function mergedPlaceOf(User $owner): Place
{
    $target = Place::factory()->approved()->create();

    return Place::factory()->rejected()->create(['user_id' => $owner->id, 'merged_into_id' => $target->id]);
}

// ── Photo originals ──────────────────────────────────────────────────────

test('a stored original is a re-encoded webp whatever the upload was named, without metadata or trailing bytes', function () {
    Storage::fake('public');
    $user = User::factory()->create();
    $place = Place::factory()->approved()->create(['user_id' => $user->id]);

    $response = $this->actingAs($user)
        ->post("/api/v1/my/places/{$place->id}/photos", [
            'photo' => uploadNamed(jpegWithExifAndScript(), 'evil.html'),
        ], ['Accept' => 'application/json'])
        ->assertCreated();

    $photo = PlacePhoto::findOrFail($response->json('data.id'));
    $stored = Storage::disk('public')->get($photo->original_path);

    expect($photo->original_path)->toEndWith('_master.webp')
        ->and(getimagesizefromstring($stored)[2])->toBe(IMAGETYPE_WEBP)
        ->and($stored)->not->toContain('Exif')
        ->and($stored)->not->toContain('<script>');

    // the public names say nothing about where the original is
    $publicId = basename($photo->display_path, '_display.webp');
    expect($photo->original_path)->not->toContain($publicId);
    expect(Storage::disk('public')->allFiles("places/{$place->id}"))->toHaveCount(3);
});

test('a photo too large to decode is a validation error that leaves nothing on the disk', function () {
    Storage::fake('public');
    $user = User::factory()->create();
    $place = Place::factory()->approved()->create(['user_id' => $user->id]);
    $file = UploadedFile::fake()->image('big.jpg', 3000, 3000);

    $limit = ini_get('memory_limit');
    ini_set('memory_limit', (string) (memory_get_usage(true) + 48 * 1024 * 1024));
    try {
        $response = $this->actingAs($user)
            ->postJson("/api/v1/my/places/{$place->id}/photos", ['photo' => $file]);
    } finally {
        ini_set('memory_limit', $limit);
    }

    $response->assertStatus(422)->assertJsonValidationErrors('photo');
    expect(Storage::disk('public')->allFiles())->toBe([])
        ->and($place->fresh()->status)->toBe('approved');
});

test('sanitize-originals replaces a raw original once and keeps the public files and their version', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    $disk = Storage::disk('public');
    $legacy = "places/{$place->id}/11111111-aaaa-bbbb-cccc-222222222222.html";
    $disk->put($legacy, jpegWithExifAndScript());
    $disk->put("places/{$place->id}/11111111-aaaa-bbbb-cccc-222222222222_display.webp", 'display');
    $disk->put("places/{$place->id}/11111111-aaaa-bbbb-cccc-222222222222_thumb.webp", 'thumb');
    $photo = PlacePhoto::factory()->create([
        'place_id' => $place->id,
        'original_path' => $legacy,
        'display_path' => "places/{$place->id}/11111111-aaaa-bbbb-cccc-222222222222_display.webp",
        'thumb_path' => "places/{$place->id}/11111111-aaaa-bbbb-cccc-222222222222_thumb.webp",
        'updated_at' => now()->subDay(),
    ]);
    $version = $photo->fresh()->updated_at->getTimestamp();

    $this->artisan('places:sanitize-originals --dry-run')->assertSuccessful();
    expect($photo->fresh()->original_path)->toBe($legacy);
    $disk->assertExists($legacy);

    $this->artisan('places:sanitize-originals')->assertSuccessful();
    $fresh = $photo->fresh();
    $master = $disk->get($fresh->original_path);

    expect($fresh->original_path)->toEndWith('_master.webp')->not->toContain('11111111')
        ->and($master)->not->toContain('Exif')->not->toContain('<script>')
        ->and($fresh->updated_at->getTimestamp())->toBe($version)
        ->and($disk->get($fresh->display_path))->toBe('display');
    $disk->assertMissing($legacy);

    // a second run finds nothing left to do
    $this->artisan('places:sanitize-originals')->assertSuccessful();
    expect($photo->fresh()->original_path)->toBe($fresh->original_path);

    // the re-derive flow reads the new master
    app(PlaceImageService::class)->reprocess($photo->fresh());
    expect(getimagesizefromstring($disk->get($fresh->display_path))[2])->toBe(IMAGETYPE_WEBP);
});

test('a photo stored under the old naming can still be re-derived and deleted', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    $disk = Storage::disk('public');
    $disk->put("places/{$place->id}/old.jpeg", jpegWithExifAndScript());
    $photo = PlacePhoto::factory()->create([
        'place_id' => $place->id,
        'original_path' => "places/{$place->id}/old.jpeg",
        'display_path' => "places/{$place->id}/old_display.webp",
        'thumb_path' => "places/{$place->id}/old_thumb.webp",
    ]);
    $images = app(PlaceImageService::class);

    $images->reprocess($photo);
    $disk->assertExists([$photo->display_path, $photo->thumb_path]);

    $images->deleteFiles($photo);
    expect($disk->allFiles())->toBe([]);
});

// ── Merged places ────────────────────────────────────────────────────────

test('the owner cannot reopen a place that was merged into another', function () {
    Storage::fake('public');
    $user = User::factory()->create();
    $place = mergedPlaceOf($user);
    $photos = [placePhoto($place->id), placePhoto($place->id, 1)];
    $refusal = 'تم دمج هذا المكان مع مكان آخر ولا يمكن تعديله';

    $this->actingAs($user)
        ->patchJson("/api/v1/my/places/{$place->id}/location", ['lat' => 33.5, 'lng' => 36.3])
        ->assertStatus(409)->assertJsonPath('message', $refusal);
    $this->actingAs($user)
        ->patchJson("/api/v1/my/places/{$place->id}", ['name' => 'اسم جديد'])
        ->assertStatus(409);
    $this->actingAs($user)
        ->postJson("/api/v1/my/places/{$place->id}/photos", ['photo' => UploadedFile::fake()->image('b.jpg', 800, 600)])
        ->assertStatus(409);
    $this->actingAs($user)
        ->deleteJson("/api/v1/my/place-photos/{$photos[1]->id}")
        ->assertStatus(409);

    $fresh = $place->fresh();
    expect($fresh->status)->toBe('rejected')
        ->and($fresh->name)->toBe($place->name)
        ->and($fresh->photos()->count())->toBe(2);

    $this->actingAs($user)->deleteJson("/api/v1/my/places/{$place->id}")->assertNoContent();
});

test('a merged place cannot be approved', function () {
    $place = mergedPlaceOf(User::factory()->create());
    $place->update(['status' => 'pending']);

    $this->actingAs(capabilityUser('places.approve'))
        ->postJson("/api/v1/admin/places/{$place->id}/approve")
        ->assertStatus(409);

    expect($place->fresh()->status)->toBe('pending');
});

// ── Submission flood limit ───────────────────────────────────────────────

test('submitting places is bounded per minute, well above a contributor adding several in a row', function () {
    $user = User::factory()->create();

    for ($i = 0; $i < 10; $i++) {
        $this->actingAs($user)->postJson('/api/v1/places', [])->assertStatus(422);
    }
    $this->actingAs($user)->postJson('/api/v1/places', [])->assertStatus(429);

    // another account is not affected
    $this->actingAs(User::factory()->create())->postJson('/api/v1/places', [])->assertStatus(422);
});

// ── Geocoder ─────────────────────────────────────────────────────────────

test('geocode asks google once for the same query in another case or spacing', function () {
    config(['services.google_places.key' => 'test-key']);
    Http::fake(['places.googleapis.com/*' => Http::response(['places' => []])]);

    $this->getJson('/api/v1/places/geocode?q='.urlencode('Damascus  Souq'))->assertOk();
    $this->getJson('/api/v1/places/geocode?q='.urlencode(' damascus souq '))->assertOk();

    Http::assertSentCount(1);
});

test('geocode answers empty and calls nothing once the google budget is spent', function () {
    config(['services.google_places.key' => 'test-key', 'services.google_places.budget_per_minute' => 1]);
    Http::fake(['places.googleapis.com/*' => Http::response(['places' => [[
        'displayName' => ['text' => 'سوق'],
        'location' => ['latitude' => 33.5, 'longitude' => 36.3],
    ]]])]);

    $this->getJson('/api/v1/places/geocode?q=first')->assertOk()->assertJsonCount(1, 'data');
    $this->getJson('/api/v1/places/geocode?q=second')->assertOk()->assertJsonCount(0, 'data');

    Http::assertSentCount(1);
});

test('geocode has its own tight limit for guests and a higher one for signed-in users', function () {
    config(['services.google_places.key' => null]);

    for ($i = 0; $i < 12; $i++) {
        $this->getJson('/api/v1/places/geocode?q=query'.$i)->assertOk();
    }
    $this->getJson('/api/v1/places/geocode?q=again')->assertStatus(429);

    $this->actingAs(User::factory()->create())->getJson('/api/v1/places/geocode?q=again')->assertOk();
});

// ── Reads ────────────────────────────────────────────────────────────────

test('the places map answers a revalidation with 304 and the same cache policy', function () {
    Place::factory()->approved()->create();

    $first = $this->getJson('/api/v1/places/map')->assertOk();
    $etag = $first->headers->get('ETag');
    expect($etag)->not->toBeNull()
        ->and($first->headers->get('Cache-Control'))->toContain('public')->toContain('max-age=60');

    $this->getJson('/api/v1/places/map', ['If-None-Match' => $etag])->assertStatus(304);
    $this->getJson('/api/v1/places/map', ['If-None-Match' => '"stale"'])->assertOk()->assertJsonCount(1, 'features');
});

test('the hotels map answers a revalidation with 304', function () {
    Hotel::create([
        'hala_syria_id' => 'h-1', 'name' => 'Sham Palace', 'slug' => 'sham-palace', 'city' => 'Damascus',
        'city_slug' => 'damascus', 'lat' => 33.51, 'lng' => 36.29, 'source_url' => 'https://halasyria.example/hotel',
    ]);

    $first = $this->getJson('/api/v1/hotels/map')->assertOk()->assertJsonCount(1, 'features');
    $etag = $first->headers->get('ETag');
    expect($etag)->not->toBeNull();

    $this->getJson('/api/v1/hotels/map', ['If-None-Match' => $etag])->assertStatus(304);
});

test('list search treats percent and underscore as literal characters', function () {
    Place::factory()->approved()->create(['name' => 'مقهى النوفرة', 'description' => 'وصف عادي بلا رموز خاصة فيه']);
    $literal = Place::factory()->approved()->create(['name' => 'خصم 50% اليوم', 'description' => 'وصف عادي بلا رموز خاصة فيه']);

    $this->getJson('/api/v1/places?q='.urlencode('%'))
        ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $literal->id);
    $this->getJson('/api/v1/places?q='.urlencode('_'))->assertOk()->assertJsonCount(0, 'data');
});

test('nearby asks the database for a bounded set and still returns the nearest first', function () {
    // 60 places stepping away to the north, 11 m apart
    $ids = [];
    for ($i = 1; $i <= 60; $i++) {
        $ids[] = Place::factory()->approved()->create(['lat' => 33.5 + $i * 0.0001, 'lng' => 36.3])->id;
    }
    shuffle($ids);

    $loaded = null;
    DB::listen(function ($query) use (&$loaded) {
        if (str_starts_with($query->sql, 'select * from "places"')) {
            $loaded = $query->sql;
        }
    });

    $response = $this->getJson('/api/v1/places/nearby?lat=33.5&lng=36.3')->assertOk()->assertJsonCount(20, 'data');

    $distances = array_column($response->json('data'), 'distance_m');
    $sorted = $distances;
    sort($sorted);
    expect($loaded)->toContain('limit 40')
        ->and($distances)->toBe($sorted)
        ->and($distances[0])->toBeLessThan(15)
        ->and($distances[19])->toBeLessThan(230);
});
