<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Models\Recipe;
use App\Services\Recipes\RecipeNormalizer;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Og\StaticCards;
use App\Support\Seo\Preview\Arabic;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * `/recipes/{slug}` and `/recipes/{slug}/variations`: approved recipe detail
 * with Schema.org `Recipe` JSON-LD and photo share card; unapproved owner views
 * stay noindex without exposing structured recipe data or public cards.
 */
final class RecipePreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    /** Non-recipe static sub-routes under `/recipes`. */
    private const STATIC_SLUGS = [
        'cities',
        'lists',
        'meal-plans',
        'authors',
        'randomizer',
        'about',
        'create',
        'llms-full.txt',
    ];

    public static function cardType(): string
    {
        return 'recipe';
    }

    public static function fallbackCard(): string
    {
        return 'recipes';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if (! preg_match('#^/recipes/([^/]+)(?:/(variations))?$#', $path, $m)) {
            return null;
        }

        $slug = $m[1];
        if (in_array($slug, self::STATIC_SLUGS, true) || str_ends_with($slug, '.md')) {
            return null;
        }

        $isVariations = isset($m[2]) && $m[2] === 'variations';

        $remembered = SeoMeta::remembered($request, 'recipe');
        $recipe = ($remembered instanceof Recipe && $remembered->slug === $slug)
            ? $remembered
            : $this->findApproved($slug);

        if ($recipe === null) {
            return null;
        }

        if (! $recipe->isApproved()) {
            $canonicalPath = $isVariations
                ? '/recipes/'.$recipe->slug.'/variations'
                : $recipe->publicPath();

            return new Preview(
                title: $isVariations ? "نسخ أخرى من {$recipe->name} — وصفاتنا" : "{$recipe->name} | وصفاتنا",
                shareTitle: $isVariations ? "نسخ أخرى من {$recipe->name}" : $recipe->name,
                description: 'وصفة قيد المراجعة على وصفاتنا.',
                canonicalPath: $canonicalPath,
                image: StaticCards::url(self::fallbackCard()),
                noindex: true,
                breadcrumbLabel: $isVariations ? 'نسخ أخرى' : $recipe->name,
                parents: $isVariations
                    ? [['/recipes', 'وصفاتنا'], [$recipe->publicPath(), $recipe->name]]
                    : [['/recipes', 'وصفاتنا']],
            );
        }

        $recipe->loadMissing(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients']);

        $cityName = $this->displayCityName($recipe);

        if ($isVariations) {
            return new Preview(
                title: "نسخ أخرى من {$recipe->name} — وصفاتنا",
                shareTitle: "نسخ أخرى من {$recipe->name}",
                description: "تصفح نسخ ووصفات مشابهة لـ {$recipe->name} بمكونات وطرق تحضير متنوعة على وصفاتنا.",
                canonicalPath: '/recipes/'.$recipe->slug.'/variations',
                image: $this->describe($recipe)->url(),
                schema: 'CollectionPage',
                modified: $recipe->updated_at,
                breadcrumbLabel: 'نسخ أخرى',
                parents: [
                    ['/recipes', 'وصفاتنا'],
                    [$recipe->publicPath(), $recipe->name],
                ],
            );
        }

        $description = Arabic::excerpt($recipe->description)
            ?: ("وصفة {$recipe->name}"
                .($cityName !== null ? " من المطبخ السوري ({$cityName})" : ' من المطبخ السوري')
                .' مع المكونات والخطوات التفصيلية على وصفاتنا.');

        $title = $cityName !== null
            ? "{$recipe->name} ({$cityName}) | وصفاتنا"
            : "{$recipe->name} | وصفاتنا";

        return new Preview(
            title: $title,
            shareTitle: $recipe->name,
            description: $description,
            canonicalPath: $recipe->publicPath(),
            image: $this->describe($recipe)->url(),
            type: 'article',
            schema: 'WebPage',
            parent: ['/recipes', 'وصفاتنا'],
            published: $recipe->approved_at ?? $recipe->created_at,
            modified: $recipe->updated_at,
            mainEntity: $this->recipeEntity($recipe, $description, $cityName),
            breadcrumbLabel: $recipe->name,
            markdownAlternate: $recipe->publicPath().'.md',
        );
    }

    public function card(string $key): ?RecordCard
    {
        if ($key === '' || str_contains($key, '/') || in_array($key, self::STATIC_SLUGS, true)) {
            return null;
        }

        $recipe = $this->findApproved($key);

        return $recipe === null ? null : $this->describe($recipe);
    }

    private function findApproved(string $slug): ?Recipe
    {
        return Recipe::approved()
            ->where('slug', $slug)
            ->with(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients'])
            ->first();
    }

    private function displayCityName(Recipe $recipe): ?string
    {
        $city = $recipe->city;
        if ($city === null || $city->slug === 'general' || $city->name === 'غير محدد') {
            return null;
        }

        $name = trim($city->name);

        return $name !== '' ? $name : null;
    }

    private function describe(Recipe $recipe): RecordCard
    {
        $recipe->loadMissing(['city']);

        $pills = [];
        $cityName = $this->displayCityName($recipe);
        if ($cityName !== null) {
            $pills[] = ['label' => $cityName];
        }
        if (trim((string) $recipe->difficulty) !== '') {
            $pills[] = ['label' => trim((string) $recipe->difficulty)];
        }

        $times = RecipeNormalizer::timeNeeded($recipe->time_needed);
        if ($times !== []) {
            $timeText = count($times) === 1
                ? $times[0]['value']
                : implode(' · ', array_map(
                    static fn (array $t): string => $t['label'].': '.$t['value'],
                    $times,
                ));
            $pills[] = ['label' => $timeText];
        }

        $photo = $recipe->image_url;
        $hasPhoto = is_string($photo) && $photo !== '';

        $model = [
            'kind' => 'photo',
            'url' => $this->address($recipe->publicPath()),
            'kicker' => ['icon' => 'recipes', 'label' => 'وصفاتنا'],
            'pills' => $pills,
            'title' => $recipe->name,
            'art' => ['type' => 'icon', 'icon' => 'recipes'],
        ];
        if ($hasPhoto) {
            $model['photo'] = $photo;
        }

        return new RecordCard(self::cardType(), $recipe->slug, $model, $hasPhoto ? 'jpg' : 'png');
    }

    /**
     * Build the Schema.org `Recipe` JSON-LD entity for rich results.
     *
     * @return array<string, mixed>
     */
    private function recipeEntity(Recipe $recipe, string $description, ?string $cityName): array
    {
        $tagNames = $recipe->tags
            ->pluck('name')
            ->filter(static fn (mixed $n): bool => is_string($n) && trim($n) !== '')
            ->map(static fn (string $n): string => trim($n))
            ->values()
            ->all();

        $times = RecipeNormalizer::timeNeeded($recipe->time_needed);
        $totalTime = RecipeNormalizer::totalIsoDuration($times);

        $servings = $recipe->servings !== null ? RecipeNormalizer::westernDigits(trim($recipe->servings)) : '';
        $base = rtrim((string) config('seo.base_url'), '/');
        $photo = $recipe->image_url;
        $absolutePhoto = null;
        if (is_string($photo) && trim($photo) !== '') {
            $trimmedPhoto = trim($photo);
            $absolutePhoto = (str_starts_with($trimmedPhoto, 'http://') || str_starts_with($trimmedPhoto, 'https://'))
                ? $trimmedPhoto
                : $base.'/'.ltrim($trimmedPhoto, '/');
        }

        $ingredients = $this->formatIngredients($recipe);
        $instructions = $this->formatInstructions($recipe);

        $entity = [
            '@type' => 'Recipe',
            'name' => $recipe->name,
            'description' => $description,
            'url' => $base.$recipe->publicPath(),
            'image' => $absolutePhoto !== null ? [$absolutePhoto] : null,
            'author' => [
                '@type' => 'Person',
                'name' => $recipe->authorName(),
            ],
            'datePublished' => ($recipe->approved_at ?? $recipe->created_at)?->toIso8601String(),
            'dateModified' => $recipe->updated_at?->toIso8601String(),
            'recipeCuisine' => $cityName !== null ? ['المطبخ السوري', $cityName] : 'المطبخ السوري',
            'recipeCategory' => $tagNames[0] ?? null,
            'keywords' => $tagNames !== [] ? implode(', ', $tagNames) : null,
            'recipeYield' => $servings !== '' ? $servings : null,
            'totalTime' => $totalTime,
            'recipeIngredient' => $ingredients !== [] ? $ingredients : null,
            'recipeInstructions' => $instructions !== [] ? $instructions : null,
        ];

        return array_filter(
            $entity,
            static fn (mixed $v): bool => $v !== null && $v !== '' && $v !== [],
        );
    }

    /**
     * @return list<string>
     */
    private function formatIngredients(Recipe $recipe): array
    {
        $lines = [];
        foreach ($recipe->ingredients as $ingredient) {
            $pivot = $ingredient->pivot;
            $amount = isset($pivot->amount) && is_scalar($pivot->amount) && trim((string) $pivot->amount) !== ''
                ? RecipeNormalizer::westernDigits(trim((string) $pivot->amount))
                : null;
            $unit = isset($pivot->unit) && is_string($pivot->unit) && trim($pivot->unit) !== ''
                ? trim($pivot->unit)
                : null;
            $descriptor = isset($pivot->ingredient_descriptor) && is_string($pivot->ingredient_descriptor) && trim($pivot->ingredient_descriptor) !== ''
                ? trim($pivot->ingredient_descriptor)
                : null;

            $parts = array_values(array_filter(
                [$amount, $unit, trim($ingredient->name)],
                static fn (?string $p): bool => $p !== null && $p !== '',
            ));
            $line = implode(' ', $parts);
            if ($line === '') {
                continue;
            }
            if ($descriptor !== null) {
                $line .= ' ('.$descriptor.')';
            }
            $lines[] = $line;
        }

        return $lines;
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function formatInstructions(Recipe $recipe): array
    {
        $groups = RecipeNormalizer::steps($recipe->steps);
        if ($groups === []) {
            return [];
        }

        $hasNamedGroups = false;
        foreach ($groups as $group) {
            if ($group['name'] !== null && $group['name'] !== '') {
                $hasNamedGroups = true;
                break;
            }
        }

        $instructions = [];
        if ($hasNamedGroups) {
            foreach ($groups as $group) {
                $steps = array_map(
                    static fn (string $text): array => ['@type' => 'HowToStep', 'text' => $text],
                    $group['items'],
                );

                if ($group['name'] !== null && $group['name'] !== '') {
                    $instructions[] = [
                        '@type' => 'HowToSection',
                        'name' => $group['name'],
                        'itemListElement' => $steps,
                    ];
                } else {
                    array_push($instructions, ...$steps);
                }
            }

            return $instructions;
        }

        foreach ($groups as $group) {
            foreach ($group['items'] as $text) {
                $instructions[] = [
                    '@type' => 'HowToStep',
                    'text' => $text,
                ];
            }
        }

        return $instructions;
    }
}
