<?php

namespace App\Services\NewsMap\Telling;

use App\Services\NewsMap\Reading\Arabic;
use App\Services\NewsMap\Reading\Rx;
use App\Services\NewsMap\Reading\Towns;
use App\Services\NewsMap\Reading\Words;

/**
 * The last look at a story, at its own words: what changed nothing is left out,
 * and a wrong state or subject is corrected. Every rule comes from a story that
 * was read by hand and found wrong.
 *
 * @phpstan-import-type Story from StoryBook
 */
final class Mender
{
    /** A title before a person's name: the town after it is a surname. */
    private const PERSON = '(?:الدكتور|الدكتوره|السيد|السيده|المهندس|المهندسه|الاستاذ|الاستاذه|الانسه)(?: \w+){1,3}? ';

    public function __construct(private readonly Towns $towns) {}

    /**
     * @param  Story  $story
     * @return Story|null Null: nothing changed anywhere, or it is not ours to draw
     */
    public function mend(array $story): ?array
    {
        $title = Arabic::letters($story['title']);
        ['left_out' => $leftOut, 'states' => $states, 'things' => $things] = Words::list('corrections');
        if (array_any($leftOut, fn (array $rule): bool => self::says($rule['says'], $title) && ! ($rule['unless'] && self::says($rule['unless'], $title)))) {
            return null;
        }
        $state = array_find($states, fn (array $rule): bool => in_array($story['state'], $rule['from'], true) && self::says($rule['says'], $title)
            // 'efforts to open the road' did not open it
            && ! ($rule['to'] === 'open' && Rx::has('(?<!\w)(?:'.Words::of('corrections.not yet').')(?!\w)', $title)));
        $thing = array_find($things, fn (array $rule): bool => $story['thing'] !== $rule['to'] && ($rule['from'] === null || in_array($story['thing'], $rule['from'], true)) && self::says($rule['says'], $title));
        $mended = [...$story, 'state' => $state['to'] ?? $story['state'], 'thing' => $thing['to'] ?? $story['thing']];
        if (($thing['to'] ?? null) === 'weather' && $mended['state'] === 'started') {
            $mended['state'] = 'warning';
        }
        if ($mended['state'] !== 'open') {
            $mended['total'] = null;
        }
        if ($this->isSurname($story, $title)) {
            $mended = [...$mended, 'reach' => 'governorate', 'places' => [StoryBook::place($this->towns->governorate($story['places'][0]['governorate']))]];
        }
        if ($mended['steps'] !== []) {
            $mended['steps'][count($mended['steps']) - 1]['state'] = $mended['state'];
        }

        // the post's sorting hall at an airport is not a place people go to
        return $mended['thing'] === 'office' && str_starts_with($mended['places'][0]['name'] ?? '', 'مطار') ? null : $mended;
    }

    /** @param array{words?: list<string>, pattern?: string} $rule */
    private static function says(array $rule, string $title): bool
    {
        return Rx::has($rule['pattern'] ?? '(?<!\w)(?:'.implode('|', $rule['words']).')(?!\w)', $title);
    }

    /** @param Story $story */
    private function isSurname(array $story, string $title): bool
    {
        if ($story['reach'] !== 'town' || count($story['places']) !== 1) {
            return false;
        }
        $title = Rx::sub('["“”«»]', '', $title);
        $name = preg_quote(Arabic::letters($story['places'][0]['name']), '~');

        return Rx::has(self::PERSON.$name.'(?!\w)', $title) && count(Rx::all('(?<!\w)(?:ب|ل|و)?'.$name.'(?!\w)', $title)) === 1;
    }
}
