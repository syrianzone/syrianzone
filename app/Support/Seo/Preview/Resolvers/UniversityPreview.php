<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Services\Universities\UniversityDirectory;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * Syrian Universities directory: `/universities/{slug}` (one university)
 * and `/universities`, whose fixed entry in resources/data/seo.json gains every
 * university as an ItemList.
 */
final class UniversityPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    private const SECTION = 'الجامعات السورية';

    private const DESCRIPTION_MAX = 160;

    /** Mirrors SECTOR_LABELS in `Domain/universities/types.ts`. */
    private const SECTOR_LABELS = [
        'public' => 'جامعة حكومية',
        'private' => 'جامعة خاصة',
        'higher_institute' => 'معهد عالٍ',
        'virtual' => 'جامعة افتراضية',
    ];

    public function __construct(private readonly UniversityDirectory $directory) {}

    public static function cardType(): string
    {
        return 'universities';
    }

    public static function fallbackCard(): string
    {
        return 'universities';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if ($path === '/universities') {
            return $this->hub();
        }

        if (! preg_match('#^/universities/([a-z0-9-]+)$#', $path, $m)) {
            return null;
        }

        $payload = $this->directory->forUniversity($m[1]);
        if ($payload === null) {
            return null;
        }

        $uni = $payload['university'];
        $canonicalPath = '/universities/'.$uni['slug'];
        $base = rtrim((string) config('seo.base_url'), '/');
        $primaryCampus = $uni['campuses'][0] ?? null;

        $mainEntity = array_filter([
            '@type' => 'CollegeOrUniversity',
            'name' => $uni['name_ar'],
            'alternateName' => array_values(array_filter([$uni['name_en'] ?? null, $uni['short_name'] ?? null, ...($uni['aliases'] ?? [])])),
            'url' => $uni['website_url'] ?: ($base.$canonicalPath),
            'sameAs' => $uni['website_url'] ? [$uni['website_url']] : null,
            'foundingDate' => $uni['founded_year'] ? (string) $uni['founded_year'] : null,
            'description' => $uni['briefing_ar'],
            'address' => $primaryCampus ? [
                '@type' => 'PostalAddress',
                'addressLocality' => $primaryCampus['city_ar'],
                'addressRegion' => $primaryCampus['governorate_ar'],
                'addressCountry' => 'SY',
            ] : null,
        ], fn (mixed $v): bool => $v !== null && $v !== '' && $v !== []);

        return new Preview(
            title: $uni['name_ar'].' — الكليات والأقساط والموقع | '.self::SECTION,
            shareTitle: $uni['name_ar'],
            description: $this->description($uni),
            canonicalPath: $canonicalPath,
            image: $this->describe($uni)->url(),
            type: 'article',
            schema: 'WebPage',
            parent: ['/universities', self::SECTION],
            mainEntity: $mainEntity,
        );
    }

    /** `/universities`: its fixed page, with every university as an ItemList. */
    private function hub(): ?Preview
    {
        $page = SeoMeta::fixedPage('/universities');
        if ($page === null) {
            return null;
        }

        $base = rtrim((string) config('seo.base_url'), '/');
        $items = [];
        foreach ($this->directory->all() as $index => $uni) {
            $items[] = [
                '@type' => 'ListItem',
                'position' => $index + 1,
                'name' => $uni['name_ar'],
                'url' => $base.'/universities/'.$uni['slug'],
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

    public function card(string $key): ?RecordCard
    {
        $payload = $this->directory->forUniversity($key);

        return $payload === null ? null : $this->describe($payload['university']);
    }

    /** @param array<string, mixed> $uni */
    private function description(array $uni): string
    {
        $text = (string) preg_replace('/[.،\s]+$/u', '', (string) $uni['briefing_ar']);
        $sector = self::SECTOR_LABELS[$uni['sector']] ?? '';
        $gov = $uni['campuses'][0]['governorate_ar'] ?? '';
        $extras = array_filter([
            $sector !== '' ? $sector : null,
            $gov !== '' ? 'محافظة '.$gov : null,
            $uni['fees_summary_ar'] ?? null,
        ]);

        foreach ($extras as $extra) {
            if (mb_strlen($text) + mb_strlen($extra) + 3 > self::DESCRIPTION_MAX) {
                break;
            }
            $text .= ' · '.$extra;
        }

        if (mb_strlen($text) <= self::DESCRIPTION_MAX) {
            return $text.'.';
        }

        $cut = mb_substr($text, 0, self::DESCRIPTION_MAX - 3);
        $space = mb_strrpos($cut, ' ');

        return preg_replace('/[.،,\s]+$/u', '', mb_substr($cut, 0, $space === false ? self::DESCRIPTION_MAX - 3 : $space)).'…';
    }

    /** @param array<string, mixed> $uni */
    private function describe(array $uni): RecordCard
    {
        $pills = [];
        if (isset(self::SECTOR_LABELS[$uni['sector']])) {
            $pills[] = ['label' => self::SECTOR_LABELS[$uni['sector']], 'glyph' => 'Building2'];
        }
        $gov = $uni['campuses'][0]['governorate_ar'] ?? null;
        if (is_string($gov) && $gov !== '') {
            $pills[] = ['label' => $gov, 'glyph' => 'MapPin'];
        }

        $model = [
            'kind' => 'split',
            'url' => $this->address('/universities/'.$uni['slug']),
            'kicker' => ['icon' => 'universities', 'label' => self::SECTION],
            'pills' => $pills,
            'title' => $uni['name_ar'],
            'art' => ['type' => 'icon', 'icon' => 'universities'],
        ];

        return new RecordCard(self::cardType(), (string) $uni['slug'], $model, 'png');
    }
}
