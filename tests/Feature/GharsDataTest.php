<?php

use App\Models\GharsPlant;
use App\Services\Ghars\GharsData;
use App\Services\Ghars\GharsImporter;
use App\Services\Ghars\GharsRules;
use App\Support\Facts;
use Illuminate\Support\Facades\Cache;

/**
 * Holds the Ghars guide to the sourcing, horticultural and attribution rules
 * in docs/modules/ghars.md.
 */
function seedGharsPlants(): array
{
    return Facts::json('ghars')['plants'] ?? [];
}

function validGharsRecord(): array
{
    return collect(seedGharsPlants())->firstWhere('slug', 'syrian-oregano');
}

test('the seed file has plants and every one passes the sourcing and care rules', function () {
    $rules = app(GharsRules::class);

    expect(seedGharsPlants())->not->toBeEmpty();
    foreach (seedGharsPlants() as $record) {
        expect($rules->errors($record))->toBe([], $record['slug'] ?? '?');
    }
});

test('slugs and scientific names in the seed file are unique', function () {
    $slugs = array_column(seedGharsPlants(), 'slug');
    $scientific = array_column(seedGharsPlants(), 'scientific');

    expect(array_unique($slugs))->toHaveCount(count($slugs));
    expect(array_unique($scientific))->toHaveCount(count($scientific));
});

test('the migration imports the seed file as published plants, in order', function () {
    expect(GharsPlant::query()->orderBy('position')->pluck('slug')->all())
        ->toBe(array_column(seedGharsPlants(), 'slug'));
    expect(app(GharsData::class)->all())->toBe(array_values(seedGharsPlants()));
});

test('exporting the published plants reproduces the seed file byte for byte', function () {
    expect(app(GharsImporter::class)->exportJson())
        ->toBe(file_get_contents(resource_path('data/ghars.json')));
});

test('the rules refuse reserved slugs, unknown vocabularies and missing toxicity notes', function () {
    $record = validGharsRecord();
    $record['slug'] = 'advisor';
    $record['category'] = 'alien';
    $record['governorates'] = ['atlantis'];
    $record['care']['petAndChildSafe'] = false;
    unset($record['care']['toxicityNoteAr']);

    $errors = implode("\n", app(GharsRules::class)->errors($record));

    expect($errors)
        ->toContain('is reserved for a sub-page')
        ->toContain('category must be one of')
        ->toContain('"atlantis" is not a governorate id')
        ->toContain('care.toxicityNoteAr is required');
});

test('the rules refuse Wikipedia sources, uncited tips and non-free photo licenses', function () {
    $record = validGharsRecord();
    $record['sources'][] = ['title' => 'Oregano', 'url' => 'https://en.wikipedia.org/wiki/Origanum_syriacum'];
    $record['careTipsAr'][0]['sources'] = [];
    $record['image']['license'] = 'CC BY-NC 4.0';

    $errors = implode("\n", app(GharsRules::class)->errors($record));

    expect($errors)
        ->toContain('is Wikipedia')
        ->toContain('careTipsAr[0]: every statement must cite')
        ->toContain('image.license must be');
});

test('a stale cache reader cannot overwrite a newer publication generation', function () {
    $data = app(GharsData::class);
    $stale = $data->all();
    $generation = Cache::get('ghars:published:generation');

    GharsPlant::where('slug', 'oleander')->update(['is_hidden' => true]);
    $data->forget();
    Cache::put('ghars:published:'.$generation, $stale, 3600);

    expect(array_column($data->all(), 'slug'))->not->toContain('oleander');
});
