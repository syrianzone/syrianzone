<?php

use App\Exceptions\Directories\DirectoryActionException;
use App\Models\AbroadCountry;
use App\Models\GovApp;
use App\Models\GovWebSite;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Models\User;
use App\Services\Abroad\AbroadDirectory;
use App\Services\Civic\CivicEditor;
use App\Services\Directories\SquareWebpImageService;
use App\Services\ExternalData\ExternalSheetCache;
use App\Services\GovApps\GovAppService;
use App\Services\GovWeb\GovWebAutoSync;
use App\Services\GovWeb\GovWebService;
use App\Services\Phonebook\PhonebookCache;
use App\Services\Sites\SyrianSitesDirectory;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Support\Auth\Actor;
use Illuminate\Contracts\Cache\Lock;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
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

    // People category entity must NOT be synced to gov_web_sites (inserted directly as a legacy row, since createEntity guards people categories)
    $personMinister = OfficialEntity::query()->create([
        'id' => 'person-minister',
        'category_id' => 'ministers',
        'name' => 'Minister',
        'name_ar' => 'وزير',
        'socials' => ['website' => 'https://person.example.org'],
        'is_active' => true,
        'order_column' => 1,
    ]);
    $govWeb->syncFromDirectories($actor);

    expect(GovWebSite::query()->where('official_entity_id', $personMinister->id)->exists())->toBeFalse();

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

it('reserves existing curated syrian_sites slugs before projected slugs and preserves path case sensitivity', function () {
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);

    // Pre-existing curated site already owns slug "official-health" on a distinct domain
    SyrianSite::create([
        'slug' => 'official-health',
        'name' => 'دليل الصحة المجتمعي',
        'url' => 'https://community-health.example.org',
        'is_active' => true,
        'sort_order' => 1,
    ]);

    // Inactive stored site reserving "govapp-anjez"
    SyrianSite::create([
        'slug' => 'govapp-anjez',
        'name' => 'أنجز القديم',
        'url' => 'https://legacy-anjez.example.org',
        'is_active' => false,
        'sort_order' => 2,
    ]);

    // Adding an OfficialEntity with id "health" must NOT hijack "official-health"
    OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'health',
        'name' => 'Ministry of Health',
        'name_ar' => 'وزارة الصحة',
        'socials' => ['website' => 'https://moh.gov.sy/Portal'],
        'order_column' => 1,
        'is_active' => true,
    ]);

    GovApp::factory()->create([
        'id' => 'anjez',
        'name' => 'Anjez',
        'name_ar' => 'أنجز',
        'links' => ['official' => 'https://anjez.gov.sy'],
        'order_column' => 1,
        'is_active' => true,
    ]);

    // Case-sensitive path on same host (/portal vs /Portal) must NOT be treated as duplicate
    SyrianSite::create([
        'slug' => 'moh-lowercase-portal',
        'name' => 'بوابة فرعية بحروف صغيرة',
        'url' => 'https://moh.gov.sy/portal',
        'is_active' => true,
        'sort_order' => 3,
    ]);

    $items = collect($this->getJson('/api/v1/sites')->assertOk()->json('data'));

    $curated = $items->firstWhere('slug', 'official-health');
    $projectedEntity = $items->firstWhere('source_id', 'health');
    $projectedApp = $items->firstWhere('source_id', 'anjez');
    $caseVariant = $items->firstWhere('slug', 'moh-lowercase-portal');

    expect($curated)->not->toBeNull()
        ->and($curated['source'])->toBe('site')
        ->and($projectedEntity['slug'])->toBe('official-health-2')
        ->and($projectedApp['slug'])->toBe('govapp-anjez-2')
        ->and($caseVariant)->not->toBeNull()
        ->and($caseVariant['url'])->toBe('https://moh.gov.sy/portal');
});

it('returns an empty /sites list instead of falling back to the Google Sheet when managed rows exist but are all hidden', function () {
    SyrianSite::create([
        'slug' => 'hidden-only-site',
        'name' => 'موقع مخفي',
        'url' => 'https://hidden.example.org',
        'is_active' => false,
        'sort_order' => 1,
    ]);

    // Prime the external sheet cache so a fallback would immediately surface it
    ExternalSheetCache::write(ExternalSheetCache::SITES, [
        [
            'id' => 'sheet-fallback-row',
            'name' => 'صف من غوغل شيت',
            'url' => 'https://sheet.example.org',
            'type' => 'عام',
            'description' => 'لا يجب أن يظهر',
            'tags' => [],
            'icon_url' => null,
        ],
    ]);

    $this->get('/sites')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Sites/Index')
            ->where('initialWebsites', []));
});

it('exposes stored_channels separately from resolved channels in AbroadPresenter and preserves manual channels on unlink', function () {
    $syOfficial = app(SyOfficialDirectoryService::class);
    $actor = Actor::system();

    AbroadCountry::create([
        'slug' => 'france',
        'iso2' => 'FR',
        'name_ar' => 'فرنسا',
        'name_en' => 'France',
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
        'id' => 'embassy-paris',
        'category_id' => 'embassies',
        'name' => 'Syrian Embassy in Paris',
        'name_ar' => 'السفارة السورية في باريس',
    ], [
        'website' => 'https://paris.mofaex.gov.sy',
        'facebook' => 'https://facebook.com/syembassyparis',
        'linkedin' => 'https://linkedin.com/company/syembassyparis',
    ]);

    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['abroad.create', 'abroad.edit']]);
    $manualChannels = [
        ['platform' => 'telegram', 'url' => 'https://t.me/manualparis'],
    ];

    $created = $this->actingAs($editor)
        ->postJson('/api/v1/admin/abroad/resources', [
            'slug' => 'fr-embassy-paris',
            'country' => 'france',
            'official_entity_id' => 'embassy-paris',
            'kind' => 'mission',
            'name_ar' => 'السفارة السورية في باريس',
            'url' => 'https://paris.mofaex.gov.sy',
            'languages' => ['ar', 'fr'],
            'topics' => ['consular'],
            'description_ar' => 'السفارة السورية الرسمية في الجمهورية الفرنسية.',
            'channels' => $manualChannels,
        ])
        ->assertCreated();

    expect($created->json('data.channels'))->toBe([
        ['platform' => 'facebook', 'url' => 'https://facebook.com/syembassyparis'],
        ['platform' => 'linkedin', 'url' => 'https://linkedin.com/company/syembassyparis'],
    ])
        ->and($created->json('data.stored_channels'))->toBe($manualChannels);

    // Unlinking official_entity_id without touching channels restores stored manual channels cleanly
    $unlinked = $this->actingAs($editor)
        ->putJson('/api/v1/admin/abroad/resources/fr-embassy-paris', [
            'official_entity_id' => null,
        ])
        ->assertOk();

    expect($unlinked->json('data.official_entity_id'))->toBeNull()
        ->and($unlinked->json('data.channels'))->toBe($manualChannels)
        ->and($unlinked->json('data.stored_channels'))->toBe($manualChannels);
});

it('handles GovWebAutoSync ownership, subportal deactivation, app sharing/moves, inactive rows, deterministic winners, ID reuse, category moves, manual check invalidation, and locked partial upserts', function () {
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
        'id' => 'archived_cat',
        'label_ar' => 'تصنيف متوقف',
        'label_en' => 'Archived Category',
        'is_active' => false,
    ]);

    // --- 5a: Subportal linked to an OfficialEntity (attribution) MUST deactivate on hide/delete ---
    $syOfficial->createEntity($actor, [
        'id' => 'moh-attr',
        'category_id' => 'ministries',
        'name' => 'MOH',
        'name_ar' => 'وزارة الصحة',
    ], ['website' => 'https://moh-attr.gov.sy/']);

    $subportal = $civicEditor->createSite($actor, [
        'name' => 'بوابة اللقاحات',
        'url' => 'https://vaccines.moh-attr.gov.sy/',
        'official_entity_id' => 'moh-attr',
        'track_in_gov_web' => true,
        'is_active' => true,
    ]);

    $subGovWeb = GovWebSite::query()->where('syrian_site_id', $subportal->id)->firstOrFail();
    expect($subGovWeb->official_entity_id)->toBe('moh-attr')
        ->and($subGovWeb->is_active)->toBeTrue();

    // Hiding subportal deactivates its GovWeb row even though official_entity_id is set
    $civicEditor->updateSite($actor, $subportal, ['is_active' => false]);
    expect($subGovWeb->fresh()->is_active)->toBeFalse();

    // Reactivate, then permanently delete -> deactivates AND detaches syrian_site_id
    $civicEditor->updateSite($actor, $subportal, ['is_active' => true]);
    expect($subGovWeb->fresh()->is_active)->toBeTrue();

    $civicEditor->deleteSite($actor, $subportal);
    expect($subGovWeb->fresh()->is_active)->toBeFalse()
        ->and($subGovWeb->fresh()->syrian_site_id)->toBeNull();

    // --- 5b & 5d: App sharing a SyrianSite-owned row preserves URL, keeps row active on app deactivate, detaches on host move ---
    $sharedSite = $civicEditor->createSite($actor, [
        'name' => 'بوابة مشتركة',
        'url' => 'https://shared-portal.example.org/home',
        'track_in_gov_web' => true,
        'is_active' => true,
    ]);
    $sharedGovWeb = GovWebSite::query()->where('syrian_site_id', $sharedSite->id)->firstOrFail();

    $govApps->create($actor, [
        'id' => 'shared-app',
        'name' => 'Shared App',
        'name_ar' => 'تطبيق مشترك',
    ], ['official' => 'https://shared-portal.example.org/app']);

    // Bulk sync must NOT ping-pong the SyrianSite row's URL with the app's URL
    $govWeb->syncFromDirectories($actor);
    $govWeb->syncFromDirectories($actor);
    $sharedGovWeb->refresh();
    expect($sharedGovWeb->gov_app_id)->toBe('shared-app')
        ->and($sharedGovWeb->url)->toBe('https://shared-portal.example.org/home')
        ->and($sharedGovWeb->is_active)->toBeTrue();

    // Deactivating the app detaches gov_app_id and keeps the SyrianSite row active
    $govApps->setActive($actor, 'shared-app', false);
    $sharedGovWeb->refresh();
    expect($sharedGovWeb->gov_app_id)->toBeNull()
        ->and($sharedGovWeb->is_active)->toBeTrue();

    // Re-activating re-attaches, then moving the app to a different host detaches without touching SyrianSite URL
    $govApps->setActive($actor, 'shared-app', true);
    expect($sharedGovWeb->fresh()->gov_app_id)->toBe('shared-app');

    $govApps->update($actor, 'shared-app', [], ['official' => 'https://dedicated-app.example.org/']);
    $sharedGovWeb->refresh();
    $movedAppRow = GovWebSite::query()->where('gov_app_id', 'shared-app')->firstOrFail();
    expect($sharedGovWeb->gov_app_id)->toBeNull()
        ->and($sharedGovWeb->url)->toBe('https://shared-portal.example.org/home')
        ->and($sharedGovWeb->is_active)->toBeTrue()
        ->and($movedAppRow->id)->not->toBe($sharedGovWeb->id)
        ->and($movedAppRow->canonical_host)->toBe('dedicated-app.example.org')
        ->and($movedAppRow->is_active)->toBeTrue();

    // --- 5c: Active GovApp must NEVER attach to an inactive GovWebSite row ---
    $syOfficial->createEntity($actor, [
        'id' => 'dormant-ent',
        'category_id' => 'ministries',
        'name' => 'Dormant',
        'name_ar' => 'جهة متوقفة',
    ], ['website' => 'https://dormant.gov.sy/']);
    $syOfficial->setEntityActive($actor, 'dormant-ent', false);
    $dormantRow = GovWebSite::query()->where('official_entity_id', 'dormant-ent')->firstOrFail();
    expect($dormantRow->is_active)->toBeFalse();

    $govApps->create($actor, [
        'id' => 'live-app-on-dormant',
        'name' => 'Live App',
        'name_ar' => 'تطبيق نشط',
    ], ['official' => 'https://dormant.gov.sy/app']);

    $dormantRow->refresh();
    $liveAppRow = GovWebSite::query()->where('gov_app_id', 'live-app-on-dormant')->firstOrFail();
    expect($dormantRow->is_active)->toBeFalse()
        ->and($dormantRow->gov_app_id)->toBeNull()
        ->and($liveAppRow->id)->not->toBe($dormantRow->id)
        ->and($liveAppRow->is_active)->toBeTrue()
        ->and($liveAppRow->category)->toBe('govapp');

    // --- 5e: Two tracked SyrianSites on same host use deterministic winner without hijacking ---
    $winnerSite = $civicEditor->createSite($actor, [
        'name' => 'الفائز',
        'url' => 'https://multi-host.example.org/first',
        'track_in_gov_web' => true,
        'sort_order' => 1,
        'is_active' => true,
    ]);
    $winnerRow = GovWebSite::query()->where('syrian_site_id', $winnerSite->id)->firstOrFail();
    $govWeb->recordAudit($actor, $winnerRow, [
        'health_status' => 'up',
        'http_status' => 200,
        'overall_score' => 90,
        'automated_score' => 90,
    ]);

    $loserSite = $civicEditor->createSite($actor, [
        'name' => 'الثاني',
        'url' => 'https://multi-host.example.org/second',
        'track_in_gov_web' => true,
        'sort_order' => 2,
        'is_active' => true,
    ]);
    $govWeb->syncFromDirectories($actor);

    $winnerRow->refresh();
    expect($winnerRow->syrian_site_id)->toBe($winnerSite->id)
        ->and($winnerRow->url)->toBe('https://multi-host.example.org/first')
        ->and($winnerRow->latest_health_status)->toBe('up')
        ->and(GovWebSite::query()->where('syrian_site_id', $loserSite->id)->where('is_active', true)->exists())->toBeFalse();

    // --- 5f: OfficialEntity adding root URL must NOT hijack a SyrianSite subportal's row/history ---
    $subportalBeforeEntity = $civicEditor->createSite($actor, [
        'name' => 'بوابة فرعية قبل الوزارة',
        'url' => 'https://root-vs-sub.gov.sy/services',
        'track_in_gov_web' => true,
        'is_active' => true,
    ]);
    $subRowBeforeEntity = GovWebSite::query()->where('syrian_site_id', $subportalBeforeEntity->id)->firstOrFail();
    $govWeb->recordAudit($actor, $subRowBeforeEntity, [
        'health_status' => 'up',
        'http_status' => 200,
        'overall_score' => 77,
        'automated_score' => 77,
    ]);

    $syOfficial->createEntity($actor, [
        'id' => 'root-ministry',
        'category_id' => 'ministries',
        'name' => 'Root Ministry',
        'name_ar' => 'الوزارة الرئيسية',
    ], ['website' => 'https://root-vs-sub.gov.sy/']);

    $subRowBeforeEntity->refresh();
    $rootEntityRow = GovWebSite::query()->where('official_entity_id', 'root-ministry')->firstOrFail();
    expect($rootEntityRow->id)->not->toBe($subRowBeforeEntity->id)
        ->and($rootEntityRow->url)->toBe('https://root-vs-sub.gov.sy/')
        ->and($subRowBeforeEntity->syrian_site_id)->toBe($subportalBeforeEntity->id)
        ->and($subRowBeforeEntity->url)->toBe('https://root-vs-sub.gov.sy/services')
        ->and($subRowBeforeEntity->audits()->count())->toBe(1);

    // --- 5g: Deleted entity ID reuse creates a fresh GovWeb row instead of inheriting old checks/audits ---
    $syOfficial->createEntity($actor, [
        'id' => 'reused-id',
        'category_id' => 'ministries',
        'name' => 'Old Entity',
        'name_ar' => 'جهة قديمة',
    ], ['website' => 'https://reused-id.gov.sy/']);
    $oldReusedRow = GovWebSite::query()->where('official_entity_id', 'reused-id')->firstOrFail();
    $govWeb->updateManualChecks($actor, $oldReusedRow, [
        ['rule_id' => 'cnt-manual-freshness', 'status' => 'pass', 'note_ar' => 'قديم'],
    ]);
    $govWeb->recordAudit($actor, $oldReusedRow, [
        'health_status' => 'up',
        'http_status' => 200,
        'overall_score' => 92,
        'automated_score' => 92,
    ]);

    $syOfficial->deleteEntity($actor, 'reused-id');
    $oldReusedRow->refresh();
    expect($oldReusedRow->is_active)->toBeFalse()
        ->and($oldReusedRow->official_entity_id)->toBeNull()
        ->and($oldReusedRow->audits()->count())->toBe(1);

    $syOfficial->createEntity($actor, [
        'id' => 'reused-id',
        'category_id' => 'ministries',
        'name' => 'Brand New Entity',
        'name_ar' => 'جهة جديدة',
    ], ['website' => 'https://reused-id.gov.sy/']);

    $newReusedRow = GovWebSite::query()->where('official_entity_id', 'reused-id')->firstOrFail();
    expect($newReusedRow->id)->not->toBe($oldReusedRow->id)
        ->and($newReusedRow->manual_checks)->toBeNull()
        ->and($newReusedRow->latest_health_status)->toBe('unchecked')
        ->and($newReusedRow->is_active)->toBeTrue();

    // --- 5h: Moving entity between active and inactive categories updates /gov-web accurately ---
    $syOfficial->updateEntity($actor, 'reused-id', ['category_id' => 'archived_cat']);
    expect($newReusedRow->fresh()->is_active)->toBeFalse();

    $syOfficial->updateEntity($actor, 'reused-id', ['category_id' => 'ministries']);
    expect($newReusedRow->fresh()->is_active)->toBeTrue();

    // --- 5i: Manual checks from an old URL do NOT apply after URL change ---
    $govWeb->recordAudit($actor, $newReusedRow, [
        'health_status' => 'up',
        'http_status' => 200,
        'rule_results' => [
            ['rule_id' => 'id-gov-sy-domain', 'status' => 'pass'],
            ['rule_id' => 'sec-tls-valid', 'status' => 'pass'],
            ['rule_id' => 'a11y-rtl-dir', 'status' => 'pass'],
            ['rule_id' => 'cnt-real-content', 'status' => 'pass'],
        ],
    ]);
    $govWeb->updateManualChecks($actor, $newReusedRow, [
        ['rule_id' => 'cnt-manual-freshness', 'status' => 'fail', 'note_ar' => 'قديم على الرابط السابق'],
    ]);
    expect($newReusedRow->fresh()->latest_score)->toBeLessThan(100);

    $syOfficial->updateEntity($actor, 'reused-id', [], ['website' => 'https://reused-v2.gov.sy/']);
    $newReusedRow->refresh();
    expect($newReusedRow->manual_checks)->toBeNull()
        ->and($newReusedRow->audits()->count())->toBe(1);

    $showAfterUrlChange = $govWeb->showPayload($newReusedRow->slug);
    $freshnessRule = collect($showAfterUrlChange['rule_breakdown'])->firstWhere('id', 'cnt-manual-freshness');
    expect($freshnessRule['source'])->toBe('manual_pending')
        ->and($freshnessRule['status'])->toBe('unverified');

    $newAudit = $govWeb->recordAudit($actor, $newReusedRow, [
        'health_status' => 'up',
        'http_status' => 200,
        'rule_results' => [
            ['rule_id' => 'id-gov-sy-domain', 'status' => 'pass'],
            ['rule_id' => 'sec-tls-valid', 'status' => 'pass'],
            ['rule_id' => 'a11y-rtl-dir', 'status' => 'pass'],
            ['rule_id' => 'cnt-real-content', 'status' => 'pass'],
        ],
    ]);
    expect($newAudit->overall_score)->toBe(100);

    // --- 5k: Partial upsertSite resolves omitted fields from locked row, preserving concurrent edits ---
    $staleCopy = GovWebSite::query()->whereKey($newReusedRow->id)->firstOrFail();

    // Simulate a concurrent edit to url, name_ar, and is_active in the database
    GovWebSite::query()->whereKey($newReusedRow->id)->update([
        'name_ar' => 'اسم محدّث بالتوازي',
        'url' => 'https://concurrent-update.gov.sy/',
        'canonical_host' => 'concurrent-update.gov.sy',
        'is_active' => false,
    ]);

    $patched = $govWeb->upsertSite($actor, $staleCopy, [
        'notes_ar' => 'ملاحظة تحريرية فقط',
    ]);

    expect($patched->notes_ar)->toBe('ملاحظة تحريرية فقط')
        ->and($patched->name_ar)->toBe('اسم محدّث بالتوازي')
        ->and($patched->url)->toBe('https://concurrent-update.gov.sy/')
        ->and($patched->is_active)->toBeFalse();
});

it('preserves source and source_id in Inertia /sites rows, prevents sheet fallback after soft-deleting last GovApp, and tolerates cache-put failures', function () {
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'mofa-inertia',
        'name' => 'MOFA',
        'name_ar' => 'وزارة الخارجية',
        'socials' => ['website' => 'https://mofa-inertia.gov.sy/'],
        'order_column' => 1,
        'is_active' => true,
    ]);

    GovApp::factory()->create([
        'id' => 'standalone-app',
        'name' => 'Standalone Portal',
        'name_ar' => 'منصة مستقلة',
        'links' => ['official' => 'https://standalone-app.gov.sy/'],
        'order_column' => 1,
        'is_active' => true,
    ]);

    $curated = SyrianSite::create([
        'slug' => 'curated-portal',
        'name' => 'موقع منسق',
        'url' => 'https://curated.example.org/',
        'is_active' => true,
        'sort_order' => 1,
    ]);

    // 1. Inertia /sites preserves source and source_id on all three source kinds
    $this->get('/sites')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Sites/Index')
            ->has('initialWebsites', 3)
            ->where('initialWebsites.0.id', 'curated-portal')
            ->where('initialWebsites.0.source', 'site')
            ->where('initialWebsites.0.source_id', (string) $curated->id)
            ->where('initialWebsites.1.id', 'official-mofa-inertia')
            ->where('initialWebsites.1.source', 'official_entity')
            ->where('initialWebsites.1.source_id', 'mofa-inertia')
            ->where('initialWebsites.2.id', 'govapp-standalone-app')
            ->where('initialWebsites.2.source', 'gov_app')
            ->where('initialWebsites.2.source_id', 'standalone-app'));

    // 2. Soft-deleting the last standalone GovApp must NOT restore legacy Google Sheet fallback
    SyrianSite::query()->delete();
    OfficialEntity::query()->delete();
    app(GovAppService::class)->delete(Actor::system(), 'standalone-app');
    SyrianSite::forgetPublicCache();

    ExternalSheetCache::write(ExternalSheetCache::SITES, [
        [
            'id' => 'sheet-fallback-after-trash',
            'name' => 'صف قديم من الشيت',
            'url' => 'https://sheet-fallback.example.org/',
            'type' => 'عام',
            'description' => 'لا يجب أن يعود',
            'tags' => [],
            'icon_url' => null,
        ],
    ]);

    expect(app(SyrianSitesDirectory::class)->hasAnyManagedRecords())->toBeTrue();

    $this->get('/sites')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Sites/Index')
            ->where('initialWebsites', []));
});

it('returns freshly built /sites projection rows even when Cache::put throws', function () {
    SyrianSite::create([
        'slug' => 'cache-outage-site',
        'name' => 'موقع أثناء عطل الكاش',
        'url' => 'https://cache-outage.example.org/',
        'is_active' => true,
        'sort_order' => 1,
    ]);

    Cache::shouldReceive('get')
        ->once()
        ->with(SyrianSite::CACHE_KEY)
        ->andReturn(null);
    Cache::shouldReceive('put')
        ->once()
        ->with(SyrianSite::CACHE_KEY, Mockery::type('array'), SyrianSitesDirectory::CACHE_SECONDS)
        ->andThrow(new RuntimeException('Redis read-only'));

    $freshRows = app(SyrianSitesDirectory::class)->all();
    expect($freshRows)->toHaveCount(1)
        ->and($freshRows[0]['slug'])->toBe('cache-outage-site');
});

it('handles GovWebAutoSync redundant roots, entity-to-app detachment, mismatched SyrianSite-to-app handoff, runner-up promotion, and host-change detachment', function () {
    $syOfficial = app(SyOfficialDirectoryService::class);
    $govApps = app(GovAppService::class);
    $civicEditor = app(CivicEditor::class);
    $govWeb = app(GovWebService::class);
    $autoSync = app(GovWebAutoSync::class);
    $actor = Actor::system();

    $syOfficial->createCategory($actor, [
        'id' => 'ministries',
        'label_ar' => 'الوزارات',
        'label_en' => 'Ministries',
        'is_active' => true,
    ]);

    // 1. winningSyrianSiteForHost skips redundant curated root covered by an active entity so /services wins
    $syOfficial->createEntity($actor, [
        'id' => 'min-transport',
        'category_id' => 'ministries',
        'name' => 'Ministry of Transport',
        'name_ar' => 'وزارة النقل',
    ], ['website' => 'https://mot.gov.sy/']);

    $redundantRoot = SyrianSite::create([
        'slug' => 'mot-legacy-root',
        'name' => 'وزارة النقل القديمة',
        'url' => 'https://mot.gov.sy/',
        'track_in_gov_web' => true,
        'is_active' => true,
        'sort_order' => 1,
    ]);
    $servicesSubportal = SyrianSite::create([
        'slug' => 'mot-services',
        'name' => 'خدمات وزارة النقل',
        'url' => 'https://mot.gov.sy/services',
        'track_in_gov_web' => true,
        'is_active' => true,
        'sort_order' => 2,
    ]);

    $winner = $autoSync->winningSyrianSiteForHost('mot.gov.sy');
    expect($winner)->not->toBeNull()
        ->and($winner->id)->toBe($servicesSubportal->id)
        ->and($winner->id)->not->toBe($redundantRoot->id);

    $govWeb->syncFromDirectories($actor);
    $servicesRow = GovWebSite::query()->where('syrian_site_id', $servicesSubportal->id)->first();
    expect($servicesRow)->not->toBeNull()
        ->and($servicesRow->is_active)->toBeTrue()
        ->and($servicesRow->url)->toBe('https://mot.gov.sy/services')
        ->and(GovWebSite::query()->where('syrian_site_id', $redundantRoot->id)->where('is_active', true)->exists())->toBeFalse();

    // 2. Hiding an OfficialEntity sharing a row with an active GovApp detaches & re-syncs the app onto its own active row
    $syOfficial->createEntity($actor, [
        'id' => 'shared-ministry',
        'category_id' => 'ministries',
        'name' => 'Shared Ministry',
        'name_ar' => 'وزارة مشتركة',
    ], ['website' => 'https://shared-ent.gov.sy/']);

    $entRow = GovWebSite::query()->where('official_entity_id', 'shared-ministry')->firstOrFail();

    $govApps->create($actor, [
        'id' => 'shared-ent-app',
        'name' => 'Shared Entity App',
        'name_ar' => 'تطبيق الوزارة المشتركة',
        'official_entity_id' => 'shared-ministry',
    ], ['official' => 'https://shared-ent.gov.sy/app']);

    expect($entRow->fresh()->gov_app_id)->toBe('shared-ent-app');

    $syOfficial->setEntityActive($actor, 'shared-ministry', false);

    $entRow->refresh();
    $standaloneAppRow = GovWebSite::query()->where('gov_app_id', 'shared-ent-app')->first();
    expect($entRow->is_active)->toBeFalse()
        ->and($entRow->gov_app_id)->toBeNull()
        ->and($standaloneAppRow)->not->toBeNull()
        ->and($standaloneAppRow->id)->not->toBe($entRow->id)
        ->and($standaloneAppRow->is_active)->toBeTrue()
        ->and($standaloneAppRow->category)->toBe('govapp')
        ->and($standaloneAppRow->url)->toBe('https://shared-ent.gov.sy/app');

    // 3. Hiding a SyrianSite (/home) sharing a row with a GovApp (/app) does NOT transfer /home's audit to /app
    $homeSite = $civicEditor->createSite($actor, [
        'name' => 'بوابة رئيسية',
        'url' => 'https://handoff-portal.example.org/home',
        'track_in_gov_web' => true,
        'is_active' => true,
    ]);
    $homeGovWeb = GovWebSite::query()->where('syrian_site_id', $homeSite->id)->firstOrFail();
    $govWeb->recordAudit($actor, $homeGovWeb, [
        'health_status' => 'up',
        'http_status' => 200,
        'overall_score' => 88,
        'automated_score' => 88,
    ]);

    $govApps->create($actor, [
        'id' => 'handoff-app',
        'name' => 'Handoff App',
        'name_ar' => 'تطبيق البوابة',
    ], ['official' => 'https://handoff-portal.example.org/app']);

    expect($homeGovWeb->fresh()->gov_app_id)->toBe('handoff-app');

    $civicEditor->updateSite($actor, $homeSite, ['is_active' => false]);

    $homeGovWeb->refresh();
    $cleanAppRow = GovWebSite::query()->where('gov_app_id', 'handoff-app')->first();
    expect($homeGovWeb->is_active)->toBeFalse()
        ->and($homeGovWeb->gov_app_id)->toBeNull()
        ->and($homeGovWeb->audits()->count())->toBe(1)
        ->and($cleanAppRow)->not->toBeNull()
        ->and($cleanAppRow->id)->not->toBe($homeGovWeb->id)
        ->and($cleanAppRow->is_active)->toBeTrue()
        ->and($cleanAppRow->url)->toBe('https://handoff-portal.example.org/app')
        ->and($cleanAppRow->latest_health_status)->toBe('unchecked')
        ->and($cleanAppRow->audits()->count())->toBe(0);

    // 4. Hiding, moving, or deleting the winning SyrianSite on a host immediately promotes the runner-up
    $firstOnHost = $civicEditor->createSite($actor, [
        'name' => 'البوابة الأولى',
        'url' => 'https://promote-host.example.org/one',
        'track_in_gov_web' => true,
        'sort_order' => 1,
        'is_active' => true,
    ]);
    $secondOnHost = $civicEditor->createSite($actor, [
        'name' => 'البوابة الثانية',
        'url' => 'https://promote-host.example.org/two',
        'track_in_gov_web' => true,
        'sort_order' => 2,
        'is_active' => true,
    ]);

    expect(GovWebSite::query()->where('syrian_site_id', $firstOnHost->id)->where('is_active', true)->exists())->toBeTrue()
        ->and(GovWebSite::query()->where('syrian_site_id', $secondOnHost->id)->where('is_active', true)->exists())->toBeFalse();

    // Hide winner -> runner-up promoted immediately without bulk sync
    $civicEditor->updateSite($actor, $firstOnHost, ['is_active' => false]);
    expect(GovWebSite::query()->where('syrian_site_id', $firstOnHost->id)->where('is_active', true)->exists())->toBeFalse()
        ->and(GovWebSite::query()->where('syrian_site_id', $secondOnHost->id)->where('is_active', true)->exists())->toBeTrue();

    // Re-activate first (becomes winner again), then move first to another host -> second promoted immediately
    $civicEditor->updateSite($actor, $firstOnHost, ['is_active' => true]);
    expect(GovWebSite::query()->where('syrian_site_id', $firstOnHost->id)->where('is_active', true)->exists())->toBeTrue()
        ->and(GovWebSite::query()->where('syrian_site_id', $secondOnHost->id)->where('is_active', true)->exists())->toBeFalse();

    $civicEditor->updateSite($actor, $firstOnHost, ['url' => 'https://moved-elsewhere.example.org/one']);
    expect(GovWebSite::query()->where('syrian_site_id', $firstOnHost->id)->firstOrFail()->canonical_host)->toBe('moved-elsewhere.example.org')
        ->and(GovWebSite::query()->where('syrian_site_id', $secondOnHost->id)->where('is_active', true)->exists())->toBeTrue();

    // Create a third site as new #1, then delete it -> second promoted immediately
    $thirdOnHost = $civicEditor->createSite($actor, [
        'name' => 'البوابة الصفر',
        'url' => 'https://promote-host.example.org/zero',
        'track_in_gov_web' => true,
        'sort_order' => 0,
        'is_active' => true,
    ]);
    expect(GovWebSite::query()->where('syrian_site_id', $thirdOnHost->id)->where('is_active', true)->exists())->toBeTrue()
        ->and(GovWebSite::query()->where('syrian_site_id', $secondOnHost->id)->where('is_active', true)->exists())->toBeFalse();

    $civicEditor->deleteSite($actor, $thirdOnHost);
    expect(GovWebSite::query()->where('syrian_site_id', $secondOnHost->id)->where('is_active', true)->exists())->toBeTrue();

    // 5. Moving a SyrianSite sharing its row with a GovApp to a new host detaches and re-syncs the GovApp
    $movingSite = $civicEditor->createSite($actor, [
        'name' => 'بوابة متنقلة',
        'url' => 'https://move-source.example.org/home',
        'track_in_gov_web' => true,
        'is_active' => true,
    ]);
    $movingRow = GovWebSite::query()->where('syrian_site_id', $movingSite->id)->firstOrFail();

    $govApps->create($actor, [
        'id' => 'stay-behind-app',
        'name' => 'Stay Behind App',
        'name_ar' => 'تطبيق يبقى على النطاق القديم',
    ], ['official' => 'https://move-source.example.org/app']);

    expect($movingRow->fresh()->gov_app_id)->toBe('stay-behind-app');

    $civicEditor->updateSite($actor, $movingSite, ['url' => 'https://move-dest.example.org/home']);

    $movingRow->refresh();
    $resyncedAppRow = GovWebSite::query()->where('gov_app_id', 'stay-behind-app')->first();
    expect($movingRow->canonical_host)->toBe('move-dest.example.org')
        ->and($movingRow->gov_app_id)->toBeNull()
        ->and($resyncedAppRow)->not->toBeNull()
        ->and($resyncedAppRow->id)->not->toBe($movingRow->id)
        ->and($resyncedAppRow->canonical_host)->toBe('move-source.example.org')
        ->and($resyncedAppRow->is_active)->toBeTrue();

    // 6. Stale preloaded OfficialEntity passed to GovWebAutoSync after permanent deletion does NOT recreate GovWebSite
    $ephemeral = $syOfficial->createEntity($actor, [
        'id' => 'ephemeral-ent',
        'category_id' => 'ministries',
        'name' => 'Ephemeral',
        'name_ar' => 'جهة مؤقتة',
    ], ['website' => 'https://ephemeral.gov.sy/']);
    $staleSnapshot = OfficialEntity::with('category')->whereKey($ephemeral->id)->firstOrFail();

    $syOfficial->deleteEntity($actor, 'ephemeral-ent');
    expect($autoSync->syncOfficialEntityWithOutcome($staleSnapshot))->toBe('skipped')
        ->and(GovWebSite::query()->where('official_entity_id', 'ephemeral-ent')->exists())->toBeFalse();
});

it('revalidates people category and active replacement row in sites:deduplicate-projected, validates expectedUrl on manual checks, and cleans up uploaded icons on rollback', function () {
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);

    // 1. Entity in ministers (people category) is NOT treated as an authoritative duplicate
    OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'minister-personal',
        'name' => 'Minister Personal',
        'name_ar' => 'وزير',
        'socials' => ['website' => 'https://minister-site.gov.sy/'],
        'is_active' => true,
    ]);
    $ministerCurated = SyrianSite::create([
        'slug' => 'minister-curated',
        'name' => 'موقع مرتبط بالوزير',
        'url' => 'https://minister-site.gov.sy/',
        'is_active' => true,
        'sort_order' => 1,
    ]);

    // 2. Live SyrianSite GovWebSite row is NOT disabled in favor of an INACTIVE entity GovWebSite row
    $entity = OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'inactive-gw-ent',
        'name' => 'Inactive GW Entity',
        'name_ar' => 'جهة بصف غير نشط',
        'socials' => ['website' => 'https://inactive-gw.gov.sy/'],
        'is_active' => true,
    ]);
    GovWebSite::create([
        'slug' => 'inactive-entity-row',
        'name_ar' => 'صف قديم غير نشط',
        'url' => 'https://inactive-gw.gov.sy/',
        'canonical_host' => 'inactive-gw.gov.sy',
        'category' => 'ministry',
        'official_entity_id' => $entity->id,
        'is_gov_sy' => true,
        'is_active' => false,
        'latest_health_status' => 'unchecked',
    ]);
    $redundantSite = SyrianSite::create([
        'slug' => 'live-syrian-dup',
        'name' => 'نسخة مكررة نشطة',
        'url' => 'https://inactive-gw.gov.sy/',
        'is_active' => true,
        'sort_order' => 2,
    ]);
    $liveSyrianGovWeb = GovWebSite::create([
        'slug' => 'live-syrian-gw',
        'name_ar' => 'صف حي',
        'url' => 'https://inactive-gw.gov.sy/',
        'canonical_host' => 'inactive-gw.gov.sy',
        'category' => 'authority',
        'syrian_site_id' => $redundantSite->id,
        'is_gov_sy' => true,
        'is_active' => true,
        'latest_health_status' => 'up',
    ]);

    $this->artisan('sites:deduplicate-projected', ['--apply' => true])->assertSuccessful();

    expect($ministerCurated->fresh()->is_active)->toBeTrue()
        ->and($redundantSite->fresh()->is_active)->toBeFalse()
        ->and($liveSyrianGovWeb->fresh()->is_active)->toBeTrue()
        ->and($liveSyrianGovWeb->fresh()->syrian_site_id)->toBeNull();

    // 1b. Concurrent move of an entity into `ministers` after initial scan is ALSO skipped in-transaction
    $movedEntity = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'moved-to-minister',
        'name' => 'Moved Minister',
        'name_ar' => 'وزير منقول',
        'socials' => ['website' => 'https://moved-minister.gov.sy/'],
        'is_active' => true,
    ]);
    $movedCurated = SyrianSite::create([
        'slug' => 'moved-minister-curated',
        'name' => 'موقع لم ينتقل',
        'url' => 'https://moved-minister.gov.sy/',
        'is_active' => true,
        'sort_order' => 3,
    ]);

    $staleDirectory = Mockery::mock(SyrianSitesDirectory::class)->makePartial();
    $staleDirectory->shouldReceive('authoritativeProjectedHosts')
        ->once()
        ->andReturn([
            'moved-minister.gov.sy' => [
                'source' => 'official_entity',
                'source_id' => $movedEntity->id,
                'name' => 'وزير منقول',
                'url' => 'https://moved-minister.gov.sy/',
            ],
        ]);
    app()->instance(SyrianSitesDirectory::class, $staleDirectory);

    $this->artisan('sites:deduplicate-projected', ['--apply' => true])->assertSuccessful();
    expect($movedCurated->fresh()->is_active)->toBeTrue();
    app()->forgetInstance(SyrianSitesDirectory::class);

    // 3. updateManualChecks rejects mismatched expectedUrl without stamping the new URL
    $govWeb = app(GovWebService::class);
    $actor = Actor::system();
    $tracked = GovWebSite::create([
        'slug' => 'manual-check-url-guard',
        'name_ar' => 'موقع فحص يدوي',
        'url' => 'https://new-target.gov.sy/',
        'canonical_host' => 'new-target.gov.sy',
        'category' => 'ministry',
        'is_gov_sy' => true,
        'is_active' => true,
        'latest_health_status' => 'unchecked',
    ]);

    expect(fn () => $govWeb->updateManualChecks(
        $actor,
        $tracked,
        [['rule_id' => 'cnt-manual-freshness', 'status' => 'pass']],
        expectedUrl: 'https://old-target.gov.sy/',
    ))->toThrow(DirectoryActionException::class);

    expect($tracked->fresh()->manual_checks)->toBeNull();

    // Matching normalized URL succeeds (trailing slash / www normalized)
    $updated = $govWeb->updateManualChecks(
        $actor,
        $tracked,
        [['rule_id' => 'cnt-manual-freshness', 'status' => 'pass', 'note_ar' => 'مطابق']],
        expectedUrl: 'https://www.new-target.gov.sy',
    );
    expect($updated->manual_checks['cnt-manual-freshness']['verified_url'] ?? null)->toBe('https://new-target.gov.sy/');

    // 4. GovAppService cleans up newly uploaded icon on rollback without touching a pre-existing icon
    Storage::fake('public');
    config()->set('filesystems.media_disk', 'public');

    $images = new SquareWebpImageService;
    $existingIcon = $images->storeSquareWebp(UploadedFile::fake()->image('existing.png', 120, 120), GovAppService::ICON_DIR, 'rollback-app');
    $existingPath = ltrim((string) parse_url($existingIcon, PHP_URL_PATH), '/');
    $existingRel = substr($existingPath, (int) strpos($existingPath, GovAppService::ICON_DIR.'/'));

    $service = app(GovAppService::class);

    GovApp::factory()->create([
        'id' => 'rollback-app',
        'name' => 'Rollback App',
        'name_ar' => 'تطبيق تراجع',
        'icon' => $existingIcon,
        'is_active' => true,
    ]);

    $failOnce = static function (GovApp $model): void {
        if ($model->id === 'rollback-app') {
            throw new RuntimeException('Simulated DB rollback');
        }
    };

    Event::listen('eloquent.saving: '.GovApp::class, $failOnce);
    try {
        expect(fn () => $service->update(
            $actor,
            'rollback-app',
            ['name' => 'Updated Name'],
            null,
            UploadedFile::fake()->image('replacement.png', 120, 120),
        ))->toThrow(RuntimeException::class);
    } finally {
        Event::forget('eloquent.saving: '.GovApp::class);
    }

    $filesAfterRollback = Storage::disk('public')->files(GovAppService::ICON_DIR);
    expect($filesAfterRollback)->toBe([$existingRel]);
});

it('reconciles eligible curated SyrianSite rows when an OfficialEntity or GovApp vacates a host', function () {
    $syOfficial = app(SyOfficialDirectoryService::class);
    $govApps = app(GovAppService::class);
    $actor = Actor::system();

    $syOfficial->createCategory($actor, [
        'id' => 'ministries',
        'label_ar' => 'الوزارات',
        'label_en' => 'Ministries',
        'is_active' => true,
    ]);

    // 1. OfficialEntity covers host; curated root SyrianSite is suppressed while entity is active
    $syOfficial->createEntity($actor, [
        'id' => 'vacate-ministry',
        'category_id' => 'ministries',
        'name' => 'Vacate Ministry',
        'name_ar' => 'وزارة مغادرة',
    ], ['website' => 'https://vacate-ent.gov.sy/']);

    $curatedRoot = SyrianSite::create([
        'slug' => 'vacate-ent-curated',
        'name' => 'بوابة منسقة للوزارة',
        'url' => 'https://vacate-ent.gov.sy/',
        'track_in_gov_web' => true,
        'is_active' => true,
        'sort_order' => 1,
    ]);

    expect(GovWebSite::query()->where('syrian_site_id', $curatedRoot->id)->where('is_active', true)->exists())->toBeFalse();

    // Deactivating the entity vacates the host -> curated SyrianSite is reconciled and tracked immediately
    $syOfficial->setEntityActive($actor, 'vacate-ministry', false);
    $promotedRow = GovWebSite::query()->where('syrian_site_id', $curatedRoot->id)->first();
    expect($promotedRow)->not->toBeNull()
        ->and($promotedRow->is_active)->toBeTrue()
        ->and($promotedRow->canonical_host)->toBe('vacate-ent.gov.sy');

    // Re-activating the entity, then moving it to a new host also reconciles the vacated host
    $syOfficial->setEntityActive($actor, 'vacate-ministry', true);
    $syOfficial->updateEntity($actor, 'vacate-ministry', [], ['website' => 'https://vacate-ent-v2.gov.sy/']);
    expect(GovWebSite::query()->where('syrian_site_id', $curatedRoot->id)->where('is_active', true)->exists())->toBeTrue();

    // 2. GovApp vacating a host reconciles a curated SyrianSite on that host
    $govApps->create($actor, [
        'id' => 'vacate-app',
        'name' => 'Vacate App',
        'name_ar' => 'تطبيق مغادر',
    ], ['official' => 'https://vacate-app.gov.sy/']);

    $curatedAppHost = SyrianSite::create([
        'slug' => 'vacate-app-curated',
        'name' => 'بوابة منسقة للتطبيق',
        'url' => 'https://vacate-app.gov.sy/',
        'track_in_gov_web' => true,
        'is_active' => true,
        'sort_order' => 1,
    ]);

    expect(GovWebSite::query()->where('syrian_site_id', $curatedAppHost->id)->where('is_active', true)->exists())->toBeFalse();

    $govApps->delete($actor, 'vacate-app');
    expect(GovWebSite::query()->where('syrian_site_id', $curatedAppHost->id)->where('is_active', true)->exists())->toBeTrue();
});

it('does not adopt an active same-host GovApp row with a different URL and audit history when an OfficialEntity adds the root URL', function () {
    $syOfficial = app(SyOfficialDirectoryService::class);
    $govApps = app(GovAppService::class);
    $govWeb = app(GovWebService::class);
    $actor = Actor::system();

    $syOfficial->createCategory($actor, [
        'id' => 'ministries',
        'label_ar' => 'الوزارات',
        'label_en' => 'Ministries',
        'is_active' => true,
    ]);

    // Active GovApp owns https://example-split.org/app with audit history (no official_entity_id)
    $govApps->create($actor, [
        'id' => 'split-host-app',
        'name' => 'Split Host App',
        'name_ar' => 'تطبيق مستقل المسار',
    ], ['official' => 'https://example-split.org/app']);

    $appRow = GovWebSite::query()->where('gov_app_id', 'split-host-app')->firstOrFail();
    $govWeb->recordAudit($actor, $appRow, [
        'health_status' => 'up',
        'http_status' => 200,
        'overall_score' => 91,
        'automated_score' => 91,
    ]);

    // OfficialEntity adds root https://example-split.org/ -> must create its own row, keeping app row & history intact
    $syOfficial->createEntity($actor, [
        'id' => 'split-host-entity',
        'category_id' => 'ministries',
        'name' => 'Split Host Entity',
        'name_ar' => 'جهة النطاق الرئيسي',
    ], ['website' => 'https://example-split.org/']);

    $appRow->refresh();
    $entityRow = GovWebSite::query()->where('official_entity_id', 'split-host-entity')->firstOrFail();

    expect($entityRow->id)->not->toBe($appRow->id)
        ->and($entityRow->url)->toBe('https://example-split.org/')
        ->and($entityRow->gov_app_id)->toBeNull()
        ->and($appRow->url)->toBe('https://example-split.org/app')
        ->and($appRow->gov_app_id)->toBe('split-host-app')
        ->and($appRow->official_entity_id)->toBeNull()
        ->and($appRow->latest_health_status)->toBe('up')
        ->and($appRow->latest_score)->toBe(91)
        ->and($appRow->audits()->count())->toBe(1);
});

it('keeps committed staged media and flushes public caches if cache-lock release or post-commit promotion fails', function () {
    Storage::fake('public');
    config()->set('filesystems.media_disk', 'public');

    $actor = Actor::system();

    // 1. Failing lock->release() inside GovWebAutoSync::withSourceLock must not delete committed GovApp icon or skip cache flush
    $failingLock = Mockery::mock(Lock::class);
    $failingLock->shouldReceive('block')->with(5)->andReturn(true);
    $failingLock->shouldReceive('release')->andThrow(new RuntimeException('Simulated Redis lock release failure'));

    $realStore = Cache::getStore();
    Cache::shouldReceive('getStore')->andReturn($realStore);
    Cache::shouldReceive('lock')->andReturn($failingLock);
    Cache::shouldReceive('forget')->with(GovAppService::APPS_CACHE_KEY)->atLeast()->once()->andReturn(true);
    Cache::shouldReceive('forget')->with(SyrianSite::CACHE_KEY)->atLeast()->once()->andReturn(true);
    Cache::shouldReceive('forget')->with(SyOfficialDirectoryService::CATEGORIES_CACHE_KEY)->atLeast()->once()->andReturn(true);
    Cache::shouldReceive('forget')->with(SyOfficialDirectoryService::ENTITIES_CACHE_KEY)->atLeast()->once()->andReturn(true);
    Cache::shouldReceive('forget')->with(AbroadDirectory::CACHE_KEY)->atLeast()->once()->andReturn(true);
    Cache::shouldReceive('forget')->with(PhonebookCache::CATEGORIES_KEY)->atLeast()->once()->andReturn(true);
    Cache::shouldReceive('forget')->with(PhonebookCache::ENTRIES_KEY)->atLeast()->once()->andReturn(true);

    $govApps = app(GovAppService::class);
    $createdApp = $govApps->create(
        $actor,
        [
            'id' => 'lock-release-app',
            'name' => 'Lock Release App',
            'name_ar' => 'تطبيق قفل الكاش',
        ],
        ['official' => 'https://lock-release-app.gov.sy/'],
        UploadedFile::fake()->image('icon.png', 120, 120),
    );

    expect(GovApp::query()->whereKey('lock-release-app')->exists())->toBeTrue()
        ->and($createdApp->icon)->not->toBeNull()
        ->and(Storage::disk('public')->files(GovAppService::ICON_DIR))->toHaveCount(1);

    // Same for SyOfficialDirectoryService::createEntity()
    $syOfficial = app(SyOfficialDirectoryService::class);
    $syOfficial->createCategory($actor, [
        'id' => 'ministries',
        'label_ar' => 'الوزارات',
        'label_en' => 'Ministries',
        'is_active' => true,
    ]);
    $createdEntity = $syOfficial->createEntity(
        $actor,
        [
            'id' => 'lock-release-entity',
            'category_id' => 'ministries',
            'name' => 'Lock Release Entity',
            'name_ar' => 'جهة قفل الكاش',
        ],
        ['website' => 'https://lock-release-entity.gov.sy/'],
        UploadedFile::fake()->image('entity.png', 120, 120),
    );

    expect(OfficialEntity::query()->whereKey('lock-release-entity')->exists())->toBeTrue()
        ->and($createdEntity->image)->not->toBe(SyOfficialDirectoryService::PLACEHOLDER_IMAGE)
        ->and(Storage::disk('public')->files(SyOfficialDirectoryService::IMAGE_DIR))->toHaveCount(1);
});

it('always invalidates SyrianSite public cache after committed deletion even if post-commit runner-up promotion throws', function () {
    $actor = Actor::system();
    $editor = app(CivicEditor::class);

    $winner = $editor->createSite($actor, [
        'name' => 'موقع فائز سيُحذف',
        'url' => 'https://delete-cache-flush.example.org/one',
        'track_in_gov_web' => true,
        'is_active' => true,
        'sort_order' => 1,
    ]);

    $runnerUp = $editor->createSite($actor, [
        'name' => 'موقع بديل سيفشل الترقية',
        'url' => 'https://delete-cache-flush.example.org/two',
        'track_in_gov_web' => true,
        'is_active' => true,
        'sort_order' => 2,
    ]);

    Cache::put(SyrianSite::CACHE_KEY, ['stale-sites'], 300);

    $failPromotion = static function (GovWebSite $model) use ($runnerUp): void {
        if ((int) $model->syrian_site_id === (int) $runnerUp->id) {
            throw new RuntimeException('Post-commit promotion failed');
        }
    };

    Event::listen('eloquent.creating: '.GovWebSite::class, $failPromotion);
    try {
        expect(fn () => $editor->deleteSite($actor, $winner))
            ->toThrow(RuntimeException::class, 'Post-commit promotion failed');
    } finally {
        Event::forget('eloquent.creating: '.GovWebSite::class);
    }

    expect(SyrianSite::query()->whereKey($winner->id)->exists())->toBeFalse()
        ->and(Cache::has(SyrianSite::CACHE_KEY))->toBeFalse();
});
