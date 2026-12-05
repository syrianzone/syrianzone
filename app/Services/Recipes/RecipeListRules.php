<?php

namespace App\Services\Recipes;

use App\Models\RecipeList;
use Illuminate\Validation\Rule;

/**
 * Shared validation rules for personal and public recipe lists and their moderation.
 */
final class RecipeListRules
{
    /**
     * @return array<string, list<mixed>>
     */
    public static function publicIndex(): array
    {
        return [
            'q' => ['nullable', 'string', 'max:120'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:48'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function store(): array
    {
        return [
            'name' => ['required', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function update(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function toggleRecipe(): array
    {
        return [
            'recipe_id' => ['required', 'integer', 'exists:recipes,id'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function adminIndex(): array
    {
        return [
            'status' => ['nullable', 'string', Rule::in(['all', ...RecipeList::STATUSES])],
            'q' => ['nullable', 'string', 'max:120'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:50'],
            'page' => ['nullable', 'integer', 'min:1'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function adminModerate(): array
    {
        return [
            'action' => ['required', 'string', Rule::in(['approve', 'reject'])],
            'ids' => ['sometimes', 'nullable', 'array', 'min:1', 'max:100'],
            'ids.*' => ['integer', 'exists:recipe_lists,id'],
        ];
    }

    /**
     * Moderate a single list by ID (used by admin MCP tool).
     *
     * @return array<string, list<mixed>>
     */
    public static function adminModerateTool(): array
    {
        return [
            'list_id' => ['required', 'integer', 'min:1'],
            'action' => ['required', 'string', Rule::in(['approve', 'reject'])],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function adminBulk(): array
    {
        return [
            'ids' => ['required', 'array', 'min:1', 'max:100'],
            'ids.*' => ['integer', 'exists:recipe_lists,id'],
            'action' => ['required', 'string', Rule::in(['approve', 'reject', 'delete'])],
        ];
    }
}
