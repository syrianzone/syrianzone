<?php

namespace App\Services\Recipes;

use App\Exceptions\ActionNotAllowed;
use App\Models\RecipeList;
use App\Support\Auth\Actor;

/**
 * Ownership and visibility rules for personal and public recipe lists.
 */
final class RecipeListPolicy
{
    public function owns(Actor $actor, RecipeList $list): bool
    {
        return $actor->channel !== Actor::CHANNEL_AGENT
            && $actor->user !== null
            && ! $actor->user->is_banned
            && (int) $list->user_id === (int) $actor->user->id;
    }

    /**
     * @throws ActionNotAllowed<403>
     */
    public function authorizeOwner(Actor $actor, RecipeList $list): void
    {
        if ($actor->channel === Actor::CHANNEL_SYSTEM) {
            return;
        }

        if (! $this->owns($actor, $list)) {
            throw ActionNotAllowed::missing(RecipePolicy::EDIT);
        }
    }

    /**
     * @throws ActionNotAllowed<403>
     */
    public function authorizeOwnerOr(Actor $actor, RecipeList $list, string $capability): void
    {
        if ($this->owns($actor, $list)) {
            return;
        }

        if (! $actor->can($capability)) {
            throw ActionNotAllowed::missing($capability);
        }
    }

    public function canView(?Actor $actor, RecipeList $list): bool
    {
        if ($list->is_public && $list->status === RecipeList::STATUS_APPROVED) {
            return true;
        }

        if ($actor === null) {
            return false;
        }

        return $this->owns($actor, $list) || $actor->can(RecipePolicy::REVIEW);
    }
}
