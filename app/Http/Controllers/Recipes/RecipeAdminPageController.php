<?php

namespace App\Http\Controllers\Recipes;

use App\Http\Controllers\Controller;
use App\Models\MealPlanPreset;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeTag;
use App\Services\Admin\AdminOverview;
use App\Services\Recipes\MealPlanPresetService;
use App\Services\Recipes\RecipeAdminService;
use App\Services\Recipes\RecipeCityService;
use App\Services\Recipes\RecipeDirectory;
use App\Services\Recipes\RecipePolicy;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeService;
use App\Services\Recipes\RecipeSettingsService;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * /admin/recipes Inertia page shell for staff recipe moderation, taxonomy,
 * presets, AI assistant, and bulk import.
 */
class RecipeAdminPageController extends Controller
{
    public function __construct(
        private readonly RecipeAdminService $admin,
        private readonly RecipeCityService $cities,
        private readonly RecipeDirectory $directory,
        private readonly RecipeService $recipes,
        private readonly RecipeSettingsService $settings,
        private readonly MealPlanPresetService $presets,
        private readonly RecipePresenter $presenter,
        private readonly AdminOverview $overview,
    ) {}

    public function index(Request $request): Response
    {
        $actor = Actor::fromRequest($request);
        $canModerate = $actor->can(RecipePolicy::REVIEW)
            || $actor->can(RecipePolicy::APPROVE)
            || $actor->can(RecipePolicy::DELETE);
        $canTaxonomy = $actor->can(RecipePolicy::REVIEW) || $actor->can(RecipePolicy::EDIT);

        $overviewCounts = $canModerate
            ? $this->admin->overviewCounts($actor)
            : [
                'pending' => 0,
                'needs_reapproval' => 0,
                'approved' => 0,
                'rejected' => 0,
                'draft' => 0,
                'unpublished' => 0,
                'pending_reports' => 0,
                'pending_lists' => 0,
            ];

        $cities = ($canTaxonomy ? $this->admin->listCities($actor) : $this->cities->allWithCounts())
            ->map(fn (RecipeCity $city): array => $this->presenter->city($city))
            ->values()
            ->all();

        $tags = ($canTaxonomy ? $this->admin->listTags($actor) : $this->directory->tags())
            ->map(fn (RecipeTag $tag): array => $this->presenter->tag($tag))
            ->values()
            ->all();

        $anonymousAuthors = ($canTaxonomy
            ? $this->admin->listAnonymousAuthors($actor)
            : $this->recipes->formOptions($actor)['anonymous_authors'])
            ->map(fn (RecipeAnonymousAuthor $author): array => $this->presenter->anonymousAuthor($author))
            ->values()
            ->all();

        $settings = $canTaxonomy ? $this->admin->getSettings($actor) : $this->settings->get();

        $presets = ($canTaxonomy
            ? $this->presets->adminList($actor)
            : $this->presets->active())
            ->map(fn (MealPlanPreset $preset): array => $this->presenter->mealPlanPreset($preset))
            ->values()
            ->all();

        $user = $request->user();

        return Inertia::render('Admin/Recipes/Index', [
            'overviewCounts' => $overviewCounts,
            'cities' => $cities,
            'tags' => $tags,
            'anonymousAuthors' => $anonymousAuthors,
            'settings' => $settings,
            'presets' => $presets,
            'pendingCounts' => $user !== null ? $this->overview->pendingCountsFor($user) : [],
        ]);
    }
}
