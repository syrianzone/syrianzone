<?php

use App\Models\SiteSetting;
use App\Models\User;
use Illuminate\Support\Facades\Cache;

/*
|--------------------------------------------------------------------------
| Navigation: safe links, no crash on save, disabled items for editors only
|--------------------------------------------------------------------------
|
| The navigation is read by the website and by the mobile apps. A stored
| `javascript:` or `//host` link is neutralised by React on the web but not by
| a mobile client, so only a site path or an http(s) URL is saved. A
| sub-category sent without `type` used to crash the save, and any guest
| could list disabled (unreleased) sections with `include_disabled=1`.
|
*/

beforeEach(function () {
    Cache::flush();
    $this->editor = capabilityUser('site.navigation');
    $this->item = fn (array $over = []) => $over + ['id' => 'custom-one', 'title' => 'عنصر', 'href' => '/custom'];
    $this->save = fn (array $item) => $this->actingAs($this->editor)->putJson('/api/v1/admin/navigation', ['items' => [$item]]);
});

it('saves a sub-category sent without a type as a web link', function () {
    $res = ($this->save)(($this->item)(['subCategories' => [
        ['title' => 'فرعي', 'href' => '/custom/sub'],
        ['title' => 'فرعي ٢', 'href' => '/custom/sub2', 'type' => null],
    ]]))->assertOk();

    $saved = collect($res->json('data.items'))->firstWhere('id', 'custom-one');
    expect(array_column($saved['subCategories'], 'type'))->toBe(['web', 'web']);
});

it('refuses a link that is not a site path or an http(s) URL', function (string $field, string $value) {
    $item = str_starts_with($field, 'sub.')
        ? ($this->item)(['subCategories' => [['title' => 'فرعي', 'href' => '/ok', substr($field, 4) => $value]]])
        : ($this->item)([$field => $value]);
    $errorKey = str_starts_with($field, 'sub.') ? 'items.0.subCategories.0.'.substr($field, 4) : "items.0.{$field}";

    ($this->save)($item)->assertStatus(422)->assertJsonValidationErrors($errorKey);

    expect(SiteSetting::where('key', SiteSetting::SITE_NAVIGATION_KEY)->exists())->toBeFalse();
})->with([
    ['href', 'javascript:alert(1)'],
    ['href', '//evil.example/x'],
    ['href', '/\\evil.example'],
    ['href', "/\t/evil.example"],
    ['href', 'data:text/html,x'],
    ['href', 'tel:+963'],
    ['href', 'evil.example'],
    ['target', 'javascript:alert(1)'],
    ['target', '//evil.example'],
    ['iconUrl', 'javascript:alert(1)'],
    ['iconUrl', '//evil.example/i.svg'],
    ['iconUrlDark', 'data:image/svg+xml,x'],
    ['image', 'javascript:alert(1)'],
    ['imageDark', '//evil.example/i.svg'],
    ['sub.href', 'javascript:alert(1)'],
    ['sub.href', '//evil.example/x'],
    ['sub.target', 'javascript:alert(1)'],
    ['sub.iconUrl', 'JaVaScRiPt:alert(1)'],
]);

it('refuses a native item with a script link too', function () {
    ($this->save)(($this->item)(['type' => 'native', 'href' => 'javascript:alert(1)', 'target' => 'custom_screen']))
        ->assertStatus(422)->assertJsonValidationErrors('items.0.href');
});

it('saves site paths, http(s) URLs and native screen names', function () {
    ($this->save)(($this->item)([
        'href' => '/custom/'.'صفحة',
        'type' => 'native',
        'target' => 'custom_screen',
        'iconUrl' => 'https://cdn.example/i.svg',
        'iconUrlDark' => '/assets/i-dark.svg',
        'subCategories' => [['title' => 'خارجي', 'href' => 'HTTPS://example.org/a?b=c', 'type' => 'external', 'target' => 'https://example.org/a?b=c']],
    ]))->assertOk();
});

it('saves the built-in navigation exactly as the admin page sends it back', function () {
    $defaults = SiteSetting::navigationDefaults();

    $this->actingAs($this->editor)
        ->putJson('/api/v1/admin/navigation', ['navbarOrder' => $defaults['navbarOrder'], 'items' => $defaults['items']])
        ->assertOk();

    // And again from what the read now returns (stored values, absolute icon URLs).
    $stored = SiteSetting::getNavigation();
    $this->actingAs($this->editor)
        ->putJson('/api/v1/admin/navigation', ['navbarOrder' => $stored['navbarOrder'], 'items' => $stored['items']])
        ->assertOk();
});

describe('include_disabled', function () {
    beforeEach(function () {
        $items = SiteSetting::navigationDefaults()['items'];
        $items[0]['enabled'] = false;
        $this->hiddenId = $items[0]['id'];
        $this->actingAs($this->editor)->putJson('/api/v1/admin/navigation', ['items' => $items])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->ids = fn ($response) => array_column($response->json('data.items'), 'id');
    });

    it('is ignored for a guest and for a signed-in user without the capability', function () {
        $guest = $this->getJson('/api/v1/navigation?include_disabled=1')->assertOk();
        // Never shared: the same URL answers an editor with more items.
        expect(($this->ids)($guest))->not->toContain($this->hiddenId)
            ->and($guest->headers->get('Cache-Control'))->toContain('private')->not->toContain('public');

        $member = $this->actingAs(User::factory()->create())->getJson('/api/v1/navigation?include_disabled=1')->assertOk();
        expect(($this->ids)($member))->not->toContain($this->hiddenId);

        $other = $this->actingAs(capabilityUser('site.popup'))->getJson('/api/v1/navigation?include_disabled=1')->assertOk();
        expect(($this->ids)($other))->not->toContain($this->hiddenId);
    });

    it('lists disabled items for a navigation editor, by session or by token, and keeps that answer private', function () {
        $session = $this->actingAs($this->editor)->getJson('/api/v1/navigation?include_disabled=1')->assertOk();
        expect(($this->ids)($session))->toContain($this->hiddenId)
            ->and($session->headers->get('Cache-Control'))->toContain('private')->toContain('no-cache')->not->toContain('public');

        $this->app['auth']->forgetGuards();
        $token = $this->editor->createToken('Phone', ['mobile'])->plainTextToken;
        $bearer = $this->withToken($token)->getJson('/api/v1/navigation?include_disabled=1')->assertOk();
        expect(($this->ids)($bearer))->toContain($this->hiddenId);

        // Without the flag the editor gets the public list like everyone else.
        $plain = $this->withToken($token)->getJson('/api/v1/navigation')->assertOk();
        expect(($this->ids)($plain))->not->toContain($this->hiddenId)
            ->and($plain->headers->get('Cache-Control'))->toContain('public');
    });

    it('answers 304 to an unchanged navigation, public or private', function () {
        $etag = $this->getJson('/api/v1/navigation')->assertOk()->headers->get('ETag');
        expect($etag)->not->toBeNull();
        $this->withHeaders(['If-None-Match' => $etag])->getJson('/api/v1/navigation')->assertStatus(304);

        $private = $this->actingAs($this->editor)->getJson('/api/v1/navigation?include_disabled=1')->assertOk()->headers->get('ETag');
        expect($private)->not->toBe($etag);
        $this->actingAs($this->editor)->withHeaders(['If-None-Match' => $private])
            ->getJson('/api/v1/navigation?include_disabled=1')->assertStatus(304);
    });
});
