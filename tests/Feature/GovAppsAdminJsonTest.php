<?php

use App\Models\GovApp;
use App\Models\User;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| GovApps admin writes answer the JSON client in the envelope
|--------------------------------------------------------------------------
|
| The dashboard writes through the JSON client (AnswersAdminWrites): each
| write returns what it wrote as `data` and its confirmation as
| `meta.message`, a validation failure is a 422 with field errors, and an
| Inertia form post still gets its redirect until the routes move.
|
*/

beforeEach(function () {
    Storage::fake('public');
    $this->admin = User::factory()->create(['permissions' => PermissionCatalogue::forModule('govapps')]);
});

it('returns a created app as data, multipart with its icon', function () {
    $res = $this->actingAs($this->admin)
        ->withHeaders(['Accept' => 'application/json'])
        ->post('/api/v1/admin/govapps', [
            'id' => 'sham-cash', 'name' => 'Sham Cash', 'name_ar' => 'شام كاش', 'is_active' => '1',
            'features' => ['تحويل', 'دفع'], 'faqs' => [['q' => 'سؤال؟', 'a' => 'جواب.']],
            'notice' => ['tone' => 'warning', 'title' => 'تنبيه', 'body' => 'نص التنبيه'],
            'links' => ['android' => 'https://play.google.com/store/apps/details?id=x'],
            'icon_file' => UploadedFile::fake()->image('icon.png', 256, 256),
        ])
        ->assertCreated();

    expect($res->json('data.id'))->toBe('sham-cash')
        ->and($res->json('meta.message'))->toBe('تم إضافة التطبيق الحكومي بنجاح');

    // The stored row, with its keyed links, matches the documented contract.
    expect($res->json('data.links'))->toBe(['android' => 'https://play.google.com/store/apps/details?id=x']);
    assertMatchesContract($res, 'POST', '/v1/admin/govapps');
});

it('returns an updated app as data through the POST + _method form the dialog sends', function () {
    $app = GovApp::factory()->create();

    $res = $this->actingAs($this->admin)
        ->withHeaders(['Accept' => 'application/json'])
        ->post("/api/v1/admin/govapps/{$app->id}", ['_method' => 'PUT', 'name' => 'Renamed', 'name_ar' => 'اسم جديد', 'is_active' => '1'])
        ->assertOk();

    expect($res->json('data.name_ar'))->toBe('اسم جديد');
    // The POST + _method form lands on the documented PUT.
    assertMatchesContract($res, 'PUT', '/v1/admin/govapps/{id}');
});

it('returns null data for a delete, and a 422 for a bad create', function () {
    $app = GovApp::factory()->create();

    $this->actingAs($this->admin)->deleteJson("/api/v1/admin/govapps/{$app->id}")
        ->assertOk()
        ->assertJsonPath('data', null)
        ->assertJsonPath('meta.message', 'تم حذف التطبيق بنجاح');

    $this->actingAs($this->admin)->postJson('/api/v1/admin/govapps', ['name' => 'x'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['id', 'name_ar']);
});

it('answers a form post with the envelope too', function () {
    $app = GovApp::factory()->create();

    $this->actingAs($this->admin)
        ->withHeaders(['X-Inertia' => 'true'])
        ->delete("/api/v1/admin/govapps/{$app->id}")
        ->assertOk()
        ->assertJsonPath('data', null)
        ->assertJsonPath('meta.message', 'تم حذف التطبيق بنجاح');
});

it('sends an app with no links as an empty object, never an empty list', function () {
    $res = $this->actingAs($this->admin)
        ->postJson('/api/v1/admin/govapps', ['id' => 'no-links', 'name' => 'No links', 'name_ar' => 'بلا روابط', 'is_active' => true])
        ->assertCreated();

    // The raw body, since a decoded PHP array cannot tell {} from [].
    expect($res->getContent())->toContain('"links":{}');
    assertMatchesContract($res, 'POST', '/v1/admin/govapps');
});

it('sends a public app with no links as the three channels set to null', function () {
    $app = GovApp::factory()->create(['links' => [], 'is_active' => true]);

    $res = $this->getJson("/api/v1/govapps/{$app->id}")->assertOk();

    expect($res->getContent())->toContain('"links":{"official":null,"android":null,"apple":null}');
    assertMatchesContract($res, 'GET', '/v1/govapps/{id}');
});
