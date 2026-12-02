<?php

use App\Models\CompassPersona;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Inertia\Testing\AssertableInertia as Assert;

/*
|--------------------------------------------------------------------------
| Public compass statistics
|--------------------------------------------------------------------------
|
| A public page of aggregates only: counts, per-length averages and the average
| answer to a single question. It must never expose anything that singles out a
| run (consistency, recent submissions, timestamps), and must count only the
| anonymous runs whose owner consented to statistics.
|
*/

beforeEach(fn () => Cache::flush());

it('is public and renders without authentication', function () {
    $this->get('/compass/stats')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Compass/Stats'));
});

it('counts only anonymous consented runs', function () {
    compassRun();                                  // counted
    compassRun(['stats_consent' => false]);        // withdrawn
    $owner = User::factory()->create();
    compassRun(['user_id' => $owner->id]);         // saved to an account

    $this->get('/compass/stats')->assertInertia(fn (Assert $page) => $page
        ->where('stats.total', 1)
    );
});

it('averages a question and breaks the counts down by length', function () {
    compassRun(['version' => 'short', 'answers' => ['auth_lib#0' => 2], 'spectrum' => 'tech_reform']);
    compassRun(['version' => 'short', 'answers' => ['auth_lib#0' => -2], 'spectrum' => 'civic_reform']);
    compassRun(['version' => 'full', 'answers' => ['auth_lib#0' => 2], 'spectrum' => 'tech_reform']);

    $this->get('/compass/stats')->assertInertia(fn (Assert $page) => $page
        ->where('stats.total', 3)
        ->where('stats.byVersion.short', 2)
        ->where('stats.byVersion.full', 1)
        ->where('stats.questions.auth_lib#0.all.n', 3)
        ->where('stats.questions.auth_lib#0.all.counts.0', 1) // one strongly-disagree
        ->where('stats.questions.auth_lib#0.all.counts.4', 2) // two strongly-agree
        ->where('stats.questions.auth_lib#0.short.n', 2)
        // Persona distribution follows the length filter.
        ->where('stats.bySpectrum.all.0.id', 'tech_reform')
        ->where('stats.bySpectrum.all.0.count', 2)
        ->where('stats.bySpectrum.short.0.count', 1)
        ->has('stats.bySpectrum.short', 2)
        ->has('stats.bySpectrum.full', 1)
        ->where('stats.bySpectrum.full.0.id', 'tech_reform')
    );
});

it('never exposes consistency or recent submissions', function () {
    compassRun();

    $this->get('/compass/stats')->assertInertia(fn (Assert $page) => $page
        ->missing('stats.consistency')
        ->missing('stats.avgConsistency')
        ->missing('stats.recent')
    );
});

// The website's page always named them; the app reads the api.
it('names a disabled persona that still has counted runs in the api', function () {
    $persona = CompassPersona::where('slug', 'tech_reform')->firstOrFail();
    $persona->update(['enabled' => false]);
    compassRun(['spectrum' => 'tech_reform']);

    $this->getJson('/api/v1/compass/stats')->assertOk()
        ->assertJsonPath('data.stats.bySpectrum.all.0.id', 'tech_reform')
        ->assertJsonFragment(['id' => 'tech_reform', 'name' => $persona->name]);
});
