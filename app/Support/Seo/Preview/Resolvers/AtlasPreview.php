<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Services\Atlas\AtlasData;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * /atlas: the fixed page from resources/data/seo.json, with its `Dataset`
 * described from the releases it shows (doc 06 § SEO): when they describe,
 * where, which datasets it is based on, and the API that serves it as JSON.
 */
final class AtlasPreview implements PreviewResolver
{
    private const PATH = '/atlas';

    private const CC_BY = 'https://creativecommons.org/licenses/by/4.0/';

    public function __construct(private readonly AtlasData $atlas) {}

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

    /** A licence's URL when it is one schema.org can link (the Creative Commons ones the sources use). */
    private static function licenceUrl(string $licence): ?string
    {
        return str_contains($licence, 'CC BY') || str_contains($licence, 'Creative Commons Attribution')
            ? self::CC_BY
            : null;
    }
}
