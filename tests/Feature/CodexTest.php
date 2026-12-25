<?php

use App\Models\CodexProject;
use App\Models\DirectorySuggestion;
use App\Models\SiteSetting;
use App\Models\User;
use App\Services\Codex\CodexData;
use App\Services\Codex\CodexImporter;
use App\Support\Permissions\PermissionCatalogue;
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

it('syncs Codex project stats from GitHub REST with ETag 304 caching', function () {
    $project = CodexProject::where('slug', 'syrian-zone')->firstOrFail();
    $project->forceFill(['stars_count' => 10, 'github_synced_at' => null])->save();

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
        ->and($project->github_synced_at)->not->toBeNull();

    // Second run sends If-None-Match and handles 304 without overwriting stars.
    CodexProject::query()->update(['github_synced_at' => now()]);
    $project->forceFill(['github_synced_at' => now()->subDay()])->save();

    $this->artisan('codex:sync-projects --limit=1')->assertSuccessful();
    expect($project->fresh()->stars_count)->toBe(250);
    Http::assertSent(fn ($request) => $request->hasHeader('If-None-Match', 'W/"etag-syrianzone-1"'));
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

it('syncs Codex directory contributors into site_settings with bot filtering and ETag caching', function () {
    $now = now()->timestamp;

    Http::fake([
        'https://api.github.com/repos/syrianzone/syrianzone/stats/contributors' => Http::response([
            [
                'total' => 12,
                'author' => ['login' => 'hadealahmad', 'type' => 'User', 'avatar_url' => 'https://avatars.githubusercontent.com/u/1'],
                'weeks' => [
                    ['w' => $now - 2 * 86400, 'c' => 3],
                    ['w' => $now - 14 * 86400, 'c' => 9],
                ],
            ],
            [
                'total' => 50,
                'author' => ['login' => 'dependabot[bot]', 'type' => 'Bot', 'avatar_url' => ''],
                'weeks' => [['w' => $now - 86400, 'c' => 50]],
            ],
        ], 200, ['ETag' => 'W/"contrib-etag-1"']),
        'https://api.github.com/users/*' => Http::response(['name' => 'هادي الأحمد'], 200),
    ]);

    $this->artisan('codex:sync-contributors --limit=1')->assertSuccessful();

    $stored = SiteSetting::where('key', SiteSetting::CODEX_CONTRIBUTORS_SNAPSHOT_KEY)->first();
    expect($stored)->not->toBeNull()
        ->and($stored->value['meta']['contributors_count'])->toBe(1)
        ->and($stored->value['contributors'][0]['username'])->toBe('hadealahmad')
        ->and($stored->value['contributors'][0]['weekly_contributions'])->toBe(3)
        ->and($stored->value['contributors'][0]['monthly_contributions'])->toBe(12)
        ->and($stored->value['contributors'][0]['total_contributions'])->toBe(12);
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

it('updates stored site_navigation in place via the Codex navigation migration', function () {
    DB::table('site_settings')->updateOrInsert(
        ['key' => SiteSetting::SITE_NAVIGATION_KEY],
        [
            'value' => json_encode([
                'items' => [
                    [
                        'id' => 'codex',
                        'title' => 'مجتمع كوديكس',
                        'subtitle' => 'مجتمع المبرمجين والمصممين السوريين على ديسكورد',
                        'href' => 'https://discord.gg/NqE8849VzA',
                        'type' => 'external',
                        'target' => 'https://discord.gg/NqE8849VzA',
                        'subCategories' => [],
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

    $migration = require database_path('migrations/2026_12_25_120200_update_codex_navigation_in_site_settings.php');
    $migration->up();

    $stored = json_decode((string) DB::table('site_settings')->where('key', SiteSetting::SITE_NAVIGATION_KEY)->value('value'), true);
    $byId = collect($stored['items'])->keyBy('id');

    expect($byId['codex']['href'])->toBe('/codex')
        ->and($byId['codex']['type'])->toBe('web')
        ->and($byId['codex']['subCategories'])->toHaveCount(2)
        ->and($byId['contributors']['href'])->toBe('/codex/explore');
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
