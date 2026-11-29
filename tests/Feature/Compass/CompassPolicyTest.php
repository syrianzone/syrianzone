<?php

use App\Exceptions\ActionNotAllowed;
use App\Models\CompassFigure;
use App\Models\CompassPersona;
use App\Models\User;
use App\Services\Compass\CompassEditor;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| CompassEditor authorizes every Compass write itself
|--------------------------------------------------------------------------
|
| CompassPolicy is the routes' capability map (compass.figures for the
| figure roster, compass.personas for the persona roster), applied inside
| CompassEditor to the Actor it is given.
|
*/

function compassActor(array $permissions): Actor
{
    $user = User::factory()->create(['permissions' => $permissions]);
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

function compassFigure(array $attributes = []): CompassFigure
{
    static $n = 0;

    return CompassFigure::create([
        'name' => 'شخصية '.++$n, 'category' => 'current', 'align' => 'neutral',
        'positions' => CompassEditor::positions([]), 'enabled' => true, 'sort_order' => $n,
        ...$attributes,
    ]);
}

function compassPersona(): CompassPersona
{
    static $n = 0;
    $n++;

    return CompassPersona::create([
        'slug' => "persona-{$n}", 'name' => "نمط {$n}", 'icon' => 'Shield', 'short' => '', 'stances' => [],
        'factoid' => '', 'center' => CompassEditor::positions([]), 'ranges' => [], 'enabled' => true, 'sort_order' => $n,
    ]);
}

dataset('compass writes', [
    'create a figure' => ['compass.figures', fn (CompassEditor $e, Actor $a, array $f) => $e->createFigure($a, ['name' => 'شخصية جديدة', 'category' => CompassFigure::CATEGORIES[0], 'positions' => CompassEditor::positions([])])],
    'update a figure' => ['compass.figures', fn (CompassEditor $e, Actor $a, array $f) => $e->updateFigure($a, $f['figure'], ['name' => 'اسم'])],
    'toggle a figure' => ['compass.figures', fn (CompassEditor $e, Actor $a, array $f) => $e->toggleFigure($a, $f['figure'])],
    'delete a figure' => ['compass.figures', fn (CompassEditor $e, Actor $a, array $f) => $e->deleteFigure($a, $f['figure'])],
    'upload a portrait' => ['compass.figures', fn (CompassEditor $e, Actor $a, array $f) => $e->storeFigureImage($a, UploadedFile::fake()->image('p.png', 50, 50))],
    'create a persona' => ['compass.personas', fn (CompassEditor $e, Actor $a, array $f) => $e->createPersona($a, ['name' => 'نمط جديد', 'icon' => 'Shield', 'short' => '', 'stances' => [], 'factoid' => '', 'center' => CompassEditor::positions([]), 'ranges' => [], 'enabled' => true, 'sort_order' => 9])],
    'update a persona' => ['compass.personas', fn (CompassEditor $e, Actor $a, array $f) => $e->updatePersona($a, $f['persona'], ['name' => 'اسم'])],
    'toggle a persona' => ['compass.personas', fn (CompassEditor $e, Actor $a, array $f) => $e->togglePersona($a, $f['persona'])],
    'delete a persona' => ['compass.personas', fn (CompassEditor $e, Actor $a, array $f) => $e->deletePersona($a, $f['persona'])],
]);

beforeEach(function () {
    Storage::fake('public');
    Storage::disk('public')->put('images/compass/figures/portrait.png', 'x');
    $this->fixtures = [
        'figure' => compassFigure(['image_path' => 'images/compass/figures/portrait.png']),
        'persona' => compassPersona(),
    ];
});

/** Everything a Compass write could change: the rows and the stored files. */
function compassState(array $fixtures): array
{
    return [
        CompassFigure::count(),
        CompassPersona::count(),
        CompassFigure::find($fixtures['figure']->id)?->getAttributes(),
        CompassPersona::find($fixtures['persona']->id)?->getAttributes(),
        Storage::disk('public')->allFiles(),
    ];
}

it('refuses a write to an actor without its capability, inside the service, and changes nothing', function (string $capability, Closure $write) {
    $other = $capability === 'compass.figures' ? 'compass.personas' : 'compass.figures';
    $actor = compassActor([$other, 'compass.stats']);
    $before = compassState($this->fixtures);

    expect(fn () => $write(app(CompassEditor::class), $actor, $this->fixtures))
        ->toThrow(ActionNotAllowed::class);

    expect(compassState($this->fixtures))->toBe($before);
})->with('compass writes');

it('lets an actor holding exactly that capability make the write', function (string $capability, Closure $write) {
    $actor = compassActor([$capability]);
    $before = compassState($this->fixtures);

    expect(fn () => $write(app(CompassEditor::class), $actor, $this->fixtures))->not->toThrow(Throwable::class);

    // And the write did change something.
    expect(compassState($this->fixtures))->not->toBe($before);
})->with('compass writes');

it('holds an MCP agent to the token, not only the owner', function () {
    $owner = User::factory()->create(['permissions' => ['compass.figures', 'compass.personas']]);
    $actor = Actor::fromAgent(AgentContext::for($owner, agentToken($owner, ['compass.personas'])));

    expect(fn () => app(CompassEditor::class)->toggleFigure($actor, compassFigure()))
        ->toThrow(ActionNotAllowed::class);
});

it('deletes a figure\'s portrait only when it is the app\'s own path and no other figure uses it', function () {
    Storage::disk('public')->put('images/compass/figures/shared.png', 'x');
    Storage::disk('public')->put('images/compass/figures/own.png', 'x');
    $editor = app(CompassEditor::class);
    $actor = compassActor(['compass.figures']);

    $sharedA = compassFigure(['image_path' => 'images/compass/figures/shared.png']);
    compassFigure(['image_path' => 'images/compass/figures/shared.png']);
    $editor->deleteFigure($actor, $sharedA);
    Storage::disk('public')->assertExists('images/compass/figures/shared.png');

    $editor->deleteFigure($actor, compassFigure(['image_path' => 'images/compass/figures/own.png']));
    Storage::disk('public')->assertMissing('images/compass/figures/own.png');
});
