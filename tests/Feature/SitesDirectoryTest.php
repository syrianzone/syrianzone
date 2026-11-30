<?php

use App\Models\SyrianSite;
use App\Models\User;
use App\Support\Facts;
use Inertia\Testing\AssertableInertia as Assert;

it('seeds the committed sites dataset once and serves tags and icon_url on /sites', function () {
    $expectedCount = count(Facts::json('sites')['sites'] ?? []);
    expect($expectedCount)->toBeGreaterThan(0);

    $this->artisan('datasets:seed-once', ['dataset' => ['sites']])
        ->assertSuccessful();

    expect(SyrianSite::count())->toBe($expectedCount);

    // Running seed-once again is a no-op even if a row is deleted
    SyrianSite::query()->first()?->delete();
    $this->artisan('datasets:seed-once', ['dataset' => ['sites']])
        ->assertSuccessful();

    expect(SyrianSite::count())->toBe($expectedCount - 1);

    $custom = SyrianSite::create([
        'slug' => 'custom-test-site',
        'name' => 'موقع تجريبي',
        'description' => 'وصف تجريبي للموقع.',
        'url' => 'https://example.sy',
        'category' => 'تقنية',
        'tags' => ['مفتوح المصدر', 'سوريا'],
        'icon_url' => 'https://example.sy/icon.png',
        'is_active' => true,
        'sort_order' => 0,
    ]);
    SyrianSite::forgetPublicCache();

    $this->get('/sites')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Sites/Index')
            ->where('initialWebsites.0.id', $custom->slug)
            ->where('initialWebsites.0.icon_url', 'https://example.sy/icon.png')
            ->where('initialWebsites.0.tags', ['مفتوح المصدر', 'سوريا']));

    $showRes = $this->getJson('/api/v1/sites/custom-test-site')
        ->assertOk()
        ->assertJsonPath('data.slug', 'custom-test-site')
        ->assertJsonPath('data.tags', ['مفتوح المصدر', 'سوريا'])
        ->assertJsonPath('data.icon_url', 'https://example.sy/icon.png');
    assertMatchesContract($showRes, 'GET', '/v1/sites/{slug}');
});

it('supports add and edit directory suggestions for sites and admin review', function () {
    $site = SyrianSite::create([
        'slug' => 'syrian-archive-test',
        'name' => 'الأرشيف السوري',
        'description' => 'أرشيف توثيقي.',
        'url' => 'https://syrianarchive.org',
        'category' => 'أرشيف وجمع',
        'tags' => [],
        'is_active' => true,
        'sort_order' => 1,
    ]);

    $user = User::factory()->create();
    $superadmin = User::factory()->create(['role' => 'superadmin']);

    // Add suggestion requires payload.url
    $this->actingAs($user)
        ->postJson('/api/v1/suggestions/sites', [
            'kind' => 'add',
            'title' => 'موقع جديد',
            'details' => 'موقع سوري يقدّم خدمات رقمية مفيدة للمجتمع.',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['payload.url']);

    // Valid add suggestion
    $addRes = $this->actingAs($user)
        ->postJson('/api/v1/suggestions/sites', [
            'kind' => 'add',
            'title' => 'موقع جديد',
            'details' => 'موقع سوري يقدّم خدمات رقمية مفيدة للمجتمع.',
            'payload' => [
                'url' => 'https://new-site.example.org',
                'category' => 'تقنية',
            ],
        ])
        ->assertCreated();
    assertMatchesContract($addRes, 'POST', '/v1/suggestions/{module}');

    $addId = (int) $addRes->json('data.id');

    // Valid edit suggestion targeting existing site by slug
    $this->actingAs($user)
        ->postJson('/api/v1/suggestions/sites', [
            'kind' => 'edit',
            'target_id' => $site->slug,
            'details' => 'يرجى تحديث الرابط الرئيسي للموقع.',
            'payload' => [
                'url' => 'https://syrianarchive.org/ar',
            ],
        ])
        ->assertCreated();

    // Superadmin sees both in /api/v1/admin/sites/suggestions and unified inbox
    $listRes = $this->actingAs($superadmin)
        ->getJson('/api/v1/admin/sites/suggestions?status=pending')
        ->assertOk()
        ->assertJsonPath('meta.counts.pending', 2);
    assertMatchesContract($listRes, 'GET', '/v1/admin/sites/suggestions');

    $editRow = collect($listRes->json('data'))->firstWhere('kind', 'edit');
    expect($editRow)->not->toBeNull()
        ->and($editRow['target_edit_url'])->toBe('/admin/sites?edit='.$site->slug);

    $this->actingAs($superadmin)
        ->getJson('/api/v1/admin/suggestions/overview')
        ->assertOk()
        ->assertJsonPath('data.total_pending', 2);

    // Accept the add suggestion
    $acceptRes = $this->actingAs($superadmin)
        ->postJson("/api/v1/admin/sites/suggestions/{$addId}/accept", [
            'resolution_note' => 'تمت الإضافة.',
        ])
        ->assertOk()
        ->assertJsonPath('data.status', 'accepted');
    assertMatchesContract($acceptRes, 'POST', '/v1/admin/sites/suggestions/{id}/accept');
});

it('uses syrian_sites updated_at for /sites lastmod in sitemap', function () {
    SyrianSite::create([
        'slug' => 'sitemap-site',
        'name' => 'موقع للخريطة',
        'url' => 'https://sitemap-site.example.org',
        'is_active' => true,
        'sort_order' => 1,
    ]);

    $this->get('/sitemap.xml')
        ->assertOk()
        ->assertSee('https://syrian.zone/sites</loc>', escape: false);
});
