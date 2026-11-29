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
    'create a figure' => ['compass.figures', fn (CompassEditor $e, Actor $a) => $e->createFigure($a, ['name' => 'شخصية', 'category' => CompassFigure::CATEGORIES[0], 'positions' => CompassEditor::positions([])])],
    'update a figure' => ['compass.figures', fn (CompassEditor $e, Actor $a) => $e->updateFigure($a, compassFigure(), ['name' => 'اسم'])],
    'toggle a figure' => ['compass.figures', fn (CompassEditor $e, Actor $a) => $e->toggleFigure($a, compassFigure())],
    'delete a figure' => ['compass.figures', fn (CompassEditor $e, Actor $a) => $e->deleteFigure($a, compassFigure())],
    'upload a portrait' => ['compass.figures', fn (CompassEditor $e, Actor $a) => $e->storeFigureImage($a, UploadedFile::fake()->image('p.png', 50, 50))],
    'create a persona' => ['compass.personas', fn (CompassEditor $e, Actor $a) => $e->createPersona($a, ['name' => 'نمط', 'icon' => 'Shield', 'short' => '', 'stances' => [], 'factoid' => '', 'center' => CompassEditor::positions([]), 'ranges' => [], 'enabled' => true, 'sort_order' => 1])],
    'update a persona' => ['compass.personas', fn (CompassEditor $e, Actor $a) => $e->updatePersona($a, compassPersona(), ['name' => 'اسم'])],
    'toggle a persona' => ['compass.personas', fn (CompassEditor $e, Actor $a) => $e->togglePersona($a, compassPersona())],
    'delete a persona' => ['compass.personas', fn (CompassEditor $e, Actor $a) => $e->deletePersona($a, compassPersona())],
]);

beforeEach(fn () => Storage::fake('public'));

it('refuses a write to an actor without its capability, inside the service', function (string $capability, Closure $write) {
    $other = $capability === 'compass.figures' ? 'compass.personas' : 'compass.figures';

    expect(fn () => $write(app(CompassEditor::class), compassActor([$other, 'compass.stats'])))
        ->toThrow(ActionNotAllowed::class);
})->with('compass writes');

it('lets an actor holding exactly that capability make the write', function (string $capability, Closure $write) {
    expect(fn () => $write(app(CompassEditor::class), compassActor([$capability])))->not->toThrow(Throwable::class);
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
