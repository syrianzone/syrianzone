<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Services\Atlas\AtlasData;
use App\Services\Atlas\AtlasLive;
use App\Services\Atlas\AtlasRules;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\Arabic;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * /atlas: the fixed page from resources/data/seo.json, with its `Dataset`
 * described from the releases it shows (doc 06 § SEO): when they describe,
 * where, which datasets it is based on, and the API that serves it as JSON.
 *
 * A link to one unit (`/atlas?u=gov:aleppo`, what «نسخ الرابط» copies) is
 * shared with that unit's own title, figures and card: its name, its
 * population from the current DTM round, and the map of Syria with its
 * governorate filled (and, for a district, its main town marked). The
 * canonical stays /atlas: the unit is a view of the one page.
 */
final class AtlasPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    private const PATH = '/atlas';

    private const CC_BY = 'https://creativecommons.org/licenses/by/4.0/';

    public function __construct(private readonly AtlasData $atlas, private readonly AtlasLive $live) {}

    public static function cardType(): string
    {
        return 'atlas-unit';
    }

    public static function fallbackCard(): string
    {
        return 'atlas';
    }

    /** A unit id as a card key, which may hold only `[A-Za-z0-9_-]`: `gov:aleppo` → `gov_aleppo`, `dist:aleppo/afrin` → `dist_aleppo_afrin`. */
    public static function cardKey(string $unitId): string
    {
        return str_replace([':', '/'], '_', $unitId);
    }

    /** The unit id a card key names, or null when it is not one (names hold no underscore). */
    public static function unitIdOf(string $key): ?string
    {
        $parts = explode('_', $key);
        $id = match (count($parts)) {
            2 => "{$parts[0]}:{$parts[1]}",
            3 => "{$parts[0]}:{$parts[1]}/{$parts[2]}",
            default => null,
        };

        return $id !== null && preg_match('#^'.AtlasRules::UNIT_PATTERN.'$#', $id) ? $id : null;
    }

    public function card(string $key): ?RecordCard
    {
        $unitId = self::unitIdOf($key);
        $unit = $unitId === null ? null : $this->unitOf($this->atlas->summary(), $unitId);

        return $unit === null ? null : $this->describe($unit, $this->atlas->summary());
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if ($path !== self::PATH) {
            return null;
        }

        $page = SeoMeta::fixedPage(self::PATH);
        if ($page === null) {
            return null;
        }

        $summary = $this->atlas->summary();
        if ($summary['datasets'] === []) {
            // Nothing imported: the table's own Dataset node is all there is to say.
            return $page;
        }

        $requested = $request->query('u');
        $unit = is_string($requested) ? $this->unitOf($summary, $requested) : null;
        if ($unit !== null) {
            $where = $this->whereText($unit, $summary);
            $figures = $this->figuresText($unit, $summary);

            return new Preview(
                title: "{$unit['name_ar']} — السكان والنزوح والمناخ | أطلس سوريا",
                description: Arabic::excerpt(trim("{$unit['name_ar']}، {$where}. {$figures} الأرقام ومصادرها على خريطة أطلس سوريا.")),
                canonicalPath: $page->canonicalPath,
                image: $this->describe($unit, $summary)->url(),
                type: $page->type,
                schema: $page->schema,
                parent: $page->parent,
                sharePath: self::PATH.'?u='.$unit['id'],
                shareTitle: "{$unit['name_ar']} في أطلس سوريا",
                mainEntity: $this->dataset($page, $summary),
                breadcrumbLabel: $page->breadcrumbLabel,
            );
        }

        return new Preview(
            title: $page->title,
            description: $page->description,
            canonicalPath: $page->canonicalPath,
            image: $page->image,
            type: $page->type,
            schema: $page->schema,
            parent: $page->parent,
            shareTitle: $page->shareTitle,
            mainEntity: $this->dataset($page, $summary),
            breadcrumbLabel: $page->breadcrumbLabel,
        );
    }

    /**
     * @param  array{as_of: string|null, datasets: list<array<string, mixed>>}  $summary
     * @return array<string, mixed>
     */
    private function dataset(Preview $page, array $summary): array
    {
        $base = rtrim((string) config('seo.base_url'), '/');
        $periods = [];
        foreach ($summary['datasets'] as $dataset) {
            foreach (explode('/', (string) ($dataset['reference_period'] ?? '')) as $part) {
                if ($part !== '') {
                    $periods[] = $part;
                }
            }
        }
        sort($periods);

        return array_filter([
            '@type' => 'Dataset',
            'name' => $page->shareTitle ?? $page->title,
            'description' => $page->description,
            'url' => $base.self::PATH,
            'inLanguage' => 'ar',
            'isAccessibleForFree' => true,
            'license' => self::CC_BY,
            'creator' => ['@id' => $base.'/#organization'],
            'dateModified' => $summary['as_of'],
            'temporalCoverage' => $periods === [] ? null : $periods[0].'/'.$periods[count($periods) - 1],
            'spatialCoverage' => ['@type' => 'Place', 'name' => 'سوريا'],
            'isBasedOn' => array_map(fn (array $dataset) => array_filter([
                '@type' => 'Dataset',
                'name' => $dataset['title_ar'],
                'url' => $dataset['landing_url'],
                'license' => self::licenceUrl((string) $dataset['licence']),
                'temporalCoverage' => $dataset['reference_period'],
                'publisher' => ($dataset['publisher_ar'] ?? $dataset['publisher_en']) === null
                    ? null
                    : ['@type' => 'Organization', 'name' => $dataset['publisher_ar'] ?? $dataset['publisher_en']],
            ]), $summary['datasets']),
            'distribution' => [[
                '@type' => 'DataDownload',
                'encodingFormat' => 'application/json',
                'contentUrl' => $base.'/api/v1/atlas',
            ]],
        ], fn (mixed $value) => $value !== null);
    }

    /**
     * @param  array{units: list<array<string, mixed>>}  $summary
     * @return array<string, mixed>|null
     */
    private function unitOf(array $summary, string $unitId): ?array
    {
        foreach ($summary['units'] as $unit) {
            if ($unit['id'] === $unitId) {
                return $unit;
            }
        }

        return null;
    }

    /** A unit's value of one measure in the summary, or null. */
    private function value(array $summary, string $indicator, string $unitId): int|float|null
    {
        // Each level of `values` is an array, or an empty object (JsonMap).
        $row = ((array) $summary['values'])[$indicator] ?? [];

        return ((array) $row)[$unitId] ?? null;
    }

    /** «محافظة» or «منطقة في محافظة حلب». */
    private function whereText(array $unit, array $summary): string
    {
        if ($unit['level'] !== 'district') {
            return 'محافظة سورية';
        }
        $parent = $this->unitOf($summary, 'gov:'.$unit['governorate_id']);

        return 'منطقة في محافظة '.($parent['name_ar'] ?? $unit['governorate_id']);
    }

    /** The DTM figures in a sentence: «عدد السكان نحو 5.88 مليون (تقدير أيلول 2026)، والنازحون داخلياً 890 ألفاً.» */
    private function figuresText(array $unit, array $summary): string
    {
        $population = $this->value($summary, 'population_total', $unit['id']);
        if ($population === null) {
            return '';
        }
        $period = $this->dtmPeriod($summary);
        $text = 'عدد السكان نحو '.self::compact($population).($period ? " (تقدير {$period})" : '');
        $idps = $this->value($summary, 'idps', $unit['id']);
        if ($idps !== null && $idps > 0) {
            $text .= '، والنازحون داخلياً '.self::compact($idps);
        }

        return $text.'.';
    }

    private function dtmPeriod(array $summary): ?string
    {
        foreach ($summary['datasets'] as $dataset) {
            if ($dataset['source'] === 'dtm-baseline' && is_string($dataset['reference_period'] ?? null)) {
                return Arabic::yearMonth($dataset['reference_period']);
            }
        }

        return null;
    }

    /** A count for a card or a sentence: «5.88 مليون», «890 ألف», «7,450». */
    private static function compact(int|float $value): string
    {
        return match (true) {
            $value >= 1_000_000 => rtrim(rtrim(number_format($value / 1_000_000, 2), '0'), '.').' مليون',
            $value >= 10_000 => number_format(round($value / 1000)).' ألف',
            default => number_format($value),
        };
    }

    /** @param  array<string, mixed>  $unit */
    private function describe(array $unit, array $summary): RecordCard
    {
        $population = $this->value($summary, 'population_total', $unit['id']);
        $idps = $this->value($summary, 'idps', $unit['id']);
        $returns = ($this->value($summary, 'idp_returnees', $unit['id']) ?? 0) + ($this->value($summary, 'abroad_arrivals', $unit['id']) ?? 0);

        $pills = [['label' => $unit['level'] === 'district' ? 'منطقة' : 'محافظة', 'glyph' => 'MapPin']];
        if ($idps !== null && $idps > 0) {
            $pills[] = ['label' => 'النازحون '.self::compact($idps)];
        }
        if ($returns > 0) {
            $pills[] = ['label' => 'العائدون '.self::compact($returns)];
        }

        $point = $unit['level'] === 'district' && $unit['id'] !== 'dist:damascus' ? $this->live->districtPoint($unit['id']) : null;
        $period = $this->dtmPeriod($summary);

        return new RecordCard(self::cardType(), self::cardKey($unit['id']), array_filter([
            'kind' => 'split',
            'url' => $this->address(self::PATH),
            'kicker' => ['icon' => 'atlas', 'label' => 'أطلس سوريا'],
            'pills' => $pills,
            'title' => $unit['name_ar'],
            'subtitle' => $unit['level'] === 'district' ? $this->whereText($unit, $summary) : null,
            'meta' => $population === null ? null : array_filter([
                'glyph' => 'Users',
                'label' => 'السكان'.($period ? " (تقدير {$period})" : ''),
                'value' => self::compact($population),
            ]),
            'art' => array_filter([
                'type' => 'map',
                'highlight' => $unit['governorate_id'],
                'point' => $point === null ? null : [$point['lat'], $point['lng']],
            ], fn (mixed $value) => $value !== null),
        ], fn (mixed $value) => $value !== null));
    }

    /** A licence's URL when it is one schema.org can link (the Creative Commons ones the sources use). */
    private static function licenceUrl(string $licence): ?string
    {
        return str_contains($licence, 'CC BY') || str_contains($licence, 'Creative Commons Attribution')
            ? self::CC_BY
            : null;
    }
}
