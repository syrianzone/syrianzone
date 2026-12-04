<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Models\MealPlan;
use App\Support\Seo\Og\StaticCards;
use App\Support\Seo\Preview\Arabic;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * `/recipes/meal-plans/shared/{token}`: shared meal plan link. Generates rich
 * link-preview tags while staying permanently noindex.
 */
final class MealPlanSharedPreview implements PreviewResolver
{
    public function resolve(Request $request, string $path): ?Preview
    {
        if (! preg_match('#^/recipes/meal-plans/shared/([^/]+)$#', $path, $m)) {
            return null;
        }

        $token = $m[1];
        $remembered = SeoMeta::remembered($request, 'meal_plan_shared');
        $plan = ($remembered instanceof MealPlan && $remembered->share_token === $token && $remembered->is_public)
            ? $remembered
            : MealPlan::query()
                ->where('share_token', $token)
                ->where('is_public', true)
                ->with('user')
                ->first();

        if ($plan === null) {
            return null;
        }

        $description = Arabic::excerpt($plan->description)
            ?: "خطة وجبات مشتركة على وصفاتنا: {$plan->name}.";

        return new Preview(
            title: "{$plan->name} — خطة وجبات | وصفاتنا",
            shareTitle: $plan->name,
            description: $description,
            canonicalPath: '/recipes/meal-plans/shared/'.$plan->share_token,
            image: StaticCards::url('recipes-meal-plans'),
            noindex: true,
            published: $plan->created_at,
            modified: $plan->updated_at,
            breadcrumbLabel: $plan->name,
            parents: [
                ['/recipes', 'وصفاتنا'],
                ['/recipes/meal-plans', 'خطط الوجبات'],
            ],
        );
    }
}
