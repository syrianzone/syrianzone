<?php

namespace App\Mcp\Tools\Recipes;

use App\Exceptions\Recipes\RecipeActionException;
use App\Mcp\Tools\AuditedTool;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;

/**
 * Shared helpers for recipe moderation tools.
 *
 * The domain throws RecipeActionException; a tool returns an agent-readable
 * sentence so the caller knows how to recover without guessing.
 */
abstract class RecipesTool extends AuditedTool
{
    /**
     * Run a domain call, converting a refusal into an agent-readable response.
     *
     * @param  callable(): (Response|ResponseFactory)  $callback
     */
    protected function attempt(callable $callback): Response|ResponseFactory
    {
        try {
            return $callback();
        } catch (RecipeActionException $e) {
            return Response::error(match ($e->kind) {
                RecipeActionException::NOT_FOUND => sprintf(
                    '%s Re-read the matching list tool for valid ids before retrying.',
                    $e->getMessage()
                ),
                default => $e->getMessage(),
            });
        }
    }
}
