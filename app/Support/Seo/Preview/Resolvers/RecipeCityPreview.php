<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Services\Recipes\RecipeCityService;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\Arabic;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * `/recipes/cities/{slug}`: Syrian regional recipe hub for a city, with map or
 * icon share card, CollectionPage + ItemList JSON-LD, and thin-page noindex guard.
 */
final class RecipeCityPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    public function __construct(private readonly RecipeCityService $cities) {}

    public static function cardType(): string
    {
        return 'recipe-city';
    }

    public static function fallbackCard(): string
    {
        return 'recipes';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if (! preg_match('#^/recipes/cities/([^/]+)$#', $path, $m)) {
            return null;
        }

        $slug = $m[1];
        $remembered = SeoMeta::remembered($request, 'recipe_city');
        $city = ($remembered instanceof RecipeCity && $remembered->slug === $slug)
            ? $remembered
            : $this->cities->findBySlug($slug);

        if ($city === null) {
            return null;
        }

        $recipes = $city->approvedRecipes()
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get(['id', 'name', 'slug']);

        $approvedCount = $recipes->count();
        $base = rtrim((string) config('seo.base_url'), '/');

        $items = [];
        foreach ($recipes as $index => $recipe) {
            $items[] = [
                '@type' => 'ListItem',
                'position' => $index + 1,
                'name' => $recipe->name,
                'url' => $base.$recipe->publicPath(),
            ];
        }

        $description = Arabic::excerpt($city->description)
            ?: "وصفات وأكلات المطبخ السوري من {$city->name}: تصفّح المقادير والمكونات وطرق التحضير خطوة بخطوة على وصفاتنا.";

        return new Preview(
            title: "وصفات {$city->name} | وصفاتنا",
            shareTitle: "وصفات {$city->name}",
            description: $description,
            canonicalPath: '/recipes/cities/'.$city->slug,
            image: $this->describe($city, $approvedCount)->url(),
            noindex: $approvedCount === 0,
            schema: 'CollectionPage',
            modified: $city->updated_at,
            mainEntity: [
                '@type' => 'ItemList',
                'name' => 'وصفات '.$city->name,
                'numberOfItems' => $approvedCount,
                'itemListElement' => $items,
            ],
            breadcrumbLabel: $city->name,
            parents: [
                ['/recipes', 'وصفاتنا'],
                ['/recipes/cities', 'المدن'],
            ],
        );
    }

    public function card(string $key): ?RecordCard
    {
        if ($key === '' || str_contains($key, '/')) {
            return null;
        }

        $city = $this->cities->findBySlug($key);

        return $city === null
            ? null
            : $this->describe($city, (int) ($city->approved_recipes_count ?? 0));
    }

    private function describe(RecipeCity $city, int $approvedCount): RecordCard
    {
        $pills = $approvedCount > 0
            ? [[
                'label' => $approvedCount.' '.Arabic::counted($approvedCount, [
                    'one' => 'وصفة',
                    'two' => 'وصفتان',
                    'few' => 'وصفات',
                    'many' => 'وصفة',
                ]),
            ]]
            : [];

        $art = ($city->governorate_id !== null && $city->governorate_id !== '')
            ? ['type' => 'map', 'highlight' => $city->governorate_id]
            : ['type' => 'icon', 'icon' => 'recipes'];

        return new RecordCard(self::cardType(), $city->slug, [
            'kind' => 'split',
            'url' => $this->address('/recipes/cities/'.$city->slug),
            'kicker' => ['icon' => 'recipes', 'label' => 'وصفاتنا'],
            'pills' => $pills,
            'title' => 'وصفات '.$city->name,
            'subtitle' => Arabic::excerpt(
                $city->description ?: 'وصفات وأكلات المطبخ السوري التقليدي من '.$city->name,
                100,
            ),
            'art' => $art,
        ]);
    }
}
