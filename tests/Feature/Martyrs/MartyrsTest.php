<?php

use App\Models\DirectorySuggestion;
use App\Models\Martyr;
use App\Models\User;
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

it('publishes a visitor\'s addition only once an editor accepts it, and never the notes to editors', function () {
    $this->actingAs(User::factory()->create())
        ->postJson('/api/v1/suggestions/martyrs', [
            'kind' => 'add',
            'title' => 'اسم للاختبار',
            'details' => 'ملاحظة للمحررين',
            'source_url' => 'https://example.com/news',
            'payload' => ['role' => 'مسعف متطوع', 'governorate' => 'homs', 'died_on' => 'آذار 2012', 'bio' => 'نبذة قصيرة.', 'is_active' => true],
        ])->assertCreated();

    $this->get('/martyrs')->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
        ->component('Martyrs/Index')
        ->has('added', 0));

    $id = DirectorySuggestion::sole()->id;
    $this->actingAs(martyrsEditor())->postJson("/api/v1/admin/martyrs/suggestions/{$id}/accept")->assertOk();

    $this->get('/martyrs')->assertInertia(fn (AssertableInertia $page) => $page
        ->has('added', 1)
        ->where('added.0.name', 'اسم للاختبار')
        ->where('added.0.governorate', 'homs')
        ->where('added.0.died_on', 'آذار 2012')
        ->where('added.0.source_url', 'https://example.com/news')
        ->missing('added.0.details'));
});

it('publishes nothing for a dismissed addition or an accepted correction', function () {
    $editor = martyrsEditor();
    $dismissed = martyrSuggestion();
    $correction = martyrSuggestion(['kind' => 'edit', 'target_id' => 'hamza-al-khatib', 'payload' => null]);

    $this->actingAs($editor)->postJson("/api/v1/admin/martyrs/suggestions/{$dismissed->id}/dismiss")->assertOk();
    $this->actingAs($editor)->postJson("/api/v1/admin/martyrs/suggestions/{$correction->id}/accept")->assertOk();

    expect(Martyr::count())->toBe(0);
});

it('accepts corrections for curated and added people, and refuses an unknown one or governorate', function () {
    $this->actingAs(User::factory()->create());
    $send = fn (array $data) => $this->postJson('/api/v1/suggestions/martyrs', ['details' => 'التاريخ غير صحيح والصواب عام 2013.', ...$data]);

    $send(['kind' => 'edit', 'target_id' => 'hamza-al-khatib'])->assertCreated();
    expect(DirectorySuggestion::sole()->target_label)->toBe('حمزة علي الخطيب');

    $send(['kind' => 'edit', 'target_id' => 'nobody'])->assertUnprocessable();
    $send(['kind' => 'add', 'title' => 'اسم', 'payload' => ['governorate' => 'atlantis']])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('payload.governorate');
});

it('lets an editor correct and hide an added person, and nobody else', function () {
    $martyr = Martyr::create(['slug' => 'added-test', 'name' => 'اسم للاختبار']);
    $url = '/api/v1/admin/martyrs/added-test';

    $this->putJson($url, ['is_active' => false])->assertUnauthorized();
    $this->actingAs(User::factory()->create(['role' => 'user', 'permissions' => ['jobs.edit']]))
        ->putJson($url, ['is_active' => false])->assertForbidden();

    $this->actingAs(martyrsEditor())->putJson($url, ['role' => 'طبيب'])->assertOk()->assertJsonPath('data.role', 'طبيب');
    $this->putJson($url, ['is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);
    expect($martyr->refresh()->name)->toBe('اسم للاختبار');
    $this->putJson('/api/v1/admin/martyrs/added-missing', ['is_active' => false])->assertNotFound();

    $this->get('/martyrs')->assertInertia(fn (AssertableInertia $page) => $page->has('added', 0));
    $this->get('/admin/martyrs')->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
        ->component('Admin/Martyrs/Index')
        ->has('martyrs', 1)
        ->where('pendingSuggestionsCount', 0));
});
