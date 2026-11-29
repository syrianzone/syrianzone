<?php

use App\Models\GuessWhoCategory;
use App\Models\GuessWhoCharacter;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| Guess Who admin writes answer the JSON client in the envelope
|--------------------------------------------------------------------------
|
| Same contract as the other admin areas (AnswersAdminWrites): what was
| written as `data`, the confirmation as `meta.message`, and a 422 with field
| errors on bad input. A form post (no JSON Accept header) gets the same JSON.
|
*/

beforeEach(function () {
    Storage::fake('public');
    $this->admin = capabilityUser('guesswho.manage');
});

it('returns created and updated categories as data, and null for a delete', function () {
    $created = $this->actingAs($this->admin)->postJson('/api/v1/admin/guesswho/categories', [
        'name_ar' => 'رياضيون', 'name_en' => 'Athletes', 'slug' => 'athletes',
    ])->assertCreated();

    $id = $created->json('data.id');
    expect($created->json('meta.message'))->toBe('تم إضافة الفئة بنجاح');
    assertMatchesContract($created, 'POST', '/v1/admin/guesswho/categories');

    $updated = $this->actingAs($this->admin)->putJson("/api/v1/admin/guesswho/categories/{$id}", [
        'name_ar' => 'رياضيون سوريون', 'name_en' => 'Athletes', 'slug' => 'athletes',
    ])->assertOk()->assertJsonPath('data.name_ar', 'رياضيون سوريون');
    assertMatchesContract($updated, 'PUT', '/v1/admin/guesswho/categories/{id}');

    $deleted = $this->actingAs($this->admin)->deleteJson("/api/v1/admin/guesswho/categories/{$id}")
        ->assertOk()->assertJsonPath('data', null);
    assertMatchesContract($deleted, 'DELETE', '/v1/admin/guesswho/categories/{id}');
});

it('returns a created character as data, multipart with its image', function () {
    $category = GuessWhoCategory::create(['name_ar' => 'فنانون', 'name_en' => 'Artists', 'slug' => 'artists', 'is_active' => true]);

    $res = $this->actingAs($this->admin)
        ->withHeaders(['Accept' => 'application/json'])
        ->post('/api/v1/admin/guesswho/characters', [
            'category_id' => $category->id, 'name_ar' => 'شخصية', 'name_en' => 'Someone', 'is_active' => '1',
            'image_file' => UploadedFile::fake()->image('face.png', 300, 300),
        ])
        ->assertCreated();

    expect($res->json('data.name_ar'))->toBe('شخصية')
        ->and($res->json('meta.message'))->toBe('تم إضافة الشخصية بنجاح');
    assertMatchesContract($res, 'POST', '/v1/admin/guesswho/characters');

    $updated = $this->actingAs($this->admin)
        ->withHeaders(['Accept' => 'application/json'])
        ->post("/api/v1/admin/guesswho/characters/{$res->json('data.id')}", [
            '_method' => 'PUT', 'category_id' => $category->id, 'name_ar' => 'شخصية معدلة', 'name_en' => 'Someone',
            'attributes' => ['نظارة' => 'نعم'],
        ])
        ->assertOk();

    expect($updated->json('data.attributes'))->toBe(['نظارة' => 'نعم']);
    assertMatchesContract($updated, 'PUT', '/v1/admin/guesswho/characters/{id}');

    $deleted = $this->actingAs($this->admin)->deleteJson("/api/v1/admin/guesswho/characters/{$res->json('data.id')}")
        ->assertOk()->assertJsonPath('data', null);
    assertMatchesContract($deleted, 'DELETE', '/v1/admin/guesswho/characters/{id}');
});

it('answers a character with every attribute cleared as an empty object, not a list', function () {
    $category = GuessWhoCategory::create(['name_ar' => 'كتّاب', 'name_en' => 'Writers', 'slug' => 'writers', 'is_active' => true]);
    $character = GuessWhoCharacter::create([
        'category_id' => $category->id, 'name_ar' => 'كاتب', 'name_en' => 'Writer',
        'image_path' => 'guesswho/writer.png', 'attributes' => [], 'is_active' => true,
    ]);

    $res = $this->actingAs($this->admin)->putJson("/api/v1/admin/guesswho/characters/{$character->id}", [
        'category_id' => $category->id, 'name_ar' => 'كاتب', 'name_en' => 'Writer', 'attributes' => [],
    ])->assertOk();

    // The raw body, since a decoded PHP array cannot tell {} from [].
    expect($res->getContent())->toContain('"attributes":{}');
    assertMatchesContract($res, 'PUT', '/v1/admin/guesswho/characters/{id}');
});

it('answers bad input with field errors, and a form post with the envelope too', function () {
    $this->actingAs($this->admin)->postJson('/api/v1/admin/guesswho/categories', ['name_ar' => 'بلا رابط'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['name_en', 'slug']);

    $this->actingAs($this->admin)->withHeaders(['X-Inertia' => 'true'])
        ->post('/api/v1/admin/guesswho/categories', ['name_ar' => 'علماء', 'name_en' => 'Scientists', 'slug' => 'scientists'])
        ->assertSuccessful()->assertJsonStructure(['data', 'meta' => ['message']]);
});

it('accepts traits only as a keyed map of strings', function () {
    $category = GuessWhoCategory::create(['name_ar' => 'رسامون', 'name_en' => 'Painters', 'slug' => 'painters', 'is_active' => true]);
    $character = GuessWhoCharacter::create([
        'category_id' => $category->id, 'name_ar' => 'رسام', 'name_en' => 'Painter',
        'image_path' => 'guesswho/painter.png', 'attributes' => ['نظارة' => 'نعم'], 'is_active' => true,
    ]);
    $put = fn (mixed $attributes) => $this->actingAs($this->admin)->putJson("/api/v1/admin/guesswho/characters/{$character->id}", [
        'category_id' => $category->id, 'name_ar' => 'رسام', 'name_en' => 'Painter', 'attributes' => $attributes,
    ]);

    $put(['glasses' => true])->assertUnprocessable()->assertJsonValidationErrors(['attributes.glasses']);
    $put(['yes', 'no'])->assertUnprocessable()->assertJsonValidationErrors(['attributes']);
    expect($character->fresh()->getAttribute('attributes'))->toBe(['نظارة' => 'نعم']);

    // A trait with no value is kept, as the seeded characters have.
    $res = $put(['title' => null, 'نظارة' => 'لا'])->assertOk();
    expect($res->json('data.attributes'))->toBe(['title' => null, 'نظارة' => 'لا']);
    assertMatchesContract($res, 'PUT', '/v1/admin/guesswho/characters/{id}');
});
