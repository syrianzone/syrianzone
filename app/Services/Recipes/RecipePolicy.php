<?php

namespace App\Services\Recipes;

use App\Exceptions\ActionNotAllowed;
use App\Models\Recipe;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\Relation;

/**
 * Capability rules for the recipes module, plus owner-level write rights for
 * signed-in community contributors.
 */
final class RecipePolicy
{
    public const REVIEW = PermissionCatalogue::RECIPES_REVIEW;

    public const APPROVE = PermissionCatalogue::RECIPES_APPROVE;

    public const EDIT = PermissionCatalogue::RECIPES_EDIT;

    public const DELETE = PermissionCatalogue::RECIPES_DELETE;

    public const AI = PermissionCatalogue::RECIPES_AI;

    public const IMPORT = PermissionCatalogue::RECIPES_IMPORT;

    /**
     * @throws ActionNotAllowed<403>
     */
    public function authorize(Actor $actor, string $capability): void
    {
        if (! $actor->can($capability)) {
            throw ActionNotAllowed::missing($capability);
        }
    }

    /**
     * Allow anyone holding at least one of the listed capabilities.
     *
     * @throws ActionNotAllowed<403>
     */
    public function authorizeAny(Actor $actor, string ...$capabilities): void
    {
        foreach ($capabilities as $capability) {
            if ($actor->can($capability)) {
                return;
            }
        }

        throw ActionNotAllowed::missing($capabilities[0] ?? self::REVIEW);
    }

    /**
     * Allow any signed-in, non-banned human contributor (never an anonymous guest
     * or an unpermitted MCP agent) to submit community content.
     *
     * @throws ActionNotAllowed<403>
     */
    public function authorizeContributor(Actor $actor): void
    {
        if ($actor->channel === Actor::CHANNEL_SYSTEM) {
            return;
        }

        if ($actor->user === null || $actor->user->is_banned || $actor->channel === Actor::CHANNEL_AGENT) {
            throw ActionNotAllowed::missing(self::EDIT);
        }
    }

    /**
     * Allow the recipe's owner (browser/mobile human), or anyone holding `$capability`.
     *
     * @throws ActionNotAllowed<403>
     */
    public function authorizeOwnerOr(Actor $actor, Recipe $recipe, string $capability): void
    {
        if ($this->owns($actor, $recipe)) {
            return;
        }

        $this->authorize($actor, $capability);
    }

    public function owns(Actor $actor, Recipe $recipe): bool
    {
        return $actor->channel !== Actor::CHANNEL_AGENT
            && $actor->user !== null
            && ! $actor->user->is_banned
            && $recipe->user_id !== null
            && (int) $recipe->user_id === (int) $actor->user->id;
    }

    public function canView(?Actor $actor, Recipe $recipe): bool
    {
        if ($recipe->status === Recipe::STATUS_APPROVED) {
            return true;
        }

        if ($actor === null) {
            return false;
        }

        return $this->owns($actor, $recipe) || $actor->can(self::REVIEW);
    }

    /**
     * Restrict a recipe query or relation so it yields only recipes `$actor`
     * is allowed to view under `canView()`.
     *
     * @param  Builder<Recipe>|Relation<Recipe, *, *>  $query
     */
    public function constrainViewableRecipes(Builder|Relation $query, ?Actor $actor): void
    {
        if ($actor !== null && $actor->can(self::REVIEW)) {
            return;
        }

        if (
            $actor !== null
            && $actor->channel !== Actor::CHANNEL_AGENT
            && $actor->user !== null
            && ! $actor->user->is_banned
        ) {
            $actorId = (int) $actor->user->id;
            $query->where(function (Builder $sub) use ($actorId): void {
                $sub->where('recipes.status', Recipe::STATUS_APPROVED)
                    ->orWhere('recipes.user_id', $actorId);
            });

            return;
        }

        $query->where('recipes.status', Recipe::STATUS_APPROVED);
    }
}
