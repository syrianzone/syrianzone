<?php

use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Models\User;
use App\Support\Permissions\PermissionCatalogue;

/*
|--------------------------------------------------------------------------
| Phonebook admin writes answer the JSON client in the envelope
|--------------------------------------------------------------------------
|
| Same contract as SyOfficial and GovApps (AnswersAdminWrites): what was
| written as `data`, the confirmation as `meta.message`, and a 422 with field
| errors on bad input. A form post (no JSON Accept header) gets the same JSON.
|
*/

beforeEach(function () {
    $this->admin = User::factory()->create(['permissions' => PermissionCatalogue::forModule('phonebook')]);
    $this->category = PhonebookCategory::create(['id' => 'emergency', 'label_ar' => 'طوارئ', 'label_en' => 'Emergency', 'order_column' => 1, 'is_active' => true]);
});

it('returns a created and an updated entry as data', function () {
    $created = $this->actingAs($this->admin)->postJson('/api/v1/admin/phonebook/entries', [
        'category_id' => 'emergency', 'name_ar' => 'الإسعاف', 'number' => '110', 'is_whatsapp' => false, 'is_active' => true,
    ])->assertCreated();

    $id = $created->json('data.id');
    expect($id)->not->toBeNull()->and($created->json('meta.message'))->toBe('تم إضافة الرقم بنجاح');
    assertMatchesContract($created, 'POST', '/v1/admin/phonebook/entries');

    $this->actingAs($this->admin)->postJson("/api/v1/admin/phonebook/entries/{$id}", [
        'category_id' => 'emergency', 'name_ar' => 'الإسعاف السريع', 'number' => '110',
    ])->assertOk()->assertJsonPath('data.name_ar', 'الإسعاف السريع');

    $toggled = $this->actingAs($this->admin)->postJson("/api/v1/admin/phonebook/entries/{$id}/toggle")->assertOk();
    // The POST the page sends is the twin of the documented PATCH.
    assertMatchesContract($toggled, 'PATCH', '/v1/admin/phonebook/entries/{id}/toggle');
});

it('returns a toggled entry with its new visibility, and null data for deletes', function () {
    $entry = PhonebookEntry::create(['id' => 'police', 'category_id' => 'emergency', 'name_ar' => 'الشرطة', 'number' => '112', 'is_active' => true, 'order_column' => 1]);

    $this->actingAs($this->admin)->postJson('/api/v1/admin/phonebook/entries/police/toggle')
        ->assertOk()
        ->assertJsonPath('data.is_active', false)
        ->assertJsonPath('meta.message', 'تم إخفاء الرقم بنجاح');

    $this->actingAs($this->admin)->deleteJson('/api/v1/admin/phonebook/entries/police')
        ->assertOk()->assertJsonPath('data', null);
    $this->actingAs($this->admin)->deleteJson('/api/v1/admin/phonebook/categories/emergency')
        ->assertOk()->assertJsonPath('meta.message', 'تم حذف الفئة بنجاح');

    expect(PhonebookEntry::find($entry->id))->toBeNull();
});

it('answers bad input with field errors, and a form post with the envelope too', function () {
    $this->actingAs($this->admin)->postJson('/api/v1/admin/phonebook/entries', ['category_id' => 'emergency'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['name_ar', 'number']);

    $this->actingAs($this->admin)->withHeaders(['X-Inertia' => 'true'])
        ->post('/api/v1/admin/phonebook/entries', ['category_id' => 'emergency', 'name_ar' => 'الإطفاء', 'number' => '113'])
        ->assertSuccessful()->assertJsonStructure(['data', 'meta' => ['message']]);
});

it('lets an editor save the form unchanged in visibility, but not show or hide through it', function () {
    // PhonebookPolicy: editing needs phonebook.edit, changing visibility
    // needs phonebook.toggle, whichever surface the write comes from.
    $editor = User::factory()->create(['permissions' => [PermissionCatalogue::PHONEBOOK_EDIT]]);
    PhonebookEntry::create(['id' => 'police', 'category_id' => 'emergency', 'name_ar' => 'الشرطة', 'number' => '112', 'is_active' => true, 'order_column' => 1]);
    $form = ['category_id' => 'emergency', 'name_ar' => 'الشرطة', 'number' => '113'];

    $this->actingAs($editor)->postJson('/api/v1/admin/phonebook/entries/police', [...$form, 'is_active' => true])
        ->assertOk()->assertJsonPath('data.number', '113');

    $this->actingAs($editor)->postJson('/api/v1/admin/phonebook/entries/police', [...$form, 'is_active' => false])
        ->assertForbidden();

    expect(PhonebookEntry::find('police')->is_active)->toBeTrue();
});
