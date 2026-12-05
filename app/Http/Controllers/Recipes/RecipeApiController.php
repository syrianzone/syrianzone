<?php

namespace App\Http\Controllers\Recipes;

use App\Exceptions\Recipes\RecipeActionException;
use App\Exceptions\UpstreamUnavailable;
use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Models\RecipeIngredient;
use App\Models\RecipeRevision;
use App\Models\RecipeTag;
use App\Services\Recipes\RecipeCityService;
use App\Services\Recipes\RecipeDirectory;
use App\Services\Recipes\RecipeOfTheDay;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeRandomizerService;
use App\Services\Recipes\RecipeRules;
use App\Services\Recipes\RecipeService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public and contributor JSON API controller for recipes (/api/v1/recipes/*
 * and /api/v1/me/recipes).
 */
class RecipeApiController extends Controller
{
    public function __construct(
        private readonly RecipeDirectory $directory,
        private readonly RecipeCityService $cities,
        private readonly RecipeRandomizerService $randomizer,
        private readonly RecipeOfTheDay $ofTheDay,
        private readonly RecipeService $recipes,
        private readonly RecipePresenter $presenter,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::publicIndex(), RecipeRules::messages());
        $perPage = (int) ($validated['per_page'] ?? 12);

        $page = $this->directory->browse($validated, $perPage)
            ->through(fn (Recipe $recipe): array => $this->presenter->summary($recipe));

        return Envelope::paginated($page);
    }

    public function ofTheDay(): JsonResponse
    {
        try {
            $recipe = $this->ofTheDay->forDay(now()->format('Y-m-d'));
        } catch (UpstreamUnavailable) {
            return response()->json(['message' => 'تعذر تحميل وصفة اليوم'], 502);
        }

        return Envelope::make($recipe)->header('Cache-Control', 'public, max-age=1800');
    }

    public function cities(): JsonResponse
    {
        $items = $this->cities->allWithCounts()
            ->map(fn (RecipeCity $city): array => $this->presenter->city($city))
            ->values()
            ->all();

        return Envelope::make($items);
    }

    public function tags(): JsonResponse
    {
        $items = $this->directory->tags()
            ->map(fn (RecipeTag $tag): array => $this->presenter->tag($tag))
            ->values()
            ->all();

        return Envelope::make($items);
    }

    public function ingredients(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::ingredientSearch(), RecipeRules::messages());

        $items = $this->directory->searchIngredients(
            (string) ($validated['q'] ?? ''),
            (int) ($validated['limit'] ?? 15),
        )
            ->map(fn (RecipeIngredient $ingredient): array => $this->presenter->ingredientOption($ingredient))
            ->values()
            ->all();

        return Envelope::make($items);
    }

    public function random(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::randomizer(), RecipeRules::messages());
        $picked = $this->randomizer->pick($validated);

        return Envelope::make([
            'pool_count' => $picked['pool_count'],
            'recipe' => $picked['recipe'] !== null ? $this->presenter->detail($picked['recipe']) : null,
        ]);
    }

    /**
     * @throws RecipeActionException<404>
     */
    public function author(Request $request, int $userId): JsonResponse
    {
        $validated = $request->validate(RecipeRules::publicIndex(), RecipeRules::messages());
        $perPage = (int) ($validated['per_page'] ?? 12);

        $profile = $this->directory->authorProfile($userId, $perPage);
        if ($profile === null) {
            throw RecipeActionException::notFound('الكاتب غير موجود.');
        }

        $paginator = $profile['recipes'];

        return Envelope::make(
            $this->presenter->summaries($paginator->items()),
            meta: [
                'pagination' => [
                    'current_page' => (int) $paginator->currentPage(),
                    'last_page' => (int) $paginator->lastPage(),
                    'per_page' => (int) $paginator->perPage(),
                    'total' => (int) $paginator->total(),
                ],
                'author' => $profile['user'],
                'approved_count' => (int) $profile['approved_count'],
            ],
        );
    }

    /**
     * @throws RecipeActionException<404>
     */
    public function variations(string $slug): JsonResponse
    {
        $recipe = $this->directory->findPublishedBySlug($slug);
        if ($recipe === null) {
            throw RecipeActionException::notFound('الوصفة المطلوبة غير موجودة.');
        }

        $variations = $this->directory->variations($recipe);

        return Envelope::make([
            'recipe' => $this->presenter->summary($recipe),
            'same_name' => $this->presenter->summaries($variations['same_name']),
            'similar_ingredients' => $this->presenter->summaries($variations['similar_ingredients']),
        ]);
    }

    /**
     * @throws RecipeActionException<404>
     */
    public function show(Request $request, string $slug): JsonResponse
    {
        $actor = $request->user() ? Actor::fromRequest($request) : null;
        $recipe = $this->recipes->findBySlugForActor($slug, $actor);

        if ($recipe === null) {
            throw RecipeActionException::notFound('الوصفة المطلوبة غير موجودة.');
        }

        return Envelope::make($this->presenter->detail($recipe));
    }

    public function mine(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::publicIndex(), RecipeRules::messages());
        $perPage = (int) ($validated['per_page'] ?? 20);

        $page = $this->recipes->userRecipes(Actor::fromRequest($request), $perPage)
            ->through(fn (Recipe $recipe): array => $this->presenter->summary($recipe));

        return Envelope::paginated($page);
    }

    public function store(Request $request): JsonResponse
    {
        $this->normalizeMultipartEmptyArrays($request);
        $validated = $request->validate(RecipeRules::store(), RecipeRules::messages());
        $recipe = $this->recipes->create(
            Actor::fromRequest($request),
            $validated,
            $request->file('image'),
        );

        return Envelope::make($this->presenter->detail($recipe), 201, meta: [
            'message' => 'تم حفظ الوصفة بنجاح.',
        ]);
    }

    public function update(Request $request, Recipe $recipe): JsonResponse
    {
        $this->normalizeMultipartEmptyArrays($request);
        $validated = $request->validate(RecipeRules::update(), RecipeRules::messages());
        $updated = $this->recipes->update(
            Actor::fromRequest($request),
            $recipe,
            $validated,
            $request->file('image'),
        );

        return Envelope::make($this->presenter->detail($updated), meta: [
            'message' => 'تم تحديث الوصفة بنجاح.',
        ]);
    }

    /**
     * Multipart FormData cannot encode an empty array natively; the web client
     * sends literal `'[]'` to signal an explicit clear on optional array fields.
     */
    private function normalizeMultipartEmptyArrays(Request $request): void
    {
        $decoded = [];
        foreach (['time_needed', 'steps', 'ingredients', 'tag_ids'] as $field) {
            $value = $request->input($field);
            if (is_string($value) && trim($value) === '[]') {
                $decoded[$field] = [];
            }
        }

        if ($decoded !== []) {
            $request->merge($decoded);
        }
    }

    public function unpublish(Request $request, Recipe $recipe): JsonResponse
    {
        $updated = $this->recipes->unpublish(Actor::fromRequest($request), $recipe);

        return Envelope::make($this->presenter->detail($updated), meta: [
            'message' => 'تم إلغاء نشر الوصفة بنجاح.',
        ]);
    }

    public function destroy(Request $request, Recipe $recipe): JsonResponse
    {
        $this->recipes->delete(Actor::fromRequest($request), $recipe);

        return Envelope::make(null, meta: [
            'message' => 'تم حذف الوصفة بنجاح.',
        ]);
    }

    public function revisions(Request $request, Recipe $recipe): JsonResponse
    {
        $items = $this->recipes->revisions(Actor::fromRequest($request), $recipe)
            ->map(fn (RecipeRevision $revision): array => $this->presenter->revision($revision))
            ->values()
            ->all();

        return Envelope::make($items);
    }

    public function clearRevisions(Request $request, Recipe $recipe): JsonResponse
    {
        $deleted = $this->recipes->clearRevisions(Actor::fromRequest($request), $recipe);

        return Envelope::make(['deleted' => $deleted], meta: [
            'message' => 'تم مسح سجل التعديلات بنجاح.',
        ]);
    }
}
