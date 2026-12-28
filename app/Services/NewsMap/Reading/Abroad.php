<?php

namespace App\Services\NewsMap\Reading;

use App\Support\Facts;

/** The countries and cities outside Syria that a post names. */
final class Abroad
{
    /** What an airline or an embassy is called after its country. */
    private const PEOPLES = [
        'tr' => 'تركي', 'qa' => 'قطري', 'kw' => 'كويتي', 'gr' => 'يوناني', 'jo' => 'اردني', 'ae' => 'اماراتي', 'de' => 'الماني', 'ro' => 'روماني',
        'eg' => 'مصري', 'nl' => 'هولندي', 'lb' => 'لبناني', 'sa' => 'سعودي',
    ];

    /** @var array<string, array{name: string, at: list<float>}> */
    private array $countries = [];

    /** @var list<array{pattern: string, name: string, country: string, at: list<float>}> */
    private array $cities = [];

    public function __construct()
    {
        foreach (Facts::json('news-map')['countries'] as $country) {
            $this->countries[$country['id']] = ['name' => $country['name'], 'at' => $country['at']];
            foreach (Words::list('cities abroad')[$country['id']] as [$name, $at]) {
                $this->cities[] = ['pattern' => self::whole(str_replace('مدينة ', 'مدينه ', $name)), 'name' => $name, 'country' => $country['id'], 'at' => $at];
            }
        }
    }

    /** @return array{0: string, 1: string, 2: list<float>} */
    public function country(string $id): array
    {
        return [$this->countries[$id]['name'], $id, $this->countries[$id]['at']];
    }

    /**
     * The cities abroad a post names, else the countries, in the order it names
     * them. The whole post tells Amman from Oman when the marks are missing.
     *
     * @return list<array{0: string, 1: string, 2: list<float>}>
     */
    public function in(string $text, string $post = ''): array
    {
        $plain = Rx::sub(Rx::ar('طرابلس (?:ب|في )لبنان'), '', Sentences::plain($text));
        $found = [];
        foreach ($this->cities as $city) {
            if ($hit = Rx::find($city['pattern'], $plain)) {
                $found[] = [$hit->start, [$city['name'], $city['country'], $city['at']]];
            }
        }
        $have = array_column(array_column($found, 1), 1);
        foreach ($this->countries as $id => $country) {
            if (! in_array($id, $have, true) && $hit = Rx::find(self::whole($country['name']), $plain)) {
                $found[] = [$hit->start, $this->country($id)];
            }
        }
        $names = array_column(array_column($found, 1), 0);
        if (in_array('عمّان', $names, true) && in_array('عُمان', $names, true)) {   // the same letters without the vowel marks
            $other = Rx::has('عُمان|'.Rx::ar('سلطنه عمان|عماني|مسقط'), $post.$text) ? 'عمّان' : 'عُمان';
            $found = array_filter($found, fn (array $one): bool => $one[1][0] !== $other);
        }
        if ($found === []) {
            foreach (array_keys(self::PEOPLES) as $id) {
                if ($hit = $this->people($id, $plain)) {
                    $found[] = [$hit->start, $this->country($id)];
                }
            }
        }
        usort($found, fn (array $a, array $b): int => $a[0] <=> $b[0]);

        return array_slice(array_column($found, 1), 0, 6);
    }

    /** @return list<array{0: string, 1: string, 2: list<float>}> The countries whose airline or company it is */
    public function companies(string $text): array
    {
        return array_values(array_map($this->country(...), array_filter(array_keys(self::PEOPLES), fn (string $id): bool => $this->people($id, $text) !== null)));
    }

    private function people(string $id, string $text): ?Found
    {
        return Rx::find(Rx::ar('(?:خطوط(?: (?:ال)?جويه)?|شركه (?:ال)?طيران|طيران|شركات|شركتين|شركه|رحلات) (?:\W?\w+\W? ){0,3}(?:ال)?(?:'.self::PEOPLES[$id].')\w*'), $text);
    }

    private static function whole(string $name): string
    {
        return Rx::ar('(?<!\w)(?:و|ب|ل|ال|بال|وال|لل|وب|ول)?(?:'.Rx::sub('[\x{064B}-\x{0652}]', '', $name).')(?!\w)');
    }
}
