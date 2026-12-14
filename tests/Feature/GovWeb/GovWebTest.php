<?php

use App\Exceptions\Directories\DirectoryActionException;
use App\Mcp\Tools\GovWeb\GetGovWebSiteTool;
use App\Mcp\Tools\GovWeb\ListGovWebSitesTool;
use App\Mcp\Tools\GovWeb\RecordGovWebAuditTool;
use App\Mcp\Tools\GovWeb\SyncGovWebSitesTool;
use App\Mcp\Tools\GovWeb\UpdateGovWebManualChecksTool;
use App\Mcp\Tools\GovWeb\UpsertGovWebSiteTool;
use App\Models\GovApp;
use App\Models\GovWebSite;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Services\GovWeb\GovWebCatalog;
use App\Services\GovWeb\GovWebService;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    config()->set('mcp.enabled', true);
});

it('renders /gov-web and /gov-web/{slug} Inertia pages and returns 404 on unknown slug', function () {
    $service = app(GovWebService::class);
    $site = $service->upsertSite(Actor::system(), null, [
        'slug' => 'mohe-syria',
        'name_ar' => 'وزارة التعليم العالي والبحث العلمي',
        'name_en' => 'Ministry of Higher Education',
        'url' => 'https://mohe.gov.sy',
        'category' => 'ministry',
        'ministry_slug' => 'higher-education',
    ]);

    $service->recordAudit(Actor::system(), $site, [
        'run_month' => '2026-12',
        'vantage' => 'external',
        'health_status' => 'up',
        'http_status' => 200,
        'final_url' => 'https://mohe.gov.sy/',
        'response_time_ms' => 420,
        'tls_valid' => true,
        'tls_expires_at' => '2027-06-01',
        'rule_results' => [
            ['rule_id' => 'id-gov-sy-domain', 'status' => 'pass', 'detail' => 'نطاق رسمي'],
            ['rule_id' => 'id-https-canonical', 'status' => 'pass'],
            ['rule_id' => 'sec-tls-valid', 'status' => 'pass'],
            ['rule_id' => 'a11y-rtl-dir', 'status' => 'pass'],
            ['rule_id' => 'cnt-real-content', 'status' => 'pass'],
        ],
    ]);

    $this->get('/gov-web')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('GovWeb/Index')
            ->where('summary.total_sites', 1)
            ->where('summary.up_count', 1)
            ->where('sites.0.slug', 'mohe-syria')
            ->where('sites.0.latest_score', 100)
            ->has('axes', 4)
            ->has('rules')
        );

    $this->get('/gov-web/mohe-syria')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('GovWeb/Show')
            ->where('site.slug', 'mohe-syria')
            ->where('site.is_gov_sy', true)
            ->where('latest_audit.run_month', '2026-12')
            ->where('related_links.ministry_url', '/ministries/higher-education')
            ->has('history', 1)
            ->has('rule_breakdown')
        );

    $this->get('/gov-web/does-not-exist')->assertNotFound();
});

it('serves public /api/v1/gov-web, /rules, and /{slug} contracts with filtering and ETag', function () {
    $service = app(GovWebService::class);

    $ministrySite = $service->upsertSite(Actor::system(), null, [
        'slug' => 'min-comms',
        'name_ar' => 'وزارة الاتصالات وتقانة المعلومات',
        'url' => 'https://moct.gov.sy',
        'category' => 'ministry',
    ]);
    $service->recordAudit(Actor::system(), $ministrySite, [
        'health_status' => 'up',
        'http_status' => 200,
        'response_time_ms' => 310,
        'rule_results' => [
            ['rule_id' => 'id-gov-sy-domain', 'status' => 'pass'],
            ['rule_id' => 'sec-tls-valid', 'status' => 'pass'],
            ['rule_id' => 'a11y-rtl-dir', 'status' => 'pass'],
            ['rule_id' => 'cnt-real-content', 'status' => 'pass'],
        ],
    ]);

    $uniSite = $service->upsertSite(Actor::system(), null, [
        'slug' => 'damascus-university',
        'name_ar' => 'جامعة دمشق',
        'url' => 'https://damascusuniversity.edu.sy',
        'category' => 'university',
    ]);
    $service->recordAudit(Actor::system(), $uniSite, [
        'health_status' => 'geo_blocked',
        'rule_results' => [
            ['rule_id' => 'id-gov-sy-domain', 'status' => 'fail'],
            ['rule_id' => 'cnt-real-content', 'status' => 'fail'],
        ],
    ]);

    $res = $this->getJson('/api/v1/gov-web')
        ->assertOk()
        ->assertHeader('ETag')
        ->assertJsonPath('meta.count', 2)
        ->assertJsonPath('data.summary.total_sites', 2)
        ->assertJsonPath('data.summary.gov_sy_total', 1)
        ->assertJsonPath('data.summary.geo_blocked_count', 1);

    $this->getJson('/api/v1/gov-web?category=ministry&health=up&q=الاتصالات')
        ->assertOk()
        ->assertJsonPath('meta.count', 1)
        ->assertJsonPath('data.sites.0.slug', 'min-comms');

    $this->getJson('/api/v1/gov-web/rules')
        ->assertOk()
        ->assertJsonPath('data.guide.total_clauses_in_official_guide', 86)
        ->assertJsonCount(4, 'data.axes');

    $this->getJson('/api/v1/gov-web/min-comms')
        ->assertOk()
        ->assertJsonPath('data.site.slug', 'min-comms')
        ->assertJsonPath('data.latest_audit.http_status', 200);

    $this->getJson('/api/v1/gov-web/missing-site')->assertNotFound();

    // Conditional 304 check
    $etag = $res->headers->get('ETag');
    $this->withHeader('If-None-Match', (string) $etag)
        ->getJson('/api/v1/gov-web')
        ->assertStatus(304);
});

it('syncs websites from active OfficialEntity and GovApp rows without overwriting manual checks', function () {
    $minCat = OfficialCategory::factory()->create(['id' => 'ministries']);
    $entity = OfficialEntity::factory()->inCategory($minCat)->create([
        'id' => 'min-foreign-affairs',
        'name' => 'Ministry of Foreign Affairs',
        'name_ar' => 'وزارة الخارجية والمغتربين',
        'socials' => ['website' => 'https://www.mofaex.gov.sy'],
        'is_active' => true,
    ]);

    OfficialEntity::factory()->inCategory($minCat)->create([
        'id' => 'inactive-ministry',
        'name' => 'Inactive Ministry',
        'name_ar' => 'وزارة غير مفعلة',
        'socials' => ['website' => 'https://inactive.gov.sy'],
        'is_active' => false,
    ]);

    GovApp::factory()->create([
        'id' => 'sham-cash',
        'name' => 'Sham Portal',
        'name_ar' => 'بوابة الخدمات',
        'official_entity_id' => $entity->id,
        'links' => ['official' => 'https://services.gov.sy'],
        'is_active' => true,
    ]);

    $service = app(GovWebService::class);
    $first = $service->syncFromDirectories(Actor::system());

    expect($first['created'])->toBe(2)
        ->and($first['total'])->toBe(2);

    $mofaSite = GovWebSite::query()->where('official_entity_id', 'min-foreign-affairs')->firstOrFail();
    expect($mofaSite->canonical_host)->toBe('mofaex.gov.sy')
        ->and($mofaSite->is_gov_sy)->toBeTrue()
        ->and($mofaSite->category)->toBe('ministry');

    // Add manual check, then re-sync and verify manual check survives
    $service->updateManualChecks(Actor::system(), $mofaSite, [
        ['rule_id' => 'cnt-manual-freshness', 'status' => 'pass', 'note_ar' => 'تم التحقق يدوياً'],
    ]);

    $second = $service->syncFromDirectories(Actor::system());
    expect($second['created'])->toBe(0);

    $mofaSite->refresh();
    expect($mofaSite->manual_checks)->toHaveKey('cnt-manual-freshness');
});

it('computes automated scores on recordAudit and recomputes overall score on updateManualChecks', function () {
    $service = app(GovWebService::class);
    $site = $service->upsertSite(Actor::system(), null, [
        'slug' => 'min-finance',
        'name_ar' => 'وزارة المالية',
        'url' => 'https://syrianfinance.gov.sy',
        'category' => 'ministry',
    ]);

    $audit = $service->recordAudit(Actor::system(), $site, [
        'run_month' => '2026-12',
        'health_status' => 'up',
        'http_status' => 200,
        'response_time_ms' => 500,
        'tls_valid' => true,
        'rule_results' => [
            ['rule_id' => 'id-gov-sy-domain', 'status' => 'pass'],
            ['rule_id' => 'sec-tls-valid', 'status' => 'pass'],
            ['rule_id' => 'a11y-rtl-dir', 'status' => 'pass'],
            ['rule_id' => 'cnt-real-content', 'status' => 'pass'],
        ],
    ]);

    expect($audit->automated_score)->toBe(100)
        ->and($audit->overall_score)->toBe(100);

    $site->refresh();
    expect($site->latest_audit_id)->toBe($audit->id)
        ->and($site->latest_score)->toBe(100)
        ->and($site->latest_automated_score)->toBe(100);

    // Record a failing manual check in content_services; overall score must drop while automated stays 100
    $updatedSite = $service->updateManualChecks(Actor::system(), $site, [
        ['rule_id' => 'cnt-manual-freshness', 'status' => 'fail', 'note_ar' => 'آخر خبر منذ أكثر من سنة'],
    ]);

    $audit->refresh();
    expect($updatedSite->latest_score)->toBeLessThan(100)
        ->and($updatedSite->latest_automated_score)->toBe(100)
        ->and($audit->overall_score)->toBe($updatedSite->latest_score)
        ->and($audit->axis_scores['content_services'])->toBeLessThan(100);
});

it('executes all 6 GovWeb MCP tools and enforces govweb.edit and govweb.scan permissions', function () {
    // 1. Unprivileged user is denied
    agentToken(capabilityUser(['syofficial.edit']), ['syofficial.edit']);

    $denied = callTool(ListGovWebSitesTool::class);
    expect(toolPayload($denied))->toBeNull()
        ->and(toolText($denied))->not->toBeEmpty();

    // 2. User with govweb.edit can upsert, list, get, update manual checks, but cannot scan/sync
    agentToken(capabilityUser([PermissionCatalogue::GOVWEB_EDIT]), [PermissionCatalogue::GOVWEB_EDIT]);

    $upserted = toolPayload(callTool(UpsertGovWebSiteTool::class, [
        'slug' => 'min-health',
        'name_ar' => 'وزارة الصحة',
        'name_en' => 'Ministry of Health',
        'url' => 'https://www.moh.gov.sy',
        'category' => 'ministry',
    ]));

    expect($upserted['created'])->toBeTrue()
        ->and($upserted['site']['canonical_host'])->toBe('moh.gov.sy')
        ->and($upserted['site']['is_gov_sy'])->toBeTrue();

    $listed = toolPayload(callTool(ListGovWebSitesTool::class, ['category' => 'ministry']));
    expect($listed['count'])->toBe(1)
        ->and($listed['sites'][0]['slug'])->toBe('min-health');

    $fetched = toolPayload(callTool(GetGovWebSiteTool::class, ['slug' => 'min-health']));
    expect($fetched['site']['slug'])->toBe('min-health')
        ->and($fetched['rule_breakdown'])->not->toBeEmpty();

    // Scan denied without govweb.scan
    $scanDenied = callTool(RecordGovWebAuditTool::class, [
        'slug' => 'min-health',
        'health_status' => 'up',
    ]);
    expect(toolPayload($scanDenied))->toBeNull();

    // 3. User with govweb.scan can record audits and sync directories
    agentToken(capabilityUser([PermissionCatalogue::GOVWEB_SCAN]), [PermissionCatalogue::GOVWEB_SCAN]);

    $recorded = toolPayload(callTool(RecordGovWebAuditTool::class, [
        'slug' => 'min-health',
        'run_month' => '2026-12',
        'health_status' => 'up',
        'http_status' => 200,
        'response_time_ms' => 280,
        'tls_valid' => true,
        'rule_results' => [
            ['rule_id' => 'id-gov-sy-domain', 'status' => 'pass'],
            ['rule_id' => 'sec-tls-valid', 'status' => 'pass'],
            ['rule_id' => 'a11y-rtl-dir', 'status' => 'fail', 'detail' => 'missing dir=rtl'],
            ['rule_id' => 'cnt-real-content', 'status' => 'pass'],
        ],
    ]));

    expect($recorded['recorded'])->toBeTrue()
        ->and($recorded['audit']['overall_score'])->toBe(75)
        ->and($recorded['site']['latest_score'])->toBe(75);

    $synced = toolPayload(callTool(SyncGovWebSitesTool::class));
    expect($synced)->toHaveKeys(['created', 'updated', 'skipped', 'total']);

    // 4. Manual checks via MCP tool recompute score
    agentToken(capabilityUser([PermissionCatalogue::GOVWEB_EDIT]), [PermissionCatalogue::GOVWEB_EDIT]);

    $manualUpdated = toolPayload(callTool(UpdateGovWebManualChecksTool::class, [
        'slug' => 'min-health',
        'checks' => [
            ['rule_id' => 'a11y-manual-keyboard-nav', 'status' => 'pass', 'note_ar' => 'التنقل بلوحة المفاتيح يعمل'],
        ],
    ]));

    expect($manualUpdated['updated'])->toBeTrue()
        ->and($manualUpdated['site']['latest_score'])->toBeGreaterThan(75);
});

it('keeps gov_web_rules.json structurally valid with 4 axes summing to 100', function () {
    $catalog = app(GovWebCatalog::class);
    $axes = $catalog->axes();
    $rules = $catalog->rules();

    expect($axes)->toHaveCount(4)
        ->and(array_sum(array_column($axes, 'weight')))->toBe(100)
        ->and(count($rules))->toBeGreaterThanOrEqual(28);

    $axisKeys = array_column($axes, 'key');
    $seenIds = [];
    foreach ($rules as $rule) {
        expect($axisKeys)->toContain($rule['axis'])
            ->and($seenIds)->not->toContain($rule['id']);
        $seenIds[] = $rule['id'];
    }
});

it('preserves entity-owned ministry fields across repeated directory syncs when an app shares the same host', function () {
    OfficialCategory::create([
        'id' => 'ministries',
        'label_ar' => 'الوزارات',
        'label_en' => 'Ministries',
        'order_column' => 1,
        'is_active' => true,
    ]);
    OfficialEntity::create([
        'id' => 'min-test-sync',
        'category_id' => 'ministries',
        'name' => 'Ministry of Energy',
        'name_ar' => 'وزارة الطاقة',
        'socials' => ['website' => 'https://moenergy.gov.sy/'],
        'order_column' => 1,
        'is_active' => true,
    ]);
    GovApp::create([
        'id' => 'energy-portal',
        'name' => 'Energy Portal',
        'name_ar' => 'بوابة الطاقة',
        'official_entity_id' => 'min-test-sync',
        'links' => ['official' => 'https://moenergy.gov.sy/services'],
        'order_column' => 1,
        'is_active' => true,
    ]);

    $service = app(GovWebService::class);
    $actor = Actor::system();

    $service->syncFromDirectories($actor);
    $service->syncFromDirectories($actor);

    $site = GovWebSite::query()->where('official_entity_id', 'min-test-sync')->firstOrFail();
    expect($site->name_ar)->toBe('وزارة الطاقة')
        ->and($site->url)->toBe('https://moenergy.gov.sy/')
        ->and($site->category)->toBe('ministry')
        ->and($site->gov_app_id)->toBe('energy-portal');
});

it('preserves precomputed imported scores when manual checks are added to an audit without rule_results', function () {
    $service = app(GovWebService::class);
    $actor = Actor::system();

    $site = $service->upsertSite($actor, null, [
        'slug' => 'imported-site',
        'name_ar' => 'موقع مستورد',
        'url' => 'https://imported.gov.sy',
        'category' => 'authority',
    ]);

    $service->recordAudit($actor, $site, [
        'health_status' => 'up',
        'overall_score' => 80,
        'automated_score' => 80,
        'axis_scores' => [
            'identity_domain' => 90,
            'security_tls' => 80,
            'design_accessibility' => 75,
            'content_services' => 75,
        ],
    ]);

    $updated = $service->updateManualChecks($actor, $site, [
        ['rule_id' => 'a11y-manual-keyboard-nav', 'status' => 'pass', 'note_ar' => 'مفحوص يدوياً'],
    ]);

    expect($updated->latest_score)->toBe(80)
        ->and($updated->latestAudit?->overall_score)->toBe(80)
        ->and($updated->latestAudit?->axis_scores['identity_domain'])->toBe(90);
});

it('resets latest snapshot when a site URL changes and skips stale in-flight scan results', function () {
    $service = app(GovWebService::class);
    $actor = Actor::system();

    $site = $service->upsertSite($actor, null, [
        'slug' => 'url-change-site',
        'name_ar' => 'موقع متغير',
        'url' => 'https://old.gov.sy',
        'category' => 'authority',
    ]);

    $service->recordAudit($actor, $site, [
        'health_status' => 'up',
        'http_status' => 200,
        'overall_score' => 88,
        'automated_score' => 88,
    ]);

    $updated = $service->upsertSite($actor, $site, [
        'slug' => 'url-change-site',
        'name_ar' => 'موقع متغير',
        'url' => 'https://new.gov.sy',
        'category' => 'authority',
    ]);

    expect($updated->latest_health_status)->toBe('unchecked')
        ->and($updated->latest_audit_id)->toBeNull()
        ->and($updated->latest_score)->toBeNull();

    // An in-flight scan targeting the previous URL must be ignored.
    $stale = $service->recordAuditIfUrlMatches($actor, $site, [
        'health_status' => 'up',
        'http_status' => 200,
        'overall_score' => 91,
        'automated_score' => 91,
    ], 'https://old.gov.sy');

    expect($stale)->toBeNull()
        ->and($updated->fresh()->latest_health_status)->toBe('unchecked')
        ->and($updated->fresh()->latest_audit_id)->toBeNull();
});

it('refuses combining --sync and --dry-run in gov-web:scan without writing to the database', function () {
    OfficialCategory::create([
        'id' => 'ministries',
        'label_ar' => 'الوزارات',
        'label_en' => 'Ministries',
        'order_column' => 1,
        'is_active' => true,
    ]);
    OfficialEntity::create([
        'id' => 'min-dry-run-guard',
        'category_id' => 'ministries',
        'name' => 'Ministry of Dry Run',
        'name_ar' => 'وزارة التجربة',
        'socials' => ['website' => 'https://dryrun.gov.sy/'],
        'order_column' => 1,
        'is_active' => true,
    ]);

    $this->artisan('gov-web:scan', ['--sync' => true, '--dry-run' => true])
        ->assertFailed();

    expect(GovWebSite::query()->where('official_entity_id', 'min-dry-run-guard')->exists())->toBeFalse();
});

it('tracks an app separately when its shared host later moves to a different domain', function () {
    OfficialCategory::create([
        'id' => 'ministries',
        'label_ar' => 'الوزارات',
        'label_en' => 'Ministries',
        'order_column' => 1,
        'is_active' => true,
    ]);
    OfficialEntity::create([
        'id' => 'min-host-move',
        'category_id' => 'ministries',
        'name' => 'Ministry of Energy',
        'name_ar' => 'وزارة الطاقة',
        'socials' => ['website' => 'https://moenergy.gov.sy/'],
        'order_column' => 1,
        'is_active' => true,
    ]);
    $app = GovApp::create([
        'id' => 'energy-portal-move',
        'name' => 'Energy Portal',
        'name_ar' => 'بوابة الطاقة',
        'official_entity_id' => 'min-host-move',
        'links' => ['official' => 'https://moenergy.gov.sy/services'],
        'order_column' => 1,
        'is_active' => true,
    ]);

    $service = app(GovWebService::class);
    $actor = Actor::system();

    $service->syncFromDirectories($actor);

    $ministrySite = GovWebSite::query()->where('official_entity_id', 'min-host-move')->firstOrFail();
    expect($ministrySite->gov_app_id)->toBe('energy-portal-move');

    // App later moves to its own dedicated host.
    $app->update(['links' => ['official' => 'https://portal.moenergy.gov.sy/']]);
    $service->syncFromDirectories($actor);

    $ministrySite->refresh();
    $appSite = GovWebSite::query()->where('gov_app_id', 'energy-portal-move')->firstOrFail();

    expect($ministrySite->gov_app_id)->toBeNull()
        ->and($ministrySite->url)->toBe('https://moenergy.gov.sy/')
        ->and($appSite->id)->not->toBe($ministrySite->id)
        ->and($appSite->canonical_host)->toBe('portal.moenergy.gov.sy')
        ->and($appSite->category)->toBe('govapp');
});

it('rejects record-gov-web-audit MCP call when target_url no longer matches the tracked site URL', function () {
    config()->set('mcp.enabled', true);

    $service = app(GovWebService::class);
    $service->upsertSite(Actor::system(), null, [
        'slug' => 'mcp-target-url-guard',
        'name_ar' => 'موقع اختبار MCP',
        'url' => 'https://new-target.gov.sy',
        'category' => 'authority',
    ]);

    agentToken(capabilityUser([PermissionCatalogue::GOVWEB_SCAN]), [PermissionCatalogue::GOVWEB_SCAN]);

    $result = callTool(RecordGovWebAuditTool::class, [
        'slug' => 'mcp-target-url-guard',
        'target_url' => 'https://old-target.gov.sy',
        'health_status' => 'up',
        'http_status' => 200,
    ]);

    expect(toolText($result))->toContain('Skipped audit')
        ->and(GovWebSite::query()->where('slug', 'mcp-target-url-guard')->firstOrFail()->latest_audit_id)->toBeNull();
});

it('allocates a unique slug when upsertSite omits slug instead of overwriting an existing row owning the derived slug', function () {
    $service = app(GovWebService::class);
    $actor = Actor::system();

    $existing = $service->upsertSite($actor, null, [
        'slug' => 'portal-gov-sy',
        'name_ar' => 'البوابة الأصلية',
        'url' => 'https://portal.gov.sy/',
        'category' => 'ministry',
        'notes_ar' => 'يجب ألا تتأثر',
    ]);

    // Create path with omitted slug whose derived slug ("portal-gov-sy") collides with $existing
    $created = $service->upsertSite($actor, null, [
        'name_ar' => 'بوابة الخدمات الفرعية',
        'url' => 'https://portal.gov.sy/services',
        'category' => 'authority',
    ]);

    $existing->refresh();

    expect($created->id)->not->toBe($existing->id)
        ->and($created->slug)->toBe('portal-gov-sy-2')
        ->and($created->url)->toBe('https://portal.gov.sy/services')
        ->and($existing->slug)->toBe('portal-gov-sy')
        ->and($existing->name_ar)->toBe('البوابة الأصلية')
        ->and($existing->url)->toBe('https://portal.gov.sy/')
        ->and($existing->notes_ar)->toBe('يجب ألا تتأثر');
});

it('preserves non-root trailing slashes in updateManualChecks expectedUrl guard while normalizing root paths', function () {
    $service = app(GovWebService::class);
    $actor = Actor::system();

    $rootSite = $service->upsertSite($actor, null, [
        'slug' => 'root-slash-guard',
        'name_ar' => 'موقع جذري',
        'url' => 'https://example.gov.sy/',
        'category' => 'ministry',
    ]);

    // Root path without trailing slash matches root path with trailing slash
    $updatedRoot = $service->updateManualChecks(
        $actor,
        $rootSite,
        [['rule_id' => 'cnt-manual-freshness', 'status' => 'pass', 'note_ar' => 'مطابق للجذر']],
        expectedUrl: 'https://example.gov.sy',
    );
    expect($updatedRoot->manual_checks['cnt-manual-freshness']['verified_url'] ?? null)->toBe('https://example.gov.sy/');

    $subpathSite = $service->upsertSite($actor, null, [
        'slug' => 'subpath-slash-guard',
        'name_ar' => 'موقع فرعي',
        'url' => 'https://example.gov.sy/portal/',
        'category' => 'authority',
    ]);

    // Non-root /portal vs /portal/ MUST fail with URL_MISMATCH
    try {
        $service->updateManualChecks(
            $actor,
            $subpathSite,
            [['rule_id' => 'cnt-manual-freshness', 'status' => 'pass']],
            expectedUrl: 'https://example.gov.sy/portal',
        );
        $this->fail('Expected DirectoryActionException::URL_MISMATCH for /portal vs /portal/.');
    } catch (DirectoryActionException $e) {
        expect($e->kind)->toBe(DirectoryActionException::URL_MISMATCH)
            ->and($e->httpStatus())->toBe(409);
    }

    expect($subpathSite->fresh()->manual_checks)->toBeNull();
});
