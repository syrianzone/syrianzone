<?php

use App\Models\GovApp;
use App\Models\GovtEvidenceLink;
use App\Models\GovtOfficial;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\PhonebookCategory;
use App\Models\Place;
use App\Models\User;
use Inertia\Testing\AssertableInertia;

it('allows places.edit-only users to list admin places and gates audit & merge endpoints', function () {
    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['places.edit']]);
    $reviewer = User::factory()->create(['role' => 'user', 'permissions' => ['places.review']]);
    $merger = User::factory()->create(['role' => 'user', 'permissions' => ['places.edit', 'places.delete']]);

    $this->actingAs($editor)->getJson('/api/v1/admin/places')->assertOk();
    $this->actingAs($editor)->getJson('/api/v1/admin/places/audit')->assertForbidden();
    $this->actingAs($reviewer)->getJson('/api/v1/admin/places/audit')->assertOk();

    $author = User::factory()->create();
    $source = Place::create([
        'user_id' => $author->id,
        'name' => 'مقهى مكرر',
        'category' => 'cafe',
        'description' => 'وصف أول',
        'lat' => 33.5138,
        'lng' => 36.2765,
        'status' => 'approved',
    ]);
    $target = Place::create([
        'user_id' => $author->id,
        'name' => 'مقهى مكرر',
        'category' => 'cafe',
        'description' => 'وصف ثانٍ أطول بكثير للتأكيد',
        'lat' => 33.5139,
        'lng' => 36.2766,
        'status' => 'approved',
    ]);

    $this->actingAs($reviewer)->postJson('/api/v1/admin/places/merge', [
        'source_id' => $source->id,
        'target_id' => $target->id,
        'dry_run' => true,
    ])->assertForbidden();

    $this->actingAs($merger)->postJson('/api/v1/admin/places/merge', [
        'source_id' => $source->id,
        'target_id' => $target->id,
        'dry_run' => true,
    ])->assertOk()
        ->assertJsonPath('data.dry_run', true)
        ->assertJsonPath('data.source.id', $source->id)
        ->assertJsonPath('data.target.id', $target->id);
});

it('shares adminPendingCounts on /admin/* routes', function () {
    $superadmin = User::factory()->create(['role' => 'superadmin']);

    $this->actingAs($superadmin)
        ->get('/admin/places')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page->has('adminPendingCounts'));
});

it('omits adminPendingCounts on public routes', function () {
    $superadmin = User::factory()->create(['role' => 'superadmin']);

    $this->actingAs($superadmin)
        ->get('/')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page->missing('adminPendingCounts'));
});

it('allows recipes.approve/delete users to view recipes list and recipes.edit users to read taxonomy/settings', function () {
    $approver = User::factory()->create(['role' => 'user', 'permissions' => ['recipes.approve']]);
    $deleter = User::factory()->create(['role' => 'user', 'permissions' => ['recipes.delete']]);
    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['recipes.edit']]);

    $this->actingAs($approver)->getJson('/api/v1/admin/recipes')->assertOk();
    $this->actingAs($deleter)->getJson('/api/v1/admin/recipes')->assertOk();
    $this->actingAs($editor)->getJson('/api/v1/admin/recipes/cities')->assertOk();
    $this->actingAs($editor)->getJson('/api/v1/admin/recipes/tags')->assertOk();
    $this->actingAs($editor)->getJson('/api/v1/admin/recipes/settings')->assertOk();
});

it('toggles syofficial categories & entities, govapps toggle & restore, phonebook categories, and updates govtcvs evidence', function () {
    $syToggle = User::factory()->create(['role' => 'user', 'permissions' => ['syofficial.toggle']]);
    $cat = OfficialCategory::create([
        'id' => 'test-cat-toggle',
        'label_ar' => 'فئة اختبار',
        'label_en' => 'Test Cat',
        'is_active' => true,
    ]);
    $ent = OfficialEntity::create([
        'id' => 'test-ent-toggle',
        'category_id' => $cat->id,
        'name_ar' => 'جهة اختبار',
        'name' => 'Test Entity',
        'is_active' => true,
    ]);

    $this->actingAs($syToggle)
        ->patchJson("/api/v1/admin/syofficial/categories/{$cat->id}/toggle")
        ->assertOk()
        ->assertJsonPath('data.is_active', false);

    $this->actingAs($syToggle)
        ->patchJson("/api/v1/admin/syofficial/entities/{$ent->id}/toggle")
        ->assertOk()
        ->assertJsonPath('data.is_active', false);

    $govToggle = User::factory()->create(['role' => 'user', 'permissions' => ['govapps.toggle']]);
    $govRestore = User::factory()->create(['role' => 'user', 'permissions' => ['govapps.delete', 'govapps.edit']]);
    $app = GovApp::create([
        'id' => 'test-app-parity',
        'name' => 'Test App',
        'name_ar' => 'تطبيق اختبار',
        'description' => 'Test',
        'description_ar' => 'وصف',
        'is_active' => true,
    ]);

    $this->actingAs($govToggle)
        ->patchJson("/api/v1/admin/govapps/{$app->id}/toggle")
        ->assertOk()
        ->assertJsonPath('data.is_active', false);

    $app->delete();
    $this->actingAs($govToggle)
        ->postJson("/api/v1/admin/govapps/{$app->id}/restore")
        ->assertForbidden();
    $this->actingAs($govRestore)
        ->postJson("/api/v1/admin/govapps/{$app->id}/restore")
        ->assertOk()
        ->assertJsonPath('data.id', $app->id);

    $pbToggle = User::factory()->create(['role' => 'user', 'permissions' => ['phonebook.toggle']]);
    $pbCat = PhonebookCategory::create([
        'id' => 'test-pb-cat',
        'label_ar' => 'فئة هاتف',
        'label_en' => 'Phone Cat',
        'is_active' => true,
    ]);

    $this->actingAs($pbToggle)
        ->patchJson("/api/v1/admin/phonebook/categories/{$pbCat->id}/toggle")
        ->assertOk()
        ->assertJsonPath('data.is_active', false);

    $cvEditor = User::factory()->create(['role' => 'user', 'permissions' => ['govtcvs.edit']]);
    $official = GovtOfficial::create([
        'slug' => 'test-official-evidence',
        'full_name_ar' => 'مسؤول اختبار',
        'display_name_ar' => 'مسؤول اختبار',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'cv_completeness' => 'positions_only',
        'publish_status' => 'draft',
    ]);
    $evidence = GovtEvidenceLink::create([
        'official_id' => $official->id,
        'evidence_type' => 'appointment_decree',
        'source_title_ar' => 'عنوان قديم',
    ]);

    $this->actingAs($cvEditor)
        ->putJson("/api/v1/admin/govtcvs/evidence/{$evidence->id}", [
            'source_title_ar' => 'عنوان محدّث',
        ])
        ->assertOk()
        ->assertJsonPath('data.source_title_ar', 'عنوان محدّث');
});
