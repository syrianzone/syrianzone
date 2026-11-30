<?php

/*
|--------------------------------------------------------------------------
| Navigation and popup admin answer the JSON client in the envelope
|--------------------------------------------------------------------------
|
| The admin pages save through the JSON client: the saved setting is `data`
| and the confirmation is `meta.message`. Navigation's JSON answer used to
| be {status, navigation}; those keys were kept for one release and are gone
| now, and so is the redirect an Inertia form post used to get.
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
    assertMatchesContract($res, 'PUT', '/v1/admin/site-popup');
});

it('answers a bad popup with field errors', function () {
    $this->actingAs($this->admin)->putJson('/api/v1/admin/site-popup', ['title' => 'x', 'link' => 'http://insecure.example'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['description', 'link']);
});

it('returns the saved navigation as data, without the old keys beside it', function () {
    $res = $this->actingAs($this->admin)->putJson('/api/v1/admin/navigation', ['reset' => true])->assertOk();

    expect($res->json('data.items'))->toBeArray()->not->toBeEmpty()
        ->and($res->json('meta.message'))->toBe('تمت استعادة الترتيب الافتراضي للأقسام والقوائم')
        ->and($res->json())->not->toHaveKey('status')
        ->and($res->json())->not->toHaveKey('navigation');
    assertMatchesContract($res, 'PUT', '/v1/admin/navigation');
});

it('answers a saved navigation, merged over the built-in tools, in the documented shape', function () {
    $defaults = $this->actingAs($this->admin)->putJson('/api/v1/admin/navigation', ['reset' => true])->json('data');
    $items = array_reverse($defaults['items']);

    $res = $this->actingAs($this->admin)->putJson('/api/v1/admin/navigation', [
        'navbarTopCount' => 4,
        'items' => $items,
    ])->assertOk();

    expect($res->json('data.navbarTopCount'))->toBe(4)
        ->and($res->json('data.items.0.id'))->toBe($items[0]['id']);
    assertMatchesContract($res, 'PUT', '/v1/admin/navigation');

    // The public read serves the stored navigation in its documented shape.
    $public = $this->getJson('/api/v1/navigation?include_disabled=1')->assertOk();
    expect($public->json('data.items.0.id'))->toBe($items[0]['id']);
    assertMatchesContract($public, 'GET', '/v1/navigation');
});

it('answers a form post with the envelope too', function () {
    $this->actingAs($this->admin)
        ->withHeaders(['X-Inertia' => 'true'])
        ->put('/api/v1/admin/navigation', ['reset' => true])
        ->assertOk()
        ->assertJsonStructure(['data' => ['items'], 'meta' => ['message']]);
});
