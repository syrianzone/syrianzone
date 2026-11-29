<?php

use App\Models\Place;
use App\Models\PlacePhoto;
use App\Models\User;
use App\Support\RejectionReason;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

test('admin endpoints reject guests and non-admins', function () {
    $place = Place::factory()->create();
    $user = User::factory()->create();

    $this->getJson('/api/v1/admin/places')->assertUnauthorized();

    $this->actingAs($user)->getJson('/api/v1/admin/places')->assertForbidden();
    $this->actingAs($user)->postJson("/api/v1/admin/places/{$place->id}/approve")->assertForbidden();
    $this->actingAs($user)->postJson("/api/v1/admin/places/{$place->id}/reject")->assertForbidden();
    $this->actingAs($user)->deleteJson("/api/v1/admin/places/{$place->id}")->assertForbidden();
    $this->actingAs($user)->postJson('/api/v1/admin/place-photos/1/rotate')->assertForbidden();
    $this->actingAs($user)->postJson('/api/v1/admin/place-photos/1/replace')->assertForbidden();
    $this->actingAs($user)->patchJson("/api/v1/admin/places/{$place->id}")->assertForbidden();
    $this->actingAs($user)->postJson("/api/v1/admin/places/{$place->id}/photos")->assertForbidden();
    $this->actingAs($user)->deleteJson('/api/v1/admin/place-photos/1')->assertForbidden();
});

test('admin can replace a photo and the new file has fresh paths', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    $photo = placePhoto($place->id);
    $oldPaths = [$photo->original_path, $photo->display_path, $photo->thumb_path];

    $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/place-photos/{$photo->id}/replace", [
            'photo' => UploadedFile::fake()->image('b.jpg', 500, 900),
        ])
        ->assertOk()
        ->assertJsonPath('data.id', $photo->id);

    $photo->refresh();
    expect($photo->display_path)->not->toBe($oldPaths[1]);
    foreach ($oldPaths as $old) {
        Storage::disk('public')->assertMissing($old);
    }
    [$width, $height] = getimagesizefromstring(Storage::disk('public')->get($photo->display_path));
    expect($height)->toBeGreaterThan($width);
});

test('replace rejects a non-image upload', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    $photo = PlacePhoto::factory()->create(['place_id' => $place->id]);

    $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/place-photos/{$photo->id}/replace", [
            'photo' => UploadedFile::fake()->create('doc.pdf', 100, 'application/pdf'),
        ])
        ->assertStatus(422);
});

test('rotate reports a missing display file instead of a server error', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    $photo = PlacePhoto::factory()->create(['place_id' => $place->id]);

    $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/place-photos/{$photo->id}/rotate")
        ->assertStatus(422)
        ->assertJsonPath('message', 'ملف الصورة مفقود على الخادم، استخدم إعادة الرفع');
});

test('admin can rotate a photo clockwise and gets fresh versioned urls', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();

    // 400x300 landscape display; one clockwise turn must make it 300x400
    $img = imagecreatetruecolor(400, 300);
    ob_start();
    imagewebp($img);
    $displayBytes = ob_get_clean();
    $photo = PlacePhoto::factory()->create([
        'place_id' => $place->id,
        'display_path' => "places/{$place->id}/x_display.webp",
        'thumb_path' => "places/{$place->id}/x_thumb.webp",
    ]);
    Storage::disk('public')->put($photo->display_path, $displayBytes);

    $response = $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/place-photos/{$photo->id}/rotate")
        ->assertOk()
        ->assertJsonPath('data.id', $photo->id);

    [$width, $height] = getimagesizefromstring(Storage::disk('public')->get($photo->display_path));
    expect($height)->toBe(400)->and($width)->toBe(300);

    [$tw, $th] = getimagesizefromstring(Storage::disk('public')->get($photo->thumb_path));
    expect($tw)->toBe(400)->and($th)->toBe(400);

    expect($response->json('data.display_url'))->toContain('?v=');
});

test('admin list defaults to pending and filters by status', function () {
    $pending = Place::factory()->create();
    $approved = Place::factory()->approved()->create();
    Place::factory()->rejected()->create();

    $this->actingAs(moduleStaff('places'))->getJson('/api/v1/admin/places')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $pending->id)
        ->assertJsonStructure(['data' => [['id', 'name', 'status', 'rejection_reason', 'photos', 'user' => ['id', 'name', 'avatar_url']]]]);

    $this->actingAs(moduleStaff('places'))->getJson('/api/v1/admin/places?status=approved')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $approved->id);

    $this->actingAs(moduleStaff('places'))->getJson('/api/v1/admin/places?status=all')
        ->assertOk()
        ->assertJsonCount(3, 'data');

    $this->actingAs(moduleStaff('places'))->getJson('/api/v1/admin/places?status=bogus')->assertStatus(422);
});

test('admin can approve a pending place', function () {
    $place = Place::factory()->create();

    $this->actingAs(moduleStaff('places'))->postJson("/api/v1/admin/places/{$place->id}/approve")
        ->assertOk()
        ->assertJsonPath('data.status', 'approved');

    $place->refresh();
    expect($place->status)->toBe('approved');
    expect($place->approved_at)->not->toBeNull();
});

test('approve is rejected for non-pending places', function () {
    $place = Place::factory()->approved()->create();

    $this->actingAs(moduleStaff('places'))->postJson("/api/v1/admin/places/{$place->id}/approve")
        ->assertStatus(400)
        ->assertJsonPath('message', 'Place is already approved');
});

test('admin can reject a pending place with a reason', function () {
    $place = Place::factory()->create();

    $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/places/{$place->id}/reject", ['reason' => 'صور غير واضحة'])
        ->assertOk()
        ->assertJsonPath('data.status', 'rejected');

    $this->assertDatabaseHas('places', ['id' => $place->id, 'status' => 'rejected', 'rejection_reason' => 'صور غير واضحة']);
});

test('reject is rejected for non-pending places', function () {
    $place = Place::factory()->rejected()->create();

    $this->actingAs(moduleStaff('places'))->postJson("/api/v1/admin/places/{$place->id}/reject")
        ->assertStatus(400)
        ->assertJsonPath('message', 'Place is already rejected');
});

test('a rejection reason over the shared cap answers the one Arabic message', function () {
    $place = Place::factory()->create();

    // The cap and its refusal live in App\Support\RejectionReason, shared with
    // the transit and promises rejections and their agent tools.
    $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/places/{$place->id}/reject", [
            'reason' => str_repeat('ص', RejectionReason::MAX_LENGTH + 1),
        ])
        ->assertStatus(422)
        ->assertJsonPath('errors.reason.0', RejectionReason::message());
});

test('approving a place makes it appear on the cached map', function () {
    $place = Place::factory()->create();

    // Prime the cache while the place is still pending.
    $this->getJson('/api/v1/places/map')->assertOk()->assertJsonCount(0, 'features');

    $this->actingAs(moduleStaff('places'))->postJson("/api/v1/admin/places/{$place->id}/approve")->assertOk();

    $this->getJson('/api/v1/places/map')
        ->assertOk()
        ->assertJsonCount(1, 'features')
        ->assertJsonPath('features.0.properties.id', $place->id);
});

test('admin delete removes rows and photo files', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    $photo = PlacePhoto::factory()->create([
        'place_id' => $place->id,
        'original_path' => "places/{$place->id}/abc.jpg",
        'display_path' => "places/{$place->id}/abc_display.webp",
        'thumb_path' => "places/{$place->id}/abc_thumb.webp",
    ]);
    foreach ([$photo->original_path, $photo->display_path, $photo->thumb_path] as $path) {
        Storage::disk('public')->put($path, 'x');
    }

    $this->actingAs(moduleStaff('places'))->deleteJson("/api/v1/admin/places/{$place->id}")->assertNoContent();

    $this->assertDatabaseMissing('places', ['id' => $place->id]);
    $this->assertDatabaseMissing('place_photos', ['id' => $photo->id]);
    Storage::disk('public')->assertMissing([$photo->original_path, $photo->display_path, $photo->thumb_path]);
});

test('admin can update all editable fields of a place', function () {
    $place = Place::factory()->approved()->create();
    PlacePhoto::factory()->create(['place_id' => $place->id]);

    $this->actingAs(moduleStaff('places'))
        ->patchJson("/api/v1/admin/places/{$place->id}", [
            'name' => 'قلعة الحصن',
            'category' => 'historical',
            'description' => 'قلعة صليبية محفوظة بشكل ممتاز غرب حمص',
            'lat' => 34.75712,
            'lng' => 36.29454,
        ])
        ->assertOk()
        ->assertJsonPath('data.name', 'قلعة الحصن')
        ->assertJsonPath('data.category', 'historical')
        ->assertJsonStructure(['data' => ['id', 'name', 'category', 'description', 'lat', 'lng', 'status', 'saved_by_me', 'photos' => [['id', 'thumb_url', 'display_url', 'sort']], 'user' => ['id', 'name', 'avatar_url']]]);

    $this->assertDatabaseHas('places', [
        'id' => $place->id,
        'name' => 'قلعة الحصن',
        'category' => 'historical',
        'lat' => 34.75712,
        'lng' => 36.29454,
    ]);
});

test('admin update accepts a partial body and leaves other fields alone', function () {
    $place = Place::factory()->create(['name' => 'الاسم القديم']);

    $this->actingAs(moduleStaff('places'))
        ->patchJson("/api/v1/admin/places/{$place->id}", ['name' => 'الاسم الجديد'])
        ->assertOk()
        ->assertJsonPath('data.name', 'الاسم الجديد');

    $place->refresh();
    expect($place->name)->toBe('الاسم الجديد');
    expect($place->status)->toBe('pending');
});

test('admin update rejects invalid values', function () {
    $place = Place::factory()->create();
    $admin = moduleStaff('places');

    $this->actingAs($admin)
        ->patchJson("/api/v1/admin/places/{$place->id}", ['category' => 'castle'])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['category'])
        ->assertJsonPath('errors.category.0', 'التصنيف المختار غير صالح');

    $this->actingAs($admin)
        ->patchJson("/api/v1/admin/places/{$place->id}", ['lat' => 31.9])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['lat'])
        ->assertJsonPath('errors.lat.0', 'خط العرض يجب أن يكون بين 32.0 و 37.5 (داخل سوريا)');

    $this->actingAs($admin)
        ->patchJson("/api/v1/admin/places/{$place->id}", ['description' => 'قصير'])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['description'])
        ->assertJsonPath('errors.description.0', 'الوصف يجب ألا يقل عن 20 حرفاً');
});

test('admin update returns an arabic message for a blank name and a non-numeric coordinate', function () {
    $place = Place::factory()->create();

    $this->actingAs(moduleStaff('places'))
        ->patchJson("/api/v1/admin/places/{$place->id}", ['name' => '', 'lng' => 'شرق'])
        ->assertStatus(422)
        ->assertJsonPath('errors.name.0', 'أدخل اسم المكان')
        ->assertJsonPath('errors.lng.0', 'خط الطول يجب أن يكون رقماً');
});

test('admin update busts the map cache', function () {
    $place = Place::factory()->approved()->create(['name' => 'اسم قديم للخريطة']);

    // Prime the cached map, then edit through the dashboard.
    $this->getJson('/api/v1/places/map')->assertOk()->assertJsonPath('features.0.properties.name', 'اسم قديم للخريطة');

    $this->actingAs(moduleStaff('places'))
        ->patchJson("/api/v1/admin/places/{$place->id}", ['name' => 'اسم محدث للخريطة'])
        ->assertOk();

    $this->getJson('/api/v1/places/map')
        ->assertOk()
        ->assertJsonPath('features.0.properties.name', 'اسم محدث للخريطة');
});

test('admin can add a photo and it lands after the existing ones', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    placePhoto($place->id);

    $response = $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/places/{$place->id}/photos", [
            'photo' => UploadedFile::fake()->image('b.jpg', 800, 600),
        ])
        ->assertCreated()
        ->assertJsonPath('data.sort', 1)
        ->assertJsonStructure(['data' => ['id', 'thumb_url', 'display_url', 'sort']]);

    $photo = PlacePhoto::findOrFail($response->json('data.id'));
    expect($place->photos()->count())->toBe(2);
    Storage::disk('public')->assertExists([$photo->original_path, $photo->display_path, $photo->thumb_path]);
});

test('add photo is refused when the place already has ten photos', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    PlacePhoto::factory()->count(10)->sequence(fn ($seq) => ['sort' => $seq->index])->create(['place_id' => $place->id]);

    $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/places/{$place->id}/photos", [
            'photo' => UploadedFile::fake()->image('f.jpg', 800, 600),
        ])
        ->assertStatus(422)
        ->assertJsonPath('message', 'لا يمكن إضافة أكثر من 10 صور');

    expect($place->photos()->count())->toBe(10);
});

test('admin add and replace accept a 12 MB photo', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    $photo = placePhoto($place->id);

    $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/places/{$place->id}/photos", [
            'photo' => UploadedFile::fake()->image('big.jpg', 800, 600)->size(10000),
        ])
        ->assertCreated();

    $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/place-photos/{$photo->id}/replace", [
            'photo' => UploadedFile::fake()->image('big2.jpg', 800, 600)->size(12000),
        ])
        ->assertOk();
});

test('admin add and replace reject a photo over 12 MB with the arabic message', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    $photo = PlacePhoto::factory()->create(['place_id' => $place->id]);

    $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/places/{$place->id}/photos", [
            'photo' => UploadedFile::fake()->image('big.jpg', 800, 600)->size(13000),
        ])
        ->assertStatus(422)
        ->assertJsonPath('errors.photo.0', 'حجم الصورة يجب ألا يتجاوز 12 ميغابايت');

    $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/place-photos/{$photo->id}/replace", [
            'photo' => UploadedFile::fake()->image('big.jpg', 800, 600)->size(13000),
        ])
        ->assertStatus(422)
        ->assertJsonPath('errors.photo.0', 'حجم الصورة يجب ألا يتجاوز 12 ميغابايت');
});

test('add photo rejects a non-image upload', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    PlacePhoto::factory()->create(['place_id' => $place->id]);

    $this->actingAs(moduleStaff('places'))
        ->postJson("/api/v1/admin/places/{$place->id}/photos", [
            'photo' => UploadedFile::fake()->create('doc.pdf', 100, 'application/pdf'),
        ])
        ->assertStatus(422);
});

test('admin can delete a photo along with its files', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    PlacePhoto::factory()->create(['place_id' => $place->id, 'sort' => 0]);
    $victim = PlacePhoto::factory()->create([
        'place_id' => $place->id,
        'sort' => 1,
        'original_path' => "places/{$place->id}/v.jpg",
        'display_path' => "places/{$place->id}/v_display.webp",
        'thumb_path' => "places/{$place->id}/v_thumb.webp",
    ]);
    foreach ([$victim->original_path, $victim->display_path, $victim->thumb_path] as $path) {
        Storage::disk('public')->put($path, 'x');
    }

    $this->actingAs(moduleStaff('places'))
        ->deleteJson("/api/v1/admin/place-photos/{$victim->id}")
        ->assertNoContent();

    $this->assertDatabaseMissing('place_photos', ['id' => $victim->id]);
    Storage::disk('public')->assertMissing([$victim->original_path, $victim->display_path, $victim->thumb_path]);
    expect($place->photos()->count())->toBe(1);
});

test('delete photo refuses to remove the last photo', function () {
    Storage::fake('public');
    $place = Place::factory()->approved()->create();
    $photo = PlacePhoto::factory()->create([
        'place_id' => $place->id,
        'original_path' => "places/{$place->id}/only.jpg",
        'display_path' => "places/{$place->id}/only_display.webp",
        'thumb_path' => "places/{$place->id}/only_thumb.webp",
    ]);
    foreach ([$photo->original_path, $photo->display_path, $photo->thumb_path] as $path) {
        Storage::disk('public')->put($path, 'x');
    }

    $this->actingAs(moduleStaff('places'))
        ->deleteJson("/api/v1/admin/place-photos/{$photo->id}")
        ->assertStatus(422)
        ->assertJsonPath('message', 'لا يمكن حذف الصورة الأخيرة');

    $this->assertDatabaseHas('place_photos', ['id' => $photo->id]);
    Storage::disk('public')->assertExists([$photo->original_path, $photo->display_path, $photo->thumb_path]);
});

test('deleting an approved place busts the map cache', function () {
    $place = Place::factory()->approved()->create();

    $this->getJson('/api/v1/places/map')->assertOk()->assertJsonCount(1, 'features');

    $this->actingAs(moduleStaff('places'))->deleteJson("/api/v1/admin/places/{$place->id}")->assertNoContent();

    $this->getJson('/api/v1/places/map')->assertOk()->assertJsonCount(0, 'features');
});
