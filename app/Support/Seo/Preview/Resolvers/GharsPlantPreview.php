<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Services\Ghars\GharsData;
use App\Support\Facts;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * The Ghars Syrian plants & home-planting guide: `/ghars/{slug}` (one plant)
 * and `/ghars`, whose fixed entry in resources/data/seo.json gains every plant
 * as an ItemList. Reads the same rows the pages render, through GharsData.
 */
final class GharsPlantPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    private const SECTION = 'غرس — نباتات سوريا';

    private const DESCRIPTION_MAX = 160;

    public function __construct(private readonly GharsData $data) {}

    /** Mirrors CATEGORY_LABEL_ONE in `Domain/ghars/ghars.ts`. */
    private const CATEGORY = [
        'herbs' => 'أعشاب ومطبخ',
        'flowers' => 'ورد وزهور',
        'trees' => 'أشجار ومثمرات',
        'climbers' => 'متسلقات وعرائش',
        'indoor' => 'زينة داخلية',
        'succulents' => 'صباريات وعصاريات',
        'vegetables' => 'خضار الشرفة',
    ];

    /** Mirrors ORIGIN_LABELS in `Domain/ghars/ghars.ts`. */
    private const ORIGIN = [
        'native' => 'أصيل في سوريا',
        'traditional' => 'مزروع تقليدياً في سوريا',
        'introduced' => 'نبات منزلي متأقلم',
    ];

    public static function cardType(): string
    {
        return 'ghars';
    }

    public static function fallbackCard(): string
    {
        return 'ghars';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if ($path === '/ghars') {
            return $this->hub();
        }

        if ($path === '/ghars/advisor' || $path === '/ghars/campaigns' || $path === '/ghars/vegetation') {
            return null; // Handled by fixed entries in resources/data/seo.json.
        }

        if (! preg_match('#^/ghars/([a-z0-9-]+)$#', $path, $m)) {
            return null;
        }

        $plant = $this->data->find($m[1]);
        if ($plant === null) {
            return null;
        }

        $canonicalPath = '/ghars/'.$plant['slug'];
        $category = self::CATEGORY[$plant['category']] ?? '';
        $origin = self::ORIGIN[$plant['originInSyria']] ?? '';
        $base = rtrim((string) config('seo.base_url'), '/');
        $genus = strtok((string) $plant['scientific'], ' ');
        $photo = $this->photoUrl($plant);

        return new Preview(
            title: $plant['nameAr'].' في سوريا | غرس',
            shareTitle: $plant['nameAr'],
            description: $this->description($plant),
            canonicalPath: $canonicalPath,
            image: $this->describe($plant)->url(),
            type: 'article',
            schema: 'Article',
            parent: ['/ghars', 'غرس'],
            modified: isset($plant['lastReviewed']) ? new \DateTimeImmutable((string) $plant['lastReviewed']) : null,
            mainEntity: array_filter([
                '@type' => 'Taxon',
                'name' => $plant['scientific'],
                'alternateName' => array_values(array_filter([$plant['nameAr'], $plant['nameEn'] ?? null, ...($plant['altNamesAr'] ?? [])])),
                'taxonRank' => 'species',
                'parentTaxon' => $genus !== false && $genus !== '' ? ['@type' => 'Taxon', 'name' => $genus, 'taxonRank' => 'genus'] : null,
                'description' => trim($category.($origin !== '' ? ' — '.$origin : '')),
                'url' => $base.$canonicalPath,
                'image' => $photo,
            ], fn (mixed $v): bool => $v !== null && $v !== '' && $v !== []),
        );
    }

    /** `/ghars`: its fixed page, with every plant as an ItemList. */
    private function hub(): ?Preview
    {
        $page = SeoMeta::fixedPage('/ghars');
        if ($page === null) {
            return null;
        }

        $base = rtrim((string) config('seo.base_url'), '/');
        $items = [];
        foreach ($this->data->all() as $index => $plant) {
            $items[] = [
                '@type' => 'ListItem',
                'position' => $index + 1,
                'name' => $plant['nameAr'],
                'url' => $base.'/ghars/'.$plant['slug'],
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
        $plant = $this->data->find($key);

        return $plant === null ? null : $this->describe($plant);
    }

    /** @param array<string, mixed> $plant */
    private function description(array $plant): string
    {
        $text = (string) preg_replace('/[.،\s]+$/u', '', (string) $plant['summaryAr']);
        $extras = array_filter([
            isset($plant['altNamesAr'][0]) ? 'يُعرف أيضاً باسم '.$plant['altNamesAr'][0] : null,
            isset(self::ORIGIN[$plant['originInSyria']]) ? self::ORIGIN[$plant['originInSyria']] : null,
            ($plant['care']['potFriendly'] ?? false) ? 'قابل للزراعة في الأصص المنزلية' : null,
        ]);
        foreach ($extras as $extra) {
            if (mb_strlen($text) + mb_strlen($extra) + 2 > self::DESCRIPTION_MAX) {
                break;
            }
            $text .= '. '.$extra;
        }
        $text .= '.';

        if (mb_strlen($text) <= self::DESCRIPTION_MAX) {
            return $text;
        }

        $cut = mb_substr($text, 0, self::DESCRIPTION_MAX - 3);
        $space = mb_strrpos($cut, ' ');

        return preg_replace('/[.،,\s]+$/u', '', mb_substr($cut, 0, $space === false ? self::DESCRIPTION_MAX - 3 : $space)).'…';
    }

    /** @param array<string, mixed> $plant */
    private function photoUrl(array $plant): ?string
    {
        $r2Key = $plant['image']['r2Key'] ?? null;
        if (! is_string($r2Key) || $r2Key === '') {
            return null;
        }

        $base = config('filesystems.disks.r2.url') ?: Facts::media()['public_base'];

        return rtrim((string) $base, '/').'/'.ltrim($r2Key, '/');
    }

    /** @param array<string, mixed> $plant */
    private function describe(array $plant): RecordCard
    {
        $photo = $this->photoUrl($plant);

        $pills = [];
        if (isset(self::CATEGORY[$plant['category']])) {
            $pills[] = ['label' => self::CATEGORY[$plant['category']], 'glyph' => 'TreePine'];
        }
        if (isset(self::ORIGIN[$plant['originInSyria']])) {
            $pills[] = ['label' => self::ORIGIN[$plant['originInSyria']], 'glyph' => 'MapPin'];
        }

        $model = [
            'kind' => $photo ? 'photo' : 'split',
            'url' => $this->address('/ghars/'.$plant['slug']),
            'kicker' => ['icon' => 'ghars', 'label' => self::SECTION],
            'pills' => $pills,
            'title' => $plant['nameAr'],
            'art' => ['type' => 'icon', 'icon' => 'ghars'],
        ];
        if ($photo) {
            $model['photo'] = $photo;
        }

        return new RecordCard(self::cardType(), (string) $plant['slug'], $model, $photo ? 'jpg' : 'png');
    }
}
