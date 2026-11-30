<?php

use App\Models\GovApp;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\User;
use App\Support\Permissions\PermissionCatalogue;
use Inertia\Testing\AssertableInertia as Assert;

/*
|--------------------------------------------------------------------------
| Government apps admin HTTP surface
|--------------------------------------------------------------------------
|
| The controller was reduced to a transport adapter over GovAppService. What is
| asserted here is that the HTTP contract survived: same validation, same Arabic
| toasts, and a missing id still answering 404.
|
*/

beforeEach(function () {
    $this->admin = User::factory()->create(['permissions' => PermissionCatalogue::forModule('govapps')]);
    $this->base = '/api/v1/admin/govapps';
});

it('renders the dashboard for an authorised admin', function () {
    GovApp::factory()->count(2)->create();

    $this->actingAs($this->admin)->get('/admin/govapps')->assertOk();
});

it('refuses the dashboard without a govapps permission', function () {
    $this->actingAs(User::factory()->create())
        ->get('/admin/govapps')
        ->assertForbidden();
});

it('creates an app and flashes the admin toast', function () {
    $this->actingAs($this->admin)
        ->post($this->base, [
            'id' => 'services',
            'name' => 'Services',
            'name_ar' => 'الخدمات',
            'links' => [
                'official' => 'https://example.com',
                'android' => 'https://play.google.com/store/apps/details?id=sy.test',
                'apple' => '',
            ],
        ])
        ->assertSuccessful()
        ->assertJsonPath('meta.message', 'تم إضافة التطبيق الحكومي بنجاح');

    $app = GovApp::where('id', 'services')->first();

    expect($app->links)->toBe([
        'official' => 'https://example.com',
        'android' => 'https://play.google.com/store/apps/details?id=sy.test',
    ])
        ->and($app->icon)->toBeNull()
        ->and($app->order_column)->toBe(1);
});

it('still rejects a duplicate id through the unique validation rule', function () {
    GovApp::factory()->create(['id' => 'services']);

    $this->actingAs($this->admin)
        ->post($this->base, ['id' => 'services', 'name' => 'x', 'name_ar' => 'x'])
        ->assertJsonValidationErrors('id');
});

it('answers 404 when updating an app that does not exist', function () {
    $this->actingAs($this->admin)
        ->put($this->base.'/ghost', ['name' => 'x', 'name_ar' => 'x'])
        ->assertNotFound();
});

it('answers 404 when deleting an app that does not exist', function () {
    $this->actingAs($this->admin)
        ->delete($this->base.'/ghost')
        ->assertNotFound();
});

it('accepts an update as PUT and as the form\'s POST with _method, preserving store link keys', function () {
    $app = GovApp::factory()->create([
        'name' => 'Old Name',
        'links' => ['android' => 'https://play.google.com/store/apps/details?id=sy.old'],
    ]);
    $payload = [
        'name' => 'New Name',
        'name_ar' => 'اسم جديد',
        'links' => [
            'official' => '',
            'android' => 'https://play.google.com/store/apps/details?id=sy.old',
            'apple' => 'https://apps.apple.com/us/app/test/id123',
        ],
    ];

    // The dashboard sends a file-carrying edit as POST with Laravel's override.
    $this->actingAs($this->admin)->post($this->base.'/'.$app->id, [...$payload, '_method' => 'PUT'])->assertSuccessful();
    $this->actingAs($this->admin)->put($this->base.'/'.$app->id, $payload)->assertSuccessful();

    expect($app->fresh()->name)->toBe('New Name')
        ->and($app->fresh()->links)->toBe([
            'android' => 'https://play.google.com/store/apps/details?id=sy.old',
            'apple' => 'https://apps.apple.com/us/app/test/id123',
        ]);
});

it('soft deletes an app through the dashboard', function () {
    $app = GovApp::factory()->create();

    $this->actingAs($this->admin)
        ->delete($this->base.'/'.$app->id)
        ->assertSuccessful()
        ->assertJsonPath('meta.message', 'تم حذف التطبيق بنجاح');

    expect(GovApp::find($app->id))->toBeNull()
        ->and(GovApp::withTrashed()->where('id', $app->id)->exists())->toBeTrue();
});

it('reorders apps and flashes the admin toast', function () {
    $first = GovApp::factory()->create(['order_column' => 1]);
    $second = GovApp::factory()->create(['order_column' => 2]);

    $this->actingAs($this->admin)
        ->post($this->base.'/reorder', [
            'orders' => [
                ['id' => $second->id, 'order_column' => 1],
                ['id' => $first->id, 'order_column' => 2],
            ],
        ])
        ->assertSuccessful()
        ->assertJsonPath('meta.message', 'تم إعادة الترتيب بنجاح');

    expect($first->fresh()->order_column)->toBe(2);
});

it('rejects a reorder naming an app that does not exist', function () {
    // The sortable list posts JSON, so a bad payload comes back as the 422
    // envelope rather than a redirect (the success path redirects).
    $this->actingAs($this->admin)
        ->postJson($this->base.'/reorder', ['orders' => [['id' => 'ghost', 'order_column' => 1]]])
        ->assertStatus(422)
        ->assertJsonValidationErrors('orders.0.id');
});

it('passes presented apps with has_rich_guide and officialEntities to the admin dashboard', function () {
    $category = OfficialCategory::factory()->create(['id' => 'ministries']);
    $entity = OfficialEntity::factory()->inCategory($category)->create([
        'id' => 'min-emergency',
        'name' => 'Ministry of Emergency',
        'name_ar' => 'وزارة الطوارئ والكوارث',
    ]);

    GovApp::factory()->create([
        'id' => 'rich-app',
        'name' => 'Rich App',
        'name_ar' => 'تطبيق غني',
        'official_entity_id' => $entity->id,
        'overview_ar' => 'نبذة تفصيلية كاملة عن التطبيق.',
        'features' => ['ميزة 1', 'ميزة 2', 'ميزة 3'],
        'requirements' => ['متطلب 1'],
        'faqs' => [['q' => 'سؤال؟', 'a' => 'إجابة.']],
        'verified_at' => '2026-11-28',
        'order_column' => 1,
    ]);

    GovApp::factory()->create([
        'id' => 'thin-app',
        'name' => 'Thin App',
        'name_ar' => 'تطبيق مختصر',
        'overview_ar' => null,
        'features' => [],
        'order_column' => 2,
    ]);

    $this->actingAs($this->admin)
        ->get('/admin/govapps')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Admin/GovApps/Index')
            ->has('apps', 2)
            ->where('apps.0.id', 'rich-app')
            ->where('apps.0.has_rich_guide', true)
            ->where('apps.0.official_entity_id', 'min-emergency')
            ->where('apps.0.verified_at', '2026-11-28')
            ->where('apps.1.id', 'thin-app')
            ->where('apps.1.has_rich_guide', false)
            ->has('officialEntities', 1)
            ->where('officialEntities.0.id', 'min-emergency')
            ->where('officialEntities.0.name_ar', 'وزارة الطوارئ والكوارث')
        );
});

it('persists and clears rich guide SEO fields on store and update', function () {
    $category = OfficialCategory::factory()->create(['id' => 'ministries']);
    $entity = OfficialEntity::factory()->inCategory($category)->create([
        'id' => 'min-emergency',
        'name' => 'Ministry of Emergency',
        'name_ar' => 'وزارة الطوارئ والكوارث',
    ]);

    $this->actingAs($this->admin)
        ->post($this->base, [
            'id' => 'emergency-guide',
            'name' => 'Emergency Guide',
            'name_ar' => 'دليل الطوارئ',
            'official_entity_id' => $entity->id,
            'overview_ar' => 'دليل رسمي شامل للتبليغ عن الطوارئ.',
            'features' => ['نداء استغاثة GPS', 'بطاقة طبية', 'تنبيهات مبكرة'],
            'requirements' => ['تفعيل GPS', 'حساب فعّال'],
            'faqs' => [
                ['q' => 'هل التطبيق مجاني؟', 'a' => 'نعم مجاني بالكامل.'],
            ],
            'verified_at' => '2026-11-28',
            'links' => [
                'official' => 'https://med.gov.sy',
                'android' => '',
                'apple' => '',
            ],
        ])
        ->assertSuccessful()
        ->assertJsonPath('meta.message', 'تم إضافة التطبيق الحكومي بنجاح');

    $app = GovApp::findOrFail('emergency-guide');
    expect($app->hasRichGuide())->toBeTrue()
        ->and($app->official_entity_id)->toBe('min-emergency')
        ->and($app->overview_ar)->toBe('دليل رسمي شامل للتبليغ عن الطوارئ.')
        ->and($app->features)->toBe(['نداء استغاثة GPS', 'بطاقة طبية', 'تنبيهات مبكرة'])
        ->and($app->requirements)->toBe(['تفعيل GPS', 'حساب فعّال'])
        ->and($app->faqs)->toBe([['q' => 'هل التطبيق مجاني؟', 'a' => 'نعم مجاني بالكامل.']])
        ->and($app->verified_at?->toDateString())->toBe('2026-11-28');

    // Simulate FormData clearing all optional rich guide fields on edit.
    $this->actingAs($this->admin)
        ->put($this->base.'/emergency-guide', [
            'name' => 'Emergency Guide',
            'name_ar' => 'دليل الطوارئ',
            'official_entity_id' => '',
            'overview_ar' => '',
            'features' => '',
            'requirements' => '',
            'faqs' => '',
            'verified_at' => '',
            'links' => [
                'official' => 'https://med.gov.sy',
                'android' => '',
                'apple' => '',
            ],
        ])
        ->assertSuccessful()
        ->assertJsonPath('meta.message', 'تم تحديث بيانات التطبيق بنجاح');

    $app->refresh();
    expect($app->hasRichGuide())->toBeFalse()
        ->and($app->official_entity_id)->toBeNull()
        ->and($app->overview_ar)->toBeNull()
        ->and($app->features)->toBeNull()
        ->and($app->requirements)->toBeNull()
        ->and($app->faqs)->toBeNull()
        ->and($app->verified_at)->toBeNull();
});
