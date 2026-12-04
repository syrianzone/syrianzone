<?php

namespace App\Services\Account;

use App\Models\CompassResult;
use App\Models\DirectorySuggestion;
use App\Models\MealPlan;
use App\Models\Place;
use App\Models\PlaceSave;
use App\Models\Poll;
use App\Models\QuranBookmark;
use App\Models\Recipe;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\Route;
use App\Models\RouteDraft;
use App\Models\User;
use App\Services\Recipes\RecipePresenter;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Schema;

/**
 * What a signed-in user's own hub lists (their drafts, places, suggestions,
 * saves, bookmarks, compass results and recipe contributions), and the handover
 * of what they authored when they delete the account.
 */
class AccountHub
{
    public function __construct(
        private readonly RecipePresenter $recipes,
    ) {}

    /**
     * Draft columns the dashboard lists. `geojson` (the full drawn route, often
     * the bulk of the row) is left out: the dashboard never reads it, and the
     * transit admin page and the studio fetch it themselves when a draft is
     * opened.
     */
    private const DRAFT_LIST_COLUMNS = [
        'id', 'user_id', 'city_id', 'route_id', 'name_ar', 'name_en', 'price', 'notes',
        'status', 'rejection_reason', 'color_index', 'created_at', 'updated_at',
    ];

    private const HUB_LIST_LIMIT = 30;

    /**
     * The hub's lists, keyed as the dashboard page reads them. A list whose
     * table is missing is empty.
     *
     * @return array<string, mixed>
     */
    public function listsFor(User $user): array
    {
        return [
            // The account's own drafts, whoever it is.
            'myDrafts' => RouteDraft::where('user_id', $user->id)
                ->select(self::DRAFT_LIST_COLUMNS)
                ->with('city:id,name_ar,name_en')
                ->orderBy('created_at', 'desc')
                ->get(),
            'myPlaces' => Schema::hasTable('places')
                ? Place::where('user_id', $user->id)
                    ->select(['id', 'name', 'category', 'status', 'rejection_reason', 'created_at'])
                    ->orderBy('created_at', 'desc')
                    ->limit(self::HUB_LIST_LIMIT)
                    ->get()
                    ->map(fn (Place $place) => [
                        'id' => $place->id,
                        'name' => $place->name,
                        'category' => $place->category,
                        'status' => $place->status,
                        'rejection_reason' => $place->rejection_reason,
                        'public_path' => $place->status === 'approved' ? $place->publicPath() : null,
                        'created_at' => $place->created_at?->toIso8601String(),
                    ])
                    ->values()
                : [],
            'mySuggestions' => Schema::hasTable('directory_suggestions')
                ? DirectorySuggestion::where('user_id', $user->id)
                    ->select(['id', 'module', 'kind', 'target_label', 'title', 'status', 'resolution_note', 'created_at'])
                    ->orderBy('created_at', 'desc')
                    ->limit(self::HUB_LIST_LIMIT)
                    ->get()
                    ->map(fn (DirectorySuggestion $suggestion) => [
                        'id' => $suggestion->id,
                        'module' => $suggestion->module,
                        'kind' => $suggestion->kind,
                        'target_label' => $suggestion->target_label,
                        'title' => $suggestion->title,
                        'status' => $suggestion->status,
                        'resolution_note' => $suggestion->resolution_note,
                        'created_at' => $suggestion->created_at?->toIso8601String(),
                    ])
                    ->values()
                : [],
            'savedPlaces' => Schema::hasTable('place_saves') && Schema::hasTable('places')
                ? PlaceSave::where('user_id', $user->id)
                    ->select(['id', 'place_id', 'created_at'])
                    ->with('place:id,name,category,status')
                    ->orderBy('created_at', 'desc')
                    ->limit(self::HUB_LIST_LIMIT)
                    ->get()
                    ->filter(fn (PlaceSave $save) => $save->place !== null)
                    ->map(fn (PlaceSave $save) => [
                        'id' => $save->id,
                        'place_id' => $save->place_id,
                        'created_at' => $save->created_at?->toIso8601String(),
                        'place' => [
                            'id' => $save->place->id,
                            'name' => $save->place->name,
                            'category' => $save->place->category,
                            'status' => $save->place->status,
                            'public_path' => $save->place->publicPath(),
                        ],
                    ])
                    ->values()
                : [],
            'quranBookmarks' => Schema::hasTable('quran_bookmarks')
                ? QuranBookmark::where('user_id', $user->id)
                    ->select(['id', 'surah', 'ayah', 'page', 'juz', 'created_at'])
                    ->orderBy('created_at', 'desc')
                    ->limit(self::HUB_LIST_LIMIT)
                    ->get()
                    ->map(fn (QuranBookmark $bookmark) => [
                        'id' => $bookmark->id,
                        'surah' => $bookmark->surah,
                        'ayah' => $bookmark->ayah,
                        'page' => $bookmark->page,
                        'juz' => $bookmark->juz,
                        'created_at' => $bookmark->created_at?->toIso8601String(),
                    ])
                    ->values()
                : [],
            'compassResults' => Schema::hasTable('compass_results')
                ? CompassResult::where('user_id', $user->id)
                    ->select(['id', 'share_id', 'top_figure', 'top_score', 'spectrum', 'answered', 'created_at'])
                    ->orderBy('created_at', 'desc')
                    ->limit(self::HUB_LIST_LIMIT)
                    ->get()
                    ->map(fn (CompassResult $result) => [
                        'id' => $result->id,
                        'share_id' => $result->share_id,
                        'top_figure' => $result->top_figure,
                        'top_score' => $result->top_score,
                        'spectrum' => $result->spectrum,
                        'answered' => $result->answered,
                        'created_at' => $result->created_at?->toIso8601String(),
                    ])
                    ->values()
                : [],
            'myRecipes' => Schema::hasTable('recipes')
                ? Recipe::where('user_id', $user->id)
                    ->with(['city', 'tags', 'user', 'anonymousAuthor'])
                    ->orderByDesc('created_at')
                    ->orderByDesc('id')
                    ->limit(self::HUB_LIST_LIMIT)
                    ->get()
                    ->map(fn (Recipe $recipe): array => $this->recipes->summary($recipe))
                    ->values()
                : [],
            'myRecipeLists' => Schema::hasTable('recipe_lists')
                ? RecipeList::where('user_id', $user->id)
                    ->with('user')
                    ->withCount('recipes')
                    ->orderByDesc('is_default')
                    ->orderByDesc('updated_at')
                    ->orderByDesc('id')
                    ->limit(self::HUB_LIST_LIMIT)
                    ->get()
                    ->map(fn (RecipeList $list): array => $this->recipes->recipeList($list))
                    ->values()
                : [],
            'myMealPlans' => Schema::hasTable('meal_plans')
                ? MealPlan::where('user_id', $user->id)
                    ->with('user')
                    ->withCount([
                        'entries',
                        'entries as done_entries_count' => fn (Builder $query) => $query->where('is_done', true),
                    ])
                    ->orderByDesc('created_at')
                    ->orderByDesc('id')
                    ->limit(self::HUB_LIST_LIMIT)
                    ->get()
                    ->map(fn (MealPlan $plan): array => $this->recipes->mealPlan($plan))
                    ->values()
                : [],
            'myRecipeReports' => Schema::hasTable('recipe_reports')
                ? RecipeReport::where('user_id', $user->id)
                    ->with(['user', 'recipe', 'recipeList'])
                    ->orderByDesc('created_at')
                    ->orderByDesc('id')
                    ->limit(self::HUB_LIST_LIMIT)
                    ->get()
                    ->map(fn (RecipeReport $report): array => $this->recipes->report($report, includeAdminNote: false))
                    ->values()
                : [],
        ];
    }

    /**
     * Polls and routes the user authored pass to the superadmin before the
     * account goes, so public content keeps an owner. Nothing moves when
     * there is no superadmin or the user is the superadmin.
     */
    public function handOverContent(User $user): void
    {
        $superadmin = User::where('role', 'superadmin')
            ->whereNull('deleted_at')
            ->first();

        if ($superadmin && $superadmin->id !== $user->id) {
            Poll::where('user_id', $user->id)->update(['user_id' => $superadmin->id]);
            Route::where('user_id', $user->id)->update(['user_id' => $superadmin->id]);
        }
    }
}
