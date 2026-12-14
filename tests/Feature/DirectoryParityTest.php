<?php

use App\Mcp\Tools\Abroad\CreateAbroadResourceTool;
use App\Mcp\Tools\Abroad\UpdateAbroadResourceTool;
use App\Mcp\Tools\Directories\AuditDirectoryParityTool;
use App\Mcp\Tools\Directories\LookupByHostTool;
use App\Mcp\Tools\GovWeb\GetGovWebSiteTool;
use App\Mcp\Tools\GovWeb\ListGovWebSitesTool;
use App\Mcp\Tools\GovWeb\UpsertGovWebSiteTool;
use App\Models\AbroadCountry;
use App\Models\AbroadResource;
use App\Models\GovApp;
use App\Models\GovWebSite;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Models\SyrianSite;
use App\Models\User;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\JsonSchema\JsonSchemaTypeFactory;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;

beforeEach(function () {
    config()->set('mcp.enabled', true);
    Cache::flush();
});

it('looks up a canonical host across all 6 directory tables via admin API and enforces superadmin', function () {
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    $entity = OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'mofa',
        'name' => 'Ministry of Foreign Affairs',
        'name_ar' => 'وزارة الخارجية والمغتربين',
        'socials' => ['website' => 'https://www.mofaex.gov.sy/'],
        'is_active' => true,
    ]);

    GovApp::factory()->create([
        'id' => 'mofa-app',
        'name' => 'MOFA App',
        'name_ar' => 'تطبيق الخارجية',
        'official_entity_id' => $entity->id,
        'links' => ['official' => 'https://mofaex.gov.sy/app'],
        'is_active' => true,
    ]);

    $site = SyrianSite::create([
        'slug' => 'mofa-missions',
        'name' => 'البعثات الدبلوماسية',
        'url' => 'https://mofaex.gov.sy/missions',
        'category' => 'موقع حكومي',
        'official_entity_id' => $entity->id,
        'track_in_gov_web' => true,
        'is_active' => true,
        'sort_order' => 1,
    ]);

    GovWebSite::create([
        'slug' => 'mofa',
        'name_ar' => 'وزارة الخارجية والمغتربين',
        'url' => 'https://www.mofaex.gov.sy/',
        'canonical_host' => 'mofaex.gov.sy',
        'category' => 'ministry',
        'official_entity_id' => $entity->id,
        'latest_score' => 88,
        'latest_health_status' => 'up',
        'is_gov_sy' => true,
        'is_active' => true,
    ]);

    $country = AbroadCountry::create([
        'slug' => 'germany',
        'iso2' => 'DE',
        'name_ar' => 'ألمانيا',
        'name_en' => 'Germany',
        'sort_order' => 1,
        'is_active' => true,
    ]);

    AbroadResource::create([
        'slug' => 'de-mofa-portal',
        'abroad_country_id' => $country->id,
        'official_entity_id' => $entity->id,
        'kind' => 'syrian_gov',
        'name_ar' => 'بوابة الخارجية للمغتربين',
        'url' => 'https://WWW.MOFAEX.GOV.SY/consular',
        'source_url' => 'https://mofaex.gov.sy/consular',
        'verified_at' => '2026-12-01',
        'verified_via' => 'browser',
        'languages' => ['ar'],
        'topics' => ['consular'],
        'description_ar' => 'بوابة الخدمات القنصلية لوزارة الخارجية والمغتربين.',
        'is_active' => true,
    ]);

    $pbCat = PhonebookCategory::create([
        'id' => 'ministries-pb',
        'label_ar' => 'الوزارات',
        'label_en' => 'Ministries',
        'order_column' => 1,
        'is_active' => true,
    ]);

    PhonebookEntry::create([
        'id' => 'pb-mofa',
        'category_id' => $pbCat->id,
        'name_ar' => 'مقسم وزارة الخارجية',
        'number' => '0112142000',
        'source_url' => 'https://mofaex.gov.sy/contact',
        'order_column' => 1,
        'is_active' => true,
    ]);

    // Non-superadmin gets 403
    $regular = User::factory()->create(['role' => 'user', 'permissions' => ['syofficial.edit']]);
    $this->actingAs($regular)
        ->getJson('/api/v1/admin/directories/host-lookup?url=mofaex.gov.sy')
        ->assertForbidden();

    // Superadmin succeeds with www., path, query, or bare host
    $superadmin = User::factory()->superadmin()->create();

    foreach ([
        'https://www.mofaex.gov.sy/some/deep/path?x=1',
        'mofaex.gov.sy',
        'HTTPS://WWW.MOFAEX.GOV.SY',
    ] as $input) {
        $this->actingAs($superadmin)
            ->getJson('/api/v1/admin/directories/host-lookup?url='.urlencode($input))
            ->assertOk()
            ->assertJsonPath('data.host', 'mofaex.gov.sy')
            ->assertJsonPath('data.found', true)
            ->assertJsonPath('data.total_matches', 6)
            ->assertJsonPath('data.official_entities.0.id', 'mofa')
            ->assertJsonPath('data.gov_apps.0.id', 'mofa-app')
            ->assertJsonPath('data.syrian_sites.0.id', $site->id)
            ->assertJsonPath('data.gov_web_sites.0.slug', 'mofa')
            ->assertJsonPath('data.abroad_resources.0.slug', 'de-mofa-portal')
            ->assertJsonPath('data.phonebook_entries.0.id', 'pb-mofa');
    }

    // Missing url fails validation
    $this->actingAs($superadmin)
        ->getJson('/api/v1/admin/directories/host-lookup')
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['url']);

    // Unmatched host returns clean empty payload
    $this->actingAs($superadmin)
        ->getJson('/api/v1/admin/directories/host-lookup?url=https://unknown-example.sy')
        ->assertOk()
        ->assertJsonPath('data.host', 'unknown-example.sy')
        ->assertJsonPath('data.found', false)
        ->assertJsonPath('data.total_matches', 0);
});

it('audits cross-directory parity drift and passes clean when directories are in parity', function () {
    $superadmin = User::factory()->superadmin()->create();
    $regular = User::factory()->create(['role' => 'user', 'permissions' => ['abroad.edit']]);

    $this->actingAs($regular)
        ->getJson('/api/v1/admin/directories/parity-audit')
        ->assertForbidden();

    // Clean state first
    $this->actingAs($superadmin)
        ->getJson('/api/v1/admin/directories/parity-audit')
        ->assertOk()
        ->assertJsonPath('data.summary', [
            'duplicate_syrian_site_hosts' => 0,
            'missing_gov_web_from_official' => 0,
            'missing_gov_web_from_govapps' => 0,
            'missing_gov_web_from_tracked_sites' => 0,
            'unlinked_abroad_syrian_gov' => 0,
            'orphaned_gov_web_links' => 0,
            'legacy_syofficial_people_entities' => 0,
            'unlinked_promise_speakers' => 0,
            'unlinked_candidates' => 0,
        ]);

    // Seed drift scenarios across every check
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);

    // 1. Active OfficialEntity missing from gov_web_sites
    $moh = OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'moh',
        'name' => 'Ministry of Health',
        'name_ar' => 'وزارة الصحة',
        'socials' => ['website' => 'https://moh.gov.sy'],
        'is_active' => true,
    ]);

    // People category should NOT be flagged as missing gov_web (it is flagged as legacy_syofficial_people_entities)
    $legacyMinister = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'minister-1',
        'name' => 'Minister One',
        'name_ar' => 'الوزير الأول',
        'socials' => ['website' => 'https://minister-one.example.org'],
        'is_active' => true,
    ]);

    // 2. Active SyrianSite duplicating moh root host (flagged) + distinct sub-path (not flagged as duplicate)
    $dupSite = SyrianSite::create([
        'slug' => 'dup-moh',
        'name' => 'وزارة الصحة المكررة',
        'url' => 'https://www.moh.gov.sy/',
        'is_active' => true,
        'sort_order' => 1,
    ]);

    // 3. Active GovApp missing from gov_web_sites
    $app = GovApp::factory()->create([
        'id' => 'ecsc',
        'name' => 'ECSC',
        'name_ar' => 'مركز خدمة المواطن',
        'links' => ['official' => 'https://ecsc.gov.sy'],
        'is_active' => true,
    ]);

    // 4. Active SyrianSite with track_in_gov_web=true missing from gov_web_sites
    $trackedSite = SyrianSite::create([
        'slug' => 'tracked-portal',
        'name' => 'بوابة متابعة',
        'url' => 'https://tracked.example.org',
        'track_in_gov_web' => true,
        'is_active' => true,
        'sort_order' => 2,
    ]);

    // 5. Unlinked AbroadResource with kind=syrian_gov and one matching OfficialEntity host
    $unlinkedGov = AbroadResource::create([
        'slug' => 'unlinked-sy-gov',
        'kind' => 'syrian_gov',
        'name_ar' => 'بوابة حكومية غير مربوطة',
        'url' => 'https://moh.gov.sy/abroad',
        'source_url' => 'https://moh.gov.sy/abroad',
        'verified_at' => '2026-12-01',
        'verified_via' => 'browser',
        'languages' => ['ar'],
        'topics' => ['health'],
        'description_ar' => 'صفحة وزارة الصحة للسوريين في الخارج.',
        'is_active' => true,
    ]);

    // 6. Orphaned GovWebSite links (inactive entity + soft-deleted app + inactive site)
    $inactiveEntity = OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'inactive-ent',
        'name' => 'Inactive Entity',
        'name_ar' => 'جهة متوقفة',
        'socials' => [],
        'is_active' => false,
    ]);

    $deletedApp = GovApp::factory()->create([
        'id' => 'deleted-app',
        'name' => 'Deleted App',
        'name_ar' => 'تطبيق محذوف',
        'links' => [],
        'is_active' => true,
    ]);
    $deletedApp->delete();

    $inactiveSite = SyrianSite::create([
        'slug' => 'inactive-site',
        'name' => 'موقع متوقف',
        'url' => 'https://inactive.example.org',
        'is_active' => false,
        'sort_order' => 3,
    ]);

    $orphanEntityRow = GovWebSite::create([
        'slug' => 'orphan-entity',
        'name_ar' => 'موقع جهة متوقفة',
        'url' => 'https://orphan-entity.gov.sy',
        'canonical_host' => 'orphan-entity.gov.sy',
        'category' => 'ministry',
        'official_entity_id' => $inactiveEntity->id,
        'is_gov_sy' => true,
        'is_active' => true,
        'latest_health_status' => 'unchecked',
    ]);

    $orphanAppRow = GovWebSite::create([
        'slug' => 'orphan-app',
        'name_ar' => 'موقع تطبيق محذوف',
        'url' => 'https://orphan-app.gov.sy',
        'canonical_host' => 'orphan-app.gov.sy',
        'category' => 'govapp',
        'gov_app_id' => $deletedApp->id,
        'is_gov_sy' => true,
        'is_active' => true,
        'latest_health_status' => 'unchecked',
    ]);

    $orphanSiteRow = GovWebSite::create([
        'slug' => 'orphan-site',
        'name_ar' => 'موقع دليل متوقف',
        'url' => 'https://orphan-site.example.org',
        'canonical_host' => 'orphan-site.example.org',
        'category' => 'authority',
        'syrian_site_id' => $inactiveSite->id,
        'is_gov_sy' => false,
        'is_active' => true,
        'latest_health_status' => 'unchecked',
    ]);

    $res = $this->actingAs($superadmin)
        ->getJson('/api/v1/admin/directories/parity-audit')
        ->assertOk();

    expect($res->json('data.summary'))->toBe([
        'duplicate_syrian_site_hosts' => 1,
        'missing_gov_web_from_official' => 1,
        'missing_gov_web_from_govapps' => 1,
        'missing_gov_web_from_tracked_sites' => 2, // dup-moh (.gov.sy) + tracked-portal (track_in_gov_web)
        'unlinked_abroad_syrian_gov' => 1,
        'orphaned_gov_web_links' => 3,
        'legacy_syofficial_people_entities' => 1,
        'unlinked_promise_speakers' => 0,
        'unlinked_candidates' => 0,
    ])
        ->and($res->json('data.duplicate_syrian_site_hosts.0.slug'))->toBe('dup-moh')
        ->and($res->json('data.duplicate_syrian_site_hosts.0.matched_source'))->toBe('official_entity')
        ->and($res->json('data.duplicate_syrian_site_hosts.0.matched_source_id'))->toBe('moh')
        ->and($res->json('data.missing_gov_web_from_official.0.official_entity_id'))->toBe('moh')
        ->and($res->json('data.missing_gov_web_from_govapps.0.gov_app_id'))->toBe('ecsc')
        ->and($res->json('data.unlinked_abroad_syrian_gov.0.slug'))->toBe('unlinked-sy-gov')
        ->and($res->json('data.unlinked_abroad_syrian_gov.0.suggested_official_entity_id'))->toBe('moh');

    $orphanTypes = collect($res->json('data.orphaned_gov_web_links'))->pluck('link_type')->all();
    expect($orphanTypes)->toContain('official_entity', 'gov_app', 'syrian_site');

    // Now resolve every drift item and confirm clean parity
    $dupSite->update(['is_active' => false]);
    $legacyMinister->update(['is_active' => false]);
    $unlinkedGov->update(['official_entity_id' => $moh->id]);
    $orphanEntityRow->update(['is_active' => false]);
    $orphanAppRow->update(['is_active' => false]);
    $orphanSiteRow->update(['is_active' => false]);

    GovWebSite::create([
        'slug' => 'moh-gov',
        'name_ar' => 'وزارة الصحة',
        'url' => 'https://moh.gov.sy',
        'canonical_host' => 'moh.gov.sy',
        'category' => 'ministry',
        'official_entity_id' => $moh->id,
        'is_gov_sy' => true,
        'is_active' => true,
        'latest_health_status' => 'unchecked',
    ]);

    GovWebSite::create([
        'slug' => 'app-ecsc',
        'name_ar' => 'مركز خدمة المواطن',
        'url' => 'https://ecsc.gov.sy',
        'canonical_host' => 'ecsc.gov.sy',
        'category' => 'govapp',
        'gov_app_id' => $app->id,
        'is_gov_sy' => true,
        'is_active' => true,
        'latest_health_status' => 'unchecked',
    ]);

    GovWebSite::create([
        'slug' => 'tracked-portal',
        'name_ar' => 'بوابة متابعة',
        'url' => 'https://tracked.example.org',
        'canonical_host' => 'tracked.example.org',
        'category' => 'authority',
        'syrian_site_id' => $trackedSite->id,
        'is_gov_sy' => false,
        'is_active' => true,
        'latest_health_status' => 'unchecked',
    ]);

    $this->actingAs($superadmin)
        ->getJson('/api/v1/admin/directories/parity-audit')
        ->assertOk()
        ->assertJsonPath('data.summary', [
            'duplicate_syrian_site_hosts' => 0,
            'missing_gov_web_from_official' => 0,
            'missing_gov_web_from_govapps' => 0,
            'missing_gov_web_from_tracked_sites' => 0,
            'unlinked_abroad_syrian_gov' => 0,
            'orphaned_gov_web_links' => 0,
            'legacy_syofficial_people_entities' => 0,
            'unlinked_promise_speakers' => 0,
            'unlinked_candidates' => 0,
        ]);
});

it('runs directory:audit-parity --json and human table output cleanly', function () {
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'mohe',
        'name' => 'MOHE',
        'name_ar' => 'وزارة التعليم العالي',
        'socials' => ['website' => 'https://mohe.gov.sy'],
        'is_active' => true,
    ]);

    $exitCode = Artisan::call('directory:audit-parity', ['--json' => true]);
    expect($exitCode)->toBe(0);

    $decoded = json_decode(Artisan::output(), true);
    expect($decoded)->toBeArray()
        ->and($decoded['summary']['missing_gov_web_from_official'])->toBe(1)
        ->and($decoded['missing_gov_web_from_official'][0]['official_entity_id'])->toBe('mohe');

    $this->artisan('directory:audit-parity')
        ->expectsOutputToContain('mohe.gov.sy')
        ->assertSuccessful();
});

it('scopes lookup-by-host and audit-directory-parity MCP tools strictly to authorized modules and keeps syrian_sites superadmin-only', function () {
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'moct',
        'name' => 'Ministry of Communications',
        'name_ar' => 'وزارة الاتصالات',
        'socials' => ['website' => 'https://moct.gov.sy'],
        'is_active' => true,
    ]);

    $syrianSite = SyrianSite::create([
        'slug' => 'moct-civic-dup',
        'name' => 'الاتصالات (دليل المواقع)',
        'url' => 'https://moct.gov.sy',
        'track_in_gov_web' => true,
        'is_active' => true,
        'sort_order' => 1,
    ]);

    AbroadResource::create([
        'slug' => 'abroad-moct-unlinked',
        'kind' => 'syrian_gov',
        'name_ar' => 'بوابة الاتصالات للمغتربين',
        'url' => 'https://moct.gov.sy/abroad',
        'source_url' => 'https://moct.gov.sy/abroad',
        'verified_at' => '2026-12-01',
        'verified_via' => 'browser',
        'languages' => ['ar'],
        'topics' => ['general'],
        'description_ar' => 'صفحة وزارة الاتصالات للخدمات الإلكترونية للسوريين في الخارج.',
        'is_active' => true,
    ]);

    // 1. Token without any directory capability is denied
    agentToken(capabilityUser([PermissionCatalogue::GUESSWHO_MANAGE]), [PermissionCatalogue::GUESSWHO_MANAGE]);

    expect(toolPayload(callTool(LookupByHostTool::class, ['url' => 'moct.gov.sy'])))->toBeNull()
        ->and(toolPayload(callTool(AuditDirectoryParityTool::class)))->toBeNull();

    // 2. Non-superadmin with abroad.edit (and even civic.sites!) ONLY sees abroad_resources;
    // official_entities and syrian_sites are strictly withheld.
    agentToken(
        capabilityUser([PermissionCatalogue::ABROAD_EDIT, PermissionCatalogue::CIVIC_SITES]),
        [PermissionCatalogue::ABROAD_EDIT, PermissionCatalogue::CIVIC_SITES],
    );

    $abroadLookup = toolPayload(callTool(LookupByHostTool::class, ['url' => 'https://www.moct.gov.sy/services']));
    expect($abroadLookup)->not->toBeNull()
        ->and($abroadLookup['host'])->toBe('moct.gov.sy')
        ->and($abroadLookup['found'])->toBeTrue()
        ->and($abroadLookup['total_matches'])->toBe(1)
        ->and($abroadLookup['abroad_resources'])->toHaveCount(1)
        ->and($abroadLookup['official_entities'])->toBe([])
        ->and($abroadLookup['syrian_sites'])->toBe([]);

    $abroadAudit = toolPayload(callTool(AuditDirectoryParityTool::class));
    expect($abroadAudit)->not->toBeNull()
        ->and($abroadAudit['summary'])->toBe([
            'duplicate_syrian_site_hosts' => 0,
            'missing_gov_web_from_official' => 0,
            'missing_gov_web_from_govapps' => 0,
            'missing_gov_web_from_tracked_sites' => 0,
            'unlinked_abroad_syrian_gov' => 1,
            'orphaned_gov_web_links' => 0,
            'legacy_syofficial_people_entities' => 0,
            'unlinked_promise_speakers' => 0,
            'unlinked_candidates' => 0,
        ])
        ->and($abroadAudit['unlinked_abroad_syrian_gov'][0]['suggested_official_entity_id'])->toBeNull()
        ->and($abroadAudit['duplicate_syrian_site_hosts'])->toBe([])
        ->and($abroadAudit['missing_gov_web_from_tracked_sites'])->toBe([]);

    // 3. Non-superadmin with syofficial.edit + govweb.scan + civic.sites sees official_entities +
    // missing_gov_web_from_official, NEVER syrian_sites!
    agentToken(
        capabilityUser([PermissionCatalogue::SYOFFICIAL_EDIT, PermissionCatalogue::GOVWEB_SCAN, PermissionCatalogue::CIVIC_SITES]),
        [PermissionCatalogue::SYOFFICIAL_EDIT, PermissionCatalogue::GOVWEB_SCAN, PermissionCatalogue::CIVIC_SITES],
    );

    $officialLookup = toolPayload(callTool(LookupByHostTool::class, ['url' => 'https://www.moct.gov.sy/services']));
    expect($officialLookup)->not->toBeNull()
        ->and($officialLookup['found'])->toBeTrue()
        ->and($officialLookup['total_matches'])->toBe(1)
        ->and($officialLookup['official_entities'][0]['id'])->toBe('moct')
        ->and($officialLookup['syrian_sites'])->toBe([])
        ->and($officialLookup['abroad_resources'])->toBe([]);

    $officialAudit = toolPayload(callTool(AuditDirectoryParityTool::class));
    expect($officialAudit['summary']['missing_gov_web_from_official'])->toBe(1)
        ->and($officialAudit['summary']['duplicate_syrian_site_hosts'])->toBe(0)
        ->and($officialAudit['summary']['missing_gov_web_from_tracked_sites'])->toBe(0)
        ->and($officialAudit['summary']['unlinked_abroad_syrian_gov'])->toBe(0);

    // 4. Superadmin token WITHOUT civic.sites respects token ceiling (no syrian_sites)
    $superadmin = User::factory()->superadmin()->create();
    agentToken($superadmin, [PermissionCatalogue::SYOFFICIAL_EDIT]);

    $narrowSuperLookup = toolPayload(callTool(LookupByHostTool::class, ['url' => 'moct.gov.sy']));
    expect($narrowSuperLookup['official_entities'])->toHaveCount(1)
        ->and($narrowSuperLookup['syrian_sites'])->toBe([]);

    // 5. Superadmin token WITH civic.sites + module grants sees syrian_sites and full drift
    agentToken($superadmin, [
        PermissionCatalogue::SYOFFICIAL_EDIT,
        PermissionCatalogue::GOVWEB_SCAN,
        PermissionCatalogue::ABROAD_EDIT,
        PermissionCatalogue::CIVIC_SITES,
    ]);

    $fullSuperLookup = toolPayload(callTool(LookupByHostTool::class, ['url' => 'moct.gov.sy']));
    expect($fullSuperLookup['total_matches'])->toBe(3)
        ->and($fullSuperLookup['syrian_sites'][0]['id'])->toBe($syrianSite->id);

    $fullSuperAudit = toolPayload(callTool(AuditDirectoryParityTool::class));
    expect($fullSuperAudit['summary']['duplicate_syrian_site_hosts'])->toBe(1)
        ->and($fullSuperAudit['summary']['missing_gov_web_from_official'])->toBe(1)
        ->and($fullSuperAudit['summary']['missing_gov_web_from_tracked_sites'])->toBe(1)
        ->and($fullSuperAudit['summary']['unlinked_abroad_syrian_gov'])->toBe(1)
        ->and($fullSuperAudit['unlinked_abroad_syrian_gov'][0]['suggested_official_entity_id'])->toBe('moct');
});

it('supports official_entity_id in abroad MCP tools and syrian_site_id + source_type in GovWeb MCP tools', function () {
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    $entity = OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'mofa-mcp',
        'name' => 'MOFA',
        'name_ar' => 'وزارة الخارجية',
        'socials' => [
            'website' => 'https://mofa-mcp.gov.sy',
            'facebook' => 'https://facebook.com/mofamcp',
        ],
        'is_active' => true,
    ]);

    AbroadCountry::create([
        'slug' => 'turkey',
        'iso2' => 'TR',
        'name_ar' => 'تركيا',
        'name_en' => 'Turkey',
        'sort_order' => 1,
        'is_active' => true,
    ]);

    // 1. Abroad create + update MCP tools accept official_entity_id and nullable reset
    agentToken(
        capabilityUser([PermissionCatalogue::ABROAD_CREATE, PermissionCatalogue::ABROAD_EDIT]),
        [PermissionCatalogue::ABROAD_CREATE, PermissionCatalogue::ABROAD_EDIT],
    );

    $createdAbroad = toolPayload(callTool(CreateAbroadResourceTool::class, [
        'slug' => 'tr-mofa-mcp',
        'country' => 'turkey',
        'official_entity_id' => $entity->id,
        'kind' => 'mission',
        'name_ar' => 'القنصلية السورية',
        'url' => 'https://mofa-mcp.gov.sy/istanbul',
        'languages' => ['ar'],
        'topics' => ['consular'],
        'description_ar' => 'القنصلية السورية العامة لتقديم الخدمات القنصلية.',
    ]));

    expect($createdAbroad['created'])->toBeTrue()
        ->and($createdAbroad['resource']['official_entity_id'])->toBe('mofa-mcp');

    $clearedAbroad = toolPayload(callTool(UpdateAbroadResourceTool::class, [
        'slug' => 'tr-mofa-mcp',
        'official_entity_id' => null,
    ]));

    expect($clearedAbroad['updated'])->toBeTrue()
        ->and($clearedAbroad['resource']['official_entity_id'])->toBeNull();

    // 2. GovWeb tools expose syrian_site_id + source_type and preserve upstream links on partial upsert
    $syrianSite = SyrianSite::create([
        'slug' => 'tax-subportal',
        'name' => 'بوابة فرعية',
        'url' => 'https://sub.tax.gov.sy',
        'track_in_gov_web' => true,
        'is_active' => true,
        'sort_order' => 1,
    ]);

    $schema = app(ListGovWebSitesTool::class)->outputSchema(new JsonSchemaTypeFactory);
    $itemProps = $schema['sites']->toArray()['items']['properties'] ?? [];
    expect(array_keys($itemProps))->toContain('syrian_site_id', 'source_type');

    agentToken(capabilityUser([PermissionCatalogue::GOVWEB_EDIT]), [PermissionCatalogue::GOVWEB_EDIT]);

    $upsertedLinked = toolPayload(callTool(UpsertGovWebSiteTool::class, [
        'slug' => 'tax-subportal',
        'name_ar' => 'بوابة فرعية',
        'url' => 'https://sub.tax.gov.sy',
        'category' => 'authority',
        'syrian_site_id' => $syrianSite->id,
    ]));

    expect($upsertedLinked['created'])->toBeTrue()
        ->and($upsertedLinked['source_type'])->toBe('syrian_site')
        ->and($upsertedLinked['site']['syrian_site_id'])->toBe($syrianSite->id)
        ->and($upsertedLinked['site']['source_type'])->toBe('syrian_site');

    // Partial update of notes_ar / is_active / ministry_slug preserves syrian_site_id, url, and name_ar
    $patchedLinked = toolPayload(callTool(UpsertGovWebSiteTool::class, [
        'slug' => 'tax-subportal',
        'notes_ar' => 'ملاحظة تحريرية محدثة',
        'ministry_slug' => 'finance',
        'is_active' => false,
    ]));

    expect($patchedLinked['created'])->toBeFalse()
        ->and($patchedLinked['source_type'])->toBe('syrian_site')
        ->and($patchedLinked['site']['syrian_site_id'])->toBe($syrianSite->id)
        ->and($patchedLinked['site']['name_ar'])->toBe('بوابة فرعية')
        ->and($patchedLinked['site']['url'])->toBe('https://sub.tax.gov.sy')
        ->and($patchedLinked['site']['notes_ar'])->toBe('ملاحظة تحريرية محدثة')
        ->and($patchedLinked['site']['ministry_slug'])->toBe('finance')
        ->and($patchedLinked['site']['is_active'])->toBeFalse();

    $fetched = toolPayload(callTool(GetGovWebSiteTool::class, ['slug' => 'tax-subportal']));
    expect($fetched['site']['syrian_site_id'])->toBe($syrianSite->id)
        ->and($fetched['site']['source_type'])->toBe('syrian_site');

    $listed = toolPayload(callTool(ListGovWebSitesTool::class));
    expect($listed['sites'][0]['syrian_site_id'])->toBe($syrianSite->id)
        ->and($listed['sites'][0]['source_type'])->toBe('syrian_site');
});
