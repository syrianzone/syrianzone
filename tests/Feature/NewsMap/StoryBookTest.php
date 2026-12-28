<?php

use App\Services\NewsMap\Telling\StoryBook;

/** @param array<string, mixed> $story */
function toldStory(string $link, string $toldAt, string $title, array $story = []): array
{
    return [
        'row' => null, 'link' => $link, 'told_at' => "{$toldAt}:00+03:00", 'title' => $title, 'short' => null, 'reach' => 'town', 'thing' => 'school', 'state' => 'open',
        'number' => null, 'places' => [['name' => 'تلبيسة', 'governorate' => 'homs', 'at' => [36.73, 34.84]]], 'audience' => null, 'abroad' => [], 'steps' => [],
        'follows' => null, 'total' => null, 'road' => null, 'detour' => null, 'ends' => null, 'outage' => false, 'notice' => false, 'site' => false, ...$story,
    ];
}

/** @return array<string, list<string>> each story's link => the links of its posts */
function toldLinks(StoryBook $book): array
{
    return array_map(fn (array $story): array => array_column(StoryBook::steps($story), 'link'), array_column($book->told(), null, 'link'));
}

test('a post that both changes a place and announces is told once', function () {
    $notice = ['reach' => 'governorate', 'state' => 'announced', 'audience' => 'edu', 'notice' => true];
    $title = 'مديرية التربية تعلن موعد امتحانات الفصل الأول في مدارس حمص';
    $book = app(StoryBook::class);
    $book->open([toldStory('old', '2026-12-20T10:00', $title, ['row' => 7, ...$notice])]);
    $book->add([toldStory('same', '2026-12-21T10:00', 'افتتاح مشفى في بلدة تلبيسة', ['thing' => 'health']), toldStory('same', '2026-12-21T10:00', $title, $notice)]);

    $links = array_merge(...array_values(toldLinks($book)));
    expect(array_count_values($links)['same'])->toBe(1)->and(count($book->told()))->toBe(2);
});

test('a story does not follow a story it took in', function () {
    $book = app(StoryBook::class);
    $book->open([
        toldStory('a', '2026-12-20T10:00', 'افتتاح مدرسة الأندلس في بلدة تلبيسة بعد صيانتها', ['row' => 1]),
        toldStory('b', '2026-12-21T10:00', 'بدء تركيب ألواح لمدرسة الأندلس في بلدة تلبيسة', ['row' => 2, 'state' => 'started', 'follows' => 'a']),
    ]);
    $book->add([toldStory('c', '2026-12-22T10:00', 'افتتاح مدرسة الأندلس في بلدة تلبيسة بعد صيانتها وتركيب ألواح')]);

    $story = $book->told()[0];
    expect($book->told())->toHaveCount(1)
        ->and(array_column($story['steps'], 'link'))->toBe(['a', 'b', 'c'])
        ->and($story['follows'])->toBeNull()
        ->and($book->gone())->toBe([2 => 1]);
});
