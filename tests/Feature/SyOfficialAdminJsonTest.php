<?php

use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\User;
use App\Support\Permissions\PermissionCatalogue;

/*
|--------------------------------------------------------------------------
| SyOfficial admin writes answer the JSON client in the envelope
|--------------------------------------------------------------------------
|
| The dashboard writes through the JSON client: each write returns what it
| wrote as `data` and its confirmation as `meta.message`, and a validation
| failure is a 422 with field errors. An Inertia form post still gets the
| redirect (SyOfficialAdminTest), for a page running the previous release.
|
*/

beforeEach(function () {
    $this->admin = User::factory()->create(['permissions' => PermissionCatalogue::forModule('syofficial')]);
    $this->base = '/api/v1/admin/syofficial';
});

it('returns a created and an updated category as data', function () {
    $created = $this->actingAs($this->admin)
        ->postJson("{$this->base}/categories", ['id' => 'governorates', 'label_ar' => 'المحافظات', 'label_en' => 'Governorates'])
        ->assertCreated();

    expect($created->json('data.id'))->toBe('governorates')
        ->and($created->json('meta.message'))->toBe('تم إضافة الفئة بنجاح');

    // Created without an icon: the response is the stored row, defaults included.
    assertMatchesContract($created, 'POST', '/v1/admin/syofficial/categories');

    $updated = $this->actingAs($this->admin)
        ->putJson("{$this->base}/categories/governorates", ['label_ar' => 'المحافظات السورية', 'label_en' => 'Governorates'])
        ->assertOk();

    expect($updated->json('data.label_ar'))->toBe('المحافظات السورية');
});

it('returns a created entity as data, and null data for deletes', function () {
    $category = OfficialCategory::factory()->create();

    $created = $this->actingAs($this->admin)->postJson("{$this->base}/entities", [
        'id' => 'gov-damascus', 'category_id' => $category->id, 'name' => 'Damascus', 'name_ar' => 'دمشق',
        'socials' => ['facebook' => 'https://facebook.com/damascus'],
    ])->assertCreated();

    expect($created->json('data.id'))->toBe('gov-damascus')
        ->and($created->json('data.socials'))->toBe(['facebook' => 'https://facebook.com/damascus']);
    assertMatchesContract($created, 'POST', '/v1/admin/syofficial/entities');

    $deleted = $this->actingAs($this->admin)->deleteJson("{$this->base}/entities/gov-damascus")->assertOk();

    expect($deleted->json())->toHaveKey('data')
        ->and($deleted->json('data'))->toBeNull()
        ->and($deleted->json('meta.message'))->toBe('تم حذف الجهة الرسمية بنجاح')
        ->and(OfficialEntity::find('gov-damascus'))->toBeNull();
});

it('answers the reorder with its confirmation', function () {
    $category = OfficialCategory::factory()->create();

    $this->actingAs($this->admin)
        ->postJson("{$this->base}/categories/reorder", ['orders' => [['id' => $category->id, 'order_column' => 3]]])
        ->assertOk()
        ->assertJsonPath('meta.message', 'تم إعادة الترتيب بنجاح');
});

it('answers a validation failure as a 422 with field errors', function () {
    $this->actingAs($this->admin)
        ->postJson("{$this->base}/categories", ['label_ar' => 'بلا معرّف'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['id', 'label_en']);
});

it('answers a form post with the envelope too', function () {
    $this->actingAs($this->admin)
        ->withHeaders(['X-Inertia' => 'true'])
        ->post("{$this->base}/categories", ['id' => 'consulates', 'label_ar' => 'القنصليات', 'label_en' => 'Consulates'])
        ->assertSuccessful()
        ->assertJsonPath('data.id', 'consulates')
        ->assertJsonPath('meta.message', 'تم إضافة الفئة بنجاح');
});

it('returns a Phonebook category as data too, since the shared category dialog writes both', function () {
    $phonebook = User::factory()->create(['permissions' => PermissionCatalogue::forModule('phonebook')]);

    $res = $this->actingAs($phonebook)
        ->postJson('/api/v1/admin/phonebook/categories', ['id' => 'hospitals', 'label_ar' => 'المشافي', 'label_en' => 'Hospitals'])
        ->assertCreated()
        ->assertJsonPath('data.id', 'hospitals')
        ->assertJsonPath('meta.message', 'تم إضافة الفئة بنجاح');

    assertMatchesContract($res, 'POST', '/v1/admin/phonebook/categories');
});

it('sends an entity with no social links as an empty object, never an empty list', function () {
    $category = OfficialCategory::factory()->create();

    $res = $this->actingAs($this->admin)->postJson("{$this->base}/entities", [
        'id' => 'gov-empty', 'category_id' => $category->id, 'name' => 'Empty', 'name_ar' => 'فارغة',
    ])->assertCreated();

    expect($res->getContent())->toContain('"socials":{}');
    assertMatchesContract($res, 'POST', '/v1/admin/syofficial/entities');
});
