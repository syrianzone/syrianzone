<?php

/*
|--------------------------------------------------------------------------
| Navigation and popup admin answer the JSON client in the envelope
|--------------------------------------------------------------------------
|
| The admin pages save through the JSON client: the saved setting is `data`
| and the confirmation is `meta.message`. Navigation's JSON answer used to
| be {status, navigation}; those keys stay beside `data` for one release.
| An Inertia form post still gets its redirect until the routes move.
|
*/

beforeEach(fn () => $this->admin = capabilityUser(['site.popup', 'site.navigation']));

it('returns the saved popup as data', function () {
    $res = $this->actingAs($this->admin)->putJson('/api/v1/admin/site-popup', [
        'title' => 'عنوان', 'description' => 'وصف', 'buttonText' => 'افتح', 'dismissText' => 'لاحقاً',
        'link' => 'https://syrian.zone/promises', 'enabled' => true,
    ])->assertOk();

    expect($res->json('data.title'))->toBe('عنوان')
        ->and($res->json('data.version'))->toBeInt()
        ->and($res->json('meta.message'))->toBe('تم حفظ إعدادات النافذة المنبثقة');
});

it('answers a bad popup with field errors', function () {
    $this->actingAs($this->admin)->putJson('/api/v1/admin/site-popup', ['title' => 'x', 'link' => 'http://insecure.example'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['description', 'link']);
});

it('returns the saved navigation as data, with the old keys beside it', function () {
    $res = $this->actingAs($this->admin)->putJson('/api/v1/admin/navigation', ['reset' => true])->assertOk();

    expect($res->json('data.items'))->toBeArray()->not->toBeEmpty()
        ->and($res->json('meta.message'))->toBe('تمت استعادة الترتيب الافتراضي للأقسام والقوائم')
        ->and($res->json('status'))->toBe('ok')
        ->and($res->json('navigation'))->toBe($res->json('data'));
});

it('still redirects an Inertia form post', function () {
    $this->actingAs($this->admin)
        ->withHeaders(['X-Inertia' => 'true'])
        ->put('/api/v1/admin/navigation', ['reset' => true])
        ->assertRedirect();
});
