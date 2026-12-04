<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Models\Recipe;
use App\Models\RecipeList;
use App\Support\Seo\Og\StaticCards;
use App\Support\Seo\Preview\Arabic;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * `/recipes/lists/{id}`: public approved recipe collection with CollectionPage +
 * ItemList JSON-LD and empty-list noindex guard.
 */
final class RecipeListPreview implements PreviewResolver
{
    public function resolve(Request $request, string $path): ?Preview
    {
        if (! preg_match('#^/recipes/lists/(\d{1,12})$#', $path, $m)) {
            return null;
        }

        $id = (int) $m[1];
        $remembered = SeoMeta::remembered($request, 'recipe_list');
        $list = ($remembered instanceof RecipeList && (int) $remembered->id === $id)
            ? $remembered
            : RecipeList::query()->publicVisible()->with('user')->find($id);

        if ($list === null || ! $list->is_public || $list->status !== RecipeList::STATUS_APPROVED) {
            return null;
        }

        $recipes = $list->relationLoaded('recipes')
            ? $list->recipes->where('status', Recipe::STATUS_APPROVED)->values()
            : $list->recipes()
                ->where('recipes.status', Recipe::STATUS_APPROVED)
                ->get(['recipes.id', 'recipes.name', 'recipes.slug']);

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

        $description = Arabic::excerpt($list->description)
            ?: "قائمة وصفات سورية مختارة: {$list->name} على وصفاتنا.";

        return new Preview(
            title: "{$list->name} | قوائم وصفاتنا",
            shareTitle: $list->name,
            description: $description,
            canonicalPath: '/recipes/lists/'.$list->id,
            image: StaticCards::url('recipes-lists'),
            noindex: $recipes->isEmpty(),
            schema: 'CollectionPage',
            published: $list->created_at,
            modified: $list->updated_at,
            mainEntity: [
                '@type' => 'ItemList',
                'name' => $list->name,
                'numberOfItems' => $recipes->count(),
                'itemListElement' => $items,
            ],
            breadcrumbLabel: $list->name,
            parents: [
                ['/recipes', 'وصفاتنا'],
                ['/recipes/lists', 'قوائم الوصفات'],
            ],
        );
    }
}
