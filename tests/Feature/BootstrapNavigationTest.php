<?php

use App\Models\SiteSetting;
use App\Models\User;

/*
| /api/v1/bootstrap is shared by public caches, so its navigation is the public
| one: a disabled (unreleased) item is listed only by /api/v1/navigation, and
| only to a navigation editor.
*/

it('leaves disabled navigation items out of the bootstrap, as /navigation does', function () {
    $items = SiteSetting::navigationDefaults()['items'];
    $items[0]['enabled'] = false;
    $hidden = $items[0]['id'];
    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['site.navigation']]);
    $this->actingAs($editor)->putJson('/api/v1/admin/navigation', ['items' => $items])->assertOk();
    $this->app['auth']->forgetGuards();

    $ids = array_column($this->getJson('/api/v1/bootstrap')->assertOk()->json('data.navigation.items'), 'id');
    $public = array_column($this->getJson('/api/v1/navigation')->assertOk()->json('data.items'), 'id');

    expect($ids)->not->toContain($hidden)
        ->and($ids)->toBe($public);
});
