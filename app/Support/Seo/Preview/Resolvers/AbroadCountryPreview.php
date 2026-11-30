<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Services\Abroad\AbroadDirectory;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * The Syrians-abroad directory.
 *
 * - `/abroad`: its fixed page (resources/data/seo.json), with every host
 *   country as an `ItemList`.
 * - `/abroad/{country}`: a title and description that name the country's
 *   Syrian missions by city (what people search for: «السفارة السورية في
 *   برلين»), its resources as an `ItemList`, and a card of its own.
 *
 * Reads the same rows as the pages, through AbroadDirectory.
 */
final class AbroadCountryPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    /** The section's name in the breadcrumb, the document title and the card. */
    public const SECTION = 'دليل السوريين في الخارج';

    /** Longest description a search snippet shows. */
    private const DESCRIPTION_MAX = 160;

    public function __construct(private readonly AbroadDirectory $directory) {}

    public static function cardType(): string
    {
        return 'abroad';
    }

    public static function fallbackCard(): string
    {
        return 'abroad';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if ($path === '/abroad') {
            return $this->hub();
        }

        if (! preg_match('#^/abroad/([a-z0-9-]+)$#', $path, $m)) {
            return null;
        }

        $country = $this->directory->country($m[1]);
        if ($country === null) {
            return null;
        }

        $resources = $this->directory->resources($country['slug']);
        $missions = array_values(array_filter($resources, fn (array $r): bool => $r['kind'] === 'mission'));
        $card = $this->describe($country, $missions);

        return new Preview(
            title: 'السوريون في '.$country['name_ar'].': '.$this->titleFocus($missions).' | '.self::SECTION,
            shareTitle: 'السوريون في '.$country['name_ar'],
            description: $this->description($country['name_ar'], $missions),
            canonicalPath: '/abroad/'.$country['slug'],
            image: $card->url(),
            schema: 'CollectionPage',
            parent: ['/abroad', self::SECTION],
            mainEntity: [
                '@type' => 'ItemList',
                'name' => 'مصادر للسوريين في '.$country['name_ar'],
                'numberOfItems' => count($resources),
                'itemListElement' => array_map(fn (array $r, int $i): array => [
                    '@type' => 'ListItem',
                    'position' => $i + 1,
                    'name' => $r['name_ar'],
                    'url' => $r['url'],
                ], $resources, array_keys($resources)),
            ],
        );
    }

    public function card(string $key): ?RecordCard
    {
        $country = $this->directory->country($key);
        if ($country === null) {
            return null;
        }

        $missions = array_values(array_filter(
            $this->directory->resources($key),
            fn (array $r): bool => $r['kind'] === 'mission',
        ));

        return $this->describe($country, $missions);
    }

    /** /abroad: its fixed page, with every host country as an ItemList. */
    private function hub(): ?Preview
    {
        $page = SeoMeta::fixedPage('/abroad');
        if ($page === null) {
            return null;
        }

        $base = rtrim((string) config('seo.base_url'), '/');
        $items = [];
        foreach ($this->directory->countries() as $index => $country) {
            $items[] = [
                '@type' => 'ListItem',
                'position' => $index + 1,
                'name' => 'السوريون في '.$country['name_ar'],
                'url' => $base.'/abroad/'.$country['slug'],
            ];
        }

        return new Preview(
            title: $page->title,
            description: $page->description,
            canonicalPath: $page->canonicalPath,
            image: $page->image,
            type: $page->type,
            noindex: $page->noindex,
            schema: $page->schema,
            parent: $page->parent,
            shareTitle: $page->shareTitle,
            published: $page->published,
            modified: $page->modified,
            mainEntity: [
                '@type' => 'ItemList',
                'numberOfItems' => count($items),
                'itemListElement' => $items,
            ],
            extraGraph: $page->extraGraph,
            breadcrumbLabel: $page->breadcrumbLabel,
            parents: $page->parents,
        );
    }

    /**
     * What the title leads with after the country: the kind of Syrian mission
     * there, or the other bodies when the ministry lists none.
     *
     * @param  list<array<string, mixed>>  $missions
     */
    private function titleFocus(array $missions): string
    {
        [$embassies, $consulates] = $this->missionCities($missions);

        if ($embassies !== []) {
            return 'السفارة السورية والجهات الرسمية';
        }
        if (count($consulates) === 1) {
            return 'القنصلية السورية والجهات الرسمية';
        }
        if ($consulates !== []) {
            return 'القنصليات السورية والجهات الرسمية';
        }

        return 'الجهات الرسمية ومنظمات المساعدة';
    }

    /**
     * «روابط للسوريين في ألمانيا: السفارة السورية في برلين والقنصلية في بون،
     * والجهات الرسمية، ...», shortened from the end while it is too long.
     *
     * @param  list<array<string, mixed>>  $missions
     */
    private function description(string $countryName, array $missions): string
    {
        $parts = array_values(array_filter([
            $this->missionPhrase($missions),
            'والجهات الرسمية',
            'ومكاتب الأمم المتحدة',
            'ومنظمات المساعدة القانونية',
        ]));
        if ($parts[0] === 'والجهات الرسمية') {
            $parts[0] = 'الجهات الرسمية';
        }

        $lead = 'روابط للسوريين في '.$countryName.': ';
        $tail = '، مع تاريخ آخر تحقق من كل رابط.';

        while (true) {
            $text = $lead.implode('، ', $parts).$tail;
            if (mb_strlen($text) <= self::DESCRIPTION_MAX) {
                return $text;
            }
            if ($tail !== '.') {
                $tail = '.';

                continue;
            }
            if (count($parts) <= 1) {
                return mb_substr($text, 0, self::DESCRIPTION_MAX - 1).'…';
            }
            array_pop($parts);
        }
    }

    /**
     * «السفارة السورية في برلين والقنصلية في بون», «القنصليتان السوريتان في
     * إسطنبول وغازي عنتاب», or null when the ministry lists no mission.
     *
     * @param  list<array<string, mixed>>  $missions
     */
    private function missionPhrase(array $missions): ?string
    {
        [$embassies, $consulates] = $this->missionCities($missions);

        if ($embassies !== []) {
            $phrase = 'السفارة السورية في '.implode(' و', $embassies);

            return $consulates === [] ? $phrase : $phrase.' والقنصلية في '.implode(' و', $consulates);
        }

        return match (count($consulates)) {
            0 => null,
            1 => 'القنصلية السورية في '.$consulates[0],
            2 => 'القنصليتان السوريتان في '.$consulates[0].' و'.$consulates[1],
            default => 'القنصليات السورية في '.implode(' و', $consulates),
        };
    }

    /**
     * The cities of the embassies and of the consulates, read from the mission
     * names the ministry publishes («سفارة ... في برلين»).
     *
     * @param  list<array<string, mixed>>  $missions
     * @return array{0: list<string>, 1: list<string>}
     */
    private function missionCities(array $missions): array
    {
        $embassies = [];
        $consulates = [];
        foreach ($missions as $mission) {
            $name = (string) $mission['name_ar'];
            $at = mb_strrpos($name, ' في ');
            if ($at === false) {
                continue;
            }
            $city = trim(mb_substr($name, $at + 4));
            if (str_starts_with($name, 'سفارة')) {
                $embassies[] = $city;
            } else {
                $consulates[] = $city;
            }
        }

        return [$embassies, $consulates];
    }

    /**
     * The country's card: its name, the resource count drawn large, and the
     * missions and Arabic-language resources as facts.
     *
     * @param  array{slug: string, name_ar: string, resource_count: int, mission_count: int}  $country
     * @param  list<array<string, mixed>>  $missions
     */
    private function describe(array $country, array $missions): RecordCard
    {
        $arabic = count(array_filter(
            $this->directory->resources($country['slug']),
            fn (array $r): bool => in_array('ar', $r['languages'], true),
        ));

        $pills = [['label' => self::missionCount(count($missions))]];
        if ($arabic > 0) {
            $pills[] = ['label' => $arabic.' '.self::resourceNoun($arabic).' بالعربية'];
        }

        return new RecordCard(self::cardType(), $country['slug'], [
            'kind' => 'split',
            'url' => $this->address('/abroad/'.$country['slug']),
            'kicker' => ['icon' => 'abroad', 'label' => self::SECTION],
            'pills' => $pills,
            'title' => 'السوريون في '.$country['name_ar'],
            'art' => [
                'type' => 'figure',
                'value' => $country['resource_count'],
                'label' => self::resourceNoun($country['resource_count']),
            ],
        ]);
    }

    private static function missionCount(int $count): string
    {
        return match (true) {
            $count === 0 => 'لا بعثة سورية في قائمة الخارجية',
            $count === 1 => 'بعثة سورية واحدة',
            $count === 2 => 'بعثتان سوريتان',
            default => $count.' بعثات سورية',
        };
    }

    /** «مصدر» in the form a number before it takes. */
    private static function resourceNoun(int $count): string
    {
        $mod100 = $count % 100;

        return match (true) {
            $mod100 >= 3 && $mod100 <= 10 => 'مصادر',
            default => 'مصدراً',
        };
    }
}
