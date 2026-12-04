<?php

namespace App\Services\Recipes;

use App\Exceptions\ActionNotAllowed;
use App\Models\MealPlan;
use App\Support\Auth\Actor;

/**
 * Ownership and visibility rules for meal plans.
 */
final class MealPlanPolicy
{
    public function owns(Actor $actor, MealPlan $plan): bool
    {
        return $actor->channel !== Actor::CHANNEL_AGENT
            && $actor->user !== null
            && ! $actor->user->is_banned
            && (int) $plan->user_id === (int) $actor->user->id;
    }

    /**
     * @throws ActionNotAllowed<403>
     */
    public function authorizeOwner(Actor $actor, MealPlan $plan): void
    {
        if ($actor->channel === Actor::CHANNEL_SYSTEM) {
            return;
        }

        if (! $this->owns($actor, $plan)) {
            throw ActionNotAllowed::missing(RecipePolicy::EDIT);
        }
    }

    public function canView(?Actor $actor, MealPlan $plan): bool
    {
        if ($plan->is_public) {
            return true;
        }

        if ($actor === null) {
            return false;
        }

        return $this->owns($actor, $plan) || $actor->can(RecipePolicy::REVIEW);
    }
}
