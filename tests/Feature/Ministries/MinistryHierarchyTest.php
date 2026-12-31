<?php

use App\Mcp\Tools\Ministries\DeleteMinistryBodyTool;
use App\Mcp\Tools\Ministries\ListMinistryHierarchyTool;
use App\Mcp\Tools\Ministries\SaveMinistryBodyTool;
use App\Models\GovtEvidenceLink;
use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\MinistrySubordinateBody;
use App\Models\OfficialEntity;
use App\Support\Permissions\PermissionCatalogue;
use Inertia\Testing\AssertableInertia as Assert;

/*
|--------------------------------------------------------------------------
| Ministry Hierarchy — Inertia page, Public JSON API, and MCP Admin Tools
|--------------------------------------------------------------------------
*/

it('renders live leadership tiers (excluding minister) and active subordinate bodies on GET /ministries/{slug}', function () {
    $ministryEntity = OfficialEntity::factory()->create([
        'id' => 'min-interior',
        'name' => 'Ministry of Interior',
        'name_ar' => 'وزارة الداخلية',
    ]);
    $relatedEntity = OfficialEntity::factory()->create([
        'id' => 'auth-drug-enforcement',
        'name' => 'Drug Enforcement Administration',
        'name_ar' => 'إدارة مكافحة المخدرات',
        'socials' => [
            'website' => 'https://dea.gov.sy',
            'x' => 'https://x.com/syria_dea',
        ],
    ]);

    // Minister (must be excluded from leadership_tiers)
    $minister = GovtOfficial::create([
        'slug' => 'anas-khattab-test',
        'full_name_ar' => 'أنس حسن خطاب',
        'display_name_ar' => 'أنس خطاب',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'publish_status' => 'published',
    ]);
    GovtTenure::create([
        'official_id' => $minister->id,
        'institution_id' => $ministryEntity->id,
        'institution_name_ar' => 'وزارة الداخلية',
        'role_title_ar' => 'وزير الداخلية',
        'tier' => 'minister',
        'status' => 'current',
    ]);

    // Draft official (must be excluded)
    $draftOfficial = GovtOfficial::create([
        'slug' => 'draft-deputy-test',
        'full_name_ar' => 'مسؤول مسودة',
        'display_name_ar' => 'مسؤول مسودة',
        'office_status' => 'in_office',
        'highest_tier' => 'deputy_minister',
        'publish_status' => 'draft',
    ]);
    GovtTenure::create([
        'official_id' => $draftOfficial->id,
        'institution_id' => $ministryEntity->id,
        'role_title_ar' => 'معاون وزير (مسودة)',
        'tier' => 'deputy_minister',
        'status' => 'current',
    ]);

    // Agency head (tier rank 4 -> appears before deputy_minister rank 5)
    $agencyHead = GovtOfficial::create([
        'slug' => 'khaled-al-ali',
        'full_name_ar' => 'خالد العلي',
        'display_name_ar' => 'خالد العلي',
        'office_status' => 'in_office',
        'highest_tier' => 'agency_head',
        'portrait_url' => 'https://cdn.example.com/khaled.webp',
        'publish_status' => 'published',
    ]);
    $agencyTenure = GovtTenure::create([
        'official_id' => $agencyHead->id,
        'institution_id' => $relatedEntity->id,
        'institution_name_ar' => 'إدارة مكافحة المخدرات',
        'role_title_ar' => 'رئيس إدارة مكافحة المخدرات',
        'tier' => 'agency_head',
        'status' => 'current',
        'is_acting' => true,
        'started_at' => '2025-05-01',
        'first_operational_seen_at' => '2025-05-02',
        'last_operational_seen_at' => '2026-10-15',
        'operational_mentions_count' => 7,
        'start_decree_ref' => 'قرار رقم 42 لعام 2025',
    ]);
    GovtEvidenceLink::create([
        'official_id' => $agencyHead->id,
        'tenure_id' => $agencyTenure->id,
        'evidence_type' => 'official_statement',
        'source_title_ar' => 'تعيين رئيس إدارة مكافحة المخدرات',
        'source_url' => 'https://t.me/sana_gov/999999',
        'published_date' => '2025-05-01',
    ]);

    // Deputy minister (tier rank 5) + ended tenure (excluded)
    $deputy = GovtOfficial::create([
        'slug' => 'tariq-hassan',
        'full_name_ar' => 'طارق حسن',
        'display_name_ar' => 'طارق حسن',
        'office_status' => 'in_office',
        'highest_tier' => 'deputy_minister',
        'publish_status' => 'published',
    ]);
    GovtTenure::create([
        'official_id' => $deputy->id,
        'institution_id' => $ministryEntity->id,
        'institution_name_ar' => 'وزارة الداخلية',
        'role_title_ar' => 'معاون وزير الداخلية للشؤون المدنية',
        'tier' => 'deputy_minister',
        'status' => 'current',
        'started_at' => '2025-04-10',
    ]);
    GovtTenure::create([
        'official_id' => $deputy->id,
        'institution_id' => $ministryEntity->id,
        'role_title_ar' => 'منصب سابق منتهٍ',
        'tier' => 'director',
        'status' => 'ended',
        'ended_at' => '2025-04-09',
    ]);

    // Subordinate bodies: active with headOfficial + officialEntity, active with fallback head_name_ar, and inactive (excluded)
    MinistrySubordinateBody::create([
        'ministry_slug' => 'interior',
        'slug' => 'drug-enforcement',
        'name_ar' => 'إدارة مكافحة المخدرات',
        'name_en' => 'Drug Enforcement Administration',
        'kind' => 'authority',
        'description_ar' => 'تتولى مكافحة المخدرات والتهريب.',
        'official_entity_id' => $relatedEntity->id,
        'head_official_id' => $agencyHead->id,
        'head_title_ar' => 'رئيس الإدارة',
        'source_url' => 'https://sana.sy/dea',
        'first_seen_at' => '2025-03-01',
        'last_seen_at' => '2026-10-15',
        'sort_order' => 1,
        'is_active' => true,
    ]);
    MinistrySubordinateBody::create([
        'ministry_slug' => 'interior',
        'slug' => 'civil-affairs',
        'name_ar' => 'المديرية العامة للأحوال المدنية',
        'kind' => 'directorate',
        'head_name_ar' => 'سامر العبد الله',
        'head_title_ar' => 'المدير العام',
        'sort_order' => 2,
        'is_active' => true,
    ]);
    MinistrySubordinateBody::create([
        'ministry_slug' => 'interior',
        'slug' => 'archived-body',
        'name_ar' => 'مديرية غير فعالة',
        'kind' => 'directorate',
        'sort_order' => 3,
        'is_active' => false,
    ]);

    $this->get('/ministries/interior')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Ministries/Show')
            ->where('hierarchy.stats.leadership_count', 2)
            ->where('hierarchy.stats.subordinate_bodies_count', 2)
            ->has('hierarchy.leadership_tiers', 2)
            ->where('hierarchy.leadership_tiers.0.tier', 'agency_head')
            ->where('hierarchy.leadership_tiers.0.members.0.govtcvs_slug', 'khaled-al-ali')
            ->where('hierarchy.leadership_tiers.0.members.0.is_acting', true)
            ->where('hierarchy.leadership_tiers.0.members.0.mentions_count', 7)
            ->where('hierarchy.leadership_tiers.0.members.0.source_url', 'https://t.me/sana_gov/999999')
            ->where('hierarchy.leadership_tiers.0.members.0.portrait_url', 'https://cdn.example.com/khaled.webp')
            ->where('hierarchy.leadership_tiers.1.tier', 'deputy_minister')
            ->where('hierarchy.leadership_tiers.1.members.0.govtcvs_slug', 'tariq-hassan')
            ->has('hierarchy.subordinate_bodies', 2)
            ->where('hierarchy.subordinate_bodies.0.slug', 'drug-enforcement')
            ->where('hierarchy.subordinate_bodies.0.website', 'https://dea.gov.sy')
            ->where('hierarchy.subordinate_bodies.0.head_govtcvs_slug', 'khaled-al-ali')
            ->where('hierarchy.subordinate_bodies.0.head_govtcvs_url', '/govtcvs/khaled-al-ali')
            ->where('hierarchy.subordinate_bodies.0.head_portrait_url', 'https://cdn.example.com/khaled.webp')
            ->where('hierarchy.subordinate_bodies.1.slug', 'civil-affairs')
            ->where('hierarchy.subordinate_bodies.1.head_name_ar', 'سامر العبد الله')
            ->where('hierarchy.subordinate_bodies.1.head_govtcvs_slug', null)
        );
});

it('deduplicates static deputies against live DB tenures, preferring the richer DB record', function () {
    // central-bank has a static current deputy with govtcvs_slug "nebras-khiata" in ministries.json
    $entity = OfficialEntity::factory()->create([
        'id' => 'other-central-bank',
        'name' => 'Central Bank of Syria',
        'name_ar' => 'مصرف سورية المركزي',
    ]);

    $nebras = GovtOfficial::create([
        'slug' => 'nebras-khiata',
        'full_name_ar' => 'نبراس محمد وحيد خياطة',
        'display_name_ar' => 'نبراس خياطة',
        'office_status' => 'in_office',
        'highest_tier' => 'deputy_minister',
        'publish_status' => 'published',
    ]);
    GovtTenure::create([
        'official_id' => $nebras->id,
        'institution_id' => $entity->id,
        'institution_name_ar' => 'مصرف سورية المركزي',
        'role_title_ar' => 'النائب الأول لحاكم مصرف سورية المركزي (سجل حي)',
        'tier' => 'deputy_minister',
        'status' => 'current',
        'operational_mentions_count' => 11,
        'last_operational_seen_at' => '2026-11-01',
    ]);

    $response = $this->getJson('/api/v1/ministries/central-bank')->assertOk();

    expect($response->json('data.hierarchy.stats.leadership_count'))->toBe(1)
        ->and($response->json('data.hierarchy.leadership_tiers'))->toHaveCount(1)
        ->and($response->json('data.hierarchy.leadership_tiers.0.members'))->toHaveCount(1)
        ->and($response->json('data.hierarchy.leadership_tiers.0.members.0.govtcvs_slug'))->toBe('nebras-khiata')
        ->and($response->json('data.hierarchy.leadership_tiers.0.members.0.role_title_ar'))->toBe('النائب الأول لحاكم مصرف سورية المركزي (سجل حي)')
        ->and($response->json('data.hierarchy.leadership_tiers.0.members.0.mentions_count'))->toBe(11)
        ->and($response->json('data.hierarchy.leadership_tiers.0.members.0.last_seen_at'))->toBe('2026-11-01');
});

it('returns hierarchy cleanly from GET /api/v1/ministries/{slug}', function () {
    $entity = OfficialEntity::factory()->create([
        'id' => 'auth-syrian-post',
        'name' => 'Syrian Post',
        'name_ar' => 'المؤسسة السورية للبريد',
        'socials' => ['website' => 'https://syrianpost.gov.sy'],
    ]);

    MinistrySubordinateBody::create([
        'ministry_slug' => 'communications',
        'slug' => 'syrian-post',
        'name_ar' => 'المؤسسة السورية للبريد',
        'name_en' => 'Syrian Post',
        'kind' => 'agency',
        'official_entity_id' => $entity->id,
        'head_name_ar' => 'عماد الدين حمد',
        'head_title_ar' => 'المدير العام',
        'sort_order' => 1,
        'is_active' => true,
    ]);

    $res = $this->getJson('/api/v1/ministries/communications')->assertOk();

    expect($res->json('data.hierarchy.stats.subordinate_bodies_count'))->toBe(1)
        ->and($res->json('data.hierarchy.subordinate_bodies.0.slug'))->toBe('syrian-post')
        ->and($res->json('data.hierarchy.subordinate_bodies.0.kind'))->toBe('agency')
        ->and($res->json('data.hierarchy.subordinate_bodies.0.syofficial_url'))->toBe('/syofficial?q='.urlencode('المؤسسة السورية للبريد'))
        ->and($res->json('data.hierarchy.subordinate_bodies.0.website'))->toBe('https://syrianpost.gov.sy')
        ->and($res->json('data.hierarchy.subordinate_bodies.0.head_name_ar'))->toBe('عماد الدين حمد')
        ->and($res->json('data.hierarchy.leadership_tiers'))->toBeArray();
});

it('supports list-ministry-hierarchy MCP tool with permission enforcement, include_inactive, and invalid slug rejection', function () {
    config()->set('mcp.enabled', true);

    MinistrySubordinateBody::create([
        'ministry_slug' => 'communications',
        'slug' => 'active-body',
        'name_ar' => 'الهيئة الناظمة للاتصالات',
        'kind' => 'authority',
        'is_active' => true,
        'sort_order' => 1,
    ]);
    MinistrySubordinateBody::create([
        'ministry_slug' => 'communications',
        'slug' => 'inactive-body',
        'name_ar' => 'لجنة مؤقتة منتهية',
        'kind' => 'committee',
        'is_active' => false,
        'sort_order' => 2,
    ]);

    // Missing permission -> denied
    agentToken(capabilityUser([PermissionCatalogue::PLACES_REVIEW]), [PermissionCatalogue::PLACES_REVIEW]);
    expect(toolText(callTool(ListMinistryHierarchyTool::class, ['ministry_slug' => 'communications'])))
        ->toContain('Permission denied');

    // Authorized with govtcvs.view
    agentToken(capabilityUser([PermissionCatalogue::GOVTCVS_VIEW]), [PermissionCatalogue::GOVTCVS_VIEW]);

    // Invalid ministry_slug -> error
    expect(toolText(callTool(ListMinistryHierarchyTool::class, ['ministry_slug' => 'not-a-ministry'])))
        ->toContain('not found');

    // Default excludes inactive bodies
    $activeOnly = toolPayload(callTool(ListMinistryHierarchyTool::class, ['ministry_slug' => 'communications']));
    expect($activeOnly['ministry']['slug'])->toBe('communications')
        ->and($activeOnly['subordinate_bodies'])->toHaveCount(1)
        ->and($activeOnly['subordinate_bodies'][0]['slug'])->toBe('active-body')
        ->and($activeOnly['stats']['subordinate_bodies_count'])->toBe(1)
        ->and($activeOnly['stats']['active_subordinate_bodies_count'])->toBe(1);

    // include_inactive: true returns both
    $all = toolPayload(callTool(ListMinistryHierarchyTool::class, [
        'ministry_slug' => 'communications',
        'include_inactive' => true,
    ]));
    expect($all['subordinate_bodies'])->toHaveCount(2)
        ->and($all['stats']['subordinate_bodies_count'])->toBe(2)
        ->and($all['stats']['active_subordinate_bodies_count'])->toBe(1);
});

it('creates and partially updates subordinate bodies via save-ministry-body MCP tool with validation and permissions', function () {
    config()->set('mcp.enabled', true);

    $entity = OfficialEntity::factory()->create([
        'id' => 'auth-sytpra',
        'name' => 'SyTPRA',
        'name_ar' => 'الهيئة الناظمة للاتصالات والبريد',
        'socials' => ['website' => 'https://sytpra.gov.sy'],
    ]);
    $official = GovtOfficial::create([
        'slug' => 'manhal-al-ali',
        'full_name_ar' => 'منهل العلي',
        'display_name_ar' => 'منهل العلي',
        'office_status' => 'in_office',
        'highest_tier' => 'agency_head',
        'publish_status' => 'published',
    ]);

    // Missing govtcvs.slots -> denied
    agentToken(capabilityUser([PermissionCatalogue::GOVTCVS_VIEW]), [PermissionCatalogue::GOVTCVS_VIEW]);
    expect(toolText(callTool(SaveMinistryBodyTool::class, [
        'ministry_slug' => 'communications',
        'name_ar' => 'الهيئة الناظمة للاتصالات',
    ])))->toContain('Permission denied');

    // Authorized with govtcvs.slots
    agentToken(capabilityUser([PermissionCatalogue::GOVTCVS_SLOTS]), [PermissionCatalogue::GOVTCVS_SLOTS]);

    // Invalid ministry_slug rejected
    expect(toolText(callTool(SaveMinistryBodyTool::class, [
        'ministry_slug' => 'invalid-ministry',
        'name_ar' => 'جهة اختبارية',
    ])))->toContain('not found');

    // Invalid kind rejected
    expect(toolText(callTool(SaveMinistryBodyTool::class, [
        'ministry_slug' => 'communications',
        'name_ar' => 'جهة اختبارية',
        'kind' => 'unknown_kind',
    ])))->toContain('invalid');

    // Invalid source_url rejected
    expect(toolText(callTool(SaveMinistryBodyTool::class, [
        'ministry_slug' => 'communications',
        'name_ar' => 'جهة اختبارية',
        'source_url' => 'javascript:alert(1)',
    ])))->toContain('invalid');

    // Create with auto-generated slug from name_en
    $created = toolPayload(callTool(SaveMinistryBodyTool::class, [
        'ministry_slug' => 'communications',
        'name_ar' => 'الهيئة الناظمة للاتصالات والبريد',
        'name_en' => 'Telecom Regulatory Authority',
        'kind' => 'authority',
        'description_ar' => 'تنظيم قطاع الاتصالات في سوريا.',
        'official_entity_id' => $entity->id,
        'head_official_id' => $official->id,
        'head_title_ar' => 'المدير العام',
        'source_url' => 'https://sytpra.gov.sy/about',
        'first_seen_at' => '2025-04-01',
        'last_seen_at' => '2026-10-01',
        'sort_order' => 5,
    ]));

    expect($created['created'])->toBeTrue()
        ->and($created['body']['slug'])->toBe('telecom-regulatory-authority')
        ->and($created['body']['ministry_slug'])->toBe('communications')
        ->and($created['body']['kind'])->toBe('authority')
        ->and($created['body']['website'])->toBe('https://sytpra.gov.sy')
        ->and($created['body']['head_govtcvs_slug'])->toBe('manhal-al-ali')
        ->and($created['body']['is_active'])->toBeTrue();

    $bodyId = $created['body']['id'];

    // Partial update preserves untouched fields
    $updated = toolPayload(callTool(SaveMinistryBodyTool::class, [
        'body_id' => $bodyId,
        'head_title_ar' => 'رئيس مجلس المفوضين',
        'is_active' => false,
    ]));

    expect($updated['updated'])->toBeTrue()
        ->and($updated['body']['id'])->toBe($bodyId)
        ->and($updated['body']['name_ar'])->toBe('الهيئة الناظمة للاتصالات والبريد')
        ->and($updated['body']['slug'])->toBe('telecom-regulatory-authority')
        ->and($updated['body']['head_title_ar'])->toBe('رئيس مجلس المفوضين')
        ->and($updated['body']['is_active'])->toBeFalse();
});

it('requires confirmation on delete-ministry-body (dry-run preview vs confirmed delete) and enforces permissions', function () {
    config()->set('mcp.enabled', true);

    $body = MinistrySubordinateBody::create([
        'ministry_slug' => 'interior',
        'slug' => 'traffic-directorate',
        'name_ar' => 'إدارة المرور',
        'kind' => 'directorate',
    ]);

    // Missing permission -> denied
    agentToken(capabilityUser([PermissionCatalogue::GOVTCVS_VIEW]), [PermissionCatalogue::GOVTCVS_VIEW]);
    expect(toolText(callTool(DeleteMinistryBodyTool::class, [
        'body_id' => $body->id,
        'confirm' => true,
    ])))->toContain('Permission denied');
    expect(MinistrySubordinateBody::find($body->id))->not->toBeNull();

    // Authorized with govtcvs.slots
    agentToken(capabilityUser([PermissionCatalogue::GOVTCVS_SLOTS]), [PermissionCatalogue::GOVTCVS_SLOTS]);

    // Dry-run when confirm is omitted
    $omitted = callTool(DeleteMinistryBodyTool::class, ['body_id' => $body->id]);
    expect(toolText($omitted))->toContain('Dry-run preview')
        ->and(toolText($omitted))->toContain('إدارة المرور')
        ->and(MinistrySubordinateBody::find($body->id))->not->toBeNull();

    // Dry-run when confirm is false
    $falseConfirm = callTool(DeleteMinistryBodyTool::class, ['body_id' => $body->id, 'confirm' => false]);
    expect(toolText($falseConfirm))->toContain('Dry-run preview')
        ->and(MinistrySubordinateBody::find($body->id))->not->toBeNull();

    // Confirmed delete removes the record
    $deleted = toolPayload(callTool(DeleteMinistryBodyTool::class, [
        'body_id' => $body->id,
        'confirm' => true,
    ]));

    expect($deleted['deleted'])->toBeTrue()
        ->and($deleted['body_id'])->toBe($body->id)
        ->and(MinistrySubordinateBody::find($body->id))->toBeNull();
});

it('omits inactive OfficialEntity links from public hierarchy while keeping the body visible', function () {
    $inactiveEntity = OfficialEntity::factory()->create([
        'id' => 'auth-inactive-entity',
        'name' => 'Private Internal Agency',
        'name_ar' => 'جهة غير نشطة',
        'socials' => ['website' => 'https://internal.gov.sy'],
        'is_active' => false,
    ]);

    MinistrySubordinateBody::create([
        'ministry_slug' => 'communications',
        'slug' => 'body-with-inactive-entity',
        'name_ar' => 'هيئة نشطة',
        'kind' => 'authority',
        'official_entity_id' => $inactiveEntity->id,
        'is_active' => true,
        'sort_order' => 1,
    ]);

    $res = $this->getJson('/api/v1/ministries/communications')->assertOk();
    $body = collect($res->json('data.hierarchy.subordinate_bodies'))
        ->firstWhere('slug', 'body-with-inactive-entity');

    expect($body)->not->toBeNull()
        ->and($body['syofficial_url'])->toBeNull()
        ->and($body['website'])->toBeNull();
});

it('trims trailing hyphens on generated body slugs and rejects sort_order above uint32 max', function () {
    config()->set('mcp.enabled', true);

    agentToken(capabilityUser([PermissionCatalogue::GOVTCVS_SLOTS]), [PermissionCatalogue::GOVTCVS_SLOTS]);

    $created = toolPayload(callTool(SaveMinistryBodyTool::class, [
        'ministry_slug' => 'communications',
        'name_ar' => 'هيئة طويلة الاسم',
        'name_en' => str_repeat('a', 149).' b',
    ]));

    expect($created['body']['slug'])->not->toEndWith('-')
        ->and($created['body']['slug'])->toMatch('/^[a-z0-9]+(?:-[a-z0-9]+)*$/');

    $overflow = callTool(SaveMinistryBodyTool::class, [
        'ministry_slug' => 'communications',
        'name_ar' => 'هيئة ترتيب غير صالح',
        'sort_order' => 4294967296,
    ]);

    expect(toolText($overflow))->toContain('4294967295');
});
