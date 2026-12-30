<?php

namespace App\Services\NewsMap\Reading;

use App\Support\Facts;

/**
 * Finds the places of Syria in a sentence. Names come from the atlas's list of
 * towns and from the crossings; a name that is also an everyday word counts
 * only straight after «بلدة», «قرية»…
 *
 * @phpstan-type Town array{id: string, name: string, gov: string, dist: string, at: list<float>, pop: int|float, said?: string, second?: true}
 */
final class Towns
{
    public const GOVERNORATES = [
        'damascus' => 'دمشق', 'rural-damascus' => 'ريف دمشق', 'aleppo' => 'حلب', 'homs' => 'حمص', 'hama' => 'حماة', 'latakia' => 'اللاذقية', 'tartus' => 'طرطوس',
        'idlib' => 'إدلب', 'deir-ez-zor' => 'دير الزور', 'raqqa' => 'الرقة', 'hasakah' => 'الحسكة', 'daraa' => 'درعا', 'sweida' => 'السويداء', 'quneitra' => 'القنيطرة',
    ];

    public const STRONG = ['بلده', 'قريه', 'بلدات', 'قري', 'قريتي', 'بلدتي', 'مدينه', 'مدن', 'مدينتي', 'ناحيه', 'بلديه', 'مخيم'];

    private const WEAK = ['منطقه', 'ريف', 'سد', 'جسر', 'محطه', 'مدرسه', 'مستشفي', 'مشفي', 'معبر', 'منفذ', 'اهالي', 'مجلس', 'في', 'طريق', 'مزرعه', 'مركز', 'مدخل', 'مياه', 'سوق', 'دوار', 'مخبز', 'فرن'];

    /** «وبدأنا» is a verb, not the village دانا with two letters in front. */
    private const WHOLE = ['بدانا', 'وبدانا'];

    /** Letters that posts write for one another. */
    private const MIXED = ['ضظ', 'تط', 'سص', 'ثس', 'دذ', 'ذز', 'اهي', 'كق', 'وا', 'فق'];

    /** From this size on a town is also found by one of its two names. */
    private const KNOWN = 1000;

    /** The first half of longer names: alone it is a place only when the sentence goes on. */
    private const HALF = ['حويجه'];

    /** Airports, dams and a bridge, checked on the site's map. */
    private const SITES = [
        ['مطار دمشق الدولي', 'مطار دمشق', 36.5156, 33.4115], ['مطار حلب الدولي', 'مطار حلب', 37.2244, 36.1807], ['مطار اللاذقية', 'مطار اللاذقيه', 35.9487, 35.4011],
        ['مطار القامشلي', 'مطار القامشلي', 41.1914, 37.0206], ['مطار دير الزور', 'مطار دير الزور', 40.176, 35.2854], ['جسر الرستن', 'جسر (?:مدخل )?الرستن', 36.739, 34.9324],
        ['سد الفرات', 'سد الفرات', 38.5664, 35.8722], ['سد تشرين', 'سد تشرين', 38.182, 36.3835],
    ];

    /** @var list<Town> */
    private array $all = [];

    /** @var array<string, list<int>> A name's words => the towns that carry it. */
    private array $byWords = [];

    /** @var array<string, list<int>> The same without the spaces. */
    private array $byLetters = [];

    /** @var array<string, array<string, true>>|null A name with one letter left out => the names. */
    private ?array $oneLetterOff = null;

    /** @var array<string, list<string>> */
    private array $governorateWords = [];

    /** @var array<string, Town|null> */
    private array $cities = [];

    /** @var array<string, true> */
    private array $everyday;

    /** @var list<array{pattern: string, place: array{id: string, name: string, at: list<float>, gov: string}}>|null */
    private ?array $sites = null;

    public function __construct()
    {
        $this->everyday = array_fill_keys(Words::list('everyday'), true);
        foreach (self::GOVERNORATES as $id => $name) {
            $this->governorateWords[$id] = Arabic::words($name);
        }
        $this->readAtlas();
        $this->renameSome();
        foreach (array_keys(self::GOVERNORATES) as $id) {
            $this->cities[$id] = $this->largest($this->named($this->governorateWords[$id], [$id]));
        }
    }

    /** @return Town|null The city a governorate is named after; rural Damascus has none. */
    public function city(string $governorate): ?array
    {
        return $this->cities[$governorate];
    }

    /** @return array{name: string, gov: string, at: list<float>|null} */
    public function governorate(string $id): array
    {
        return ['name' => self::GOVERNORATES[$id], 'gov' => $id, 'at' => $this->cities[$id]['at'] ?? null];
    }

    /** @return list<string> */
    public function governorateWords(string $id): array
    {
        return $this->governorateWords[$id];
    }

    /** @param list<string> $words */
    public function isGovernorate(array $words): bool
    {
        return in_array($words, $this->governorateWords, true);
    }

    /**
     * @param  list<string>  $words
     * @param  list<string>|null  $governorates
     * @return list<Town>
     */
    public function named(array $words, ?array $governorates = null): array
    {
        return $this->pick($this->byWords[implode(' ', $words)] ?? [], $governorates);
    }

    public function knows(string $words): bool
    {
        return isset($this->byWords[$words]);
    }

    /** @return iterable<Town> */
    public function all(): iterable
    {
        foreach (array_unique(array_merge(...array_values($this->byWords))) as $i) {
            yield $this->all[$i];
        }
    }

    public function isEveryday(string $word): bool
    {
        return isset($this->everyday[$word]);
    }

    /**
     * A word, and what it is without «و», «ب», «ل» in front.
     *
     * @return list<array{0: string, 1: bool}>
     */
    public static function forms(string $word): array
    {
        $forms = [[$word, false]];
        if (in_array($word, self::WHOLE, true)) {
            return $forms;
        }
        foreach (['ب', 'ل', 'و', 'وب', 'ول'] as $before) {
            if (str_starts_with($word, $before) && mb_strlen($word) - mb_strlen($before) >= ($before === 'و' ? 2 : 3)) {
                $forms[] = [substr($word, strlen($before)), true];
            }
        }
        if (str_starts_with($word, 'لل') && mb_strlen($word) > 4) {
            $forms[] = ['ال'.mb_substr($word, 2), true];
        }

        return $forms;
    }

    /** @param list<string> $words */
    public static function isOneOf(string $word, array $words): bool
    {
        foreach (self::forms($word) as [$form]) {
            if (in_array($form, $words, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * The governorates a sentence names, in order.
     *
     * @param  list<string>  $words
     * @return list<string>
     */
    public function governoratesIn(array $words): array
    {
        $hit = [];
        foreach ($words as $i => $word) {
            foreach (self::forms($word) as [$form]) {
                foreach ($this->governorateWords as $id => $name) {
                    if ($form === $name[0] && array_slice($words, $i + 1, count($name) - 1) === array_slice($name, 1) && ! in_array($id, $hit, true)) {
                        $hit[] = $id;
                    }
                }
            }
        }

        return in_array('rural-damascus', $hit, true) ? array_values(array_diff($hit, ['damascus'])) : $hit;
    }

    /**
     * Crossings, ports, airports and dams.
     *
     * @return list<array{id: string, name: string, at: list<float>, gov: string}>
     */
    public function sitesIn(string $text): array
    {
        $this->sites ??= $this->readSites();
        $found = array_filter($this->sites, fn (array $site): bool => Rx::has($site['pattern'], $text));

        return array_values(array_column($found, 'place'));
    }

    /**
     * The towns of a sentence, in the order they are written.
     *
     * @param  list<string>  $words
     * @param  list<string>|null  $governorates
     * @return list<array{town: Town, same: int, strong: bool}> `same`: how many towns the name can mean
     */
    public function in(array $words, ?array $governorates): array
    {
        $governorates = $governorates ?: null;
        $sentence = implode(' ', $words);
        $out = [];
        $chain = false;
        for ($i = 0, $count = count($words); $i < $count;) {
            $got = $this->nameAt($words, $i, $governorates);
            if ($got === null) {
                $chain = $chain && $words[$i] === 'و';
                $i++;

                continue;
            }
            [$size, $name, $glued] = $got;
            $first = mb_substr($words[$i], 0, 1);
            $before = $i ? [...array_column(self::forms($words[$i - 1]), 0), $words[$i - 1]] : [''];
            $strong = array_intersect($before, self::STRONG) !== []
                || ($words[$i + $size] ?? null) === 'بريف' && (in_array('في', $before, true) || $glued && $first === 'ب')
                || $i > 1 && $words[$i - 1] === 'بريد' && Rx::starts('(?:مكتب|مركز|مبني)', $words[$i - 2]) !== null && ! $this->isInTheCity(array_slice($words, $i + $size, 5));
            $weak = $strong || array_intersect($before, self::WEAK) !== [] || $glued && ($first === 'ب' || $first === 'ل');
            $joined = $chain && $first === 'و';
            $towns = $this->pick($this->byWords[implode(' ', $name)] ?? $this->byLetters[implode('', $name)] ?? [], $governorates);
            if ($towns === [] && $governorates && $strong && $size === 1) {
                $towns = array_map(fn (array $town): array => [...$town, 'said' => $name[0]], $this->near($name[0], $governorates));
            }
            $sure = $strong || $joined || ($weak || $size > 1) && ! $this->isEveryday(implode(' ', $name));
            $chain = $towns !== [] && $sure && ($governorates || count($towns) === 1 || $strong);
            if ($chain) {
                $out[] = [...self::likeliest($towns, $sentence), 'strong' => $strong || $joined];
            }
            $i += $size;
        }

        return $out;
    }

    /**
     * «بريد الجميلية بحلب», «.. في مدينة حلب»: a quarter of the city.
     *
     * @param  list<string>  $after
     */
    private function isInTheCity(array $after): bool
    {
        $cities = implode('|', array_map(fn (array $words): string => implode(' ', $words), $this->governorateWords));

        return Rx::starts("(?:في |ب)?(?:ب?مدينه )?(?:{$cities})(?!\\w)", implode(' ', $after)) !== null;
    }

    /**
     * Towns of these governorates whose name is one mixed-up letter, or an
     * article, away from this word.
     *
     * @param  list<string>  $governorates
     * @return list<Town>
     */
    public function near(string $word, array $governorates): array
    {
        $other = str_starts_with($word, 'ال') ? mb_substr($word, 2) : 'ال'.$word;
        $towns = $this->pick($this->byLetters[$other] ?? [], $governorates);
        if ($towns !== [] || mb_strlen($word) < 5) {
            return $towns;
        }
        $towns = [];
        foreach ($this->misspelled($word) as $name) {
            if (mb_substr(Rx::sub('^[ال]+', '', $name), 0, 1) === mb_substr(Rx::sub('^[ال]+', '', $word), 0, 1)) {
                $towns = [...$towns, ...$this->pick($this->byLetters[$name], $governorates)];
            }
        }

        return count(array_unique(array_column($towns, 'id'))) === 1 ? $towns : [];
    }

    /**
     * @param  list<string>  $words
     * @param  list<string>|null  $governorates
     * @return array{0: int, 1: list<string>, 2: bool}|null How many words, the name, and whether something is glued to it
     */
    private function nameAt(array $words, int $i, ?array $governorates): ?array
    {
        $left = count($words) - $i;
        foreach ([4, 3, 2, 1] as $size) {
            if ($size > $left) {
                continue;
            }
            foreach (self::forms($words[$i]) as [$form, $glued]) {
                $name = [$form, ...array_slice($words, $i + 1, $size - 1)];
                $letters = implode('', $name);
                if (! $this->isGovernorate($name) && (isset($this->byWords[implode(' ', $name)]) || (mb_strlen($letters) >= 6 || mb_strlen($letters) === 5 && str_starts_with($letters, 'تل')) && isset($this->byLetters[$letters]))) {
                    $half = $size === 1 && in_array($name[0], self::HALF, true) && $left > 1 && ! Rx::starts(Words::of('places.after half a name'), $words[$i + 1]);

                    return $half ? null : [$size, $name, $glued];
                }
            }
        }
        $spelled = $governorates && $i && self::isOneOf($words[$i - 1], self::STRONG) && ! $this->isGovernorate([$words[$i]]) && $this->near($words[$i], $governorates) !== [];

        return $spelled ? [1, [$words[$i]], false] : null;
    }

    /**
     * @param  non-empty-list<Town>  $towns
     * @return array{town: Town, same: int}
     */
    private static function likeliest(array $towns, string $sentence): array
    {
        $near = array_values(array_filter($towns, fn (array $town): bool => $town['dist'] !== '' && str_contains($sentence, $town['dist'])));
        $towns = count($near) === 1 ? $near : $towns;
        usort($towns, fn (array $a, array $b): int => $b['pop'] <=> $a['pop']);
        $clear = count($towns) === 1 || $towns[0]['pop'] > 8 * max(1, $towns[1]['pop']);

        return ['town' => $towns[0], 'same' => $clear ? 1 : count($towns)];
    }

    /** @return list<string> Names one mixed-up letter away. */
    private function misspelled(string $word): array
    {
        $this->oneLetterOff ??= $this->leaveLettersOut();
        $names = [];
        $letters = mb_str_split($word);
        foreach ($letters as $i => $letter) {
            foreach (array_keys($this->oneLetterOff[self::without($letters, $i)] ?? []) as $name) {
                foreach (self::MIXED as $mixed) {
                    if (str_contains($mixed, mb_substr($name, $i, 1)) && str_contains($mixed, $letter)) {
                        $names[$name] = true;
                    }
                }
            }
        }

        return array_keys($names);
    }

    /** @return array<string, array<string, true>> */
    private function leaveLettersOut(): array
    {
        $out = [];
        foreach (array_keys($this->byLetters) as $name) {
            $letters = mb_str_split((string) $name);
            foreach (array_keys($letters) as $i) {
                $out[self::without($letters, $i)][$name] = true;
            }
        }

        return $out;
    }

    /** @param list<string> $letters */
    private static function without(array $letters, int $i): string
    {
        $letters[$i] = '_';

        return implode('', $letters);
    }

    /**
     * @param  list<int>  $towns
     * @param  list<string>|null  $governorates
     * @return list<Town>
     */
    private function pick(array $towns, ?array $governorates): array
    {
        $picked = array_map(fn (int $i): array => $this->all[$i], $towns);
        if ($governorates) {
            return array_values(array_filter($picked, fn (array $town): bool => in_array($town['gov'], $governorates, true)));
        }

        // with no governorate named, «رأس العين» is the town of that name, not another one's second name
        return array_values(array_filter($picked, fn (array $town): bool => ! isset($town['second']))) ?: $picked;
    }

    /**
     * @param  list<Town>  $towns
     * @return Town|null
     */
    private function largest(array $towns): ?array
    {
        usort($towns, fn (array $a, array $b): int => $b['pop'] <=> $a['pop']);

        return $towns[0] ?? null;
    }

    private function readAtlas(): void
    {
        $atlas = Facts::json('atlas-towns');
        foreach ($atlas['towns'] as $i => $town) {
            $district = $atlas['districts'][$town[3]];
            $words = Arabic::words($town[1]);
            $this->all[$i] = [
                'id' => $town[0], 'name' => $town[1], 'gov' => $district[1], 'dist' => implode(' ', Arabic::words($district[2])),
                // the atlas keeps tenths of a kilometre from its own corner
                'at' => [round($town[4] / 10 / (.8200919564011359 * 109.9725335477821) + 33.063, 5), round(38.684 - $town[5] / 10 / 109.9725335477821, 5)],
                'pop' => $town[8] ?: 0,
            ];
            if (mb_strlen(implode('', $words)) >= 3) {
                $this->byWords[implode(' ', $words)][] = $i;
            }
        }
        $this->readSecondNames();
        foreach ($this->byWords as $words => $towns) {
            $letters = str_replace(' ', '', $words);
            $this->byLetters[$letters] = [...$this->byLetters[$letters] ?? [], ...$towns];
        }
    }

    /** «الروضة / البطرونة»: posts write one of the two. Short ones are everyday words, and another town of that name comes first. */
    private function readSecondNames(): void
    {
        foreach ($this->all as $town) {
            foreach ($town['pop'] >= self::KNOWN && str_contains($town['name'], ' / ') ? explode(' / ', $town['name']) : [] as $name) {
                $words = Arabic::words($name);
                if (mb_strlen(implode('', $words)) >= 5 && $this->named($words, [$town['gov']]) === []) {
                    $this->all[] = [...$town, 'name' => $name, 'second' => true];
                    $this->byWords[implode(' ', $words)][] = array_key_last($this->all);
                }
            }
        }
    }

    /** Three names the list writes another way; official posts say «الطبقة». */
    private function renameSome(): void
    {
        $tabqa = array_search('C5929', array_column($this->all, 'id'), true);
        $this->all[$tabqa]['name'] = 'الطبقة';
        $this->byWords['الطبقه'][] = $tabqa;
        foreach (['معرة مصرين' => 'معر تمصرين', 'تل السمن' => 'تل السمن دحام'] as $said => $listed) {
            foreach ($this->byWords[implode(' ', Arabic::words($listed))] as $i) {
                if (in_array($this->all[$i]['gov'], ['idlib', 'raqqa'], true)) {
                    $this->all[$i]['name'] = $said;
                    $this->byWords[implode(' ', Arabic::words($said))][] = $i;
                }
            }
        }
    }

    /** @return list<array{pattern: string, place: array{id: string, name: string, at: list<float>, gov: string}}> */
    private function readSites(): array
    {
        $sites = [];
        foreach (Facts::json('crossings')['crossings'] as $crossing) {
            $words = implode(' ', Arabic::words(Rx::sub('^منفذ | الحدودي$', '', $crossing['name'])));
            $sites[] = [
                str_contains($words, 'مرفا') ? $words : '(?:ل|ال)?(?:منفذ|معبر|جسر) '.$words,
                ['id' => 'x'.$crossing['slug'], 'name' => str_replace(' الحدودي', '', $crossing['name']), 'at' => [$crossing['lon'], $crossing['lat']]],
            ];
        }
        foreach (self::SITES as [$name, $pattern, $x, $y]) {
            $sites[] = ["(?:{$pattern})", ['id' => 'x'.$name, 'name' => $name, 'at' => [$x, $y]]];
        }

        return array_map(fn (array $site): array => [
            'pattern' => '(?<!\w)[بلو]?'.$site[0].'(?!\w)',
            'place' => [...$site[1], 'gov' => $this->governorateAt($site[1]['at'])],
        ], $sites);
    }

    /** @param list<float> $at */
    private function governorateAt(array $at): string
    {
        $best = INF;
        $gov = '';
        foreach ($this->all as $town) {
            $far = ($town['at'][0] - $at[0]) ** 2 + ($town['at'][1] - $at[1]) ** 2;
            if ($far < $best) {
                [$best, $gov] = [$far, $town['gov']];
            }
        }

        return $gov;
    }
}
