<?php

use App\Models\CompassFigure;
use App\Models\CompassPersona;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| Compass admin API: the {data} envelope
|--------------------------------------------------------------------------
|
| Every read and write under /api/v1/admin/compass answers with the roster
| or the record as `data` (null for a delete), and every answer matches the
| generated contract. A figure's positions and a persona's center and ranges
| are keyed by axis, so they are JSON objects even when empty.
|
*/

beforeEach(function () {
    Storage::fake('public');
    $this->admin = capabilityUser(['compass.figures', 'compass.personas']);
    $this->figures = '/api/v1/admin/compass/figures';
    $this->personas = '/api/v1/admin/compass/personas';
});

it('answers the figure roster and its writes in the envelope', function () {
    $created = $this->actingAs($this->admin)->postJson($this->figures, [
        'name' => 'شخصية', 'category' => 'civ', 'positions' => ['auth_lib' => 0.5], 'enabled' => true,
    ])->assertCreated();
    $id = $created->json('data.id');
    assertMatchesContract($created, 'POST', '/v1/admin/compass/figures');

    $list = $this->actingAs($this->admin)->getJson($this->figures)->assertOk();
    expect(array_keys($list->json()))->toBe(['data'])
        ->and(collect($list->json('data'))->pluck('id'))->toContain($id);
    assertMatchesContract($list, 'GET', '/v1/admin/compass/figures');

    assertMatchesContract($this->actingAs($this->admin)->putJson("{$this->figures}/{$id}", [
        'name' => 'شخصية معدلة', 'category' => 'civ', 'positions' => ['auth_lib' => -0.2],
    ])->assertOk(), 'PUT', '/v1/admin/compass/figures/{id}');

    $toggled = $this->actingAs($this->admin)->patchJson("{$this->figures}/{$id}/toggle")->assertOk();
    expect($toggled->json('data.enabled'))->toBeFalse();
    assertMatchesContract($toggled, 'PATCH', '/v1/admin/compass/figures/{id}/toggle');

    $upload = $this->actingAs($this->admin)->post("{$this->figures}/upload-image", [
        'image' => UploadedFile::fake()->image('portrait.png', 64, 64),
    ], ['Accept' => 'application/json'])->assertOk();
    expect($upload->json('data.path'))->toStartWith('images/compass/figures/');
    assertMatchesContract($upload, 'POST', '/v1/admin/compass/figures/upload-image');

    $deleted = $this->actingAs($this->admin)->deleteJson("{$this->figures}/{$id}")->assertOk();
    expect($deleted->json())->toBe(['data' => null]);
    assertMatchesContract($deleted, 'DELETE', '/v1/admin/compass/figures/{id}');
});

it('answers the persona roster and its writes in the envelope', function () {
    $created = $this->actingAs($this->admin)->postJson($this->personas, [
        'name' => 'نمط', 'stances' => ['موقف'], 'center' => ['auth_lib' => 0.4],
        'ranges' => ['central_federal' => ['min' => -1, 'max' => -0.3]],
    ])->assertCreated();
    $id = $created->json('data.id');
    assertMatchesContract($created, 'POST', '/v1/admin/compass/personas');

    assertMatchesContract($this->actingAs($this->admin)->getJson($this->personas)->assertOk(), 'GET', '/v1/admin/compass/personas');
    assertMatchesContract($this->actingAs($this->admin)->putJson("{$this->personas}/{$id}", ['name' => 'نمط معدل', 'stances' => ['موقف'], 'center' => ['auth_lib' => 0.1], 'ranges' => []])->assertOk(), 'PUT', '/v1/admin/compass/personas/{id}');
    assertMatchesContract($this->actingAs($this->admin)->patchJson("{$this->personas}/{$id}/toggle")->assertOk(), 'PATCH', '/v1/admin/compass/personas/{id}/toggle');

    $deleted = $this->actingAs($this->admin)->deleteJson("{$this->personas}/{$id}")->assertOk();
    expect($deleted->json())->toBe(['data' => null]);
    assertMatchesContract($deleted, 'DELETE', '/v1/admin/compass/personas/{id}');
});

it('sends empty axis maps as objects, never lists', function () {
    $figure = CompassFigure::create(['name' => 'بلا مواقف', 'category' => 'civ', 'align' => 'neutral', 'positions' => [], 'enabled' => true, 'sort_order' => 1]);
    $persona = CompassPersona::create(['slug' => 'empty', 'name' => 'فارغ', 'icon' => 'Shield', 'short' => '', 'stances' => [], 'factoid' => '', 'center' => [], 'ranges' => [], 'enabled' => true, 'sort_order' => 1]);

    // The raw bodies, since a decoded PHP array cannot tell {} from [].
    $figureBody = $this->actingAs($this->admin)->patchJson("{$this->figures}/{$figure->id}/toggle")->assertOk()->getContent();
    expect($figureBody)->toContain('"positions":{}');

    $personaBody = $this->actingAs($this->admin)->patchJson("{$this->personas}/{$persona->id}/toggle")->assertOk()->getContent();
    expect($personaBody)->toContain('"center":{}')->toContain('"ranges":{}')->toContain('"stances":[]');
});
