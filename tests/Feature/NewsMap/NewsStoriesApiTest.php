<?php

use App\Models\NewsStory;
use App\Support\Facts;
use Database\Seeders\NewsStorySeeder;

/** @param array<string, mixed> $story */
function newsStory(array $story): NewsStory
{
    return NewsStory::create([
        'title' => 'عودة المياه إلى القرية',
        'reach' => 'town',
        'thing' => 'water',
        'state' => 'open',
        'details' => ['places' => [['name' => 'الغدفة', 'governorate' => 'idlib', 'at' => [36.7, 35.7]]]],
        ...$story,
    ]);
}

/** @return list<string> the links of the answer, in its order */
function newsLinks(string $query = ''): array
{
    return array_column(test()->getJson('/api/v1/news-stories'.$query)->assertOk()->json('data'), 'link');
}

test('the bundled stories come back as the file has them, newest first', function () {
    (new NewsStorySeeder)->run();
    $file = json_decode((string) file_get_contents(resource_path('data/news-stories.json')), true)['stories'];

    $answer = $this->getJson('/api/v1/news-stories')->assertOk()
        ->assertJsonPath('meta.total', count($file))
        ->json('data');

    // Only the keys a story really has: the answer adds null and empty lists.
    $filled = function (array $value) use (&$filled): array {
        return array_filter(
            array_map(fn ($item) => is_array($item) ? $filled($item) : $item, $value),
            fn ($item) => $item !== null && $item !== [],
        );
    };
    foreach ($file as $i => $story) {
        $story = array_diff_key($story, array_flip(['outage', 'notice', 'ends'])); // only the reader needs these
        if ($filled($answer[$i]) != $filled($story)) {
            expect($answer[$i])->toBe($story);
        }
    }

    // Seeding again changes nothing.
    (new NewsStorySeeder)->run();
    expect(NewsStory::count())->toBe(count($file));
});

test('a range counts days in Damascus, both ends included', function () {
    newsStory(['link' => 'https://t.me/sana_gov/1', 'told_at' => '2026-12-26 20:59:00']); // 26 December, 11:59 PM
    newsStory(['link' => 'https://t.me/sana_gov/2', 'told_at' => '2026-12-26 21:00:00']); // 27 December, midnight
    newsStory(['link' => 'https://t.me/sana_gov/3', 'told_at' => '2026-12-27 20:59:00']); // 27 December, 11:59 PM
    newsStory(['link' => 'https://t.me/sana_gov/4', 'told_at' => '2026-12-27 21:00:00']); // 28 December, midnight

    expect(newsLinks('?from=2026-12-27&to=2026-12-27'))->toBe(['https://t.me/sana_gov/3', 'https://t.me/sana_gov/2'])
        ->and(newsLinks('?from=2026-12-28'))->toBe(['https://t.me/sana_gov/4'])
        ->and(newsLinks('?to=2026-12-26'))->toBe(['https://t.me/sana_gov/1'])
        ->and($this->getJson('/api/v1/news-stories?from=2026-12-28')->json('data.0.told_at'))->toBe('2026-12-28T00:00:00+03:00');
});

test('a story an editor hid is not in the answer', function () {
    newsStory(['link' => 'https://t.me/sana_gov/1', 'told_at' => now()]);
    newsStory(['link' => 'https://t.me/sana_gov/2', 'told_at' => now(), 'hidden_at' => now()]);

    expect(newsLinks())->toBe(['https://t.me/sana_gov/1']);
});

test('a wrong range is refused', function (string $query, string $field) {
    $this->getJson('/api/v1/news-stories?'.$query)->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    'not a day' => ['from=yesterday', 'from'],
    'backwards' => ['from=2026-12-28&to=2026-12-27', 'to'],
]);

/*
| The rules every story keeps: only official posts, only places we know, and
| silence for the governorates and days of killing in resources/data/news-map.json.
*/
test('every bundled story keeps the rules of the page', function () {
    $rules = Facts::json('news-map');
    $stories = json_decode((string) file_get_contents(resource_path('data/news-stories.json')), true)['stories'];
    $governorates = array_column(Facts::governorates(), 'id');
    $links = array_column($stories, 'link');
    $known = array_flip($links);
    $official = '~^https://(?:sana\.sy/[\w/-]+/\d+/?|t\.me/(?:'.implode('|', array_keys($rules['channels'])).')/\d+)$~';
    $wrong = [];

    foreach ($stories as $story) {
        $places = $story['places'] ?? [];
        $here = array_column($places, 'governorate');
        $day = substr($story['told_at'], 0, 10);
        $problems = array_keys(array_filter([
            'link' => (bool) array_filter([$story['link'], ...array_column($story['steps'] ?? [], 'link')], fn ($link) => ! preg_match($official, $link)),
            'words' => ! in_array($story['reach'], $rules['reaches'], true) || ! in_array($story['thing'], $rules['things'], true) || ! in_array($story['state'], $rules['states'], true),
            'governorate' => array_diff($here, $governorates) !== [],
            'outside Syria' => (bool) array_filter($places, fn ($place) => isset($place['governorate']) && ($place['at'][0] < 35.5 || $place['at'][0] > 42.5 || $place['at'][1] < 32.2 || $place['at'][1] > 37.5)),
            'nowhere' => $places === [] && $story['reach'] !== 'country',
            'follows' => isset($story['follows']) && ! isset($known[$story['follows']]),
            'silent day' => (bool) array_filter($rules['silent_days'], fn ($days) => $day >= $days['from'] && $day <= $days['to'] && array_intersect($here, $days['governorates'])),
        ]));
        if ($problems !== []) {
            $wrong[$story['link']] = $problems;
        }
    }

    expect($wrong)->toBe([])->and(count($links))->toBe(count($known));
});
