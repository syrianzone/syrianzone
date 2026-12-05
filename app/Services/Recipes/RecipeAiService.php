<?php

namespace App\Services\Recipes;

use App\Exceptions\Recipes\RecipeActionException;
use App\Models\Recipe;
use App\Models\RecipeTag;
use App\Support\Ai\GeminiBudget;
use App\Support\Ai\GeminiClient;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use Illuminate\Support\Collection;

/**
 * Gemini-assisted recipe structuring and batch auto-tagging service.
 */
final class RecipeAiService
{
    private const MAX_BULK_TAG_RECIPES = 20;

    public function __construct(
        private readonly RecipePolicy $policy,
        private readonly GeminiClient $client,
        private readonly GeminiBudget $budget,
        private readonly RecipeSettingsService $settings,
    ) {}

    /**
     * @return array{
     *     configured: bool,
     *     active_model: string,
     *     models: list<array{value: string, label: string}>,
     *     budget: array{minute_used: int, minute_limit: int, day_used: int, day_limit: int}
     * }
     */
    public function models(Actor $actor): array
    {
        $this->policy->authorize($actor, RecipePolicy::AI);

        $config = $this->settings->get();

        return [
            'configured' => $this->client->isConfigured(),
            'active_model' => $config['gemini_model'],
            'models' => $this->client->listModels(),
            'budget' => $this->budget->usage(),
        ];
    }

    /**
     * Structure raw free-text ingredients and/or preparation steps and suggest
     * matching tags strictly from existing `RecipeTag` rows.
     *
     * @param  array{ingredients?: string|null, steps?: string|null, locale?: string|null}  $input
     * @return array{
     *     ingredient_groups: list<array{name: string|null, items: list<array{name: string, amount: string|null, unit: string|null, descriptor: string|null}>}>,
     *     step_groups: list<array{name: string|null, items: list<string>}>,
     *     suggested_tags: list<array{id: int, name: string, slug: string}>
     * }
     */
    public function process(Actor $actor, array $input): array
    {
        $this->policy->authorize($actor, RecipePolicy::AI);

        $ingredients = isset($input['ingredients']) && is_string($input['ingredients'])
            ? trim($input['ingredients'])
            : '';
        $steps = isset($input['steps']) && is_string($input['steps'])
            ? trim($input['steps'])
            : '';
        $locale = ($input['locale'] ?? 'ar') === 'en' ? 'en' : 'ar';

        if ($ingredients === '' && $steps === '') {
            throw RecipeActionException::invalidInput('يرجى إدخال المكونات أو خطوات التحضير للمعالجة.');
        }

        $tags = RecipeTag::orderBy('id')->get(['id', 'name', 'slug']);
        $tagNames = $tags->pluck('name')->values()->all();

        $prompt = $this->buildProcessPrompt($ingredients, $steps, $locale, $tagNames);
        $activeModel = $this->settings->get()['gemini_model'];
        $raw = $this->client->generateJson($prompt, $activeModel);

        return [
            'ingredient_groups' => $this->normalizeIngredientGroups($raw['ingredient_groups'] ?? ($raw['ingredients'] ?? [])),
            'step_groups' => RecipeNormalizer::steps($raw['step_groups'] ?? ($raw['steps'] ?? [])),
            'suggested_tags' => $this->resolveTags($raw['suggested_tags'] ?? ($raw['tags'] ?? []), $tags),
        ];
    }

    /**
     * Assign existing `RecipeTag` rows to up to 20 recipes in a single batched
     * Gemini request.
     *
     * @param  array<int, int|string>  $recipeIds
     * @return array{total: int, updated: int, errors: list<string>}
     */
    public function bulkTag(Actor $actor, array $recipeIds): array
    {
        $this->policy->authorize($actor, RecipePolicy::AI);

        $ids = array_values(array_unique(array_filter(
            array_map(static fn ($id): int => is_numeric($id) ? (int) $id : 0, $recipeIds),
            static fn (int $id): bool => $id > 0,
        )));

        if ($ids === []) {
            throw RecipeActionException::invalidInput('يرجى تحديد وصفة واحدة على الأقل.');
        }

        if (count($ids) > self::MAX_BULK_TAG_RECIPES) {
            throw RecipeActionException::invalidInput('الحد الأقصى للوسم الجماعي هو 20 وصفة في الطلب الواحد.');
        }

        $recipes = Recipe::with(['ingredients', 'tags'])
            ->whereIn('id', $ids)
            ->get()
            ->keyBy('id');

        $tags = RecipeTag::orderBy('id')->get(['id', 'name', 'slug']);
        $tagNames = $tags->pluck('name')->values()->all();

        $errors = [];
        $foundRecipes = [];

        foreach ($ids as $id) {
            $recipe = $recipes->get($id);
            if (! $recipe) {
                $errors[] = "الوصفة #{$id} غير موجودة.";

                continue;
            }
            $foundRecipes[] = $recipe;
        }

        if ($foundRecipes === [] || $tagNames === []) {
            return [
                'total' => count($ids),
                'updated' => 0,
                'errors' => $errors,
            ];
        }

        $prompt = $this->buildBulkTagPrompt($foundRecipes, $tagNames);
        $activeModel = $this->settings->get()['gemini_model'];
        $raw = $this->client->generateJson($prompt, $activeModel);

        $resultsById = [];
        $rawResults = $raw['results'] ?? [];
        if (is_array($rawResults)) {
            foreach ($rawResults as $entry) {
                if (is_array($entry) && isset($entry['id']) && is_numeric($entry['id'])) {
                    $resultsById[(int) $entry['id']] = $entry['tags'] ?? [];
                }
            }
        }

        $updated = 0;
        foreach ($foundRecipes as $recipe) {
            if (! array_key_exists((int) $recipe->id, $resultsById)) {
                $errors[] = "لم يُرجع النموذج وسوماً للوصفة #{$recipe->id}.";

                continue;
            }

            $matchedTags = $this->resolveTags($resultsById[(int) $recipe->id], $tags);
            $tagIds = array_map(static fn (array $tag): int => $tag['id'], $matchedTags);
            $recipe->tags()->sync($tagIds);
            $updated++;
        }

        if ($updated > 0) {
            RecipeMarkdownService::forgetCache();
        }

        return [
            'total' => count($ids),
            'updated' => $updated,
            'errors' => $errors,
        ];
    }

    /**
     * @param  list<string>  $tagNames
     */
    private function buildProcessPrompt(string $ingredients, string $steps, string $locale, array $tagNames): string
    {
        $payload = json_encode([
            'locale' => $locale,
            'available_tags' => $tagNames,
            'raw_ingredients' => $ingredients,
            'raw_steps' => $steps,
        ], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);

        return <<<PROMPT
You are a Syrian culinary data normalizer. Parse the raw ingredients and/or preparation steps and return ONLY a valid JSON object matching this exact schema:
{
  "ingredient_groups": [
    {
      "name": "string|null",
      "items": [
        {
          "name": "string",
          "amount": "string|null",
          "unit": "string|null",
          "descriptor": "string|null"
        }
      ]
    }
  ],
  "step_groups": [
    {
      "name": "string|null",
      "items": ["string"]
    }
  ],
  "suggested_tags": ["string"]
}

Rules:
- Preserve the requested language/locale ("{$locale}"). Use Western digits (0-9) for amounts.
- If ingredients or steps have no section headers, use null for group "name".
- In "suggested_tags", pick ONLY from "available_tags" verbatim; return [] if none fit.

Input JSON:
{$payload}
PROMPT;
    }

    /**
     * @param  list<Recipe>  $recipes
     * @param  list<string>  $tagNames
     */
    private function buildBulkTagPrompt(array $recipes, array $tagNames): string
    {
        $recipeSummaries = array_map(static function (Recipe $recipe): array {
            return [
                'id' => (int) $recipe->id,
                'name' => $recipe->name,
                'description' => $recipe->description,
                'ingredients' => $recipe->ingredients->pluck('name')->values()->all(),
                'current_tags' => $recipe->tags->pluck('name')->values()->all(),
            ];
        }, $recipes);

        $payload = json_encode([
            'available_tags' => $tagNames,
            'recipes' => $recipeSummaries,
        ], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);

        return <<<PROMPT
You are a Syrian culinary taxonomy assistant. Classify each recipe below using ONLY tags from "available_tags" verbatim.
Return ONLY a valid JSON object matching this exact schema:
{
  "results": [
    {
      "id": 123,
      "tags": ["string"]
    }
  ]
}

Rules:
- Include one entry per recipe id from the input.
- Every tag name MUST appear verbatim in "available_tags".

Input JSON:
{$payload}
PROMPT;
    }

    /**
     * @return list<array{name: string|null, items: list<array{name: string, amount: string|null, unit: string|null, descriptor: string|null}>}>
     */
    private function normalizeIngredientGroups(mixed $raw): array
    {
        if (! is_array($raw) || $raw === []) {
            return [];
        }

        // Handle flat list of ingredient items gracefully by wrapping in one unnamed group.
        $first = reset($raw);
        if (is_array($first) && ! array_key_exists('items', $first) && isset($first['name'])) {
            $items = $this->normalizeIngredientItems($raw);

            return $items === [] ? [] : [['name' => null, 'items' => $items]];
        }

        $groups = [];
        foreach ($raw as $entry) {
            if (! is_array($entry)) {
                continue;
            }

            $items = $this->normalizeIngredientItems($entry['items'] ?? []);
            if ($items === []) {
                continue;
            }

            $groupName = isset($entry['name']) && is_string($entry['name'])
                ? trim($entry['name'])
                : null;

            $groups[] = [
                'name' => $groupName !== '' ? $groupName : null,
                'items' => $items,
            ];
        }

        return $groups;
    }

    /**
     * @return list<array{name: string, amount: string|null, unit: string|null, descriptor: string|null}>
     */
    private function normalizeIngredientItems(mixed $rawItems): array
    {
        if (! is_array($rawItems)) {
            return [];
        }

        $items = [];
        foreach ($rawItems as $item) {
            if (! is_array($item)) {
                continue;
            }

            $name = isset($item['name']) && is_scalar($item['name']) ? trim((string) $item['name']) : '';
            if ($name === '') {
                continue;
            }

            $amount = isset($item['amount']) && is_scalar($item['amount'])
                ? trim(RecipeNormalizer::westernDigits((string) $item['amount']))
                : '';
            $unit = isset($item['unit']) && is_scalar($item['unit'])
                ? trim((string) $item['unit'])
                : '';
            $descriptor = isset($item['descriptor']) && is_scalar($item['descriptor'])
                ? trim((string) $item['descriptor'])
                : (isset($item['ingredient_descriptor']) && is_scalar($item['ingredient_descriptor'])
                    ? trim((string) $item['ingredient_descriptor'])
                    : '');

            $items[] = [
                'name' => $name,
                'amount' => $amount !== '' ? $amount : null,
                'unit' => $unit !== '' ? $unit : null,
                'descriptor' => $descriptor !== '' ? $descriptor : null,
            ];
        }

        return $items;
    }

    /**
     * @param  Collection<int, RecipeTag>  $existingTags
     * @return list<array{id: int, name: string, slug: string}>
     */
    private function resolveTags(mixed $rawTags, Collection $existingTags): array
    {
        if (! is_array($rawTags) || $rawTags === []) {
            return [];
        }

        $byExact = [];
        $byFold = [];
        foreach ($existingTags as $tag) {
            $byExact[mb_strtolower(trim($tag->name))] = $tag;
            $byFold[ArabicSearch::fold($tag->name)] = $tag;
        }

        $resolved = [];
        $seenIds = [];

        foreach ($rawTags as $candidate) {
            $candidateName = is_array($candidate) ? ($candidate['name'] ?? null) : $candidate;
            if (! is_string($candidateName) || trim($candidateName) === '') {
                continue;
            }

            $clean = trim($candidateName);
            $tag = $byExact[mb_strtolower($clean)] ?? $byFold[ArabicSearch::fold($clean)] ?? null;
            if (! $tag || isset($seenIds[$tag->id])) {
                continue;
            }

            $seenIds[$tag->id] = true;
            $resolved[] = [
                'id' => (int) $tag->id,
                'name' => $tag->name,
                'slug' => $tag->slug,
            ];
        }

        return $resolved;
    }
}
