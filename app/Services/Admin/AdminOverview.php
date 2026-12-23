<?php

namespace App\Services\Admin;

use App\Models\Crossing;
use App\Models\DirectorySuggestion;
use App\Models\HouseMember2026;
use App\Models\Place;
use App\Models\PlaceEditSuggestion;
use App\Models\PlaceReport;
use App\Models\Poll;
use App\Models\Promise;
use App\Models\PromiseReport;
use App\Models\PromiseSpeaker;
use App\Models\Recipe;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\RouteDraft;
use App\Models\SyrianSite;
use App\Models\User;
use Illuminate\Support\Facades\Schema;

/**
 * The counts on the admin overview: what waits for review in the modules a
 * user can reach, and the site totals a superadmin sees.
 */
class AdminOverview
{
    public function __construct(
        private readonly IncomingSuggestionsOverviewService $incomingSuggestions,
    ) {}

    /**
     * Pending work per module, only for modules `$user` holds a capability
     * in. Transit counts only the governorates the user is scoped to.
     *
     * @return array<string, int>
     */
    public function pendingCountsFor(User $user): array
    {
        $pendingCounts = [];

        if ($this->incomingSuggestions->canAccess($user)) {
            $pendingCounts['suggestions'] = $this->incomingSuggestions->totalPendingCountFor($user);
        }

        if ($this->canModule($user, 'places')) {
            $pendingCounts['places'] = Place::where('status', 'pending')->count()
                + PlaceReport::where('status', 'open')->whereHas('place')->count()
                + PlaceEditSuggestion::pending()->whereHas('place')->count();
        }

        if ($user->hasPermission('transit.review_drafts')) {
            $draftQuery = RouteDraft::where('status', 'pending');
            $allowedCities = $user->allowedTransitCities();
            if ($allowedCities !== null) {
                $draftQuery->whereIn('city_id', $allowedCities);
            }
            $pendingCounts['transit'] = $draftQuery->count();
        }

        if ($this->canModule($user, 'promises')) {
            $pendingCounts['promises'] = Promise::inReviewQueue()->count()
                + PromiseSpeaker::inReviewQueue()->count()
                + PromiseReport::inReviewQueue()->count();
        }

        if ($this->canModule($user, 'recipes') && Schema::hasTable('recipes')) {
            $recipesPending = Recipe::where('status', Recipe::STATUS_PENDING)->count()
                + Recipe::where('status', Recipe::STATUS_APPROVED)->where('needs_reapproval', true)->count();

            if (Schema::hasTable('recipe_reports')) {
                $recipesPending += RecipeReport::where('status', RecipeReport::STATUS_PENDING)->count();
            }

            if (Schema::hasTable('recipe_lists')) {
                $recipesPending += RecipeList::where('status', RecipeList::STATUS_REVIEW)->count();
            }

            $pendingCounts['recipes'] = $recipesPending;
        }

        $accessibleDirectoryModules = array_values(array_filter(
            DirectorySuggestion::MODULES,
            fn (string $module): bool => $module === 'sites'
                ? $user->isSuperAdmin()
                : $this->canModule($user, $module),
        ));

        if ($accessibleDirectoryModules !== []) {
            $dirCounts = DirectorySuggestion::pending()
                ->whereIn('module', $accessibleDirectoryModules)
                ->selectRaw('module, count(*) as aggregate')
                ->groupBy('module')
                ->pluck('aggregate', 'module');

            foreach ($accessibleDirectoryModules as $module) {
                $pendingCounts[$module] = (int) ($dirCounts[$module] ?? 0);
            }
        }

        return $pendingCounts;
    }

    /**
     * Site-wide totals. A registry whose table is missing counts 0.
     *
     * @return array{users: int, polls: int, crossings: int, sites: int, house: int}
     */
    public function totals(): array
    {
        return [
            'users' => User::count(),
            'polls' => Poll::count(),
            'crossings' => Schema::hasTable('crossings') ? Crossing::count() : 0,
            'sites' => Schema::hasTable('syrian_sites') ? SyrianSite::count() : 0,
            'house' => Schema::hasTable('house_members_2026') ? HouseMember2026::count() : 0,
        ];
    }

    private function canModule(User $user, string $module): bool
    {
        foreach ($user->effectivePermissions() as $capability) {
            if (str_starts_with($capability, $module.'.')) {
                return true;
            }
        }

        return false;
    }
}
