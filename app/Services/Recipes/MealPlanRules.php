<?php

namespace App\Services\Recipes;

use App\Models\MealPlanEntry;
use App\Models\MealPlanPreset;
use Illuminate\Validation\Rule;

/**
 * Shared validation rules for meal plans, entries, random fill, and presets.
 */
final class MealPlanRules
{
    /**
     * @return array<string, list<mixed>>
     */
    public static function publicIndex(): array
    {
        return [
            'q' => ['nullable', 'string', 'max:120'],
            'preset_id' => ['nullable', 'integer', 'exists:meal_plan_presets,id'],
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
            'preset_id' => ['nullable', 'integer', 'exists:meal_plan_presets,id'],
            'start_date' => ['required_without:preset_id', 'nullable', 'date'],
            'end_date' => ['required_without:preset_id', 'nullable', 'date', 'after_or_equal:start_date'],
            'is_public' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function update(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:150'],
            'description' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'start_date' => ['sometimes', 'required', 'date'],
            'end_date' => ['sometimes', 'required', 'date', 'after_or_equal:start_date'],
            'is_public' => ['sometimes', 'nullable', 'boolean'],
            'prune_out_of_range' => ['sometimes', 'nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function storeEntry(): array
    {
        return [
            'date' => ['required', 'date'],
            'recipe_id' => ['nullable', 'integer', 'exists:recipes,id'],
            'custom_title' => ['required_without:recipe_id', 'nullable', 'string', 'max:200'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'meal_type' => ['nullable', 'string', Rule::in(MealPlanEntry::MEAL_TYPES)],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:500'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function updateEntry(): array
    {
        return [
            'date' => ['sometimes', 'required', 'date'],
            'recipe_id' => ['sometimes', 'nullable', 'integer', 'exists:recipes,id'],
            'custom_title' => ['sometimes', 'nullable', 'string', 'max:200'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'meal_type' => ['sometimes', 'nullable', 'string', Rule::in(MealPlanEntry::MEAL_TYPES)],
            'is_done' => ['sometimes', 'nullable', 'boolean'],
            'sort_order' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:500'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function randomFill(): array
    {
        return [
            'meal_type' => ['nullable', 'string', Rule::in(MealPlanEntry::MEAL_TYPES)],
            'city_slug' => ['nullable', 'string', 'max:120'],
            'tag_ids' => ['nullable', 'array'],
            'tag_ids.*' => ['integer', 'exists:recipe_tags,id'],
            'overwrite_existing' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function storePreset(): array
    {
        return [
            'name' => ['required', 'string', 'max:150'],
            'slug' => ['nullable', 'string', 'max:120', 'regex:/^[a-z0-9-]+$/'],
            'description' => ['nullable', 'string', 'max:1000'],
            'start_date' => ['required', 'date'],
            'end_date' => ['required', 'date', 'after_or_equal:start_date'],
            'type' => ['required', 'string', Rule::in(MealPlanPreset::TYPES)],
            'is_active' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function updatePreset(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:150'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:120', 'regex:/^[a-z0-9-]+$/'],
            'description' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'start_date' => ['sometimes', 'required', 'date'],
            'end_date' => ['sometimes', 'required', 'date', 'after_or_equal:start_date'],
            'type' => ['sometimes', 'required', 'string', Rule::in(MealPlanPreset::TYPES)],
            'is_active' => ['sometimes', 'nullable', 'boolean'],
        ];
    }
}
