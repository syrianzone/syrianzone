<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Models\Recipe;
use App\Models\User;
use App\Support\Seo\Og\StaticCards;
use App\Support\Seo\Preview\Arabic;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * `/recipes/authors/{userId}`: contributor profile for non-deleted, non-purged
 * users, indexed only when they have at least one approved non-anonymous recipe.
 */
final class RecipeAuthorPreview implements PreviewResolver
{
    public function resolve(Request $request, string $path): ?Preview
    {
        if (! preg_match('#^/recipes/authors/(\d{1,12})$#', $path, $m)) {
            return null;
        }

        $userId = (int) $m[1];
        $remembered = SeoMeta::remembered($request, 'recipe_author');
        $user = ($remembered instanceof User && (int) $remembered->id === $userId)
            ? $remembered
            : User::whereKey($userId)
                ->whereNull('deleted_at')
                ->whereNull('purged_at')
                ->first();

        if ($user === null || $user->deleted_at !== null || $user->purged_at !== null) {
            return null;
        }

        $recipes = Recipe::approved()
            ->where('user_id', $user->id)
            ->where('is_anonymous', false)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get(['id', 'name', 'slug']);

        $approvedCount = $recipes->count();
        $canonicalPath = '/recipes/authors/'.$user->id;
        $base = rtrim((string) config('seo.base_url'), '/');
        $canonicalUrl = $base.$canonicalPath;

        $items = [];
        foreach ($recipes as $index => $recipe) {
            $items[] = [
                '@type' => 'ListItem',
                'position' => $index + 1,
                'name' => $recipe->name,
                'url' => $base.$recipe->publicPath(),
            ];
        }

        $description = $approvedCount > 0
            ? "وصفات {$user->name} على وصفاتنا: {$approvedCount} ".Arabic::counted($approvedCount, [
                'one' => 'وصفة منشورة',
                'two' => 'وصفتان منشورتان',
                'few' => 'وصفات منشورة',
                'many' => 'وصفة منشورة',
            ]).' من المطبخ السوري.'
            : "ملف {$user->name} على وصفاتنا.";

        return new Preview(
            title: "وصفات {$user->name} | وصفاتنا",
            shareTitle: "وصفات {$user->name}",
            description: $description,
            canonicalPath: $canonicalPath,
            image: StaticCards::url('recipes'),
            type: 'profile',
            noindex: $approvedCount === 0,
            schema: 'ProfilePage',
            parent: ['/recipes', 'وصفاتنا'],
            mainEntity: array_filter([
                '@type' => 'Person',
                'name' => $user->name,
                'url' => $canonicalUrl,
                'image' => $user->avatar_url ?: null,
            ], static fn (mixed $v): bool => $v !== null && $v !== ''),
            extraGraph: [
                [
                    '@type' => 'ItemList',
                    '@id' => $canonicalUrl.'#recipes',
                    'name' => 'وصفات '.$user->name,
                    'numberOfItems' => $approvedCount,
                    'itemListElement' => $items,
                ],
            ],
            breadcrumbLabel: $user->name,
        );
    }
}
