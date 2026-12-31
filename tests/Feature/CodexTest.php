<?php

use App\Models\CodexProject;
use App\Models\DirectorySuggestion;
use App\Models\SiteSetting;
use App\Models\User;
use App\Services\Codex\CodexData;
use App\Services\Codex\CodexImporter;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    app(CodexImporter::class)->importIfEmpty();
});

it('renders /codex overview hub and /codex/projects directory with ItemList JSON-LD', function () {
    $this->get('/codex')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Codex/Index')
            ->has('featured_projects')
            ->has('community.discord.channels', 5)
            ->has('community.charter', 5)
            ->has('stats.projects_count')
        )
        ->assertSee('مجتمع كوديكس سوريا', false)
        ->assertSee('ItemList', false);

    $this->get('/codex/projects')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Codex/Projects')
            ->has('projects')
        );
});

it('renders /codex/explore as the Syrian GitHub contributors directory and 301-redirects /syrian-contributors', function () {
    $this->get('/syrian-contributors')
        ->assertMovedPermanently()
        ->assertRedirect('/codex/explore');

    $this->get('/codex/explore')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Codex/Explore')
            ->has('developers')
            ->has('github_contributors')
            ->has('stats.developers_count')
            ->has('stats.github_contributors_count')
            ->has('synced_at')
        );
});

it('syncs Codex project stats with authentication and ETag caching while preserving the custom URL', function () {
    config(['services.github.token' => 'codex-test-token']);
    $project = CodexProject::where('slug', 'syrian-zone')->firstOrFail();
    $customUrl = 'https://github.com/syrianzone/syrianzone/tree/main/docs';
    $project->forceFill(['stars_count' => 10, 'github_synced_at' => null, 'github_url' => $customUrl])->save();

    Http::fake([
        'https://api.github.com/repos/syrianzone/syrianzone' => Http::sequence()
            ->push([
                'stargazers_count' => 250,
                'forks_count' => 45,
                'open_issues_count' => 12,
                'html_url' => 'https://github.com/syrianzone/syrianzone',
                'pushed_at' => '2026-12-25T10:00:00Z',
                'license' => ['spdx_id' => 'MIT'],
                'language' => 'TypeScript',
                'archived' => false,
            ], 200, ['ETag' => 'W/"etag-syrianzone-1"'])
            ->push('', 304),
    ]);

    $this->artisan('codex:sync-projects --limit=1')->assertSuccessful();

    $project->refresh();
    expect($project->stars_count)->toBe(250)
        ->and($project->forks_count)->toBe(45)
        ->and($project->github_url)->toBe($customUrl)
        ->and($project->github_synced_at)->not->toBeNull();

    // Second run sends If-None-Match and handles 304 without overwriting stars.
    CodexProject::query()->update(['github_synced_at' => now()]);
    $project->forceFill(['github_synced_at' => now()->subDay()])->save();

    $this->artisan('codex:sync-projects --limit=1')->assertSuccessful();
    expect($project->fresh()->stars_count)->toBe(250);
    Http::assertSent(fn ($request) => $request->hasHeader('If-None-Match', 'W/"etag-syrianzone-1"')
        && $request->hasHeader('Authorization', 'Bearer codex-test-token'));
});

it('auto-disables looking_for_contributors for repos inactive for over 12 months', function () {
    CodexProject::query()->update(['github_synced_at' => now()]);
    $stale = CodexProject::where('slug', 'learning-studio')->firstOrFail();
    $stale->forceFill([
        'looking_for_contributors' => true,
        'repo_pushed_at' => now()->subMonths(18),
        'github_synced_at' => null,
    ])->save();

    Http::fake([
        'https://api.github.com/repos/Syrian-Open-Source/learning-studio' => Http::response([
            'stargazers_count' => 117,
            'forks_count' => 15,
            'open_issues_count' => 1,
            'html_url' => 'https://github.com/Syrian-Open-Source/learning-studio',
            'pushed_at' => now()->subMonths(18)->toIso8601String(),
            'license' => ['spdx_id' => 'MIT'],
            'language' => 'Markdown',
            'archived' => false,
        ], 200),
    ]);

    $this->artisan('codex:sync-projects --limit=1')->assertSuccessful();
    expect($stale->fresh()->looking_for_contributors)->toBeFalse();
});

it('does not let a project metadata preview acknowledge unsaved GitHub changes', function () {
    CodexProject::query()->update(['github_synced_at' => now()]);
    $project = CodexProject::where('slug', 'syrian-zone')->firstOrFail();
    $project->update(['stars_count' => 10, 'github_synced_at' => now()->subDay()]);

    Http::preventStrayRequests();
    Http::fake(fn ($request) => $request->hasHeader('If-None-Match')
        ? Http::response('', 304)
        : Http::response(['stargazers_count' => 250], 200, ['ETag' => '"preview"']));

    $this->artisan('codex:sync-projects --limit=1 --dry-run')->assertSuccessful();
    expect($project->fresh()->stars_count)->toBe(10);

    $this->artisan('codex:sync-projects --limit=1')->assertSuccessful();
    expect($project->fresh()->stars_count)->toBe(250);
});

it('disables contributor recruitment when an unchanged GitHub repository is archived', function () {
    CodexProject::query()->update(['github_synced_at' => now()]);
    $project = CodexProject::where('slug', 'syrian-zone')->firstOrFail();
    $project->update(['github_synced_at' => now()->subDay()]);
    Http::fake([
        'https://api.github.com/repos/syrianzone/syrianzone' => Http::sequence()
            ->push(['archived' => true, 'pushed_at' => now()->toISOString()], 200, ['ETag' => '"archived"'])
            ->push('', 304),
    ]);

    $this->artisan('codex:sync-projects --limit=1')->assertSuccessful();
    $project->refresh()->update(['looking_for_contributors' => true, 'github_synced_at' => now()->subHour()]);
    $this->artisan('codex:sync-projects --limit=1')->assertSuccessful();

    expect($project->fresh()->looking_for_contributors)->toBeFalse();
});

it('discards GitHub metadata for a repository changed during refresh', function () {
    CodexProject::query()->update(['github_synced_at' => now()]);
    $project = CodexProject::where('slug', 'syrian-zone')->firstOrFail();
    $project->update(['github_synced_at' => now()->subDay(), 'stars_count' => 10]);

    Http::fake(function () use ($project) {
        CodexProject::whereKey($project->id)->update([
            'github_repo' => 'example/new-project',
            'github_url' => 'https://github.com/example/new-project',
            'version' => $project->version + 1,
        ]);

        return Http::response(['stargazers_count' => 250, 'archived' => true], 200);
    });
    $this->artisan('codex:sync-projects --limit=1')->assertSuccessful();

    expect($project->fresh()->stars_count)->toBe(10)
        ->and($project->fresh()->github_url)->toBe('https://github.com/example/new-project')
        ->and($project->fresh()->status)->not->toBe('archived');
});

it('lets other projects through when the oldest metadata request fails', function () {
    CodexProject::query()->update(['github_synced_at' => now()]);
    $broken = CodexProject::where('slug', 'syrian-zone')->firstOrFail();
    $next = CodexProject::where('slug', 'learning-studio')->firstOrFail();
    $broken->update(['github_synced_at' => now()->subDays(2)]);
    $next->update(['github_synced_at' => now()->subDay()]);
    Http::preventStrayRequests();
    Http::fake([
        'https://api.github.com/repos/syrianzone/syrianzone' => Http::response([], 404),
        'https://api.github.com/repos/Syrian-Open-Source/learning-studio' => Http::response(['stargazers_count' => 81], 200),
    ]);

    $this->artisan('codex:sync-projects --limit=1')->assertSuccessful();
    $this->artisan('codex:sync-projects --limit=1')->assertSuccessful();

    expect($next->fresh()->stars_count)->toBe(81)
        ->and($broken->fresh()->github_synced_at->equalTo($broken->github_synced_at))->toBeTrue();
});

it('syncs Codex directory contributors into site_settings with bot filtering and ETag caching', function () {
    config(['services.github.token' => 'codex-test-token']);
    $this->travelTo(Carbon::parse('2026-12-27 06:00:00', 'UTC'));
    $sunday = Carbon::parse('2026-12-27 00:00:00', 'UTC')->timestamp;
    CodexProject::query()->whereNotIn('slug', ['syrian-zone', 'learning-studio'])->update(['is_own_repo' => false]);

    Http::preventStrayRequests();
    Http::fake([
        'https://api.github.com/repos/syrianzone/syrianzone/stats/contributors' => Http::sequence()->push([
            [
                'total' => 12,
                'author' => ['login' => 'hadealahmad', 'type' => 'User', 'avatar_url' => 'https://avatars.githubusercontent.com/u/1'],
                'weeks' => [
                    ['w' => $sunday - 7 * 86400, 'c' => 3],
                    ['w' => $sunday - 14 * 86400, 'c' => 9],
                ],
            ],
            [
                'total' => 50,
                'author' => ['login' => 'dependabot[bot]', 'type' => 'Bot', 'avatar_url' => ''],
                'weeks' => [['w' => $sunday, 'c' => 50]],
            ],
        ], 200, ['ETag' => 'W/"contrib-etag-1"'])->push('', 304),
        'https://api.github.com/repos/Syrian-Open-Source/learning-studio/stats/contributors' => Http::response([
            [
                'total' => 37,
                'author' => ['login' => 'hadealahmad', 'type' => 'User'],
                'weeks' => [
                    ['w' => $sunday - 14 * 86400, 'c' => 5],
                    ['w' => $sunday - 56 * 86400, 'c' => 13],
                    ['w' => $sunday - 420 * 86400, 'c' => 19],
                ],
            ],
        ], 200),
        'https://api.github.com/users/*' => Http::response(['name' => 'هادي الأحمد'], 200),
    ]);

    $this->artisan('codex:sync-contributors')->assertSuccessful();

    $stored = SiteSetting::where('key', SiteSetting::CODEX_CONTRIBUTORS_SNAPSHOT_KEY)->first();
    expect($stored)->not->toBeNull()
        ->and($stored->value['meta']['contributors_count'])->toBe(1)
        ->and($stored->value['contributors'][0]['username'])->toBe('hadealahmad')
        ->and($stored->value['contributors'][0]['weekly_contributions'])->toBe(3)
        ->and($stored->value['contributors'][0]['monthly_contributions'])->toBe(17)
        ->and($stored->value['contributors'][0]['yearly_contributions'])->toBe(30)
        ->and($stored->value['contributors'][0]['total_contributions'])->toBe(49);

    $projectRefs = array_column($stored->value['contributors'][0]['projects'], null, 'slug');
    expect($projectRefs['syrian-zone'])->toMatchArray([
        'commits' => 12,
        'weekly_contributions' => 3,
        'monthly_contributions' => 12,
        'yearly_contributions' => 12,
    ])->and($projectRefs['learning-studio'])->toMatchArray([
        'commits' => 37,
        'weekly_contributions' => 0,
        'monthly_contributions' => 5,
        'yearly_contributions' => 18,
    ]);

    $this->getJson('/api/v1/codex/developers?q=hadealahmad')->assertOk()
        ->assertJsonPath('data.0.projects.0.slug', 'learning-studio')
        ->assertJsonPath('data.0.projects.0.weekly_contributions', 0)
        ->assertJsonPath('data.0.projects.0.monthly_contributions', 5)
        ->assertJsonPath('data.0.projects.0.yearly_contributions', 18);

    $this->artisan('codex:sync-contributors')->assertSuccessful();
    expect($stored->fresh()->value['contributors'])->toBe($stored->value['contributors']);
    Http::assertSent(fn ($request) => $request->hasHeader('If-None-Match', 'W/"contrib-etag-1"')
        && $request->hasHeader('Authorization', 'Bearer codex-test-token'));
});

it('retains the complete contributor snapshot after limited or failed scans and replaces it after recovery', function () {
    CodexProject::query()->update(['is_own_repo' => false]);
    CodexProject::whereIn('slug', ['syrian-zone', 'learning-studio'])->update(['is_own_repo' => true, 'is_hidden' => false]);
    $previous = ['meta' => ['synced_at' => '2026-12-20T06:00:00Z'], 'contributors' => [['username' => 'previous']]];
    $setting = SiteSetting::create(['key' => SiteSetting::CODEX_CONTRIBUTORS_SNAPSHOT_KEY, 'value' => $previous]);

    Http::preventStrayRequests();
    Http::fake([
        'https://api.github.com/repos/syrianzone/syrianzone/stats/contributors' => Http::response([], 204),
        'https://api.github.com/repos/Syrian-Open-Source/learning-studio/stats/contributors' => Http::sequence()->push([], 503)->push([], 204),
    ]);

    $this->artisan('codex:sync-contributors --limit=1')->assertFailed();
    Http::assertNothingSent();

    $this->artisan('codex:sync-contributors')->assertFailed();
    expect($setting->fresh()->value)->toBe($previous);

    $this->artisan('codex:sync-contributors')->assertSuccessful();
    expect($setting->fresh()->value['meta']['projects_scanned'])->toBe(2)
        ->and($setting->fresh()->value['contributors'])->toBe([]);
});

it('renders a Codex project detail page with SoftwareSourceCode JSON-LD and 404s unknown slugs', function () {
    $this->get('/codex/projects/syrian-zone')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Codex/Show')
            ->where('project.slug', 'syrian-zone')
            ->has('related')
        )
        ->assertSee('SoftwareSourceCode', false);

    $this->get('/codex/projects/non-existent-project-slug')
        ->assertNotFound();
});

it('serves public /api/v1/codex project endpoints in the standard envelope with ETag caching', function () {
    $list = $this->getJson('/api/v1/codex/projects?category=civic&looking_for_contributors=1');
    $list->assertOk()
        ->assertJsonStructure(['data', 'meta' => ['pagination' => ['current_page', 'last_page', 'per_page', 'total']]]);
    expect($list->headers->get('ETag'))->not->toBeNull();

    $this->getJson('/api/v1/codex/projects/syrian-zone')
        ->assertOk()
        ->assertJsonPath('data.slug', 'syrian-zone')
        ->assertJsonStructure(['data', 'meta' => ['related']]);

    $this->getJson('/api/v1/codex/developers?maintainers_only=1')
        ->assertOk()
        ->assertJsonStructure(['data', 'meta' => ['pagination' => ['current_page', 'last_page', 'per_page', 'total']]]);
});

it('allows signed-in visitors to submit Codex project suggestions and moderators to manage projects', function () {
    $visitor = User::factory()->create();

    $this->actingAs($visitor)
        ->postJson('/api/v1/suggestions/codex', [
            'kind' => 'add',
            'title' => 'Syrian Maps Toolkit',
            'details' => 'مكتبة مفتوحة المصدر لرسم الخرائط الإدارية السورية بلغة TypeScript.',
            'payload' => [
                'github_url' => 'https://github.com/example/syrian-maps',
                'category' => 'libraries',
                'primary_language' => 'TypeScript',
                'license' => 'MIT',
            ],
        ])
        ->assertCreated();

    expect(DirectorySuggestion::forModule('codex')->count())->toBe(1);

    $this->actingAs($visitor)
        ->postJson('/api/v1/admin/codex/projects', [])
        ->assertForbidden();

    $editor = User::factory()->create([
        'permissions' => [
            PermissionCatalogue::CODEX_CREATE,
            PermissionCatalogue::CODEX_EDIT,
            PermissionCatalogue::CODEX_TOGGLE,
            PermissionCatalogue::CODEX_DELETE,
        ],
    ]);

    $this->actingAs($editor)
        ->get('/admin/codex')
        ->assertOk()
        ->assertInertia(fn ($page) => $page->component('Admin/Codex/Index'));

    $created = $this->actingAs($editor)
        ->postJson('/api/v1/admin/codex/projects', [
            'slug' => 'demo-syrian-tool',
            'name' => 'Demo Syrian Tool',
            'name_ar' => 'أداة سورية تجريبية',
            'tagline_ar' => 'أداة مفتوحة المصدر لتجربة إدارة دليل كوديكس.',
            'description_ar' => 'وصف تفصيلي لأداة سورية مفتوحة المصدر تهدف لتبسيط عمل المطوّرين.',
            'category' => 'dev-tools',
            'status' => 'active',
            'github_repo' => 'example/demo-syrian-tool',
            'license' => 'MIT',
            'primary_language' => 'TypeScript',
            'looking_for_contributors' => true,
        ])
        ->assertCreated()
        ->assertJsonPath('data.slug', 'demo-syrian-tool');

    $id = $created->json('data.id');

    $this->actingAs($editor)
        ->putJson("/api/v1/admin/codex/projects/{$id}", [
            'name_ar' => 'أداة سورية محدّثة',
            'is_featured' => true,
        ])
        ->assertOk()
        ->assertJsonPath('data.name_ar', 'أداة سورية محدّثة');

    $this->actingAs($editor)
        ->patchJson("/api/v1/admin/codex/projects/{$id}/toggle")
        ->assertOk()
        ->assertJsonPath('data.is_hidden', true);

    $this->actingAs($editor)
        ->deleteJson("/api/v1/admin/codex/projects/{$id}")
        ->assertOk();

    expect(CodexProject::find($id))->toBeNull();
});

it('projects the new Codex navigation from old defaults while preserving the saved menu', function () {
    DB::table('site_settings')->updateOrInsert(
        ['key' => SiteSetting::SITE_NAVIGATION_KEY],
        [
            'value' => json_encode([
                'items' => [
                    [
                        'id' => 'codex',
                        'title' => 'رابط كوديكس المخصص',
                        'subtitle' => 'مجتمع المبرمجين والمصممين السوريين على ديسكورد',
                        'href' => 'https://discord.gg/NqE8849VzA',
                        'type' => 'external',
                        'target' => 'https://discord.gg/NqE8849VzA',
                        'subCategories' => [['id' => 'custom-guides', 'title' => 'أدلّتي', 'href' => '/about']],
                    ],
                    [
                        'id' => 'contributors',
                        'title' => 'المساهمون',
                        'href' => '/syrian-contributors',
                        'type' => 'web',
                        'target' => '/syrian-contributors',
                        'subCategories' => [],
                    ],
                ],
            ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'created_at' => now(),
            'updated_at' => now(),
        ],
    );

    $stored = DB::table('site_settings')->where('key', SiteSetting::SITE_NAVIGATION_KEY)->value('value');
    $byId = collect(SiteSetting::getNavigation()['items'])->keyBy('id');

    expect($byId['codex']['href'])->toBe('/codex')
        ->and($byId['codex']['type'])->toBe('web')
        ->and($byId['codex']['title'])->toBe('رابط كوديكس المخصص')
        ->and(array_column($byId['codex']['subCategories'], 'id'))->toBe(['custom-guides', 'codex_projects', 'codex_explore'])
        ->and($byId['contributors']['href'])->toBe('/codex/explore')
        ->and(DB::table('site_settings')->where('key', SiteSetting::SITE_NAVIGATION_KEY)->value('value'))->toBe($stored);
});

it('keeps a Codex suggestion attached to the original project after its slug is reused', function () {
    $project = CodexProject::where('slug', 'syrian-zone')->firstOrFail();
    $this->actingAs(User::factory()->create())->postJson('/api/v1/suggestions/codex', [
        'kind' => 'edit',
        'target_id' => $project->slug,
        'details' => 'اقتراح لتحديث تفاصيل المشروع الأصلي في دليل كوديكس.',
    ])->assertCreated();

    $project->update(['slug' => 'syrian-zone-renamed']);
    CodexProject::where('slug', 'syrotp')->firstOrFail()->update(['slug' => 'syrian-zone']);
    $editor = User::factory()->create(['permissions' => [PermissionCatalogue::CODEX_EDIT]]);
    $response = $this->actingAs($editor)->getJson('/api/v1/admin/codex/suggestions')->assertOk();
    $response->assertJsonPath('data.0.target_edit_url', "/admin/codex?edit_id={$project->id}");
});

it('serves empty results for pages beyond the size of the Codex directories', function () {
    $page = PHP_INT_MAX;
    $this->getJson("/api/v1/codex/projects?page={$page}")->assertOk()->assertJsonCount(0, 'data');
    $this->getJson("/api/v1/codex/developers?page={$page}")->assertOk()->assertJsonCount(0, 'data');
});

it('requires the visibility capability when changing visibility through a project update', function () {
    $project = CodexProject::where('slug', 'syrian-zone')->firstOrFail();
    $editor = User::factory()->create(['permissions' => [PermissionCatalogue::CODEX_EDIT]]);
    $visibilityEditor = User::factory()->create(['permissions' => [
        PermissionCatalogue::CODEX_EDIT,
        PermissionCatalogue::CODEX_TOGGLE,
    ]]);
    $url = "/api/v1/admin/codex/projects/{$project->id}";

    $this->actingAs($editor)->putJson($url, ['is_hidden' => true])->assertForbidden();
    expect($project->fresh()->is_hidden)->toBeFalse();
    $this->putJson($url, ['name' => 'Syrian Zone Updated'])->assertOk();
    $project->update(['github_synced_at' => now()]);
    $this->putJson($url, ['github_repo' => 'example/syrian-zone'])
        ->assertOk()->assertJsonPath('data.github_synced_at', null);

    $this->actingAs($visibilityEditor)->putJson($url, ['is_hidden' => true])
        ->assertOk()->assertJsonPath('data.is_hidden', true);
    $this->actingAs($editor)->putJson($url, ['is_hidden' => false])->assertForbidden();
    expect($project->fresh()->is_hidden)->toBeTrue();
});

it('preserves custom GitHub links during repository edits and keeps default links in sync', function (?string $currentUrl, array $attributes, string $expectedUrl) {
    $project = CodexProject::where('slug', 'syrian-zone')->firstOrFail();
    $project->update(['github_url' => $currentUrl]);
    $editor = User::factory()->create(['permissions' => [PermissionCatalogue::CODEX_EDIT]]);

    $this->actingAs($editor)
        ->putJson("/api/v1/admin/codex/projects/{$project->id}", ['github_repo' => 'example/new-repo', ...$attributes])
        ->assertOk()
        ->assertJsonPath('data.github_repo', 'example/new-repo')
        ->assertJsonPath('data.github_url', $expectedUrl);
})->with([
    'custom URL omitted' => ['https://github.com/syrianzone/syrianzone/tree/main/docs', [], 'https://github.com/syrianzone/syrianzone/tree/main/docs'],
    'canonical URL omitted' => ['https://github.com/SyrianZone/SyrianZone/', [], 'https://github.com/example/new-repo'],
    'stored URL missing' => [null, [], 'https://github.com/example/new-repo'],
    'custom URL edited explicitly' => ['https://github.com/syrianzone/syrianzone/tree/main/docs', ['github_url' => 'https://github.com/example/new-repo/tree/main/docs'], 'https://github.com/example/new-repo/tree/main/docs'],
    'custom URL reset explicitly' => ['https://github.com/syrianzone/syrianzone/tree/main/docs', ['github_url' => null], 'https://github.com/example/new-repo'],
]);

it('keeps the public directory empty after its last project is deleted', function () {
    $last = CodexProject::where('slug', 'syrian-zone')->firstOrFail();
    CodexProject::query()->whereKeyNot($last->id)->delete();
    $editor = User::factory()->create(['permissions' => [PermissionCatalogue::CODEX_DELETE]]);

    $this->actingAs($editor)->deleteJson("/api/v1/admin/codex/projects/{$last->id}")->assertOk();

    expect(app(CodexData::class)->allProjects())->toBe([]);
    $this->getJson('/api/v1/codex/projects')->assertOk()->assertJsonCount(0, 'data');
    $this->get('/codex/projects/syrian-zone')->assertNotFound();
});

it('uses current public project links and adds current maintainer roles to snapshot contributors', function () {
    CodexProject::where('slug', 'syrian-zone')->update(['slug' => 'syrian-zone-updated', 'name_ar' => 'الاسم الجديد']);
    CodexProject::where('slug', 'learning-studio')->firstOrFail()->update([
        'maintainers' => [['github' => 'ExampleDev', 'name' => 'Example Dev', 'role_ar' => 'مشرف']],
    ]);
    CodexProject::where('slug', 'syrotp')->firstOrFail()->update(['is_hidden' => true]);
    SiteSetting::create([
        'key' => SiteSetting::CODEX_CONTRIBUTORS_SNAPSHOT_KEY,
        'value' => ['contributors' => [[
            'username' => 'exampledev',
            'total_contributions' => 8,
            'projects' => [
                ['slug' => 'syrian-zone', 'github_repo' => 'SyrianZone/SyrianZone', 'name_ar' => 'الاسم القديم', 'commits' => 4],
                ['slug' => 'syrotp', 'commits' => 2],
                ['slug' => 'deleted-project', 'commits' => 2],
            ],
        ]]],
    ]);
    $developer = collect(app(CodexData::class)->developers())->firstWhere('username', 'exampledev');

    expect($developer['is_maintainer'])->toBeTrue()
        ->and($developer['projects'])->toBe([
            [
                'slug' => 'syrian-zone-updated',
                'name_ar' => 'الاسم الجديد',
                'commits' => 4,
                'weekly_contributions' => null,
                'monthly_contributions' => null,
                'yearly_contributions' => null,
                'role_ar' => null,
            ],
            [
                'slug' => 'learning-studio',
                'name_ar' => CodexProject::where('slug', 'learning-studio')->value('name_ar'),
                'commits' => 0,
                'weekly_contributions' => 0,
                'monthly_contributions' => 0,
                'yearly_contributions' => 0,
                'role_ar' => 'مشرف',
            ],
        ]);
});

it('rejects path-traversal github_repo values and does not resurrect seed rows when all projects are hidden', function () {
    $editor = User::factory()->create([
        'permissions' => [PermissionCatalogue::CODEX_CREATE],
    ]);

    $this->actingAs($editor)
        ->postJson('/api/v1/admin/codex/projects', [
            'slug' => 'bad-repo-test',
            'name' => 'Bad Repo',
            'name_ar' => 'مستودع غير صالح',
            'tagline_ar' => 'اختبار رفض مسارات غير صالحة.',
            'description_ar' => 'وصف تجريبي للتحقق من رفض مسار GitHub غير صالح.',
            'category' => 'dev-tools',
            'github_repo' => '../users',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['github_repo']);

    CodexProject::query()->update(['is_hidden' => true]);
    app(CodexData::class)->forget();

    expect(app(CodexData::class)->allProjects())->toBe([]);
});
