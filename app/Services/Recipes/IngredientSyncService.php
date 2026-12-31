<?php

namespace App\Services\Recipes;

use App\Models\Recipe;
use App\Models\RecipeIngredient;
use App\Models\RecipeIngredientItem;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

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
     * Recompute every stored `normalized_name` after the fold rules change
     * (`ArabicSearch::fold()`), so lookups and searches meet the keys the new
     * rules produce.
     *
     * A row whose new key is free takes it. A row whose new key is held by a
     * row that is itself current is the same ingredient: its recipe lines move
     * to that row, which also inherits its `legacy_id` when it has none, and
     * the duplicate is deleted. A row whose new key is held by a row still
     * waiting for its own new key waits for the next pass; passes repeat until
     * one changes nothing. Idempotent: a re-run changes nothing. `updated_at`
     * is left as it was, because re-keying is not an edit of the ingredient.
     *
     * @return array{updated: int, merged: int}
     */
    public function reconcileKeys(): array
    {
        $total = ['updated' => 0, 'merged' => 0];

        do {
            $pass = $this->reconcileKeysOnce();
            $total['updated'] += $pass['updated'];
            $total['merged'] += $pass['merged'];
        } while ($pass['updated'] + $pass['merged'] > 0);

        return $total;
    }

    /**
     * One pass of `reconcileKeys()`, in id order.
     *
     * @return array{updated: int, merged: int}
     */
    private function reconcileKeysOnce(): array
    {
        $updated = 0;
        $merged = 0;

        DB::table('recipe_ingredients_catalog')
            ->select(['id', 'name', 'normalized_name', 'legacy_id'])
            ->orderBy('id')
            ->chunkById(500, function ($rows) use (&$updated, &$merged): void {
                foreach ($rows as $row) {
                    $key = RecipeIngredient::normalize((string) $row->name);
                    if ($key === $row->normalized_name) {
                        continue;
                    }

                    $holder = DB::table('recipe_ingredients_catalog')
                        ->where('normalized_name', $key)
                        ->where('id', '!=', $row->id)
                        ->first(['id', 'name', 'legacy_id']);

                    if ($holder === null) {
                        DB::table('recipe_ingredients_catalog')->where('id', $row->id)->update(['normalized_name' => $key]);
                        $updated++;
                    } elseif (RecipeIngredient::normalize((string) $holder->name) === $key) {
                        $this->mergeIngredient($row, $holder);
                        $merged++;
                    }
                }
            });

        return ['updated' => $updated, 'merged' => $merged];
    }

    /** Move `$duplicate`'s recipe lines and legacy id to `$keeper`, then delete it. */
    private function mergeIngredient(object $duplicate, object $keeper): void
    {
        DB::transaction(function () use ($duplicate, $keeper): void {
            DB::table('recipe_ingredient_items')
                ->where('ingredient_id', $duplicate->id)
                ->update(['ingredient_id' => $keeper->id]);
            DB::table('recipe_ingredients_catalog')->where('id', $duplicate->id)->delete();

            if ($keeper->legacy_id === null && $duplicate->legacy_id !== null) {
                DB::table('recipe_ingredients_catalog')
                    ->where('id', $keeper->id)
                    ->update(['legacy_id' => $duplicate->legacy_id]);
            }
        });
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
