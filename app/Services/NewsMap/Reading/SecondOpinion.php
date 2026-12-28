<?php

namespace App\Services\NewsMap\Reading;

use RuntimeException;

/**
 * The second reader. It knows no rules: it learned from 60,000 posts which
 * words go with which subject and state. A post of a governorate or a ministry
 * is drawn only when it agrees with the rules.
 *
 * resources/data/news-map-second-opinion.gz: one line of JSON, then a signed
 * byte for each word slot and class; the weight is its square, times `most`.
 */
final class SecondOpinion
{
    /** Chosen on 330 judged posts, checked on new ones. */
    private const LEAST_THING = 0.3;

    private const LEAST_STATE = 0.6;

    private const BYTES = 127;

    /** @var array{slots: int, things: list<string>, states: list<string>, start: array<string, list<float>>, most: array<string, float>}|null */
    private ?array $head = null;

    private string $table = '';

    public function agrees(string $title, string $body, ?string $thing, ?string $state): bool
    {
        $this->open();
        $marks = $this->marks($title, $body);

        return $this->sure('things', $marks, $thing) >= self::LEAST_THING && $this->sure('states', $marks, $state) >= self::LEAST_STATE;
    }

    /**
     * How sure it is of one class, from 0 to 1.
     *
     * @param  array<int, float>  $marks
     */
    private function sure(string $kind, array $marks, ?string $name): float
    {
        $names = $this->head[$kind];
        $at = array_search($name, $names, true);
        if ($at === false) {
            return 0.0;
        }
        $first = $kind === 'things' ? 0 : count($this->head['things']);
        $sums = [];
        foreach ($this->head['start'][$kind] as $class => $sum) {
            $from = ($first + $class) * $this->head['slots'];
            foreach ($marks as $slot => $weight) {
                $byte = ord($this->table[$from + $slot]);
                $byte = $byte > self::BYTES ? $byte - 256 : $byte;
                $sum += $weight * ($byte <=> 0) * ($byte / self::BYTES) ** 2 * $this->head['most'][$kind];
            }
            $sums[$class] = $sum;
        }
        $top = max($sums);
        $powers = array_map(fn (float $sum): float => exp($sum - $top), $sums);

        return $powers[$at] / array_sum($powers);
    }

    /**
     * The words of the headline, the pairs of words, and the first words of the
     * rest at half weight.
     *
     * @return array<int, float>
     */
    private function marks(string $title, string $body): array
    {
        $marks = [];
        foreach ([['t', array_slice(Arabic::words($title), 0, 40), 1.0], ['b', array_slice(Arabic::words($body), 0, 30), 0.5]] as [$tag, $words, $weight]) {
            $stems = array_map(fn (string $word): string => Rx::has('^[\d.,]+\z', $word) ? '#' : Arabic::stem($word), $words);
            foreach ($stems as $i => $stem) {
                $marks[$this->slot($tag.$stem)] = $weight;
            }
            foreach (array_slice($stems, 1) as $i => $next) {
                $marks[$this->slot("{$tag}{$stems[$i]}_{$next}")] = $weight;
            }
        }
        $length = sqrt(array_sum(array_map(fn (float $weight): float => $weight ** 2, $marks))) ?: 1.0;

        return array_map(fn (float $weight): float => $weight / $length, $marks);
    }

    private function slot(string $mark): int
    {
        $hash = hexdec(hash('fnv1a32', $mark));

        return ($hash ^ $hash >> 15) & $this->head['slots'] - 1;
    }

    private function open(): void
    {
        if ($this->head !== null) {
            return;
        }
        $file = gzdecode((string) file_get_contents(resource_path('data/news-map-second-opinion.gz')));
        if ($file === false) {
            throw new RuntimeException('The table of the second opinion cannot be read.');
        }
        [$head, $this->table] = explode("\n", $file, 2);
        $this->head = json_decode($head, true, flags: JSON_THROW_ON_ERROR);
    }
}
