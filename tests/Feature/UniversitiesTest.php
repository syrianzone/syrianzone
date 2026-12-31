<?php

use App\Models\City;
use App\Models\GovWebSite;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\University;
use App\Models\UniversityCampus;
use App\Models\User;
use App\Services\Universities\UniversityDirectory;

test('universities hub renders seeded universities, campuses, and EduSyria attribution', function () {
    expect(University::count())->toBe(29)
        ->and(UniversityCampus::count())->toBe(36);

    $this->get('/universities')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Universities/Index')
            ->has('campuses', 36)
            ->where('stats.universities', 29)
            ->where('stats.campuses', 36)
            ->where('stats.public', 8)
            ->where('stats.private', 18)
            ->where('stats.higher_institute', 2)
            ->where('stats.virtual', 1)
            ->where('meta.attribution.project', 'EduSyria')
            ->where('meta.attribution.authorHandle', '@xSnipy')
        );
});

test('university detail page renders multi-campus data and inherits live SyOfficial & GovWeb links', function () {
    OfficialCategory::updateOrCreate(
        ['id' => 'universities'],
        ['label_ar' => 'الجامعات', 'label_en' => 'Universities', 'order_column' => 9, 'is_active' => true],
    );
    OfficialEntity::updateOrCreate(
        ['id' => 'uni-damascus'],
        [
            'category_id' => 'universities',
            'name' => 'Damascus University',
            'name_ar' => 'جامعة دمشق',
            'image' => 'https://media.syrian.zone/syofficial/entities/uni-damascus.webp',
            'socials' => [
                'website' => 'https://www.damascusuniversity.edu.sy',
                'facebook' => 'https://www.facebook.com/damascusuniversity',
            ],
            'order_column' => 1,
            'is_active' => true,
        ],
    );
    GovWebSite::create([
        'slug' => 'damascus-university',
        'name_ar' => 'جامعة دمشق',
        'url' => 'https://www.damascusuniversity.edu.sy',
        'canonical_host' => 'damascusuniversity.edu.sy',
        'category' => 'university',
        'official_entity_id' => 'uni-damascus',
        'latest_score' => 78,
        'latest_health_status' => 'healthy',
        'is_active' => true,
    ]);

    City::updateOrCreate(
        ['id' => 'damascus'],
        [
            'name_ar' => 'دمشق',
            'name_en' => 'Damascus',
            'center' => json_encode([36.292, 33.5138]),
            'bounds' => json_encode([[36.2, 33.4], [36.4, 33.6]]),
            'zoom' => 12,
            'status' => 'active',
        ],
    );

    app(UniversityDirectory::class)->forget();

    $this->get('/universities/damascus-university')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Universities/Show')
            ->where('university.slug', 'damascus-university')
            ->has('university.campuses', 6)
            ->where('university.logo_url', 'https://media.syrian.zone/syofficial/entities/uni-damascus.webp')
            ->where('university.socials.facebook', 'https://www.facebook.com/damascusuniversity')
            ->where('university.gov_web.score', 78)
            ->where('university.campuses.0.transit_url', '/transit/city/damascus')
            ->has('related_by_governorate.damascus')
            ->has('related_by_governorate.daraa')
        );

    // Multi-campus related links preserve the matched non-primary campus in that governorate
    $latakiaPayload = app(UniversityDirectory::class)->forUniversity('latakia-university');
    $aspuRelated = collect($latakiaPayload['related'] ?? [])->firstWhere('slug', 'al-sham-private-university');
    expect($aspuRelated)->not->toBeNull()
        ->and($aspuRelated['url'])->toContain('?campus=');
});

test('campus slug redirects permanently to parent university page with campus query param', function () {
    $this->get('/universities/damascus-university-medical-mazzeh')
        ->assertRedirect('/universities/damascus-university?campus=damascus-university-medical-mazzeh')
        ->assertStatus(301);

    $this->get('/universities/does-not-exist')->assertNotFound();
});

test('public universities api filters by sector, governorate, fee tier, and bilingual/alias search', function () {
    $this->getJson('/api/v1/universities?sector=higher_institute')
        ->assertOk()
        ->assertJsonPath('meta.total', 2);

    $this->getJson('/api/v1/universities?governorate=latakia')
        ->assertOk()
        ->assertJsonCount(3, 'data');

    // Legacy name alias search ("تشرين") resolves Latakia University
    $this->getJson('/api/v1/universities?q='.urlencode('تشرين'))
        ->assertOk()
        ->assertJsonPath('data.0.slug', 'latakia-university');

    $this->getJson('/api/v1/universities/latakia-university')
        ->assertOk()
        ->assertJsonPath('data.name_ar', 'جامعة اللاذقية');

    $this->getJson('/api/v1/universities/unknown-slug')->assertNotFound();
});

test('authenticated visitors can submit a directory suggestion for universities', function () {
    $user = User::factory()->create();

    $this->actingAs($user)
        ->postJson('/api/v1/suggestions/universities', [
            'kind' => 'edit',
            'target_id' => 'damascus-university',
            'details' => 'تحديث رقم هاتف رئاسة جامعة دمشق وتأكيد الأقساط الجديدة.',
            'source_url' => 'https://www.damascusuniversity.edu.sy',
        ])
        ->assertCreated();
});

test('governorate and ministry of higher education pages include universities cross-links', function () {
    $this->get('/governorates/damascus')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Governorates/Show')
            ->has('universities', 8)
        );

    $this->get('/ministries/higher-education')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Ministries/Show')
            ->where('universities_summary.universities_count', 29)
            ->where('universities_summary.campuses_count', 36)
        );
});
