<?php

use App\Models\AbroadCountry;
use App\Models\GovApp;
use App\Models\GovWebSite;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Models\User;
use App\Services\Abroad\AbroadDirectory;
use App\Services\Civic\CivicEditor;
use App\Services\GovApps\GovAppService;
use App\Services\GovWeb\GovWebService;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Support\Auth\Actor;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    Cache::flush();
});

it('projects active non-people OfficialEntity, standalone GovApp, and non-duplicate SyrianSite rows onto /sites and /api/v1/sites', function () {
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    $universities = OfficialCategory::factory()->create(['id' => 'universities', 'is_active' => true]);
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);
    $inactiveCat = OfficialCategory::factory()->create(['id' => 'archived_bodies', 'is_active' => false]);

    OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'mofa',
        'name' => 'Ministry of Foreign Affairs',
        'name_ar' => 'وزارة الخارجية والمغتربين',
        'description_ar' => 'الموقع الرسمي لوزارة الخارجية.',
        'image' => 'mofa.webp',
        'socials' => ['website' => 'https://www.mofaex.gov.sy/'],
        'order_column' => 1,
        'is_active' => true,
    ]);

    OfficialEntity::factory()->inCategory($universities)->create([
        'id' => 'damascus-uni',
        'name' => 'Damascus University',
        'name_ar' => 'جامعة دمشق',
        'description_ar' => 'أقدم جامعة في سوريا.',
        'image' => SyOfficialDirectoryService::PLACEHOLDER_IMAGE,
        'socials' => ['website' => 'https://damascusuniversity.edu.sy'],
        'order_column' => 2,
        'is_active' => true,
    ]);

    // Excluded: people category
    OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'minister-x',
        'name' => 'Minister X',
        'name_ar' => 'وزير',
        'socials' => ['website' => 'https://minister-x.example.org'],
        'is_active' => true,
    ]);

    // Excluded: inactive category
    OfficialEntity::factory()->inCategory($inactiveCat)->create([
        'id' => 'archived-agency',
        'name' => 'Archived Agency',
        'name_ar' => 'هيئة مؤرشفة',
        'socials' => ['website' => 'https://archived.gov.sy'],
        'is_active' => true,
    ]);

    // Excluded from Source 2 (same host as Source 1 mofa)
    GovApp::factory()->create([
        'id' => 'mofa-app',
        'name' => 'MOFA App',
        'name_ar' => 'تطبيق الخارجية',
        'links' => ['official' => 'https://mofaex.gov.sy'],
        'order_column' => 1,
        'is_active' => true,
    ]);

    // Included from Source 2 (standalone portal host)
    GovApp::factory()->create([
        'id' => 'anjez',
        'name' => 'Anjez Portal',
        'name_ar' => 'منصة أنجز',
        'description_ar' => 'منصة الخدمات الحكومية الإلكترونية.',
        'icon' => 'govapps/anjez/icon.webp',
        'links' => ['official' => 'https://anjez.gov.sy'],
        'order_column' => 2,
        'is_active' => true,
    ]);

    // Redundant legacy SyrianSite matching Source 1 root host -> skipped on projection
    SyrianSite::create([
        'slug' => 'legacy-mofa',
        'name' => 'الخارجية المكررة',
        'url' => 'https://mofaex.gov.sy',
        'category' => 'موقع حكومي',
        'is_active' => true,
        'sort_order' => 1,
    ]);

    // Distinct sub-path on Source 1 host -> emitted
    SyrianSite::create([
        'slug' => 'mofa-missions',
        'name' => 'البعثات الدبلوماسية',
        'url' => 'https://mofaex.gov.sy/diplomatic-missions',
        'category' => 'موقع حكومي',
        'is_active' => true,
        'sort_order' => 2,
    ]);

    // Distinct subdomain -> emitted
    SyrianSite::create([
        'slug' => 'irl-tax',
        'name' => 'بوابة الضرائب الفرعية',
        'url' => 'https://irl.mofaex.gov.sy',
        'category' => 'موقع حكومي',
        'is_active' => true,
        'sort_order' => 3,
    ]);

    $res = $this->getJson('/api/v1/sites')->assertOk();
    assertMatchesContract($res, 'GET', '/v1/sites');

    $items = collect($res->json('data'));
    $slugs = $items->pluck('slug')->all();

    expect($slugs)->toContain('official-mofa', 'official-damascus-uni', 'govapp-anjez', 'mofa-missions', 'irl-tax')
        ->not->toContain('legacy-mofa', 'govapp-mofa-app', 'official-minister-x', 'official-archived-agency');

    $mofa = $items->firstWhere('slug', 'official-mofa');
    expect($mofa['source'])->toBe('official_entity')
        ->and($mofa['source_id'])->toBe('mofa')
        ->and($mofa['id'])->toBeInt()->toBeGreaterThanOrEqual(1_000_000_000)
        ->and($mofa['category'])->toBe('موقع حكومي')
        ->and($mofa['tags'])->toBe(['حكومة', 'وزارة', 'رسمي'])
        ->and($mofa['icon_url'])->toEndWith('/syofficial/entities/mofa.webp');

    $uni = $items->firstWhere('slug', 'official-damascus-uni');
    expect($uni['category'])->toBe('جامعة')
        ->and($uni['tags'])->toBe(['جامعة', 'تعليم عالي', 'رسمي'])
        ->and($uni['icon_url'])->toBeNull();

    $anjez = $items->firstWhere('slug', 'govapp-anjez');
    expect($anjez['source'])->toBe('gov_app')
        ->and($anjez['source_id'])->toBe('anjez')
        ->and($anjez['category'])->toBe('منصة خدمية')
        ->and($anjez['tags'])->toBe(['تطبيق حكومي', 'خدمات إلكترونية', 'رسمي'])
        ->and($anjez['icon_url'])->toEndWith('/govapps/anjez/icon.webp');

    // Detail endpoint resolves projected slugs too
    $showRes = $this->getJson('/api/v1/sites/official-mofa')->assertOk();
    assertMatchesContract($showRes, 'GET', '/v1/sites/{slug}');
    expect($showRes->json('data.source'))->toBe('official_entity');

    // Inertia /sites renders projected sites even if syrian_sites table is emptied
    SyrianSite::query()->delete();
    SyrianSite::forgetPublicCache();

    $this->get('/sites')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Sites/Index')
            ->where('initialWebsites.0.id', 'official-mofa'));
});

it('auto-syncs OfficialEntity, GovApp, and SyrianSite writes into /gov-web while preserving audit history', function () {
    $syOfficial = app(SyOfficialDirectoryService::class);
    $govApps = app(GovAppService::class);
    $civicEditor = app(CivicEditor::class);
    $govWeb = app(GovWebService::class);
    $actor = Actor::system();

    $syOfficial->createCategory($actor, [
        'id' => 'ministries',
        'label_ar' => 'الوزارات',
        'label_en' => 'Ministries',
        'is_active' => true,
    ]);
    $syOfficial->createCategory($actor, [
        'id' => 'ministers',
        'label_ar' => 'الوزراء',
        'label_en' => 'Ministers',
        'is_active' => true,
    ]);

    // People category entity must NOT be synced to gov_web_sites
    $syOfficial->createEntity($actor, [
        'id' => 'person-minister',
        'category_id' => 'ministers',
        'name' => 'Minister',
        'name_ar' => 'وزير',
    ], ['website' => 'https://person.example.org']);

    expect(GovWebSite::query()->where('official_entity_id', 'person-minister')->exists())->toBeFalse();

    // Prime /sites and /abroad caches to confirm SyOfficial mutations flush both
    Cache::put(SyrianSite::CACHE_KEY, ['stale'], 300);
    Cache::put(AbroadDirectory::CACHE_KEY, ['stale'], 300);

    // 1. OfficialEntity create -> auto-creates GovWebSite
    $entity = $syOfficial->createEntity($actor, [
        'id' => 'min-health',
        'category_id' => 'ministries',
        'name' => 'Ministry of Health',
        'name_ar' => 'وزارة الصحة',
    ], ['website' => 'https://www.moh.gov.sy/']);

    expect(Cache::has(SyrianSite::CACHE_KEY))->toBeFalse()
        ->and(Cache::has(AbroadDirectory::CACHE_KEY))->toBeFalse();

    $entitySite = GovWebSite::query()->where('official_entity_id', 'min-health')->firstOrFail();
    expect($entitySite->canonical_host)->toBe('moh.gov.sy')
        ->and($entitySite->is_gov_sy)->toBeTrue()
        ->and($entitySite->is_active)->toBeTrue();

    // Record an audit to verify history survives deactivation & URL change resets latest_*
    $govWeb->recordAudit($actor, $entitySite, [
        'health_status' => 'up',
        'http_status' => 200,
        'overall_score' => 85,
        'automated_score' => 85,
    ]);

    // Updating entity website URL resets latest_* snapshot
    $syOfficial->updateEntity($actor, 'min-health', [], ['website' => 'https://health.gov.sy/']);
    $entitySite->refresh();
    expect($entitySite->canonical_host)->toBe('health.gov.sy')
        ->and($entitySite->latest_audit_id)->toBeNull()
        ->and($entitySite->latest_health_status)->toBe('unchecked')
        ->and($entitySite->audits()->count())->toBe(1);

    // Deactivating entity sets is_active = false without deleting audits
    $syOfficial->setEntityActive($actor, 'min-health', false);
    $entitySite->refresh();
    expect($entitySite->is_active)->toBeFalse()
        ->and($entitySite->audits()->count())->toBe(1);

    // Re-activating entity sets is_active = true again
    $syOfficial->setEntityActive($actor, 'min-health', true);
    expect($entitySite->fresh()->is_active)->toBeTrue();

    // Deactivating category deactivates entity's GovWebSite
    $syOfficial->setCategoryActive($actor, 'ministries', false);
    expect($entitySite->fresh()->is_active)->toBeFalse();
    $syOfficial->setCategoryActive($actor, 'ministries', true);
    expect($entitySite->fresh()->is_active)->toBeTrue();

    // 2. GovApp create / soft-delete / restore auto-syncs GovWebSite and flushes /sites cache
    Cache::put(SyrianSite::CACHE_KEY, ['stale'], 300);
    $govApps->create($actor, [
        'id' => 'ecsc-portal',
        'name' => 'ECSC Portal',
        'name_ar' => 'مركز خدمة المواطن',
        'official_entity_id' => $entity->id,
    ], ['official' => 'https://ecsc.gov.sy']);

    expect(Cache::has(SyrianSite::CACHE_KEY))->toBeFalse();

    $appSite = GovWebSite::query()->where('gov_app_id', 'ecsc-portal')->firstOrFail();
    expect($appSite->is_active)->toBeTrue()
        ->and($appSite->category)->toBe('govapp');

    $govApps->delete($actor, 'ecsc-portal');
    expect($appSite->fresh()->is_active)->toBeFalse();

    $govApps->restore($actor, 'ecsc-portal');
    expect($appSite->fresh()->is_active)->toBeTrue();

    // 3. SyrianSite create with track_in_gov_web=true on non-.gov.sy domain -> auto-tracks with syrian_site_id
    $site = $civicEditor->createSite($actor, [
        'name' => 'بوابة الخدمات غير الحكومية',
        'url' => 'https://portal.example.org',
        'track_in_gov_web' => true,
        'is_active' => true,
    ]);

    $trackedSite = GovWebSite::query()->where('syrian_site_id', $site->id)->firstOrFail();
    expect($trackedSite->canonical_host)->toBe('portal.example.org')
        ->and($trackedSite->is_gov_sy)->toBeFalse()
        ->and($trackedSite->is_active)->toBeTrue();

    // Untracking deactivates the GovWebSite row
    $civicEditor->updateSite($actor, $site, ['track_in_gov_web' => false]);
    expect($trackedSite->fresh()->is_active)->toBeFalse();

    // Re-enabling tracking reactivates it, then deleting SyrianSite deactivates before nullOnDelete
    $civicEditor->updateSite($actor, $site, ['track_in_gov_web' => true]);
    expect($trackedSite->fresh()->is_active)->toBeTrue();

    $civicEditor->deleteSite($actor, $site);
    expect($trackedSite->fresh()->is_active)->toBeFalse()
        ->and($trackedSite->fresh()->syrian_site_id)->toBeNull();
});

it('inherits live social channels for /abroad resources linked to an active OfficialEntity', function () {
    $syOfficial = app(SyOfficialDirectoryService::class);
    $actor = Actor::system();

    AbroadCountry::create([
        'slug' => 'germany',
        'iso2' => 'DE',
        'name_ar' => 'ألمانيا',
        'name_en' => 'Germany',
        'sort_order' => 1,
        'is_active' => true,
    ]);

    $syOfficial->createCategory($actor, [
        'id' => 'embassies',
        'label_ar' => 'السفارات',
        'label_en' => 'Embassies',
        'is_active' => true,
    ]);

    $syOfficial->createEntity($actor, [
        'id' => 'embassy-berlin',
        'category_id' => 'embassies',
        'name' => 'Syrian Embassy in Berlin',
        'name_ar' => 'السفارة السورية في برلين',
    ], [
        'website' => 'https://berlin.mofaex.gov.sy',
        'facebook' => 'https://facebook.com/syrianembassyberlin',
        'x' => 'https://x.com/syembassyberlin',
        'telegram_secondary' => 'https://t.me/syembassyberlin',
    ]);

    $creator = User::factory()->create(['role' => 'user', 'permissions' => ['abroad.create', 'abroad.edit']]);

    // Invalid official_entity_id is refused
    $this->actingAs($creator)
        ->postJson('/api/v1/admin/abroad/resources', [
            'slug' => 'de-embassy-invalid',
            'country' => 'germany',
            'official_entity_id' => 'does-not-exist',
            'kind' => 'mission',
            'name_ar' => 'السفارة السورية في برلين',
            'url' => 'https://mofaex.gov.sy/diplomatic-missions',
            'languages' => ['ar', 'de'],
            'topics' => ['consular'],
            'description_ar' => 'السفارة السورية الرسمية في جمهورية ألمانيا الاتحادية.',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['official_entity_id']);

    // Valid link inherits channels live (excluding website, mapping x -> twitter, *_secondary -> base)
    $created = $this->actingAs($creator)
        ->postJson('/api/v1/admin/abroad/resources', [
            'slug' => 'de-embassy-berlin',
            'country' => 'germany',
            'official_entity_id' => 'embassy-berlin',
            'kind' => 'mission',
            'name_ar' => 'السفارة السورية في برلين',
            'url' => 'https://mofaex.gov.sy/diplomatic-missions',
            'languages' => ['ar', 'de'],
            'topics' => ['consular'],
            'description_ar' => 'السفارة السورية الرسمية في جمهورية ألمانيا الاتحادية.',
            'channels' => [
                ['platform' => 'facebook', 'url' => 'https://facebook.com/stale-stored'],
            ],
        ])
        ->assertCreated()
        ->assertJsonPath('data.official_entity_id', 'embassy-berlin');
    assertMatchesContract($created, 'POST', '/v1/admin/abroad/resources');

    $publicRes = $this->getJson('/api/v1/abroad/resources?country=germany')
        ->assertOk();

    $resource = collect($publicRes->json('data'))->firstWhere('slug', 'de-embassy-berlin');
    expect($resource['official_entity_id'])->toBe('embassy-berlin')
        ->and($resource['channels'])->toBe([
            ['platform' => 'facebook', 'url' => 'https://facebook.com/syrianembassyberlin'],
            ['platform' => 'twitter', 'url' => 'https://x.com/syembassyberlin'],
            ['platform' => 'telegram', 'url' => 'https://t.me/syembassyberlin'],
        ]);

    // Updating OfficialEntity socials updates /abroad live after cache flush
    $syOfficial->updateEntity($actor, 'embassy-berlin', [], [
        'website' => 'https://berlin.mofaex.gov.sy',
        'instagram' => 'https://instagram.com/syembassyberlin',
    ]);

    $updatedPublic = app(AbroadDirectory::class)->resources('germany');
    expect($updatedPublic[0]['channels'])->toBe([
        ['platform' => 'instagram', 'url' => 'https://instagram.com/syembassyberlin'],
    ]);

    // Deactivating the entity falls back to stored channels
    $syOfficial->setEntityActive($actor, 'embassy-berlin', false);
    $fallbackPublic = app(AbroadDirectory::class)->resources('germany');
    expect($fallbackPublic[0]['channels'])->toBe([
        ['platform' => 'facebook', 'url' => 'https://facebook.com/stale-stored'],
    ]);
});

it('refuses creating or repointing active SyrianSite rows onto projected root hosts while allowing subdomains, sub-paths, and legacy edits', function () {
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'syriantax',
        'name' => 'Syrian Tax Authority',
        'name_ar' => 'الهيئة العامة للضرائب والرسوم',
        'socials' => ['website' => 'https://syriantax.gov.sy'],
        'is_active' => true,
    ]);

    GovApp::factory()->create([
        'id' => 'anjez',
        'name' => 'Anjez',
        'name_ar' => 'أنجز',
        'links' => ['official' => 'https://anjez.gov.sy/'],
        'is_active' => true,
    ]);

    $superadmin = User::factory()->superadmin()->create();
    $editor = app(CivicEditor::class);
    $actor = Actor::system();

    // 1. Duplicate of OfficialEntity root host -> HTTP 422 naming official_entity:syriantax
    $this->actingAs($superadmin)
        ->postJson('/api/v1/admin/sites', [
            'name' => 'الضرائب المكرر',
            'url' => 'https://www.syriantax.gov.sy/',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['url'])
        ->assertSee('official_entity:syriantax', escape: false);

    // 2. Duplicate of GovApp root host -> HTTP 422 naming gov_app:anjez
    $this->actingAs($superadmin)
        ->postJson('/api/v1/admin/sites', [
            'name' => 'أنجز المكرر',
            'url' => 'https://anjez.gov.sy',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['url'])
        ->assertSee('gov_app:anjez', escape: false);

    // 3. Distinct subdomain is ALLOWED
    $subdomainSite = $editor->createSite($actor, [
        'name' => 'بوابة كبار المكلفين',
        'url' => 'https://irl.syriantax.gov.sy',
        'official_entity_id' => 'syriantax',
        'is_active' => true,
    ]);
    expect($subdomainSite->canonical_host)->toBe('irl.syriantax.gov.sy')
        ->and($subdomainSite->official_entity_id)->toBe('syriantax');

    // 4. Distinct meaningful sub-path is ALLOWED
    $subPathSite = $editor->createSite($actor, [
        'name' => 'نماذج الضرائب',
        'url' => 'https://syriantax.gov.sy/forms',
        'is_active' => true,
    ]);
    expect($subPathSite->canonical_host)->toBe('syriantax.gov.sy');

    // 5. Updating a pre-existing legacy duplicate row WITHOUT changing URL is ALLOWED
    $legacyDuplicate = SyrianSite::create([
        'slug' => 'legacy-tax',
        'name' => 'موقع قديم',
        'url' => 'https://syriantax.gov.sy/',
        'is_active' => true,
        'sort_order' => 5,
    ]);
    $deactivated = $editor->updateSite($actor, $legacyDuplicate, ['is_active' => false]);
    expect($deactivated->is_active)->toBeFalse();

    // 6. Changing URL of an active site to a projected root host is REFUSED
    expect(fn () => $editor->updateSite($actor, $subdomainSite, ['url' => 'https://syriantax.gov.sy/']))
        ->toThrow(ValidationException::class);
});

it('deduplicates redundant active syrian_sites rows idempotently via sites:deduplicate-projected', function () {
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    $entity = OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'gaca',
        'name' => 'GACA',
        'name_ar' => 'الهيئة العامة للطيران المدني',
        'socials' => ['website' => 'https://gaca.gov.sy'],
        'is_active' => true,
    ]);

    $redundant = SyrianSite::create([
        'slug' => 'gaca-legacy',
        'name' => 'الطيران المدني',
        'url' => 'https://www.gaca.gov.sy/',
        'is_active' => true,
        'sort_order' => 1,
    ]);

    $distinctSubPath = SyrianSite::create([
        'slug' => 'gaca-permits',
        'name' => 'تصاريح الطيران',
        'url' => 'https://gaca.gov.sy/permits',
        'is_active' => true,
        'sort_order' => 2,
    ]);

    // Pre-existing GovWebSite owned by the legacy SyrianSite (with audit history to preserve)
    $govWebRow = GovWebSite::create([
        'slug' => 'gaca-legacy',
        'name_ar' => 'الطيران المدني',
        'url' => 'https://www.gaca.gov.sy/',
        'canonical_host' => 'gaca.gov.sy',
        'category' => 'authority',
        'syrian_site_id' => $redundant->id,
        'is_gov_sy' => true,
        'is_active' => true,
        'latest_health_status' => 'unchecked',
    ]);

    // 1. Dry-run does not modify anything
    $this->artisan('sites:deduplicate-projected')
        ->expectsOutputToContain('gaca-legacy')
        ->expectsOutputToContain('official_entity:gaca')
        ->assertSuccessful();

    expect($redundant->fresh()->is_active)->toBeTrue()
        ->and($distinctSubPath->fresh()->is_active)->toBeTrue();

    // 2. --apply deactivates redundant row, preserves distinct sub-path, and transfers GovWebSite ownership
    Cache::put(SyrianSite::CACHE_KEY, ['stale'], 300);

    $this->artisan('sites:deduplicate-projected', ['--apply' => true])
        ->expectsOutputToContain('Deactivated 1 redundant syrian_sites row(s)')
        ->assertSuccessful();

    expect($redundant->fresh()->is_active)->toBeFalse()
        ->and($distinctSubPath->fresh()->is_active)->toBeTrue()
        ->and(Cache::has(SyrianSite::CACHE_KEY))->toBeFalse();

    $govWebRow->refresh();
    expect($govWebRow->syrian_site_id)->toBeNull()
        ->and($govWebRow->official_entity_id)->toBe($entity->id)
        ->and($govWebRow->is_active)->toBeTrue();

    // 3. Running --apply a second time is an idempotent no-op
    $this->artisan('sites:deduplicate-projected', ['--apply' => true])
        ->expectsOutputToContain('No redundant active syrian_sites rows found.')
        ->assertSuccessful();
});
