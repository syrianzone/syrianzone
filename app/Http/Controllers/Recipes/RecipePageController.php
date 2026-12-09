<?php

namespace App\Http\Controllers\Recipes;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Recipes\RecipeActionException;
use App\Exceptions\UpstreamUnavailable;
use App\Http\Controllers\Controller;
use App\Models\MealPlan;
use App\Models\MealPlanEntry;
use App\Models\MealPlanPreset;
use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeList;
use App\Models\RecipeTag;
use App\Services\Recipes\MealPlanPresetService;
use App\Services\Recipes\MealPlanService;
use App\Services\Recipes\RecipeCityService;
use App\Services\Recipes\RecipeDirectory;
use App\Services\Recipes\RecipeListPolicy;
use App\Services\Recipes\RecipeListService;
use App\Services\Recipes\RecipeMarkdownService;
use App\Services\Recipes\RecipeOfTheDay;
use App\Services\Recipes\RecipePolicy;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeService;
use App\Support\Auth\Actor;
use App\Support\Seo\SeoMeta;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Public and authenticated contributor Inertia pages and Markdown endpoints
 * for Wasfatna (/recipes/*).
 */
class RecipePageController extends Controller
{
    public function __construct(
        private readonly RecipeDirectory $directory,
        private readonly RecipeCityService $cities,
        private readonly RecipeService $recipes,
        private readonly RecipeListService $lists,
        private readonly MealPlanService $mealPlans,
        private readonly MealPlanPresetService $presets,
        private readonly RecipeMarkdownService $markdown,
        private readonly RecipeOfTheDay $recipeOfTheDay,
        private readonly RecipePresenter $presenter,
        private readonly RecipePolicy $policy,
        private readonly RecipeListPolicy $listPolicy,
    ) {}

    public function index(Request $request): Response
    {
        $filters = $this->extractRecipeFilters($request);
        $perPage = $this->clampPerPage($request, 12, 48);
        $paginator = $this->directory->browse($filters, $perPage);

        try {
            $today = $this->recipeOfTheDay->forDay(now()->format('Y-m-d'));
        } catch (UpstreamUnavailable) {
            $today = null;
        }

        return Inertia::render('Recipes/Index', [
            'recipes' => $this->paginateSummary($paginator),
            'cities' => $this->cities->allWithCounts(onlyWithRecipes: true)
                ->map(fn (RecipeCity $city): array => $this->presenter->city($city))
                ->values()
                ->all(),
            'tags' => $this->directory->tags()
                ->map(fn (RecipeTag $tag): array => $this->presenter->tag($tag))
                ->values()
                ->all(),
            'difficulties' => Recipe::DIFFICULTIES,
            'stats' => $this->directory->stats(),
            'filters' => (object) $filters,
            'recipeOfTheDay' => $today,
        ]);
    }

    public function cities(): Response
    {
        return Inertia::render('Recipes/Cities/Index', [
            'cities' => $this->cities->allWithCounts()
                ->map(fn (RecipeCity $city): array => $this->presenter->city($city))
                ->values()
                ->all(),
            'stats' => $this->directory->stats(),
        ]);
    }

    public function cityShow(Request $request, string $slug): Response
    {
        $city = $this->cities->findBySlug($slug);
        abort_if($city === null, 404);

        SeoMeta::remember($request, 'recipe_city', $city);

        $filters = $this->extractRecipeFilters($request);
        $filters['city'] = $city->slug;
        $perPage = $this->clampPerPage($request, 12, 48);

        return Inertia::render('Recipes/Cities/Show', [
            'city' => $this->presenter->city($city),
            'recipes' => $this->paginateSummary($this->directory->browse($filters, $perPage)),
            'tags' => $this->directory->tags()
                ->map(fn (RecipeTag $tag): array => $this->presenter->tag($tag))
                ->values()
                ->all(),
            'difficulties' => Recipe::DIFFICULTIES,
            'filters' => (object) $filters,
        ]);
    }

    public function randomizer(): Response
    {
        return Inertia::render('Recipes/Randomizer', [
            'cities' => $this->cities->allWithCounts(onlyWithRecipes: true)
                ->map(fn (RecipeCity $city): array => $this->presenter->city($city))
                ->values()
                ->all(),
            'tags' => $this->directory->tags()
                ->map(fn (RecipeTag $tag): array => $this->presenter->tag($tag))
                ->values()
                ->all(),
            'difficulties' => Recipe::DIFFICULTIES,
            'stats' => $this->directory->stats(),
        ]);
    }

    public function about(): Response
    {
        return Inertia::render('Recipes/About', [
            'stats' => $this->directory->stats(),
        ]);
    }

    public function listsIndex(Request $request): Response
    {
        $q = $request->query('q');
        $filters = is_string($q) && trim($q) !== '' ? ['q' => trim($q)] : [];
        $perPage = $this->clampPerPage($request, 12, 48);

        $paginator = $this->lists->publicLists($filters, $perPage)
            ->through(fn (RecipeList $list): array => $this->presenter->recipeList($list));

        return Inertia::render('Recipes/Lists/Index', [
            'lists' => $this->formatPaginator($paginator),
            'filters' => $filters,
        ]);
    }

    public function listShow(Request $request, int $id): Response
    {
        $actor = $request->user() ? Actor::fromRequest($request) : null;

        try {
            $list = $this->lists->findVisible($id, $actor);
        } catch (RecipeActionException $e) {
            abort($e->httpStatus(), $e->getMessage());
        }

        SeoMeta::remember($request, 'recipe_list', $list);

        return Inertia::render('Recipes/Lists/Show', [
            'list' => $this->presenter->recipeList($list),
            'recipes' => $list->recipes
                ->map(fn (Recipe $recipe): array => $this->presenter->summary($recipe))
                ->values()
                ->all(),
            'isOwner' => $actor !== null && $this->listPolicy->owns($actor, $list),
        ]);
    }

    public function mealPlansBrowse(Request $request): Response
    {
        $filters = [];
        $q = $request->query('q');
        if (is_string($q) && trim($q) !== '') {
            $filters['q'] = trim($q);
        }
        $presetId = $request->query('preset_id');
        if (is_string($presetId) && ctype_digit($presetId)) {
            $filters['preset_id'] = (int) $presetId;
        }

        $perPage = $this->clampPerPage($request, 12, 48);
        $paginator = $this->mealPlans->publicPlans($filters, $perPage)
            ->through(fn (MealPlan $plan): array => $this->presenter->mealPlan($plan));

        return Inertia::render('Recipes/MealPlans/Browse', [
            'plans' => $this->formatPaginator($paginator),
            'presets' => $this->presets->active()
                ->map(fn (MealPlanPreset $preset): array => $this->presenter->mealPlanPreset($preset))
                ->values()
                ->all(),
            'filters' => $filters,
        ]);
    }

    public function mealPlanShared(Request $request, string $token): Response
    {
        $plan = $this->mealPlans->findSharedByToken($token);
        abort_if($plan === null, 404);

        SeoMeta::remember($request, 'meal_plan_shared', $plan);

        return Inertia::render('Recipes/MealPlans/Shared', [
            'plan' => $this->presenter->mealPlan($plan),
            'entries' => $plan->entries
                ->map(fn (MealPlanEntry $entry): array => $this->presenter->mealPlanEntry($entry))
                ->values()
                ->all(),
            'preset' => $plan->preset ? $this->presenter->mealPlanPreset($plan->preset) : null,
        ]);
    }

    public function mealPlanCreate(): Response
    {
        return Inertia::render('Recipes/MealPlans/Create', [
            'presets' => $this->presets->active()
                ->map(fn (MealPlanPreset $preset): array => $this->presenter->mealPlanPreset($preset))
                ->values()
                ->all(),
        ]);
    }

    public function mealPlanShow(Request $request, MealPlan $mealPlan): Response
    {
        try {
            $plan = $this->mealPlans->showForOwner(Actor::fromRequest($request), $mealPlan);
        } catch (ActionNotAllowed $e) {
            abort(403, $e->getMessage());
        }

        return Inertia::render('Recipes/MealPlans/Show', [
            'plan' => $this->presenter->mealPlan($plan),
            'entries' => $plan->entries
                ->map(fn (MealPlanEntry $entry): array => $this->presenter->mealPlanEntry($entry))
                ->values()
                ->all(),
            'preset' => $plan->preset ? $this->presenter->mealPlanPreset($plan->preset) : null,
            'cities' => $this->cities->allWithCounts(onlyWithRecipes: true)
                ->map(fn (RecipeCity $city): array => $this->presenter->city($city))
                ->values()
                ->all(),
            'tags' => $this->directory->tags()
                ->map(fn (RecipeTag $tag): array => $this->presenter->tag($tag))
                ->values()
                ->all(),
            'mealTypes' => MealPlanEntry::MEAL_TYPES,
        ]);
    }

    public function author(Request $request, int $userId): Response
    {
        $perPage = $this->clampPerPage($request, 12, 48);
        $profile = $this->directory->authorProfile($userId, $perPage);
        abort_if($profile === null, 404);

        return Inertia::render('Recipes/Author', [
            'author' => $profile['user'],
            'approvedCount' => $profile['approved_count'],
            'recipes' => $this->paginateSummary($profile['recipes']),
        ]);
    }

    public function create(Request $request): Response
    {
        $options = $this->recipes->formOptions(Actor::fromRequest($request));

        return Inertia::render('Recipes/Create', $this->formOptionProps($options));
    }

    public function edit(Request $request, string $slug): Response
    {
        $actor = Actor::fromRequest($request);
        $recipe = $this->recipes->findBySlugForActor($slug, $actor);
        abort_if($recipe === null, 404);

        try {
            $this->policy->authorizeOwnerOr($actor, $recipe, RecipePolicy::EDIT);
        } catch (ActionNotAllowed $e) {
            abort(403, $e->getMessage());
        }

        $options = $this->recipes->formOptions($actor);

        return Inertia::render('Recipes/Edit', array_merge(
            ['recipe' => $this->presenter->detail($recipe)],
            $this->formOptionProps($options),
        ));
    }

    public function variations(Request $request, string $slug): Response
    {
        $recipe = $this->directory->findPublishedBySlug($slug);
        abort_if($recipe === null, 404);

        SeoMeta::remember($request, 'recipe', $recipe);

        $variations = $this->directory->variations($recipe, 12);

        return Inertia::render('Recipes/Variations', [
            'recipe' => $this->presenter->detail($recipe),
            'sameName' => $variations['same_name']
                ->map(fn (Recipe $item): array => $this->presenter->summary($item))
                ->values()
                ->all(),
            'similarIngredients' => $variations['similar_ingredients']
                ->map(fn (Recipe $item): array => $this->presenter->summary($item))
                ->values()
                ->all(),
        ]);
    }

    public function show(Request $request, string $slug): Response
    {
        $actor = $request->user() ? Actor::fromRequest($request) : null;
        $recipe = $this->recipes->findBySlugForActor($slug, $actor);
        abort_if($recipe === null, 404);

        SeoMeta::remember($request, 'recipe', $recipe);

        $variations = $recipe->isApproved()
            ? $this->directory->variations($recipe, 6)
            : null;

        return Inertia::render('Recipes/Show', [
            'recipe' => $this->presenter->detail($recipe),
            'variations' => [
                'same_name' => $variations !== null
                    ? $variations['same_name']->map(fn (Recipe $item): array => $this->presenter->summary($item))->values()->all()
                    : [],
                'similar_ingredients' => $variations !== null
                    ? $variations['similar_ingredients']->map(fn (Recipe $item): array => $this->presenter->summary($item))->values()->all()
                    : [],
            ],
            'canEdit' => $actor !== null && ($this->policy->owns($actor, $recipe) || $actor->can(RecipePolicy::EDIT)),
            'canDelete' => $actor !== null && ($this->policy->owns($actor, $recipe) || $actor->can(RecipePolicy::DELETE)),
            'canApprove' => $actor !== null && $actor->can(RecipePolicy::APPROVE),
            'markdownUrl' => $recipe->isApproved() ? '/recipes/'.$recipe->slug.'.md' : null,
        ]);
    }

    public function markdown(string $slug): HttpResponse
    {
        $recipe = $this->directory->findPublishedBySlug($slug);
        abort_if($recipe === null, 404);

        return response($this->markdown->renderRecipe($recipe), 200)
            ->header('Content-Type', 'text/markdown; charset=UTF-8')
            ->header('Cache-Control', 'public, max-age=3600');
    }

    public function llmsFull(): HttpResponse
    {
        return response($this->markdown->renderFullCatalog(), 200)
            ->header('Content-Type', 'text/markdown; charset=UTF-8')
            ->header('Cache-Control', 'public, max-age=3600');
    }

    /**
     * @return array<string, string>
     */
    private function extractRecipeFilters(Request $request): array
    {
        $filters = [];
        foreach (['q', 'city', 'tag', 'difficulty', 'ingredient', 'sort'] as $key) {
            $value = $request->query($key);
            if (is_string($value) && trim($value) !== '') {
                $filters[$key] = mb_substr(trim($value), 0, 120);
            }
        }

        return $filters;
    }

    private function clampPerPage(Request $request, int $default, int $max): int
    {
        $raw = $request->query('per_page');
        $perPage = is_numeric($raw) ? (int) $raw : $default;

        return max(1, min($max, $perPage));
    }

    /**
     * @param  LengthAwarePaginator<int, Recipe>  $paginator
     * @return array{data: list<array<string, mixed>>, current_page: int, last_page: int, per_page: int, total: int}
     */
    private function paginateSummary(LengthAwarePaginator $paginator): array
    {
        return $this->formatPaginator(
            $paginator->through(fn (Recipe $recipe): array => $this->presenter->summary($recipe)),
        );
    }

    /**
     * @param  LengthAwarePaginator<int, array<string, mixed>>  $paginator
     * @return array{data: list<array<string, mixed>>, current_page: int, last_page: int, per_page: int, total: int}
     */
    private function formatPaginator(LengthAwarePaginator $paginator): array
    {
        return [
            'data' => array_values($paginator->items()),
            'current_page' => $paginator->currentPage(),
            'last_page' => $paginator->lastPage(),
            'per_page' => $paginator->perPage(),
            'total' => $paginator->total(),
        ];
    }

    /**
     * @param  array<string, mixed>  $options
     * @return array<string, mixed>
     */
    private function formOptionProps(array $options): array
    {
        return [
            'cities' => $options['cities']
                ->map(fn (RecipeCity $city): array => $this->presenter->city($city))
                ->values()
                ->all(),
            'tags' => $options['tags']
                ->map(fn (RecipeTag $tag): array => $this->presenter->tag($tag))
                ->values()
                ->all(),
            'anonymousAuthors' => $options['anonymous_authors']
                ->map(fn (RecipeAnonymousAuthor $author): array => $this->presenter->anonymousAuthor($author))
                ->values()
                ->all(),
            'difficulties' => $options['difficulties'],
            'defaultCityId' => $options['default_city_id'],
        ];
    }
}
