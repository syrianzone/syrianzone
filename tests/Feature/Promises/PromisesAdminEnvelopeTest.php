<?php

use App\Models\Promise;
use App\Models\PromiseSector;
use App\Models\PromiseSpeaker;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
| Promises admin API: the {data, included, meta} envelope. `data` is the
| resource the URL names (null for commands with nothing to return); for one
| release every response also keeps its old keys (expand, then contract).
*/

beforeEach(function () {
    $this->staff = moduleStaff('promises');
    $this->base = '/api/v1/admin/promises';
});

it('returns the promise as data on every promise endpoint', function (string $method, string $path, Closure $body, int $status) {
    $promise = Promise::factory()->create();
    $url = $this->base.str_replace('{id}', $promise->id, $path);

    $res = $this->actingAs($this->staff)->json($method, $url, $body($promise))->assertStatus($status);

    expect($res->json('data.id'))->not->toBeNull()
        ->and($res->json('promise'))->toBe($res->json('data'))
        ->and($res->json('success'))->toBeTrue();
})->with([
    'create' => ['POST', '', fn () => promisePayload(), 201],
    'update' => ['PUT', '/{id}', fn (Promise $p) => promisePayload(['version' => $p->fresh()->version]), 200],
    'publish' => ['POST', '/{id}/publish', fn () => [], 200],
    'reject' => ['POST', '/{id}/reject', fn () => ['reason' => 'غير موثق'], 200],
]);

it('answers commands with null data', function () {
    $speaker = PromiseSpeaker::factory()->pending()->create();

    $res = $this->actingAs($this->staff)->postJson("{$this->base}/speakers/{$speaker->id}/approve")->assertOk();

    expect($res->json())->toHaveKey('data')
        ->and($res->json('data'))->toBeNull()
        ->and($res->json('success'))->toBeTrue();
});

it('returns a sector in its admin shape, with its count and active flag', function () {
    $created = $this->actingAs($this->staff)
        ->postJson("{$this->base}/sectors", ['id' => 'energy', 'label' => 'الطاقة'])
        ->assertCreated();

    expect($created->json('data'))->toMatchArray(['id' => 'energy', 'label' => 'الطاقة', 'isActive' => true, 'promisesCount' => 0])
        ->and($created->json('sector'))->toBe(['id' => 'energy', 'label' => 'الطاقة', 'icon' => null]);

    $toggled = $this->actingAs($this->staff)->patchJson("{$this->base}/sectors/energy/toggle")->assertOk();
    expect($toggled->json('data.isActive'))->toBeFalse()
        ->and($toggled->json('isActive'))->toBeFalse()
        ->and(PromiseSector::find('energy')->is_active)->toBeFalse();
});

it('returns a speaker and the speaker search as data', function () {
    $created = $this->actingAs($this->staff)
        ->postJson("{$this->base}/speakers", ['name' => 'متحدث جديد'])
        ->assertCreated();

    expect($created->json('data.id'))->not->toBeNull()
        ->and($created->json('speaker'))->toBe($created->json('data'));

    $search = $this->actingAs($this->staff)->getJson("{$this->base}/speakers/search?q=متحدث")->assertOk();
    expect($search->json('data'))->toBe($search->json('speakers'));
});

it('returns an uploaded image url as data', function () {
    Storage::fake('public');
    Storage::fake('r2');

    $res = $this->actingAs($this->staff)
        ->post("{$this->base}/upload-image", ['image' => UploadedFile::fake()->image('shot.png', 100, 100), 'kind' => 'source'], ['Accept' => 'application/json'])
        ->assertOk();

    expect($res->json('data.url'))->not->toBeEmpty()
        ->and($res->json('url'))->toBe($res->json('data.url'));
});
