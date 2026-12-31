<?php

use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

/*
|--------------------------------------------------------------------------
| Compass admin (anonymous statistics)
|--------------------------------------------------------------------------
|
| The section is gated on the `compass.stats` capability through
| CompassAdmin / ModuleCapabilityGuard, so a superadmin gets it by default
| (superadmin resolves the whole catalogue) and any other account needs the
| explicit grant ticked in the Filament user form.
|
| The numbers must only ever describe rows the test taker opted into sharing:
| an account-saved run and a withdrawn anonymous run are both excluded.
|
*/

it('redirects guests and forbids accounts without the capability', function () {
    $this->get('/admin/compass')->assertRedirect();

    $plain = User::factory()->create(['role' => 'user', 'permissions' => []]);
    $this->actingAs($plain)->get('/admin/compass')->assertForbidden();
});

it('lets a capability holder and the superadmin in, and renders the stats', function () {
    compassRun();

    $this->actingAs(moduleStaff('compass'))
        ->get('/admin/compass')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Admin/Compass/Index')
            ->where('stats.total', 1)
            // Per-scope persona distribution, axis averages and question counts
            // are now shared with the public page.
            ->where('stats.bySpectrum.all.0.id', 'tech_reform')
            ->where('stats.bySpectrum.short.0.id', 'tech_reform')
            ->where('stats.axisAverages.all.auth_lib', 0.5)
            ->where('stats.axisAverages.short.auth_lib', 0.5)
            ->where('stats.questions.auth_lib#0.all.n', 1)
            ->where('stats.questions.auth_lib#0.all.counts.4', 1)
        );

    // Superadmin resolves the whole catalogue, so no explicit grant is needed.
    $superadmin = User::factory()->create(['role' => 'superadmin']);
    $this->actingAs($superadmin)->get('/admin/compass')->assertOk();
});

it('counts only anonymous rows that consented', function () {
    compassRun();                            // counted
    compassRun(['stats_consent' => false]);  // withdrawn on purpose

    $owner = User::factory()->create();
    compassRun(['user_id' => $owner->id]);   // saved to an account, not stats

    $this->actingAs(moduleStaff('compass'))
        ->get('/admin/compass')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Admin/Compass/Index')
            ->where('stats.total', 1)
            ->where('stats.byVersion.short', 1)
        );
});

it('redirects figures-only and personas-only moderators visiting /admin/compass to their permitted page', function () {
    $figuresOnly = capabilityUser('compass.figures');
    $this->actingAs($figuresOnly)
        ->get('/admin/compass')
        ->assertRedirect('/admin/compass/figures');

    $personasOnly = capabilityUser('compass.personas');
    $this->actingAs($personasOnly)
        ->get('/admin/compass')
        ->assertRedirect('/admin/compass/personas');

    // A user with both figures and personas (but no stats) lands on figures first.
    $both = capabilityUser(['compass.figures', 'compass.personas']);
    $this->actingAs($both)
        ->get('/admin/compass')
        ->assertRedirect('/admin/compass/figures');

    // A user with unrelated capabilities still receives 403.
    $unrelated = capabilityUser('polls.create');
    $this->actingAs($unrelated)
        ->get('/admin/compass')
        ->assertForbidden();
});
