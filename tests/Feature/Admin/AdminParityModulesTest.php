<?php

use App\Models\User;
use App\Support\Permissions\PermissionCatalogue;

function sampleWildlifeRecord(string $slug = 'syrian-test-fox'): array
{
    return [
        'slug' => $slug,
        'nameAr' => 'ثعلب اختباري سوري',
        'altNamesAr' => [],
        'nameEn' => 'Syrian Test Fox',
        'scientific' => 'Vulpes testus',
        'group' => 'mammal',
        'iucn' => [
            'category' => 'LC',
            'url' => 'https://www.iucnredlist.org/species/12345/67890',
        ],
        'syriaStatus' => 'resident',
        'statusNoteAr' => 'ملاحظة اختبارية موثّقة.',
        'habitats' => ['steppe'],
        'governorates' => ['homs'],
        'summaryAr' => 'ملخص اختباري للنوع في البادية السورية.',
        'summarySources' => [0, 1],
        'factsAr' => [
            ['text' => 'حقيقة اختبارية أولى موثّقة.', 'sources' => [0]],
        ],
        'threatsAr' => [],
        'image' => [
            'commonsFile' => 'Syrian_test_fox.jpg',
            'author' => 'Test Photographer',
            'license' => 'CC BY-SA 4.0',
            'licenseUrl' => 'https://creativecommons.org/licenses/by-sa/4.0',
            'captionAr' => 'صورة اختبارية خارج سوريا.',
            'r2Key' => null,
        ],
        'sources' => [
            ['title' => 'Primary Syria Field Survey', 'url' => 'https://example.org/syria-survey'],
            ['title' => 'IUCN Red List Assessment', 'url' => 'https://www.iucnredlist.org/species/12345/67890'],
        ],
        'lastReviewed' => now()->toDateString(),
    ];
}

it('gates /admin/wildlife and supports full wildlife CRUD lifecycle', function () {
    $plain = User::factory()->create(['role' => 'user', 'permissions' => []]);
    $editor = User::factory()->create(['role' => 'user', 'permissions' => [PermissionCatalogue::WILDLIFE_EDIT]]);
    $publisher = User::factory()->create(['role' => 'user', 'permissions' => [PermissionCatalogue::WILDLIFE_PUBLISH]]);
    $deleter = User::factory()->create(['role' => 'user', 'permissions' => [PermissionCatalogue::WILDLIFE_DELETE]]);

    $this->actingAs($plain)->get('/admin/wildlife')->assertForbidden();
    $this->actingAs($plain)->getJson('/api/v1/admin/wildlife/species')->assertForbidden();

    $this->actingAs($editor)->get('/admin/wildlife')->assertOk();
    $this->actingAs($editor)->getJson('/api/v1/admin/wildlife/options')
        ->assertOk()
        ->assertJsonStructure(['data' => ['groups', 'syria_statuses', 'iucn_categories', 'habitats', 'template']]);

    $record = sampleWildlifeRecord();
    $created = $this->actingAs($editor)
        ->postJson('/api/v1/admin/wildlife/species', ['record' => $record])
        ->assertCreated()
        ->assertJsonPath('data.slug', $record['slug'])
        ->assertJsonPath('data.state', 'draft')
        ->json('data');

    // Editor cannot publish or delete.
    $this->actingAs($editor)
        ->postJson("/api/v1/admin/wildlife/species/{$record['slug']}/publish", [
            'expected_version' => $created['version'],
        ])
        ->assertForbidden();

    $this->actingAs($editor)
        ->deleteJson("/api/v1/admin/wildlife/species/{$record['slug']}", [
            'expected_version' => $created['version'],
        ])
        ->assertForbidden();

    // Update draft.
    $record['summaryAr'] = 'ملخص محدث للمسودّة الاختبارية.';
    $updated = $this->actingAs($editor)
        ->putJson("/api/v1/admin/wildlife/species/{$record['slug']}/draft", [
            'record' => $record,
            'expected_version' => $created['version'],
        ])
        ->assertOk()
        ->json('data');

    // Publisher publishes then unpublishes.
    $published = $this->actingAs($publisher)
        ->postJson("/api/v1/admin/wildlife/species/{$record['slug']}/publish", [
            'expected_version' => $updated['version'],
        ])
        ->assertOk()
        ->assertJsonPath('data.state', 'published')
        ->json('data');

    $hidden = $this->actingAs($publisher)
        ->postJson("/api/v1/admin/wildlife/species/{$record['slug']}/unpublish", [
            'expected_version' => $published['version'],
        ])
        ->assertOk()
        ->assertJsonPath('data.state', 'hidden')
        ->json('data');

    // Deleter removes species.
    $this->actingAs($deleter)
        ->deleteJson("/api/v1/admin/wildlife/species/{$record['slug']}", [
            'expected_version' => $hidden['version'],
        ])
        ->assertOk();
});

it('gates /admin/gov-web and supports upsert, detail, manual checks, and sync', function () {
    $plain = User::factory()->create(['role' => 'user', 'permissions' => []]);
    $editor = User::factory()->create(['role' => 'user', 'permissions' => [PermissionCatalogue::GOVWEB_EDIT]]);
    $scanner = User::factory()->create(['role' => 'user', 'permissions' => [PermissionCatalogue::GOVWEB_SCAN]]);

    $this->actingAs($plain)->get('/admin/gov-web')->assertForbidden();
    $this->actingAs($plain)->getJson('/api/v1/admin/gov-web/sites')->assertForbidden();

    $this->actingAs($editor)->get('/admin/gov-web')->assertOk();

    $site = $this->actingAs($editor)
        ->postJson('/api/v1/admin/gov-web/sites', [
            'slug' => 'test-ministry-portal',
            'name_ar' => 'بوابة وزارة اختبارية',
            'url' => 'https://test-portal.gov.sy',
            'category' => 'ministry',
        ])
        ->assertCreated()
        ->assertJsonPath('data.slug', 'test-ministry-portal')
        ->json('data');

    $this->actingAs($editor)
        ->getJson("/api/v1/admin/gov-web/sites/{$site['slug']}")
        ->assertOk()
        ->assertJsonPath('data.site.slug', 'test-ministry-portal');

    // Editor cannot sync (requires govweb.scan).
    $this->actingAs($editor)
        ->postJson('/api/v1/admin/gov-web/sync')
        ->assertForbidden();

    // Scanner can sync.
    $this->actingAs($scanner)
        ->postJson('/api/v1/admin/gov-web/sync')
        ->assertOk()
        ->assertJsonStructure(['data' => ['created', 'updated', 'skipped', 'total']]);
});

it('gates /admin/ministries and supports hierarchy listing and subordinate body CRUD', function () {
    $plain = User::factory()->create(['role' => 'user', 'permissions' => []]);
    $viewer = User::factory()->create(['role' => 'user', 'permissions' => [PermissionCatalogue::GOVTCVS_VIEW]]);
    $slotsAdmin = User::factory()->create(['role' => 'user', 'permissions' => [PermissionCatalogue::GOVTCVS_SLOTS]]);

    $this->actingAs($plain)->get('/admin/ministries')->assertForbidden();
    $this->actingAs($viewer)->get('/admin/ministries')->assertForbidden();
    $this->actingAs($slotsAdmin)->get('/admin/ministries')->assertOk();

    $this->actingAs($slotsAdmin)
        ->getJson('/api/v1/admin/ministries/hierarchy?ministry_slug=interior')
        ->assertOk()
        ->assertJsonPath('data.ministry.slug', 'interior');

    $body = $this->actingAs($slotsAdmin)
        ->postJson('/api/v1/admin/ministries/bodies', [
            'ministry_slug' => 'interior',
            'name_ar' => 'مديرية اختبارية تابعة',
            'kind' => 'directorate',
            'is_active' => true,
        ])
        ->assertCreated()
        ->assertJsonPath('data.name_ar', 'مديرية اختبارية تابعة')
        ->json('data');

    $this->actingAs($slotsAdmin)
        ->deleteJson("/api/v1/admin/ministries/bodies/{$body['id']}")
        ->assertOk()
        ->assertJsonPath('data.id', $body['id']);
});

it('gates /admin/directories behind superadmin', function () {
    $plain = User::factory()->create(['role' => 'user', 'permissions' => []]);
    $superadmin = User::factory()->create(['role' => 'superadmin']);

    $this->actingAs($plain)->get('/admin/directories')->assertForbidden();
    $this->actingAs($superadmin)->get('/admin/directories')->assertOk();
});
