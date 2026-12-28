<?php

use App\Models\DirectorySuggestion;
use App\Models\Martyr;
use App\Models\SiteSetting;
use App\Models\User;
use App\Services\Martyrs\MartyrService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;

function martyrsEditor(): User
{
    return User::factory()->create(['role' => 'user', 'permissions' => ['martyrs.edit']]);
}

function martyrSuggestion(array $overrides = []): DirectorySuggestion
{
    return DirectorySuggestion::create([
        'module' => 'martyrs',
        'kind' => 'add',
        'title' => 'اسم للاختبار',
        'details' => 'ملاحظة للمحررين',
        'payload' => ['role' => 'مسعف متطوع', 'governorate' => 'homs', 'died_on' => 'آذار 2012', 'bio' => 'نبذة قصيرة.'],
        'source_url' => 'https://example.com/news',
        'user_id' => User::factory()->create()->id,
        'status' => 'pending',
        ...$overrides,
    ]);
}

it('temporarily disables the public /martyrs page, suggestions, navigation, sitemap, and llms.txt', function () {
    Cache::flush();

    $this->get('/martyrs')->assertRedirect('/');
    expect($this->get('/martyrs')->getStatusCode())->toBe(302);

    $this->actingAs(User::factory()->create())
        ->postJson('/api/v1/suggestions/martyrs', [
            'kind' => 'add',
            'title' => 'اسم للاختبار',
            'details' => 'ملاحظة للمحررين',
            'source_url' => 'https://example.com/news',
            'payload' => ['role' => 'مسعف متطوع', 'governorate' => 'homs', 'died_on' => 'آذار 2012', 'bio' => 'نبذة قصيرة.'],
        ])->assertNotFound();

    $navItems = collect($this->getJson('/api/v1/navigation')->assertOk()->json('data.items'));
    expect($navItems->firstWhere('id', 'martyrs'))->toBeNull();

    $this->get('/')->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
        ->where('siteNavigation.items', fn ($items) => collect($items)->firstWhere('id', 'martyrs') === null));

    expect($this->get('/sitemap.xml')->assertOk()->getContent())->not->toContain('/martyrs')
        ->and($this->get('/llms.txt')->assertOk()->getContent())->not->toContain('/martyrs');
});

it('removes martyrs from a previously saved site_navigation setting via migration', function () {
    DB::table('site_settings')->updateOrInsert(
        ['key' => SiteSetting::SITE_NAVIGATION_KEY],
        [
            'value' => json_encode([
                'navbarTopCount' => 5,
                'navbarOrder' => ['roznama', 'martyrs', 'justice'],
                'items' => [
                    ['id' => 'roznama', 'title' => 'الروزنامة', 'href' => '/roznama', 'enabled' => true],
                    ['id' => 'martyrs', 'title' => 'شهداء الثورة', 'href' => '/martyrs', 'enabled' => true],
                    ['id' => 'justice', 'title' => 'العدالة الانتقالية', 'href' => '/justice', 'enabled' => true],
                ],
                'version' => 2,
            ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'created_at' => now(),
            'updated_at' => now(),
        ],
    );

    $migration = require database_path('migrations/2026_12_27_100000_hide_martyrs_from_site_navigation.php');
    $migration->up();

    $stored = json_decode((string) DB::table('site_settings')->where('key', SiteSetting::SITE_NAVIGATION_KEY)->value('value'), true);
    expect(array_column($stored['items'], 'id'))->toBe(['roznama', 'justice'])
        ->and($stored['navbarOrder'])->toBe(['roznama', 'justice'])
        ->and(collect(SiteSetting::getNavigation()['items'])->firstWhere('id', 'martyrs'))->toBeNull();
});

it('preserves curated and visitor-added martyr data and editor review workflows while public /martyrs is disabled', function () {
    $service = app(MartyrService::class);
    expect($service->nameOf('hamza-al-khatib'))->toBe('حمزة علي الخطيب');

    $suggestion = martyrSuggestion();
    $this->actingAs(martyrsEditor())->postJson("/api/v1/admin/martyrs/suggestions/{$suggestion->id}/accept")->assertOk();

    $published = $service->published();
    expect($published)->toHaveCount(1)
        ->and($published[0]['name'])->toBe('اسم للاختبار')
        ->and($published[0]['governorate'])->toBe('homs')
        ->and($published[0]['died_on'])->toBe('آذار 2012')
        ->and($published[0]['source_url'])->toBe('https://example.com/news')
        ->and($published[0])->not->toHaveKey('details');
});

it('publishes nothing for a dismissed addition or an accepted correction', function () {
    $editor = martyrsEditor();
    $dismissed = martyrSuggestion();
    $correction = martyrSuggestion(['kind' => 'edit', 'target_id' => 'hamza-al-khatib', 'payload' => null]);

    $this->actingAs($editor)->postJson("/api/v1/admin/martyrs/suggestions/{$dismissed->id}/dismiss")->assertOk();
    $this->actingAs($editor)->postJson("/api/v1/admin/martyrs/suggestions/{$correction->id}/accept")->assertOk();

    expect(Martyr::count())->toBe(0);
});

it('lets an editor correct and hide an added person in /admin/martyrs, and nobody else', function () {
    $martyr = Martyr::create(['slug' => 'added-test', 'name' => 'اسم للاختبار']);
    $url = '/api/v1/admin/martyrs/added-test';

    $this->putJson($url, ['is_active' => false])->assertUnauthorized();
    $this->actingAs(User::factory()->create(['role' => 'user', 'permissions' => ['jobs.edit']]))
        ->putJson($url, ['is_active' => false])->assertForbidden();

    $this->actingAs(martyrsEditor())->putJson($url, ['role' => 'طبيب'])->assertOk()->assertJsonPath('data.role', 'طبيب');
    $this->putJson($url, ['is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);
    expect($martyr->refresh()->name)->toBe('اسم للاختبار')
        ->and(app(MartyrService::class)->published())->toBe([]);
    $this->putJson('/api/v1/admin/martyrs/added-missing', ['is_active' => false])->assertNotFound();

    $this->get('/admin/martyrs')->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
        ->component('Admin/Martyrs/Index')
        ->has('martyrs', 1)
        ->where('pendingSuggestionsCount', 0));
});
