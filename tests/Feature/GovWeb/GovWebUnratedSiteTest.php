<?php

use App\Models\GovWebSite;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Services\GovWeb\GovWebService;
use App\Support\Auth\Actor;
use Inertia\Testing\AssertableInertia as Assert;
use Symfony\Component\Process\Process;

/** @param list<array{rule_id: string, status: string}> $rules */
function auditedGovWebSite(string $slug, string $health, array $rules): GovWebSite
{
    $service = app(GovWebService::class);
    $site = $service->upsertSite(Actor::system(), null, [
        'slug' => $slug, 'name_ar' => 'وزارة '.$slug, 'url' => "https://{$slug}.gov.sy", 'category' => 'ministry',
    ]);
    $service->recordAudit(Actor::system(), $site, ['health_status' => $health, 'rule_results' => $rules]);

    return $site->fresh();
}

/** What the scanner records for a site it could not open: only the name and the missing content count. */
function unopenedGovWebSite(string $slug, string $health): GovWebSite
{
    return auditedGovWebSite($slug, $health, [
        ['rule_id' => 'id-gov-sy-domain', 'status' => 'pass'],
        ['rule_id' => 'sec-tls-valid', 'status' => 'na'],
        ['rule_id' => 'cnt-real-content', 'status' => 'fail'],
    ]);
}

function openedGovWebSite(string $slug = 'opened'): GovWebSite
{
    return auditedGovWebSite($slug, 'up', [
        ['rule_id' => 'id-gov-sy-domain', 'status' => 'pass'],
        ['rule_id' => 'sec-tls-valid', 'status' => 'pass'],
        ['rule_id' => 'a11y-rtl-dir', 'status' => 'pass'],
        ['rule_id' => 'cnt-real-content', 'status' => 'pass'],
    ]);
}

it('gives no score to a site that could not be opened', function (string $health) {
    unopenedGovWebSite('unopened', $health);

    $this->get('/gov-web/unopened')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('site.latest_health_status', $health)
        ->where('site.latest_score', null)
        ->where('site.latest_automated_score', null)
        ->where('site.latest_axis_scores', null)
        ->where('latest_audit.overall_score', null)
        ->where('latest_audit.automated_score', null)
        ->where('latest_audit.axis_scores', null)
        ->where('history.0.overall_score', null)
        ->where('history.0.axis_scores', null));
})->with(['down', 'geo_blocked']);

it('leaves sites that could not be opened out of every average', function () {
    openedGovWebSite();
    unopenedGovWebSite('unopened', 'down');

    $this->get('/gov-web')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('summary.average_score', 100)
        ->where('summary.ministries_average_score', 100)
        ->where('axis_averages', [
            'identity_domain' => 100, 'security_tls' => 100, 'design_accessibility' => 100, 'content_services' => 100,
        ])
        ->where('category_breakdown.0.average_score', 100)
        ->where('summary.audited_sites', 2)
        ->where('category_breakdown.0.audited_count', 2)
        ->where('summary.down_count', 1));
});

it('hides a score stored before for a site that could not be opened', function () {
    $category = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    OfficialEntity::factory()->inCategory($category)->create(['id' => 'min-unopened']);
    $site = unopenedGovWebSite('unopened', 'down');
    GovWebSite::query()->whereKey($site->id)->update([
        'latest_score' => 50, 'latest_automated_score' => 50, 'official_entity_id' => 'min-unopened',
    ]);

    expect($site->fresh()->latest_score)->toBeNull()
        ->and($site->fresh()->latest_automated_score)->toBeNull()
        ->and(app(GovWebService::class)->summariesByEntityId()['min-unopened']['score'])->toBeNull();
});

it('gives no score after a manual check of a site that could not be opened', function () {
    $updated = app(GovWebService::class)->updateManualChecks(Actor::system(), unopenedGovWebSite('unopened', 'down'), [
        ['rule_id' => 'id-gov-sy-domain', 'status' => 'pass'],
    ]);

    expect($updated->getRawOriginal('latest_score'))->toBeNull();
});

it('lists a site with a hidden old score after every rated site', function () {
    openedGovWebSite();
    unopenedGovWebSite('blocked', 'geo_blocked');
    unopenedGovWebSite('unopened', 'down');
    GovWebSite::query()->where('slug', 'opened')->update(['latest_score' => 30]);
    GovWebSite::query()->where('slug', '!=', 'opened')->update(['latest_score' => 50]);

    $service = app(GovWebService::class);

    expect($service->listSites()->first()->slug)->toBe('opened')
        ->and($service->indexPayload()['sites'][0]['slug'])->toBe('opened');
});

it('says in the link preview that an unopened site has no score, not that it waits for a check', function () {
    unopenedGovWebSite('unopened', 'down');

    $this->get('/gov-web/unopened')->assertOk()
        ->assertSee('الحالة متوقف، غير مقيّم', false)
        ->assertDontSee('بانتظار الفحص الدوري', false);
});

it('calls a page "coming soon" only when it holds little else', function (string $text, array $flags) {
    $process = new Process(
        ['python3', '-c', 'import sys, json; sys.path.insert(0, "scripts"); import gov_web_scanner as s; print(json.dumps(s.page_flags("", sys.stdin.read())))'],
        base_path(),
        ['PYTHONIOENCODING' => 'utf-8', 'PYTHONDONTWRITEBYTECODE' => '1'],
    );
    $process->setInput($text)->mustRun();

    expect(json_decode($process->getOutput(), true))->toBe($flags);
})->with([
    'short working page that says approximately' => ['تقدم الوزارة تقريباً 200 خدمة إلكترونية للمواطنين', []],
    'short page that says and soon' => ['الموقع قيد التجهيز وقريباً بحلته الجديدة', ['coming_soon']],
    'tax authority placeholder' => ['الجمهورية العربية السورية الهيئة العامة للضرائب والرسوم قريباً ....', ['coming_soon']],
    'full page naming a coming iOS version' => [str_repeat('منصة وطنية تربط بين المتطوعين والجهات. ', 60).'بصيغة APK، ونسخة iOS قريباً.', []],
    'full page saying "about"' => [str_repeat('خدمات الهيئة للمواطنين والمستثمرين. ', 60).'تقريباً 200 خدمة', []],
])->skip(fn () => (new Process(['python3', '--version']))->run() !== 0, 'python3 is not installed');
