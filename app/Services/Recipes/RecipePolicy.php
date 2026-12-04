<?php

namespace App\Services\Recipes;

use App\Exceptions\ActionNotAllowed;
use App\Models\Recipe;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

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
}
