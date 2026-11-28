<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Models\City;
use App\Support\Facts;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Og\TransitLines;
use App\Support\Seo\Preview\Arabic;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/** /transit/city/{id}: the public transport map of one city. */
final class TransitCityPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    public const PARENT = ['/transit', 'ترانزيت سوريا'];

    public static function cardType(): string
    {
        return 'city';
    }

    public static function fallbackCard(): string
    {
        return 'transit';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if (! preg_match('#^/transit/city/([a-z0-9\-]+)$#', $path, $m)) {
            return null;
        }

        $city = SeoMeta::remembered($request, 'city') ?? City::find($m[1]);
        if ($city === null) {
            return null;
        }

        $routes = $city->routes()
            ->where('status', 'published')
            ->orderBy('name_ar')
            ->orderBy('id')
            ->get(['id', 'name_ar']);

        $routeCount = $routes->count();
        $shareTitle = 'مواصلات '.$city->name_ar.' وخطوط السرافيس والباصات';

        if ($routeCount > 0) {
            $noun = Arabic::counted($routeCount, ['one' => 'خط', 'two' => 'خطّان', 'few' => 'خطوط', 'many' => 'خطاً']);
            $description = 'دليل مواصلات '.$city->name_ar.' التفاعلي: '.$routeCount.' '.$noun.' منشور لخطوط السرافيس والباصات والمواقف على الخريطة مع المسارات والأجرة في ترانزيت سوريا.';
        } else {
            $description = 'دليل مواصلات '.$city->name_ar.' التفاعلي: خطوط السرافيس والباصات والمواقف على الخريطة مع المسارات والأجرة في ترانزيت سوريا.';
        }

        $mainEntity = null;
        if ($routeCount > 0) {
            $base = rtrim((string) config('seo.base_url'), '/');
            $itemListElements = [];
            foreach ($routes->values() as $index => $route) {
                $itemListElements[] = [
                    '@type' => 'ListItem',
                    'position' => $index + 1,
                    'name' => (string) $route->name_ar,
                    'url' => $base.$path.'?route='.$route->id,
                ];
            }

            $mainEntity = [
                '@type' => 'ItemList',
                'name' => 'خطوط المواصلات في '.$city->name_ar,
                'numberOfItems' => $routeCount,
                'itemListElement' => $itemListElements,
            ];
        }

        return new Preview(
            title: $shareTitle.' | ترانزيت سوريا',
            shareTitle: $shareTitle,
            description: $description,
            canonicalPath: $path,
            image: $this->describe($city, $routeCount)->url(),
            schema: 'CollectionPage',
            parent: self::PARENT,
            mainEntity: $mainEntity,
            breadcrumbLabel: 'مواصلات '.$city->name_ar,
        );
    }

    public function card(string $key): ?RecordCard
    {
        $city = preg_match('#^[a-z0-9\-]+$#', $key) ? City::find($key) : null;

        return $city === null ? null : $this->describe($city);
    }

    private function describe(City $city, ?int $routeCount = null): RecordCard
    {
        $routes = $routeCount ?? $city->routes()->where('status', 'published')->count();
        $lines = $routes > 0 ? TransitLines::forCity((string) $city->id, Facts::transit()['route_palette']) : [];

        $pills = [];
        if ($routes > 0) {
            $pills[] = ['label' => $routes.' '.Arabic::counted($routes, ['one' => 'خط', 'two' => 'خطّان', 'few' => 'خطوط', 'many' => 'خطاً'])];
        }

        return new RecordCard(self::cardType(), (string) $city->id, [
            'kind' => 'split',
            'url' => $this->address('/transit/city/'.$city->id),
            'kicker' => ['icon' => 'transit', 'label' => 'ترانزيت سوريا'],
            'pills' => $pills,
            'title' => 'خطوط السرافيس في '.$city->name_ar,
            'subtitle' => 'خريطة خطوط السرافيس والباصات والمواقف والأجرة',
            // The city's published lines as the map draws them; a city with
            // none yet shows the section icon.
            'art' => $lines !== []
                ? ['type' => 'network', 'lines' => array_map(fn (array $line) => ['colour' => $line['colour'], 'points' => $line['points']], $lines), 'icon' => 'transit']
                : ['type' => 'icon', 'icon' => 'transit'],
        ]);
    }
}
