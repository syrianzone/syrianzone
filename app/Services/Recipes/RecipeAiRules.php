<?php

namespace App\Services\Recipes;

/**
 * Shared validation rules for recipe AI endpoints and bulk JSON import.
 */
final class RecipeAiRules
{
    /**
     * @return array<string, list<string>>
     */
    public static function process(): array
    {
        return [
            'ingredients' => ['nullable', 'string', 'max:15000'],
            'steps' => ['nullable', 'string', 'max:15000'],
            'locale' => ['nullable', 'string', 'in:ar,en'],
        ];
    }

    /**
     * @return array<string, list<string>>
     */
    public static function bulkTag(): array
    {
        return [
            'ids' => ['required', 'array', 'min:1', 'max:20'],
            'ids.*' => ['integer', 'exists:recipes,id'],
        ];
    }

    /**
     * @return array<string, list<string>>
     */
    public static function bulkImport(): array
    {
        return [
            'recipes' => ['required', 'array', 'min:1', 'max:100'],
            'recipes.*.name' => ['required', 'string', 'max:255'],
            'recipes.*.description' => ['nullable', 'string', 'max:280'],
            'recipes.*.author' => ['nullable', 'string', 'max:120'],
            'recipes.*.image_link' => ['nullable', 'string', 'max:1000'],
            'recipes.*.time_needed' => ['nullable'],
            'recipes.*.servings' => ['nullable', 'string', 'max:100'],
            'recipes.*.city' => ['nullable', 'string', 'max:120'],
            'recipes.*.difficulty' => ['nullable', 'string', 'max:50'],
            'recipes.*.ingredients' => ['nullable', 'array'],
            'recipes.*.steps' => ['nullable', 'array'],
            'recipes.*.tags' => ['nullable', 'array'],
        ];
    }
}
