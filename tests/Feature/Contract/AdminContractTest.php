<?php

use App\Models\DirectorySuggestion;
use App\Models\Route;
use App\Models\SiteSetting;
use App\Models\User;
use App\Services\Transit\CombineResult;
use App\Services\Transit\SplitResult;
use App\Services\Transit\TransitRouteComposer;
use App\Support\Agents\TokenIssuer;
use Aws\Api\DateTimeResult;
use Aws\MockHandler;
use Aws\Result;
use Aws\S3\S3Client;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| The admin JSON API answers what the contract documents
|--------------------------------------------------------------------------
|
| The admin endpoints that moved to the `{data, meta}` envelope: users, agent
| tokens, hosted files, the site popup, the suggestion queues, the civic
| datasets and transit moderation. Each is called as an account holding the capability its route
| asks for, and the real body is validated against the schema
| docs/reference/openapi.json documents for it (tests/Support/Contract.php).
|
| Every reshaped answer still carries the keys it had before the envelope, for
| pages running the previous release (ADR-0003). Those are asserted here once
| per endpoint, and go when the keys do.
|
| Not covered, because the test database is SQLite and has no PostGIS:
| GET /admin/routes/{id}/geojson (ST_AsGeoJSON) and the real combine and split
| writes. Combine and split are called with the composer mocked, so what is
| checked is the answer the controller builds from the composer's result.
|
*/

beforeEach(function () {
    $this->superadmin = User::factory()->superadmin()->create();
});

// ---- Users ----------------------------------------------------------------

it('answers a created user as data', function () {
    seedCity('homs');

    $res = $this->actingAs($this->superadmin)->postJson('/api/v1/admin/users', [
        'name' => 'مشرف النقل',
        'email' => 'transit-staff@example.com',
        'password' => 'a-long-enough-password',
        'role' => 'user',
        'is_banned' => false,
        'permissions' => ['transit.review_drafts', 'transit.approve'],
        'transit_scope' => ['homs'],
    ])->assertCreated();

    expect($res->json('data.email'))->toBe('transit-staff@example.com')
        ->and($res->json('data.permission_scopes'))->toBe(['transit' => ['homs']])
        ->and($res->json('data.transit_scope'))->toBe(['homs'])
        ->and($res->json('meta.message'))->toBe('تم إنشاء المستخدم بنجاح')
        // The previous release's keys; removed with the previous-release keys.
        ->and($res->json('ok'))->toBeTrue()
        ->and($res->json('user'))->toBe($res->json('data'))
        ->and($res->json('message'))->toBe($res->json('meta.message'));
    assertMatchesContract($res, 'POST', '/v1/admin/users');
});

it('answers an updated user and a restored one as data', function () {
    $target = User::factory()->create(['permissions' => ['places.review']]);

    $res = $this->actingAs($this->superadmin)->putJson("/api/v1/admin/users/{$target->id}", [
        'name' => 'اسم جديد',
        'email' => $target->email,
        'role' => 'user',
        'is_banned' => false,
        'permissions' => ['places.review'],
        'transit_scope' => [],
    ])->assertOk();

    expect($res->json('data.name'))->toBe('اسم جديد')
        ->and($res->json('meta.message'))->toBe('تم تحديث بيانات المستخدم بنجاح')
        // The previous release's keys; removed with the previous-release keys.
        ->and($res->json('user.name'))->toBe('اسم جديد')
        ->and($res->json('ok'))->toBeTrue();
    assertMatchesContract($res, 'PUT', '/v1/admin/users/{id}');

    $deleted = $this->actingAs($this->superadmin)->deleteJson("/api/v1/admin/users/{$target->id}")->assertOk();
    expect($deleted->json('data'))->toBeNull()
        ->and($deleted->json('meta.message'))->toBe('تم حذف المستخدم بنجاح')
        // The previous release's keys; removed with the previous-release keys.
        ->and($deleted->json('ok'))->toBeTrue()
        ->and($deleted->json('message'))->toBe('تم حذف المستخدم بنجاح');
    assertMatchesContract($deleted, 'DELETE', '/v1/admin/users/{id}');

    $restored = $this->actingAs($this->superadmin)->postJson("/api/v1/admin/users/{$target->id}/restore")->assertOk();
    expect($restored->json('data.id'))->toBe($target->id)
        ->and($restored->json('data.deleted_at'))->toBeNull()
        // The previous release's keys; removed with the previous-release keys.
        ->and($restored->json('user.id'))->toBe($target->id)
        ->and($restored->json('message'))->toBe('تم استعادة المستخدم بنجاح');
    assertMatchesContract($restored, 'POST', '/v1/admin/users/{id}/restore');
});

it('answers a ban with the state it left the account in', function () {
    $target = User::factory()->create();

    $res = $this->actingAs(capabilityUser('users.ban'))
        ->patchJson("/api/v1/admin/users/{$target->id}/ban", ['banned' => true])
        ->assertOk();

    expect($res->json('data'))->toBe(['id' => $target->id, 'is_banned' => true])
        // The previous release's keys; removed with the previous-release keys.
        ->and($res->json('is_banned'))->toBeTrue()
        ->and($res->json('ok'))->toBeTrue();
    assertMatchesContract($res, 'PATCH', '/v1/admin/users/{id}/ban');
});

// ---- Agent tokens ---------------------------------------------------------

it('answers a minted token as data, and a revocation with its count', function () {
    $owner = moduleStaff('places');

    $minted = $this->actingAs($this->superadmin)->postJson('/api/v1/admin/api-tokens', [
        'user_id' => $owner->id,
        'name' => 'agent',
        'ttl' => '30d',
        'permissions' => ['places.review', 'polls.delete'],
    ])->assertCreated();

    expect($minted->json('data.plain_text_token'))->toBeString()->not->toBe('')
        ->and($minted->json('data.abilities'))->toBe(['places.review'])
        ->and($minted->json('data.dropped'))->toBe(['polls.delete'])
        ->and($minted->json('data.expires_at'))->toBeString()
        ->and($minted->json('meta.message'))->toContain('polls.delete')
        // The previous release's keys; removed with the previous-release keys.
        ->and($minted->json('plain_text_token'))->toBe($minted->json('data.plain_text_token'))
        ->and($minted->json('message'))->toBe($minted->json('meta.message'));
    assertMatchesContract($minted, 'POST', '/v1/admin/api-tokens');

    $token = $owner->tokens()->firstOrFail();
    $revoked = $this->actingAs($this->superadmin)->deleteJson("/api/v1/admin/api-tokens/{$token->id}")->assertOk();
    expect($revoked->json('data'))->toBeNull()
        ->and($revoked->json('meta.revoked_count'))->toBe(1);
    assertMatchesContract($revoked, 'DELETE', '/v1/admin/api-tokens/{id}');

    app(TokenIssuer::class)->issue($owner, 'a', ['places.review']);
    app(TokenIssuer::class)->issue($owner, 'b', ['places.review']);
    $all = $this->actingAs($this->superadmin)->deleteJson("/api/v1/admin/users/{$owner->id}/api-tokens")->assertOk();
    expect($all->json('meta.revoked_count'))->toBe(2)
        // The previous release's key; removed with the previous-release keys.
        ->and($all->json('message'))->toBe($all->json('meta.message'));
    assertMatchesContract($all, 'DELETE', '/v1/admin/users/{userId}/api-tokens');
});

// ---- Hosted files ---------------------------------------------------------

it('lists hosted files as data, with the cursor in meta', function () {
    Cache::flush();
    config(['filesystems.disks.r2' => [
        'driver' => 's3', 'key' => 'k', 'secret' => 's', 'region' => 'auto', 'bucket' => 'b',
        'endpoint' => 'https://r2.example', 'url' => 'https://cdn.example', 'use_path_style_endpoint' => true,
    ]]);
    $this->app->instance(S3Client::class, new S3Client([
        'version' => 'latest', 'region' => 'auto', 'endpoint' => 'https://r2.example',
        'credentials' => ['key' => 'k', 'secret' => 's'],
        'handler' => new MockHandler([new Result([
            'Contents' => [
                ['Key' => 'uploads/a.png', 'Size' => 10, 'LastModified' => new DateTimeResult('2026-11-01T10:00:00Z')],
                ['Key' => 'b.zip', 'Size' => 5],
            ],
            'IsTruncated' => true,
            'NextContinuationToken' => 'next-page',
        ])]),
    ]));

    $res = $this->actingAs(capabilityUser('assets.manage'))->getJson('/api/v1/admin/assets/list?per_page=2')->assertOk();

    expect($res->json('data.0'))->toMatchArray(['path' => 'uploads/a.png', 'folder' => 'uploads', 'size' => 10])
        ->and($res->json('data.0.last_modified'))->toBeInt()
        ->and($res->json('data.1'))->toMatchArray(['folder' => 'root', 'last_modified' => null])
        ->and($res->json('meta'))->toBe(['next_cursor' => 'next-page', 'has_more' => true, 'total_size' => 15])
        // The previous release's keys; removed with the previous-release keys.
        ->and($res->json('success'))->toBeTrue()
        ->and($res->json('files'))->toBe($res->json('data'))
        ->and($res->json('next_cursor'))->toBe('next-page')
        ->and($res->json('has_more'))->toBeTrue()
        ->and($res->json('total_size'))->toBe(15);
    assertMatchesContract($res, 'GET', '/v1/admin/assets/list');
});

it('answers an upload as a created file, and a delete with no body', function () {
    Storage::fake('r2');
    $staff = capabilityUser('assets.manage');

    $res = $this->actingAs($staff)->post('/api/v1/admin/assets/upload', [
        'file' => UploadedFile::fake()->image('Logo Final.png', 40, 40),
        'folder' => 'uploads',
    ], ['Accept' => 'application/json'])->assertCreated();

    $path = $res->json('data.path');
    expect($path)->toStartWith('uploads/logo-final-')->toEndWith('.png')
        ->and($res->json('data.filename'))->toBe(basename($path))
        ->and($res->json('data.size'))->toBeInt()->toBeGreaterThan(0)
        ->and($res->json('data.url'))->toBeString()
        // The previous release's keys; removed with the previous-release keys.
        ->and($res->json('success'))->toBeTrue()
        ->and($res->json('url'))->toBe($res->json('data.url'))
        ->and($res->json('path'))->toBe($path);
    Storage::disk('r2')->assertExists($path);
    assertMatchesContract($res, 'POST', '/v1/admin/assets/upload');

    $deleted = $this->actingAs($staff)->deleteJson('/api/v1/admin/assets/delete', ['path' => $path])->assertNoContent();
    expect($deleted->getContent())->toBe('');
    Storage::disk('r2')->assertMissing($path);

    // A file that is not there keeps its 404 and its legacy `success` flag.
    $this->actingAs($staff)->deleteJson('/api/v1/admin/assets/delete', ['path' => $path])
        ->assertNotFound()
        ->assertJsonPath('success', false);
});

// ---- Site popup -----------------------------------------------------------

it('answers the site popup as data', function () {
    $res = $this->actingAs(capabilityUser('site.popup'))->getJson('/api/v1/admin/site-popup')->assertOk();

    expect($res->json('data'))->toBe(SiteSetting::getPopup())
        // The previous release's keys; removed with the previous-release keys.
        ->and($res->json('title'))->toBe($res->json('data.title'))
        ->and($res->json('version'))->toBe($res->json('data.version'));
    assertMatchesContract($res, 'GET', '/v1/admin/site-popup');
});

// ---- Suggestion queues ----------------------------------------------------

it('answers a module queue as data with its counts in meta, and a review as the suggestion', function (string $module, array $payload) {
    $submitter = User::factory()->create(['name' => 'مساهمة']);
    $filled = DirectorySuggestion::create([
        'module' => $module, 'kind' => 'add', 'title' => 'اقتراح أول', 'details' => 'تفاصيل الاقتراح الأول.',
        'source_url' => 'https://example.com/source', 'payload' => $payload, 'user_id' => $submitter->id, 'status' => 'pending',
    ]);
    // No proposed fields: `payload` must still be an object, never a list.
    $bare = DirectorySuggestion::create([
        'module' => $module, 'kind' => 'add', 'title' => 'اقتراح ثان', 'details' => 'تفاصيل الاقتراح الثاني.',
        'user_id' => $submitter->id, 'status' => 'pending',
    ]);
    $editor = capabilityUser("{$module}.edit");

    $list = $this->actingAs($editor)->getJson("/api/v1/admin/{$module}/suggestions?status=pending")->assertOk();

    expect($list->json('data'))->toHaveCount(2)
        ->and(collect($list->json('data'))->firstWhere('id', $filled->id)['payload'])->toBe($payload)
        ->and($list->json('meta.counts'))->toBe(['pending' => 2, 'accepted' => 0, 'dismissed' => 0, 'total' => 2])
        // The previous release's keys; removed with the previous-release keys.
        ->and($list->json('suggestions'))->toBe($list->json('data'))
        ->and($list->json('counts'))->toBe($list->json('meta.counts'));
    expect($list->getContent())->toContain('"payload":{}')->not->toContain('"payload":[]');
    assertMatchesContract($list, 'GET', "/v1/admin/{$module}/suggestions");

    $accepted = $this->actingAs($editor)
        ->postJson("/api/v1/admin/{$module}/suggestions/{$filled->id}/accept", ['resolution_note' => 'أُضيف.'])
        ->assertOk();
    expect($accepted->json('data.status'))->toBe('accepted')
        ->and($accepted->json('data.reviewer_name'))->toBe($editor->name)
        ->and($accepted->json('data.reviewed_at'))->toBeString()
        ->and($accepted->json('meta.message'))->toBe('تم اعتماد الاقتراح ووضع علامة تمت المعالجة.')
        // The previous release's keys; removed with the previous-release keys.
        ->and($accepted->json('suggestion'))->toBe($accepted->json('data'))
        ->and($accepted->json('message'))->toBe($accepted->json('meta.message'));
    assertMatchesContract($accepted, 'POST', "/v1/admin/{$module}/suggestions/{id}/accept");

    $dismissed = $this->actingAs($editor)->postJson("/api/v1/admin/{$module}/suggestions/{$bare->id}/dismiss")->assertOk();
    expect($dismissed->json('data.status'))->toBe('dismissed')
        ->and($dismissed->json('suggestion.status'))->toBe('dismissed');
    assertMatchesContract($dismissed, 'POST', "/v1/admin/{$module}/suggestions/{id}/dismiss");
})->with([
    'govtcvs' => ['govtcvs', ['role_title_ar' => 'وزير', 'institution_name_ar' => 'وزارة']],
    'syofficial' => ['syofficial', ['name_en' => 'Agency', 'account_url' => 'https://x.com/agency']],
    'govapps' => ['govapps', ['official_url' => 'https://app.example']],
    'phonebook' => ['phonebook', ['number' => '113', 'is_whatsapp' => true]],
]);

// The overview is checked, with every section filled, in
// IncomingSuggestionsOverviewTest.

// ---- Civic datasets -------------------------------------------------------

it('answers the civic datasets in the shape the agent tools return', function () {
    // Crossings: `meta` is the editor's own object.
    $crossing = $this->actingAs($this->superadmin)->postJson('/api/v1/admin/crossings', [
        'name_ar' => 'معبر نصيب', 'name_en' => 'Nasib', 'country' => 'الأردن', 'governorate' => 'درعا',
        'type' => 'crossing', 'status' => 'open', 'hours_ar' => '24 ساعة', 'phone' => '011', 'lat' => 32.5, 'lng' => 36.2,
        'meta' => ['note' => 'شاحنات'],
    ])->assertCreated();
    expect($crossing->json('data.slug'))->toBeString()
        ->and($crossing->json('data.is_active'))->toBeTrue()
        ->and($crossing->json('data.meta'))->toBe(['note' => 'شاحنات'])
        ->and($crossing->json('data'))->not->toHaveKey('created_at');
    assertMatchesContract($crossing, 'POST', '/v1/admin/crossings');

    $id = $crossing->json('data.id');
    $updated = $this->actingAs($this->superadmin)->putJson("/api/v1/admin/crossings/{$id}", ['name_ar' => 'معبر نصيب الحدودي', 'status' => 'closed'])->assertOk();
    expect($updated->json('data.status'))->toBe('closed');
    assertMatchesContract($updated, 'PUT', '/v1/admin/crossings/{id}');

    // A crossing with nothing optional filled.
    $this->actingAs($this->superadmin)->postJson('/api/v1/admin/crossings', ['name_ar' => 'مرفأ'])->assertCreated();
    $list = $this->actingAs($this->superadmin)->getJson('/api/v1/admin/crossings')->assertOk();
    expect($list->json('data'))->toHaveCount(2);
    assertMatchesContract($list, 'GET', '/v1/admin/crossings');

    // Sites: `tags` is always a list.
    $site = $this->actingAs($this->superadmin)->postJson('/api/v1/admin/sites', [
        'name' => 'موقع', 'url' => 'https://a.example', 'category' => 'خدمات', 'tags' => ['حكومي', 'خدمات'],
    ])->assertCreated();
    expect($site->json('data.tags'))->toBe(['حكومي', 'خدمات']);
    assertMatchesContract($site, 'POST', '/v1/admin/sites');
    $this->actingAs($this->superadmin)->postJson('/api/v1/admin/sites', ['name' => 'بلا وسوم', 'url' => 'https://b.example'])
        ->assertCreated()->assertJsonPath('data.tags', []);
    $sites = $this->actingAs($this->superadmin)->getJson('/api/v1/admin/sites')->assertOk();
    assertMatchesContract($sites, 'GET', '/v1/admin/sites');
    $siteUpdated = $this->actingAs($this->superadmin)->putJson('/api/v1/admin/sites/'.$site->json('data.id'), ['name' => 'موقع محدّث', 'url' => 'https://a.example'])->assertOk();
    assertMatchesContract($siteUpdated, 'PUT', '/v1/admin/sites/{id}');

    // House members.
    $member = $this->actingAs($this->superadmin)->postJson('/api/v1/admin/house/members', [
        'name_ar' => 'عضو', 'governorate_ar' => 'حمص', 'gender' => 'F', 'birth_year' => 1980, 'age' => 46, 'status' => 'active',
    ])->assertCreated();
    expect($member->json('data.birth_year'))->toBe(1980);
    assertMatchesContract($member, 'POST', '/v1/admin/house/members');
    $memberUpdated = $this->actingAs($this->superadmin)->putJson('/api/v1/admin/house/members/'.$member->json('data.id'), ['name_ar' => 'عضو محدّث'])->assertOk();
    assertMatchesContract($memberUpdated, 'PUT', '/v1/admin/house/members/{id}');
    $members = $this->actingAs($this->superadmin)->getJson('/api/v1/admin/house/members')->assertOk();
    assertMatchesContract($members, 'GET', '/v1/admin/house/members');
});

// ---- Transit moderation ---------------------------------------------------

describe('transit moderation', function () {
    beforeEach(function () {
        seedCity('homs');
        seedCity('aleppo');
        $this->staff = moduleStaff('transit');
    });

    it('answers an approval, a status change and a move with the route as data', function () {
        $draft = transitDraft('homs');
        $approved = $this->actingAs($this->staff)->postJson("/api/v1/admin/route-drafts/{$draft->id}/approve")->assertOk();
        expect($approved->json('data.city_id'))->toBe('homs')
            ->and($approved->json('meta.message'))->toBe('Draft approved');
        assertMatchesContract($approved, 'POST', '/v1/admin/route-drafts/{id}/approve');

        $id = $approved->json('data.id');
        $status = $this->actingAs($this->staff)->patchJson("/api/v1/admin/routes/{$id}/status", ['status' => 'hidden'])->assertOk();
        expect($status->json('data.status'))->toBe('hidden');
        assertMatchesContract($status, 'PATCH', '/v1/admin/routes/{id}/status');

        $moved = $this->actingAs($this->staff)->postJson("/api/v1/admin/routes/{$id}/move", ['city_id' => 'aleppo'])->assertOk();
        expect($moved->json('data.city_id'))->toBe('aleppo')
            ->and($moved->json('meta.message'))->toBe('Route moved successfully');
        assertMatchesContract($moved, 'POST', '/v1/admin/routes/{id}/move');
    });

    it('answers a route delete with no body', function () {
        transitRoute('r-1', 'homs');

        $res = $this->actingAs($this->staff)->deleteJson('/api/v1/admin/routes/r-1')->assertNoContent();

        expect($res->getContent())->toBe('');
    });

    it('answers an import with the pending draft as data', function () {
        $res = $this->actingAs($this->staff)->postJson('/api/v1/admin/routes/import-publish', [
            'city_id' => 'homs', 'name_ar' => 'خط مستورد', 'mode' => 'draft', 'price' => 30,
            'geojson' => ['type' => 'FeatureCollection', 'features' => [
                ['type' => 'Feature', 'properties' => [], 'geometry' => ['type' => 'LineString', 'coordinates' => [[36.66, 34.73], [36.68, 34.735], [36.71, 34.732]]]],
            ]],
        ])->assertCreated();

        expect($res->json('data.status'))->toBe('pending');
        assertMatchesContract($res, 'POST', '/v1/admin/routes/import-publish');
    });

    // The composer's spatial SQL needs PostGIS, so it is mocked: these check
    // the answer the controller builds from the composer's result.
    it('answers a combine with the new route as data', function () {
        $a = transitRoute('r-a', 'homs');
        $b = transitRoute('r-b', 'homs');
        $combined = transitRoute('r-ab', 'homs', ['name_ar' => 'خط مدموج']);
        $this->mock(TransitRouteComposer::class)->shouldReceive('combine')->once()
            ->andReturn(new CombineResult($combined, [$a->id, $b->id]));

        $res = $this->actingAs($this->staff)->postJson('/api/v1/admin/routes/combine', [
            'route_a_id' => 'r-a', 'route_b_id' => 'r-b', 'name_ar' => 'خط مدموج',
        ])->assertOk();

        expect($res->json('data.id'))->toBe('r-ab')
            ->and($res->json('meta.message'))->toBe('Routes combined successfully');
        assertMatchesContract($res, 'POST', '/v1/admin/routes/combine');
    });

    it('answers a split with both halves as data', function () {
        $route = transitRoute('r-1', 'homs');
        DB::table('stops')->insert([
            'id' => 'stop-mid', 'city_id' => 'homs', 'name_ar' => 'موقف', 'created_at' => now(), 'updated_at' => now(),
            'geometry' => spatialValue(['type' => 'Point', 'coordinates' => [36.66, 34.73]]),
        ]);
        $first = transitRoute('r-1a', 'homs', ['name_ar' => 'النصف الأول']);
        $second = transitRoute('r-1b', 'homs', ['name_ar' => 'النصف الثاني']);
        $this->mock(TransitRouteComposer::class)->shouldReceive('split')->once()
            ->andReturn(new SplitResult($first, $second, $route->id));

        $res = $this->actingAs($this->staff)->postJson('/api/v1/admin/routes/split', [
            'route_id' => 'r-1', 'split_stop_id' => 'stop-mid', 'name_a_ar' => 'النصف الأول', 'name_b_ar' => 'النصف الثاني',
        ])->assertOk();

        expect($res->json('data.route_a.id'))->toBe('r-1a')
            ->and($res->json('data.route_b.id'))->toBe('r-1b')
            ->and($res->json('meta.message'))->toBe('Route split successfully');
        assertMatchesContract($res, 'POST', '/v1/admin/routes/split');
    });
});
