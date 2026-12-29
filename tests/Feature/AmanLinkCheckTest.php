<?php

use App\Models\AmanLinkCase;
use App\Models\CodexProject;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\User;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;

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
