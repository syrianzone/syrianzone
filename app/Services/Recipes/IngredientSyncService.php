<?php

namespace App\Services\Recipes;

use App\Models\Recipe;
use App\Models\RecipeIngredient;
use App\Models\RecipeIngredientItem;
use Illuminate\Database\UniqueConstraintViolationException;

/**
 * Resolves canonical master ingredients (folded with ArabicSearch) and syncs
 * ordered, grouped ingredient rows onto a recipe.
 */
final class IngredientSyncService
{
    /**
     * Accepts either:
     *  - grouped items: `[['name' => 'العجينة', 'items' => [['name' => 'طحين', 'amount' => '2', 'unit' => 'كوب', 'descriptor' => '']]]]`
     *  - or flat items: `[['name' => 'طحين', 'amount' => '2', 'unit' => 'كوب', 'descriptor' => '', 'group' => 'المكونات']]`
     *
     * @param  array<int, array<string, mixed>>  $items
     */
    public function sync(Recipe $recipe, array $items): void
    {
        $flat = $this->flatten($items);

        RecipeIngredientItem::where('recipe_id', $recipe->id)->delete();

        $order = 0;
        foreach ($flat as $row) {
            $name = trim((string) ($row['name'] ?? ''));
            if ($name === '') {
                continue;
            }

            $ingredient = $this->resolveIngredient($name);
            $amount = isset($row['amount']) && is_scalar($row['amount']) ? trim((string) $row['amount']) : null;
            $unit = isset($row['unit']) && is_scalar($row['unit']) ? trim((string) $row['unit']) : null;
            $descriptor = isset($row['descriptor']) && is_scalar($row['descriptor'])
                ? trim((string) $row['descriptor'])
                : (isset($row['ingredient_descriptor']) && is_scalar($row['ingredient_descriptor'])
                    ? trim((string) $row['ingredient_descriptor'])
                    : null);
            $group = isset($row['group']) && is_scalar($row['group']) ? trim((string) $row['group']) : null;

            RecipeIngredientItem::create([
                'recipe_id' => $recipe->id,
                'ingredient_id' => $ingredient->id,
                'amount' => $amount !== '' ? RecipeNormalizer::westernDigits((string) $amount) : null,
                'unit' => $unit !== '' ? $unit : null,
                'ingredient_descriptor' => $descriptor !== '' ? $descriptor : null,
                'group' => $group !== '' ? $group : null,
                'sort_order' => $order++,
            ]);
        }
    }

    public function resolveIngredient(string $name): RecipeIngredient
    {
        $clean = trim($name);
        $normalized = RecipeIngredient::normalize($clean);

        $existing = RecipeIngredient::where('normalized_name', $normalized)
            ->orWhere('name', $clean)
            ->first();

        if ($existing) {
            return $existing;
        }

        try {
            return RecipeIngredient::create([
                'name' => $clean,
                'normalized_name' => $normalized,
            ]);
        } catch (UniqueConstraintViolationException) {
            return RecipeIngredient::where('normalized_name', $normalized)
                ->orWhere('name', $clean)
                ->firstOrFail();
        }
    }

    /**
     * @param  array<int, array<string, mixed>>  $items
     * @return list<array<string, mixed>>
     */
    private function flatten(array $items): array
    {
        $out = [];
        foreach ($items as $entry) {
            if (! is_array($entry)) {
                continue;
            }

            if (isset($entry['items']) && is_array($entry['items'])) {
                $groupName = isset($entry['name']) && is_string($entry['name']) ? trim($entry['name']) : null;
                foreach ($entry['items'] as $sub) {
                    if (! is_array($sub)) {
                        continue;
                    }
                    $sub['group'] = $sub['group'] ?? $groupName;
                    $out[] = $sub;
                }
            } else {
                $out[] = $entry;
            }
        }

        return $out;
    }
}
