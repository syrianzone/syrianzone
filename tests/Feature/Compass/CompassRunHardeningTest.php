<?php

use App\Models\CompassResult;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/*
|--------------------------------------------------------------------------
| Compass runs: only real statements, axes, blocs and personas are stored
|--------------------------------------------------------------------------
|
| A run is stored and, for the statistics and share links, served back to
| everyone. Its maps are therefore held to the keys the client engine writes
| and to bounded values, and the statistics ignore whatever an older row holds.
|
*/

beforeEach(fn () => Cache::flush());

/** A run as the result page posts it (extra client-only keys included). */
function realCompassRun(array $overrides = []): array
{
    return array_merge([
        'id' => 'local-1',
        'version' => 'full',
        'answers' => ['auth_lib#0' => 2, 'identity_civic#24' => -2, 'align#21' => 0, 'sect_memory#20' => 1],
        'scores' => [
            'auth_lib' => 1, 'rel_sec' => null, 'soc_cap' => -0.25, 'nat_glob' => 0, 'mil_pac' => null, 'ret_rec' => null,
            'central_federal' => null, 'identity_civic' => -1, 'ris_communal' => null, 'women_rights' => null, 'sect_memory' => 0.5,
        ],
        'align' => ['west' => 12, 'gulf' => -6, 'turkish' => 0, 'east' => 1.5, 'neutral' => 0],
        'topFigure' => 'شخصية', 'topScore' => 0.8, 'spectrum' => 'tech_reform', 'consistency' => 0.9, 'answered' => 4,
        'createdAt' => '2026-11-30T10:00:00.000Z',
    ], $overrides);
}

it('accepts a real run on every route', function () {
    $this->postJson('/api/v1/compass/stats', realCompassRun())->assertOk();
    $this->postJson('/api/v1/compass/shares', ['version' => 'full', 'answers' => realCompassRun()['answers']])->assertOk();
    $this->actingAs(User::factory()->create())->postJson('/api/v1/compass/results', realCompassRun())->assertCreated();
});

it('refuses answers that are not real statements or real choices', function (array $answers) {
    $this->postJson('/api/v1/compass/stats', realCompassRun(['answers' => $answers]))
        ->assertStatus(422)->assertJsonValidationErrors('answers');
    $this->postJson('/api/v1/compass/shares', ['version' => 'short', 'answers' => $answers])
        ->assertStatus(422)->assertJsonValidationErrors('answers');
    $this->actingAs(User::factory()->create())->postJson('/api/v1/compass/results', realCompassRun(['answers' => $answers]))
        ->assertStatus(422)->assertJsonValidationErrors('answers');

    expect(CompassResult::count())->toBe(0);
})->with([
    'unknown axis' => [['junk#0' => 1]],
    'no index' => [['auth_lib' => 1]],
    'index past the bank' => [['auth_lib#60' => 1]],
    'padded index' => [['auth_lib#01' => 1]],
    'out of range' => [['auth_lib#0' => 3]],
    'fraction' => [['auth_lib#0' => 0.5]],
    'nested blob' => [['auth_lib#0' => ['x' => str_repeat('a', 1000)]]],
    'text' => [['auth_lib#0' => 'abc']],
    'a numeric string with a long tail' => [['auth_lib#0' => '2.'.str_repeat('0', 5000)]],
    'a numeric string' => [['auth_lib#0' => '1']],
]);

it('refuses scores and alignment outside the axes, the blocs and their ranges', function (string $field, array $value) {
    $this->postJson('/api/v1/compass/stats', realCompassRun([$field => $value]))
        ->assertStatus(422)->assertJsonValidationErrors($field);
    $this->actingAs(User::factory()->create())->postJson('/api/v1/compass/results', realCompassRun([$field => $value]))
        ->assertStatus(422)->assertJsonValidationErrors($field);
})->with([
    'overflowing score' => ['scores', ['auth_lib' => '1e309']],
    'score out of range' => ['scores', ['auth_lib' => 1.5]],
    'unknown axis' => ['scores', ['made_up' => 0.1]],
    'nested score' => ['scores', ['auth_lib' => ['a' => 1]]],
    'unknown bloc' => ['align', ['mars' => 1]],
    'overflowing bloc' => ['align', ['west' => '1e309']],
    'bloc out of range' => ['align', ['west' => 5000]],
    'score as a long numeric string' => ['scores', ['auth_lib' => '0.'.str_repeat('1', 5000)]],
    'bloc as a numeric string' => ['align', ['west' => '1']],
]);

it('refuses a spectrum that is not a slug, and does not count one no persona carries', function () {
    $this->postJson('/api/v1/compass/stats', realCompassRun(['spectrum' => '<b>اشترِ الآن</b>']))
        ->assertStatus(422)->assertJsonValidationErrors('spectrum');

    // Each submission below is judged on its own, not by the guest limit of
    // one per ten minutes. `tech_reform` is a persona the migrations seed.
    Cache::flush();
    $this->postJson('/api/v1/compass/stats', realCompassRun(['spectrum' => 'tech_reform']))->assertOk();
    Cache::flush();
    $this->postJson('/api/v1/compass/stats', realCompassRun(['spectrum' => 'made-up-label']))->assertOk();

    expect(CompassResult::pluck('spectrum')->all())->toBe(['tech_reform', null]);
});

it('keeps the public statistics up when stored rows hold junk', function () {
    compassRun(['answers' => ['auth_lib#0' => 2], 'scores' => ['auth_lib' => 0.5], 'align' => ['west' => 1]]);

    // Written straight to the table: what a row stored before the rules could hold.
    DB::table('compass_results')->insert([
        'user_id' => null, 'version' => 'short', 'stats_consent' => true, 'answered' => 1,
        'answers' => json_encode(['junk-key' => 1, 'auth_lib#0' => 9, 'auth_lib#1' => 'x', 'rel_sec#0' => ['a' => 1]]),
        'scores' => '{"auth_lib":"1e309","made_up":0.3,"rel_sec":7}',
        'align' => '{"west":"1e309","mars":4}',
        'spectrum' => '<script>',
        'created_at' => now(), 'updated_at' => now(),
    ]);

    $stats = $this->getJson('/api/v1/compass/stats')->assertOk()->json('data.stats');

    expect($stats['total'])->toBe(2)
        ->and(array_keys($stats['questions']))->toBe(['auth_lib#0'])
        ->and($stats['questions']['auth_lib#0']['all']['n'])->toBe(1)
        ->and($stats['axisAverages']['all']['auth_lib'])->toBe(0.5)
        ->and($stats['axisAverages']['all']['rel_sec'])->toBeNull()
        ->and($stats['bySpectrum']['all'])->toBe([['id' => 'tech_reform', 'count' => 1]]);

    $this->get('/compass/stats')->assertOk();
});

it('counts a signed-in mobile user on their own statistics limit, not the shared guest one', function () {
    $this->postJson('/api/v1/compass/stats', realCompassRun())->assertOk();
    $this->postJson('/api/v1/compass/stats', realCompassRun())->assertStatus(429);

    $token = User::factory()->create()->createToken('Phone', ['mobile'])->plainTextToken;
    app('auth')->forgetGuards();

    $this->withToken($token)->postJson('/api/v1/compass/stats', realCompassRun())->assertOk();
    $this->withToken($token)->postJson('/api/v1/compass/stats', realCompassRun())->assertOk();
});
