<?php

use App\Models\AmanLinkCase;
use App\Models\CodexProject;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\User;
use App\Support\Security\SentryScrubber;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Sentry\Breadcrumb;
use Sentry\Event;

function checkAmanUrl(string $url): TestResponse
{
    return test()->postJson('/api/v1/aman/links/check', ['url' => $url]);
}

it('finds the border crossings authority, the exchange portal and a cited central bank document', function () {
    Http::preventStrayRequests();
    $caseCount = AmanLinkCase::query()->count();
    checkAmanUrl('https://www.gabc.gov.sy')->assertOk()
        ->assertHeader('Cache-Control', 'no-store, private')
        ->assertJsonPath('data.government_namespace', true)
        ->assertJsonFragment(['source' => 'crossings', 'href' => '/crossings', 'match' => 'exact']);

    checkAmanUrl('gabc.gov.sy/apply')->assertOk()
        ->assertJsonFragment(['source' => 'crossings', 'match' => 'host']);

    checkAmanUrl('bnr.cb.gov.sy')->assertOk()
        ->assertJsonFragment(['source' => 'currency', 'href' => '/currency', 'match' => 'exact']);

    checkAmanUrl('https://www.cb.gov.sy/legislation/2102')->assertOk()
        ->assertJsonFragment(['source' => 'currency', 'kind' => 'reference', 'match' => 'exact']);

    $this->assertDatabaseCount('aman_link_cases', $caseCount);
});

it('publishes the seeded scam warnings for both Sham Cash impersonation hosts', function () {
    Http::preventStrayRequests();

    foreach (['shamcash.org', 'shamcashpay.com'] as $host) {
        checkAmanUrl('https://'.$host.'/')->assertOk()
            ->assertJsonPath('data.warning.scope', 'host')
            ->assertJsonPath('data.warning.category', 'scam');
        checkAmanUrl('https://www.'.$host.'/')->assertOk()
            ->assertJsonPath('data.warning.scope', 'host')
            ->assertJsonPath('data.warning.category', 'scam');
        checkAmanUrl('https://'.$host.'/login')->assertOk()
            ->assertJsonPath('data.warning.category', 'scam');
        checkAmanUrl('http://www.'.$host.'/login')->assertOk()
            ->assertJsonPath('data.warning.category', 'scam');
    }
    checkAmanUrl('https://www.shamcash.sy/')->assertOk()
        ->assertJsonPath('data.warning', null);
});

it('matches published accounts by URL and ignores unrelated accounts and content on the same platform', function () {
    OfficialCategory::query()->create(['id' => 'ministries', 'label_ar' => 'وزارات', 'label_en' => 'Ministries', 'is_active' => true]);
    OfficialEntity::query()->create([
        'id' => 'aman-test-entity', 'category_id' => 'ministries',
        'name' => 'An official account', 'name_ar' => 'حساب الجهة العامة',
        'socials' => ['telegram' => 'https://t.me/aman_example'], 'is_active' => true,
    ]);

    checkAmanUrl('t.me/aman_example')->assertOk()->assertJsonFragment([
        'source' => 'syofficial', 'kind' => 'account', 'match' => 'exact',
    ]);
    checkAmanUrl('t.me/another_example')->assertOk()->assertJsonPath('data.matches', []);
    checkAmanUrl('t.me/aman_example/123')->assertOk()->assertJsonPath('data.matches', []);
    checkAmanUrl('t.me/aman_example?next=123')->assertOk()->assertJsonPath('data.matches', []);
});

it('recognizes first-party Syrian Zone links and profiles without trusting lookalike domains or arbitrary subdomains', function () {
    Http::preventStrayRequests();

    checkAmanUrl('syrian.zone')->assertOk()
        ->assertJsonFragment(['source' => 'syrian_zone', 'href' => '/', 'match' => 'exact']);
    checkAmanUrl('https://syrian.zone/gov-web')->assertOk()
        ->assertJsonFragment(['source' => 'syrian_zone', 'href' => '/gov-web', 'match' => 'exact']);
    checkAmanUrl('https://syrian.zone/page-not-listed')->assertOk()
        ->assertJsonFragment(['source' => 'syrian_zone', 'href' => '/', 'match' => 'host']);
    checkAmanUrl('https://media.syrian.zone/example.png')->assertOk()
        ->assertJsonFragment(['source' => 'syrian_zone', 'href' => '/', 'match' => 'host']);
    checkAmanUrl('https://x.com/syrianzone')->assertOk()
        ->assertJsonFragment(['source' => 'syrian_zone', 'href' => '/about', 'kind' => 'account']);
    checkAmanUrl('https://syrian.zone.lookalike.example/')->assertOk()->assertJsonPath('data.matches', []);
    checkAmanUrl('https://unlisted.syrian.zone/')->assertOk()->assertJsonPath('data.matches', []);
});

it('links the public Codex repository, homepage and documentation back to their published project', function () {
    $project = [
        'slug' => 'aman-public-project', 'name' => 'QR project', 'name_ar' => 'مشروع الرمز',
        'tagline_ar' => 'وصف مختصر', 'description_ar' => 'وصف المشروع', 'category' => 'tools',
        'github_repo' => 'AmanFixture/QrProject', 'github_url' => 'https://github.com/AmanFixture/QrProject',
        'homepage_url' => 'https://fixture-open.example/project', 'docs_url' => 'https://fixture-open.example/project/docs',
    ];
    CodexProject::query()->create($project);
    CodexProject::query()->create([
        ...$project, 'slug' => 'aman-hidden-project', 'is_hidden' => true,
        'github_repo' => 'AmanFixture/Hidden', 'github_url' => 'https://github.com/AmanFixture/Hidden',
    ]);

    foreach ([
        'https://github.com/amanfixture/qrproject.git/' => 'project_repo',
        $project['homepage_url'] => 'project_site',
        $project['docs_url'] => 'project_docs',
    ] as $url => $kind) {
        checkAmanUrl($url)->assertOk()->assertJsonFragment([
            'href' => '/codex/projects/aman-public-project', 'source' => 'codex', 'kind' => $kind, 'match' => 'exact',
        ]);
    }
    checkAmanUrl('https://syrian.zone/codex/projects/aman-public-project')->assertOk()
        ->assertJsonFragment(['source' => 'codex', 'href' => '/codex/projects/aman-public-project', 'match' => 'exact'])
        ->assertJsonFragment(['source' => 'syrian_zone', 'match' => 'host']);
    checkAmanUrl('https://github.com/AmanFixture/Hidden')->assertOk()->assertJsonPath('data.matches', []);
    checkAmanUrl('https://github.com/AmanFixture/QrProject/pull/1')->assertOk()->assertJsonPath('data.matches', []);
});

it('keeps reports private and prioritizes reviewed warnings over matching directory entries', function () {
    $payload = ['url' => 'https://www.gabc.gov.sy', 'note' => 'تفاصيل البلاغ الخاصة'];
    $this->postJson('/api/v1/aman/links/report', $payload)->assertAccepted();
    $this->postJson('/api/v1/aman/links/report', $payload)->assertAccepted();
    $id = AmanLinkCase::query()->where('scope', 'url')->where('target', $payload['url'].'/')->sole()->id;
    $moderationUrl = "/api/v1/admin/aman-links/{$id}";

    checkAmanUrl($payload['url'])->assertOk()->assertJsonPath('data.warning', null);
    $this->actingAs(User::factory()->create())->getJson('/api/v1/admin/aman-links')->assertForbidden();
    $this->putJson($moderationUrl, ['status' => 'published'])->assertForbidden();
    $this->deleteJson($moderationUrl)->assertForbidden();

    $this->actingAs(User::factory()->superadmin()->create());
    $this->putJson($moderationUrl, [
        'status' => 'published', 'category' => 'phishing', 'public_note' => 'سبب التحذير العام',
        'review_reference' => 'مرجع خاص بالمراجعة',
    ])->assertOk();
    expect(AmanLinkCase::query()->findOrFail($id)->report_note)->toBeNull();
    $this->getJson('/api/v1/admin/aman-links?status=published')->assertJsonPath('data.0.review_reference', 'مرجع خاص بالمراجعة');
    checkAmanUrl($payload['url'].'/#login')
        ->assertOk()->assertJsonPath('data.warning.category', 'phishing')
        ->assertJsonPath('data.warning.note', 'سبب التحذير العام')
        ->assertJsonMissingPath('data.warning.report_note')
        ->assertJsonMissingPath('data.warning.review_reference')
        ->assertJsonMissing(['report_note' => 'تفاصيل البلاغ الخاصة', 'review_reference' => 'مرجع خاص بالمراجعة']);
    checkAmanUrl('http://www.gabc.gov.sy/')
        ->assertOk()->assertJsonPath('data.warning.category', 'phishing');
    checkAmanUrl($payload['url'])->assertJsonFragment(['source' => 'crossings', 'match' => 'exact']);

    $this->postJson('/api/v1/admin/aman-links', [
        'link_url' => 'example.org', 'scope' => 'host', 'category' => 'suspicious', 'public_note' => 'تحذير على النطاق',
    ])->assertOk();
    checkAmanUrl('example.org/path')->assertOk()->assertJsonPath('data.warning.scope', 'host');
    checkAmanUrl('some.example.org/path')->assertOk()->assertJsonPath('data.warning', null);
    $this->putJson($moderationUrl, ['status' => 'dismissed'])->assertOk();
    checkAmanUrl($payload['url'])->assertOk()->assertJsonPath('data.warning', null);

    $this->deleteJson($moderationUrl)->assertOk()->assertJsonPath('data.deleted', true);
    expect(AmanLinkCase::query()->find($id))->toBeNull();
});

it('rejects ambiguous and non-web addresses and distinguishes a lookalike government hostname', function () {
    checkAmanUrl('https://agency.gov.sy@elsewhere.example')->assertUnprocessable()->assertJsonValidationErrors('url');
    checkAmanUrl('https://agency.gov.sy\\@elsewhere.example')->assertUnprocessable()->assertJsonValidationErrors('url');
    checkAmanUrl('javascript:alert(1)')->assertUnprocessable();
    checkAmanUrl('https://127.0.0.1')->assertUnprocessable();
    checkAmanUrl('agency.gov.sy:444/path')->assertUnprocessable();
    checkAmanUrl('agency.gov.sy.elsewhere.example')->assertOk()->assertJsonPath('data.government_namespace', false);
    checkAmanUrl('agency.gov.sy')->assertOk()->assertJsonPath('data.government_namespace', true);
});

it('converts IDN homograph lookalikes to punycode without matching official hosts and warns across both forms', function () {
    Http::preventStrayRequests();

    // Cyrillic 'а' (U+0430) in "syrian.zone" and Cyrillic 'о' (U+043E) in ".gov.sy"
    $spoofedZone = "https://syri\u{0430}n.zone/";
    $spoofedGov = "https://gabc.g\u{043E}v.sy/";

    $zoneRes = checkAmanUrl($spoofedZone)->assertOk();
    expect($zoneRes->json('data.host'))->toStartWith('xn--')
        ->and($zoneRes->json('data.matches'))->toBe([]);

    $govRes = checkAmanUrl($spoofedGov)->assertOk();
    expect($govRes->json('data.host'))->toContain('xn--')
        ->and($govRes->json('data.government_namespace'))->toBeFalse()
        ->and($govRes->json('data.matches'))->toBe([]);

    $this->actingAs(User::factory()->superadmin()->create());
    $this->postJson('/api/v1/admin/aman-links', [
        'link_url' => $zoneRes->json('data.host'),
        'scope' => 'host',
        'category' => 'phishing',
        'public_note' => 'نطاق ينتحل المساحة السورية بأحرف متشابهة بصرياً.',
    ])->assertOk();

    checkAmanUrl($spoofedZone)->assertOk()->assertJsonPath('data.warning.category', 'phishing');
    checkAmanUrl('https://'.$zoneRes->json('data.host').'/login')->assertOk()->assertJsonPath('data.warning.category', 'phishing');
});

it('stacks reports by canonical domain, aggregates counts, and resolves all pending host reports in one action', function () {
    $this->postJson('/api/v1/aman/links/report', ['url' => 'https://fake-bank.example/login', 'note' => 'بلاغ أول'])->assertAccepted();
    $this->postJson('/api/v1/aman/links/report', ['url' => 'https://fake-bank.example/login', 'note' => 'بلاغ مكرر'])->assertAccepted();
    $this->postJson('/api/v1/aman/links/report', ['url' => 'https://www.fake-bank.example/otp?step=2', 'note' => 'بلاغ ثانٍ على نفس النطاق'])->assertAccepted();

    $this->actingAs(User::factory()->superadmin()->create());
    $pending = $this->getJson('/api/v1/admin/aman-links?status=pending')->assertOk();
    $items = collect($pending->json('data'))->where('host', 'fake-bank.example')->values();
    expect($items)->toHaveCount(2)
        ->and($items->first()['host_pending_count'])->toBe(2)
        ->and($items->firstWhere('target', 'https://fake-bank.example/login')['report_count'])->toBe(2);

    // Promoting one pending URL report to a host warning resolves every pending URL on that host.
    $firstId = $items->first()['id'];
    $this->putJson("/api/v1/admin/aman-links/{$firstId}", [
        'status' => 'published',
        'scope' => 'host',
        'category' => 'scam',
        'public_note' => 'موقع احتيالي ينتحل مصرفاً.',
    ])->assertOk()->assertJsonPath('data.resolved_count', 2);

    expect(AmanLinkCase::query()->where('host', 'fake-bank.example')->where('status', 'pending')->count())->toBe(0)
        ->and(AmanLinkCase::query()->where('host', 'fake-bank.example')->whereNotNull('report_note')->count())->toBe(0);

    // Once warned at host level, further anonymous reports on that host are accepted quietly without adding queue noise.
    $this->postJson('/api/v1/aman/links/report', ['url' => 'https://fake-bank.example/another-path'])->assertAccepted();
    expect(AmanLinkCase::query()->where('host', 'fake-bank.example')->where('status', 'pending')->count())->toBe(0);

    // Bulk dismissal of a stacked domain clears every pending report and scrubs notes.
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.12'])
        ->postJson('/api/v1/aman/links/report', ['url' => 'https://benign-site.example/a', 'note' => 'ملاحظة 1'])->assertAccepted();
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.12'])
        ->postJson('/api/v1/aman/links/report', ['url' => 'https://www.benign-site.example/b', 'note' => 'ملاحظة 2'])->assertAccepted();
    $benignId = AmanLinkCase::query()->where('host', 'benign-site.example')->where('status', 'pending')->firstOrFail()->id;

    $this->putJson("/api/v1/admin/aman-links/{$benignId}", [
        'status' => 'dismissed',
        'apply_to_host' => true,
    ])->assertOk()->assertJsonPath('data.resolved_count', 2);

    expect(AmanLinkCase::query()->where('host', 'benign-site.example')->where('status', 'pending')->count())->toBe(0)
        ->and(AmanLinkCase::query()->where('host', 'benign-site.example')->whereNotNull('report_note')->count())->toBe(0);
});

it('throttles anonymous link reports with per-minute and daily limits', function () {
    for ($i = 1; $i <= 5; $i++) {
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.55'])
            ->postJson('/api/v1/aman/links/report', ['url' => "https://spam-burst-{$i}.example/"])
            ->assertAccepted();
    }

    $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.55'])
        ->postJson('/api/v1/aman/links/report', ['url' => 'https://spam-burst-6.example/'])
        ->assertTooManyRequests()
        ->assertHeader('Retry-After');
});

it('scrubs submitted link payloads from Sentry events and breadcrumbs on aman link endpoints', function () {
    $event = Event::createEvent();
    $event->setRequest([
        'url' => 'https://syrian.zone/api/v1/aman/links/check?url=https://secret.example/token',
        'query_string' => 'url=https://secret.example/token',
        'data' => ['url' => 'https://secret.example/token', 'note' => 'private note'],
    ]);
    $event->setExtra(['url' => 'https://secret.example/token', 'safe_key' => 'ok']);
    $event->setBreadcrumb([
        new Breadcrumb(
            Breadcrumb::LEVEL_INFO,
            Breadcrumb::TYPE_HTTP,
            'http',
            'POST /api/v1/aman/links/report',
            ['url' => '/api/v1/aman/links/report', 'data' => ['url' => 'https://secret.example/token'], 'status_code' => 202],
        ),
    ]);

    $scrubbed = SentryScrubber::scrub($event);

    expect($scrubbed->getRequest())->not->toHaveKey('data')
        ->and($scrubbed->getRequest())->not->toHaveKey('query_string')
        ->and($scrubbed->getExtra())->not->toHaveKey('url')
        ->and($scrubbed->getExtra()['safe_key'] ?? null)->toBe('ok')
        ->and($scrubbed->getBreadcrumbs()[0]->getMetadata())->not->toHaveKey('data')
        ->and($scrubbed->getBreadcrumbs()[0]->getMetadata()['status_code'] ?? null)->toBe(202);
});
