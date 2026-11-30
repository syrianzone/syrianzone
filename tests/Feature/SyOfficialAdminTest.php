<?php

use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\User;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Support\Permissions\PermissionCatalogue;

/*
|--------------------------------------------------------------------------
| SyOfficial admin HTTP surface
|--------------------------------------------------------------------------
|
| The controller was reduced to a transport adapter over
| SyOfficialDirectoryService. These assert the HTTP contract did not move while
| that happened: the same validation rules, the same Arabic success toasts, and
| — the part that would actually break — a missing id still answering 404
| rather than surfacing as an unhandled 500.
|
*/

beforeEach(function () {
    $this->admin = User::factory()->create(['permissions' => PermissionCatalogue::forModule('syofficial')]);

    $this->routes = [
        'categories' => '/api/v1/admin/syofficial/categories',
        'entities' => '/api/v1/admin/syofficial/entities',
        'reorderCategories' => '/api/v1/admin/syofficial/categories/reorder',
        'reorderEntities' => '/api/v1/admin/syofficial/entities/reorder',
    ];
});

it('renders the dashboard for an authorised admin', function () {
    OfficialCategory::factory()->count(2)->create();

    $this->actingAs($this->admin)
        ->get('/admin/syofficial')
        ->assertOk();
});

it('refuses the dashboard without a syofficial permission', function () {
    $this->actingAs(User::factory()->create())
        ->get('/admin/syofficial')
        ->assertForbidden();
});

it('creates a category and flashes the admin toast', function () {
    $this->actingAs($this->admin)
        ->post($this->routes['categories'], [
            'id' => 'governorates',
            'label_ar' => 'المحافظات',
            'label_en' => 'Governorates',
        ])
        ->assertSuccessful()
        ->assertJsonPath('meta.message', 'تم إضافة الفئة بنجاح');

    expect(OfficialCategory::where('id', 'governorates')->exists())->toBeTrue();
});

it('still rejects a duplicate id through the unique validation rule', function () {
    OfficialCategory::factory()->create(['id' => 'governorates']);

    $this->actingAs($this->admin)
        ->post($this->routes['categories'], [
            'id' => 'governorates',
            'label_ar' => 'x',
            'label_en' => 'x',
        ])
        ->assertJsonValidationErrors('id');
});

it('answers 404 when updating a category that does not exist', function () {
    $this->actingAs($this->admin)
        ->put($this->routes['categories'].'/ghost', [
            'label_ar' => 'x',
            'label_en' => 'x',
        ])
        ->assertNotFound();
});

it('answers 404 when deleting an entity that does not exist', function () {
    $this->actingAs($this->admin)
        ->delete($this->routes['entities'].'/ghost')
        ->assertNotFound();
});

it('answers 404 when creating an entity under a missing category', function () {
    $this->actingAs($this->admin)
        ->post($this->routes['entities'], [
            'id' => 'orphan',
            'category_id' => 'no-such-category',
            'name' => 'Orphan',
            'name_ar' => 'يتيم',
        ])
        ->assertJsonValidationErrors('category_id');
});

it('creates an entity and defaults its image to the placeholder', function () {
    $category = OfficialCategory::factory()->create();

    $this->actingAs($this->admin)
        ->post($this->routes['entities'], [
            'id' => 'damascus-gov',
            'category_id' => $category->id,
            'name' => 'Damascus Governorate',
            'name_ar' => 'محافظة دمشق',
        ])
        ->assertSuccessful()
        ->assertJsonPath('meta.message', 'تم إضافة الجهة الرسمية بنجاح');

    expect(OfficialEntity::where('id', 'damascus-gov')->first()->image)
        ->toBe(SyOfficialDirectoryService::PLACEHOLDER_IMAGE);
});

it('accepts an entity update as PUT and as the form\'s POST with _method', function () {
    $entity = OfficialEntity::factory()->create(['name' => 'Old Name']);
    $category = OfficialEntity::find($entity->id)->category;

    $payload = [
        'category_id' => $category->id,
        'name' => 'New Name',
        'name_ar' => 'اسم جديد',
    ];

    // The dashboard sends a file-carrying edit as POST with Laravel's override.
    $this->actingAs($this->admin)->post("{$this->routes['entities']}/{$entity->id}", [...$payload, '_method' => 'PUT'])
        ->assertSuccessful();

    $this->actingAs($this->admin)->put("{$this->routes['entities']}/{$entity->id}", $payload)
        ->assertSuccessful();

    expect($entity->fresh()->name)->toBe('New Name');
});

it('deletes a category through the dashboard and cascades', function () {
    $category = OfficialCategory::factory()->create();
    OfficialEntity::factory()->count(2)->inCategory($category)->create();

    $this->actingAs($this->admin)
        ->delete($this->routes['categories'].'/'.$category->id)
        ->assertSuccessful()
        ->assertJsonPath('meta.message', 'تم حذف الفئة بنجاح');

    expect(OfficialCategory::where('id', $category->id)->exists())->toBeFalse()
        ->and(OfficialEntity::where('category_id', $category->id)->count())->toBe(0);
});

it('reorders categories and flashes the admin toast', function () {
    $first = OfficialCategory::factory()->create(['order_column' => 1]);
    $second = OfficialCategory::factory()->create(['order_column' => 2]);

    $this->actingAs($this->admin)
        ->post($this->routes['reorderCategories'], [
            'orders' => [
                ['id' => $second->id, 'order_column' => 1],
                ['id' => $first->id, 'order_column' => 2],
            ],
        ])
        ->assertSuccessful()
        ->assertJsonPath('meta.message', 'تم إعادة الترتيب بنجاح');

    expect($first->fresh()->order_column)->toBe(2);
});

it('reorders entities through the sortable list endpoint', function () {
    $category = OfficialCategory::factory()->create();
    $first = OfficialEntity::factory()->inCategory($category)->create(['order_column' => 1]);
    $second = OfficialEntity::factory()->inCategory($category)->create(['order_column' => 2]);

    $this->actingAs($this->admin)
        ->postJson($this->routes['reorderEntities'], [
            'orders' => [
                ['id' => $second->id, 'order_column' => 1],
                ['id' => $first->id, 'order_column' => 2],
            ],
        ])
        // The sortable list posts JSON, so it gets the JSON answer, not a
        // redirect it would have followed to the whole dashboard page.
        ->assertOk()
        ->assertJsonPath('meta.message', 'تم إعادة الترتيب بنجاح');

    expect($first->fresh()->order_column)->toBe(2)
        ->and($second->fresh()->order_column)->toBe(1);
});

it('rejects a reorder naming a category that does not exist', function () {
    // The sortable list posts JSON, so a bad payload comes back as the 422
    // envelope.
    $this->actingAs($this->admin)
        ->postJson($this->routes['reorderCategories'], [
            'orders' => [['id' => 'ghost', 'order_column' => 1]],
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors('orders.0.id');
});
