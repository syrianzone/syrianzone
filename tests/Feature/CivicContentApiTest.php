<?php

use App\Services\Civic\JusticeData;
use App\Support\Facts;

test('priorities API serves the simulator content the page imports', function () {
    $facts = Facts::json('priorities');

    $response = $this->getJson('/api/v1/priorities')
        ->assertOk()
        ->assertHeader('ETag')
        ->assertJsonPath('data.budget', 100)
        ->assertJsonPath('data.max_sub_files', 5)
        ->assertJsonCount(count($facts['topics']), 'data.topics')
        ->assertJsonStructure(['data' => [
            'topics' => [['id', 'name', 'short_name', 'emoji', 'desc', 'sub_files' => [['id', 'name', 'desc']], 'persona' => ['emoji', 'tag', 'title', 'desc']]],
            'comparisons' => [['id', 'title', 'points']],
            'dependencies' => [['sub_file', 'requires', 'warning']],
            'complexity' => ['base', 'per_sub_file', 'per_dependency', 'levels' => [['min', 'label', 'explanation']], 'empty' => ['label', 'explanation']],
        ]]);

    // Levels start at zero and climb, so every complexity has a level.
    $mins = collect($response->json('data.complexity.levels'))->pluck('min')->all();
    expect($mins[0])->toBe(0)->and($mins)->toBe(collect($mins)->sort()->values()->all());

    // Every reference profile spends the whole budget, over known files only.
    $topicIds = collect($response->json('data.topics'))->pluck('id');
    foreach ($response->json('data.comparisons') as $comparison) {
        expect(array_sum($comparison['points']))->toBe(100)
            ->and(collect($comparison['points'])->keys()->diff($topicIds))->toBeEmpty();
    }

    // Dependencies only name sub-files that exist.
    $subFiles = collect($response->json('data.topics'))->flatMap(fn ($t) => collect($t['sub_files'])->pluck('id'));
    foreach ($response->json('data.dependencies') as $dependency) {
        expect($subFiles)->toContain($dependency['sub_file']);
        foreach ($dependency['requires'] as $required) {
            expect($subFiles)->toContain($required);
        }
    }
});

test('priorities API answers 304 to a matching ETag', function () {
    $etag = $this->getJson('/api/v1/priorities')->assertOk()->headers->get('ETag');

    $this->getJson('/api/v1/priorities', ['If-None-Match' => $etag])->assertStatus(304);
});

test('justice API serves the detainees and the chain of command, marking who is detained', function () {
    $facts = Facts::json('justice');

    $response = $this->getJson('/api/v1/justice')
        ->assertOk()
        ->assertHeader('ETag')
        ->assertJsonPath('data.meta.total_detainees', $facts['meta']['totalDetainees'])
        ->assertJsonPath('data.meta.as_of', $facts['meta']['asOf'])
        ->assertJsonCount(count($facts['ranks']), 'data.ranks')
        ->assertJsonCount(count($facts['individuals']), 'data.individuals')
        ->assertJsonPath('data.ranks.0.name_ar', $facts['ranks'][0]['ar']);

    // The ranks add up to the ranked total.
    expect(collect($response->json('data.ranks'))->sum('count'))->toBe($facts['meta']['rankedTotal']);

    // Photos are absolute URLs to the site's own assets.
    foreach ($response->json('data.individuals') as $index => $person) {
        if ($person['photo_url'] !== null) {
            expect($person['photo_url'])->toStartWith(url('/assets/justice/'));
        }
        $sect = trim($facts['individuals'][$index]['sect'] ?? '');
        expect($person['sect'])->toBe($sect === '' ? null : $sect);
    }

    // A member is marked detained exactly when they are among the individuals.
    $named = collect($facts['individuals'])->pluck('name');
    $members = collect($response->json('data.hierarchy.groups'))->flatMap(fn ($g) => $g['members'])
        ->push($response->json('data.hierarchy.root'));
    $sourceMembers = collect($facts['hierarchy']['groups'])->flatMap(fn ($g) => $g['members'])
        ->push($facts['hierarchy']['root']);
    foreach ($members as $index => $member) {
        expect($member['detained'])->toBe($named->contains($member['name']));
        $sect = trim($sourceMembers[$index]['sect'] ?? '');
        expect($member['sect'])->toBe($sect === '' ? null : $sect);
    }
});

test('justice API returns an optional sect from each source record', function (array $sect, ?string $expected) {
    $sources = Facts::json('justice');
    $facts = [
        'meta' => $sources['meta'],
        'ranks' => [],
        'individuals' => [['name' => 'Fixture detainee', 'role' => 'Fixture rank', 'photo' => null, ...$sect]],
        'hierarchy' => [
            'source' => $sources['hierarchy']['source'],
            'sourceUrl' => $sources['hierarchy']['sourceUrl'],
            'root' => ['name' => 'Fixture leader', ...$sect],
            'groups' => [['title' => 'Fixture group', 'members' => [['name' => 'Fixture member', ...$sect]]]],
        ],
    ];
    $this->app->instance(JusticeData::class, new JusticeData($facts));

    $this->getJson('/api/v1/justice')
        ->assertOk()
        ->assertJsonStructure(['data' => [
            'individuals' => [['sect']],
            'hierarchy' => [
                'root' => ['sect'],
                'groups' => [['members' => [['sect']]]],
            ],
        ]])
        ->assertJsonPath('data.individuals.0.sect', $expected)
        ->assertJsonPath('data.hierarchy.root.sect', $expected)
        ->assertJsonPath('data.hierarchy.groups.0.members.0.sect', $expected);
})->with([
    'populated' => [['sect' => '  قيمة اختبار  '], 'قيمة اختبار'],
    'null' => [['sect' => null], null],
    'blank' => [['sect' => " \t"], null],
    'omitted' => [[], null],
]);
