<?php

use App\Models\Place;
use App\Models\PlaceEditSuggestion;
use App\Models\User;

it('rejects guests with 401, banned users with 403, and no-op edits with 422', function () {
    $owner = User::factory()->create();
    $place = Place::create([
        'user_id' => $owner->id,
        'name' => 'مقهى النوفرة',
        'category' => 'food',
        'description' => 'مقهى تراثي معروف بجانب الجامع الأموي في دمشق القديمة.',
        'lat' => 33.5117,
        'lng' => 36.3081,
        'status' => 'approved',
    ]);

    $this->postJson("/api/v1/places/{$place->id}/edit-suggestions", [
        'name' => 'مقهى النوفرة القديم',
    ])->assertUnauthorized();

    $banned = User::factory()->create(['is_banned' => true]);
    $this->actingAs($banned)
        ->postJson("/api/v1/places/{$place->id}/edit-suggestions", [
            'name' => 'مقهى النوفرة القديم',
        ])
        ->assertForbidden();

    $user = User::factory()->create();
    $this->actingAs($user)
        ->postJson("/api/v1/places/{$place->id}/edit-suggestions", [
            'name' => 'مقهى النوفرة',
            'category' => 'food',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['name']);
});

it('submits structured place edits, shows them in admin and inbox, and applies them on approve', function () {
    $owner = User::factory()->create();
    $contributor = User::factory()->create();
    $reviewerOnly = User::factory()->create(['role' => 'user', 'permissions' => ['places.review']]);
    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['places.review', 'places.edit']]);

    $place = Place::create([
        'user_id' => $owner->id,
        'name' => 'مقهى النوفرة',
        'category' => 'food',
        'description' => 'مقهى تراثي معروف بجانب الجامع الأموي في دمشق القديمة.',
        'lat' => 33.5117,
        'lng' => 36.3081,
        'status' => 'approved',
    ]);

    // Submit first edit suggestion (to be approved)
    $storeRes = $this->actingAs($contributor)
        ->postJson("/api/v1/places/{$place->id}/edit-suggestions", [
            'name' => 'مقهى النوفرة التاريخي',
            'category' => 'historical',
            'description' => 'أقدم مقهى تراثي في دمشق القديمة بجانب الباب الشرقي للجامع الأموي.',
            'lat' => 33.5120,
            'lng' => 36.3085,
            'note' => 'الاسم الرسمي المعتمد على اللوحة الجديدة.',
        ])
        ->assertCreated()
        ->assertJsonStructure(['data' => ['id'], 'meta' => ['message']]);
    assertMatchesContract($storeRes, 'POST', '/v1/places/{id}/edit-suggestions');

    $editId = (int) $storeRes->json('data.id');

    // Submit second edit suggestion (to be rejected)
    $secondId = (int) $this->actingAs($contributor)
        ->postJson("/api/v1/places/{$place->id}/edit-suggestions", [
            'name' => 'اسم غير صحيح',
        ])
        ->assertCreated()
        ->json('data.id');

    // Unified inbox reflects pending place edits and links directly to the edits tab
    $this->actingAs($reviewerOnly)
        ->getJson('/api/v1/admin/suggestions/overview')
        ->assertOk()
        ->assertJsonPath('data.total_pending', 2)
        ->assertJsonPath('data.items.0.item_admin_url', '/admin/places?tab=edits');

    // Admin queue lists both pending suggestions
    $listRes = $this->actingAs($reviewerOnly)
        ->getJson('/api/v1/admin/place-edit-suggestions?status=pending')
        ->assertOk()
        ->assertJsonCount(2, 'data')
        ->assertJsonPath('meta.pagination.current_page', 1)
        ->assertJsonPath('meta.pagination.total', 2);
    assertMatchesContract($listRes, 'GET', '/v1/admin/place-edit-suggestions');

    // Review-only moderator cannot approve (requires places.edit), but can reject
    $this->actingAs($reviewerOnly)
        ->postJson("/api/v1/admin/place-edit-suggestions/{$editId}/approve")
        ->assertForbidden();

    $rejectRes = $this->actingAs($reviewerOnly)
        ->postJson("/api/v1/admin/place-edit-suggestions/{$secondId}/reject", [
            'resolution_note' => 'الاسم المقترح غير دقيق.',
        ])
        ->assertOk()
        ->assertJsonPath('data.status', 'rejected');
    assertMatchesContract($rejectRes, 'POST', '/v1/admin/place-edit-suggestions/{id}/reject');

    // Prime the public map GeoJSON cache before approval
    $this->getJson('/api/v1/places/map')
        ->assertOk()
        ->assertJsonPath('features.0.properties.name', 'مقهى النوفرة');

    // Editor approves the first edit -> Place row is updated in-place and map cache is flushed
    $approveRes = $this->actingAs($editor)
        ->postJson("/api/v1/admin/place-edit-suggestions/{$editId}/approve", [
            'resolution_note' => 'تم التحقق والتطبيق.',
        ])
        ->assertOk()
        ->assertJsonPath('data.status', 'approved');
    assertMatchesContract($approveRes, 'POST', '/v1/admin/place-edit-suggestions/{id}/approve');

    $place->refresh();
    expect($place->name)->toBe('مقهى النوفرة التاريخي')
        ->and($place->category)->toBe('historical')
        ->and($place->description)->toBe('أقدم مقهى تراثي في دمشق القديمة بجانب الباب الشرقي للجامع الأموي.')
        ->and((float) $place->lat)->toBe(33.512)
        ->and((float) $place->lng)->toBe(36.3085);

    $this->getJson('/api/v1/places/map')
        ->assertOk()
        ->assertJsonPath('features.0.properties.name', 'مقهى النوفرة التاريخي')
        ->assertJsonPath('features.0.properties.category', 'historical');

    // Approving an already-handled suggestion returns 409
    $this->actingAs($editor)
        ->postJson("/api/v1/admin/place-edit-suggestions/{$editId}/approve")
        ->assertStatus(409);

    expect(PlaceEditSuggestion::pending()->count())->toBe(0);
});
