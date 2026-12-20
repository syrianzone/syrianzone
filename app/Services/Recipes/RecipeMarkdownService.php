<?php

namespace App\Services\Recipes;

use App\Models\Recipe;
use App\Services\Edge\CloudflareEdgePurge;
use Illuminate\Support\Facades\Cache;

/**
 * Renders single recipes and the full approved catalog as clean Arabic Markdown
 * for LLM endpoints and export views.
 */
final class RecipeMarkdownService
{
    private const CACHE_KEY = 'recipes_llms_full_txt_v1';

    private const CACHE_TTL_SECONDS = 3600;

    private readonly RecipePresenter $presenter;

    public function __construct(?RecipePresenter $presenter = null)
    {
        $this->presenter = $presenter ?? new RecipePresenter;
    }

    public function renderRecipe(Recipe $recipe): string
    {
        $recipe->loadMissing(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients']);

        $data = $this->presenter->detail($recipe);
        $base = rtrim((string) config('seo.base_url'), '/');
        $canonicalUrl = $base.'/recipes/'.$recipe->slug;

        $lines = ['# '.$data['name']];

        if ($data['description'] !== null && trim($data['description']) !== '') {
            $lines[] = '';
            $lines[] = '> '.trim($data['description']);
        }

        $lines[] = '';
        $lines[] = '- **الرابط:** '.$canonicalUrl;

        if ($data['city'] !== null && $data['city']['slug'] !== 'general' && $data['city']['name'] !== 'غير محدد') {
            $lines[] = '- **المدينة:** '.$data['city']['name'];
        }

        if ($data['difficulty'] !== '') {
            $lines[] = '- **الصعوبة:** '.$data['difficulty'];
        }

        if ($data['servings'] !== null && trim($data['servings']) !== '') {
            $lines[] = '- **عدد الحصص:** '.trim($data['servings']);
        }

        if ($data['time_needed'] !== []) {
            $formattedTimes = array_map(
                fn (array $entry): string => $entry['label'].': '.$entry['value'],
                $data['time_needed'],
            );
            $lines[] = '- **الوقت:** '.implode('، ', $formattedTimes);
        }

        $lines[] = '- **الكاتب:** '.$data['author_name'];

        if ($data['tags'] !== []) {
            $tagNames = array_map(fn (array $tag): string => $tag['name'], $data['tags']);
            $lines[] = '- **الوسوم:** '.implode('، ', $tagNames);
        }

        if ($data['ingredient_groups'] !== []) {
            $lines[] = '';
            $lines[] = '## المكونات';

            foreach ($data['ingredient_groups'] as $group) {
                if ($group['name'] !== null) {
                    $lines[] = '';
                    $lines[] = '### '.$group['name'];
                }
                $lines[] = '';
                foreach ($group['items'] as $item) {
                    $parts = array_values(array_filter([
                        $item['amount'],
                        $item['unit'],
                        $item['name'],
                    ], fn (?string $part): bool => $part !== null && $part !== ''));

                    $line = '- '.implode(' ', $parts);
                    if ($item['descriptor'] !== null) {
                        $line .= ' ('.$item['descriptor'].')';
                    }
                    $lines[] = $line;
                }
            }
        }

        if ($data['step_groups'] !== []) {
            $lines[] = '';
            $lines[] = '## طريقة التحضير';

            foreach ($data['step_groups'] as $group) {
                if ($group['name'] !== null) {
                    $lines[] = '';
                    $lines[] = '### '.$group['name'];
                }
                $lines[] = '';
                foreach ($group['items'] as $index => $step) {
                    $lines[] = ($index + 1).'. '.$step;
                }
            }
        }

        return implode("\n", $lines)."\n";
    }

    public function renderFullCatalog(): string
    {
        return Cache::flexible(self::CACHE_KEY, [self::CACHE_TTL_SECONDS, self::CACHE_TTL_SECONDS * 2], function (): string {
            $sections = ['# وصفاتنا — الدليل الكامل للوصفات السورية'];

            Recipe::approved()
                ->with(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients'])
                ->orderBy('id')
                ->chunk(100, function ($recipes) use (&$sections): void {
                    foreach ($recipes as $recipe) {
                        $sections[] = trim($this->renderRecipe($recipe));
                    }
                });

            return implode("\n\n---\n\n", $sections)."\n";
        });
    }

    public static function forgetCache(): void
    {
        Cache::forget(self::CACHE_KEY);
        CloudflareEdgePurge::purgePaths(['/recipes', '/recipes/llms-full.txt']);
    }
}
