<?php

namespace App\Services\Recipes;

use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeTag;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use App\Support\Security\SafeRemoteImageFetcher;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Bulk JSON recipe importer with legacy city/difficulty alias resolution and
 * SSRF-hardened remote image ingestion via `SafeRemoteImageFetcher`.
 */
final class RecipeBulkImportService
{
    /** @var array<string, string> */
    private const CITY_ALIASES = [
        'شامية' => 'damascus',
        'دمشق' => 'damascus',
        'عام' => 'general',
        'مو لمدينة محددة/لأكثر من مدينة' => 'general',
        'مو لمدينة محددة' => 'general',
        'غير محدد' => 'general',
        'درعاوية' => 'daraa',
        'حلبية' => 'aleppo',
        'حمصية' => 'homs',
        'حموية' => 'hama',
        'ساحلية' => 'latakia',
        'ديرية' => 'deir-ez-zor',
        'ادلبية' => 'idlib',
        'إدلبية' => 'idlib',
    ];

    /** @var array<string, string> */
    private const DIFFICULTY_ALIASES = [
        'سهلة كتير' => 'سهلة جداً',
        'سهل كتير' => 'سهلة جداً',
        'سهل جداً' => 'سهلة جداً',
        'سهل جدا' => 'سهلة جداً',
        'سهلة جدا' => 'سهلة جداً',
        'سهلة جداً' => 'سهلة جداً',
        'سهل' => 'سهلة',
        'سهلة' => 'سهلة',
        'متوسط' => 'متوسطة',
        'متوسطة' => 'متوسطة',
        'وسط' => 'متوسطة',
        'صعب' => 'صعبة',
        'صعبة' => 'صعبة',
        'صعبة كتير' => 'صعبة جداً',
        'صعب كتير' => 'صعبة جداً',
        'صعب جداً' => 'صعبة جداً',
        'صعب جدا' => 'صعبة جداً',
        'صعبة جدا' => 'صعبة جداً',
        'صعبة جداً' => 'صعبة جداً',
    ];

    public function __construct(
        private readonly RecipePolicy $policy,
        private readonly SafeRemoteImageFetcher $fetcher,
        private readonly RecipeImageService $imageService,
        private readonly IngredientSyncService $ingredientSync,
    ) {}

    /**
     * @param  array<int|string, mixed>  $recipesData
     * @return array{total: int, success: int, failed: int, errors: list<array{index: int, name: string, error: string}>}
     */
    public function import(Actor $actor, array $recipesData): array
    {
        $this->policy->authorize($actor, RecipePolicy::IMPORT);

        $rows = array_key_exists('recipes', $recipesData) && is_array($recipesData['recipes'])
            ? array_values($recipesData['recipes'])
            : array_values($recipesData);

        $success = 0;
        $failed = 0;
        $errors = [];

        foreach ($rows as $index => $row) {
            if (! is_array($row)) {
                $failed++;
                $errors[] = [
                    'index' => $index,
                    'name' => '',
                    'error' => 'بيانات الوصفة غير صالحة.',
                ];

                continue;
            }

            $name = isset($row['name']) && is_string($row['name']) ? trim($row['name']) : '';
            $storedImage = null;

            try {
                if ($name === '') {
                    throw new \InvalidArgumentException('اسم الوصفة مطلوب.');
                }

                // Fetch and sanitize remote image outside the DB transaction so
                // slow network I/O never holds database locks.
                $storedImage = $this->ingestRemoteImage($row['image_link'] ?? null);

                DB::transaction(function () use ($actor, $row, $name, $storedImage): void {
                    $authorName = isset($row['author']) && is_string($row['author'])
                        ? trim($row['author'])
                        : '';

                    $anonymousAuthorId = null;
                    $isAnonymous = false;
                    $userId = $actor->id();

                    if ($authorName !== '') {
                        $anon = RecipeAnonymousAuthor::firstOrCreate(['name' => $authorName]);
                        $anonymousAuthorId = $anon->id;
                        $isAnonymous = true;
                        $userId = null;
                    } elseif ($userId === null) {
                        $isAnonymous = true;
                    }

                    $description = isset($row['description']) && is_string($row['description'])
                        ? trim($row['description'])
                        : null;
                    if ($description === '') {
                        $description = null;
                    }

                    $servings = isset($row['servings']) && is_scalar($row['servings'])
                        ? trim(RecipeNormalizer::westernDigits((string) $row['servings']))
                        : null;
                    if ($servings === '') {
                        $servings = null;
                    }

                    $recipe = Recipe::create([
                        'name' => $name,
                        'description' => $description !== null ? mb_substr($description, 0, 280) : null,
                        'slug' => $this->uniqueSlug($name),
                        'image_path' => $storedImage['image_path'] ?? null,
                        'image_thumb_path' => $storedImage['image_thumb_path'] ?? null,
                        'time_needed' => RecipeNormalizer::timeNeeded($row['time_needed'] ?? null),
                        'servings' => $servings,
                        'recipe_city_id' => $this->resolveCityId($row['city'] ?? null),
                        'user_id' => $userId,
                        'anonymous_author_id' => $anonymousAuthorId,
                        'is_anonymous' => $isAnonymous,
                        'steps' => RecipeNormalizer::steps($row['steps'] ?? []),
                        'difficulty' => $this->resolveDifficulty($row['difficulty'] ?? null),
                        'status' => Recipe::STATUS_APPROVED,
                        'approved_by' => $actor->id(),
                        'approved_at' => now(),
                        'needs_reapproval' => false,
                    ]);

                    if (isset($row['ingredients']) && is_array($row['ingredients']) && $row['ingredients'] !== []) {
                        $this->ingredientSync->sync($recipe, $row['ingredients']);
                    }

                    if (isset($row['tags']) && is_array($row['tags']) && $row['tags'] !== []) {
                        $tagIds = $this->resolveTagIds($row['tags']);
                        if ($tagIds !== []) {
                            $recipe->tags()->sync($tagIds);
                        }
                    }
                });

                $success++;
            } catch (\Throwable $e) {
                if ($storedImage !== null) {
                    $this->imageService->delete($storedImage['image_path'], $storedImage['image_thumb_path']);
                }
                $failed++;
                $errors[] = [
                    'index' => $index,
                    'name' => $name,
                    'error' => $e->getMessage(),
                ];
            }
        }

        if ($success > 0) {
            RecipeMarkdownService::forgetCache();
            RecipeOfTheDay::forgetForDay();
        }

        return [
            'total' => count($rows),
            'success' => $success,
            'failed' => $failed,
            'errors' => $errors,
        ];
    }

    /**
     * @return array{image_path: string, image_thumb_path: string}|null
     */
    private function ingestRemoteImage(mixed $rawLink): ?array
    {
        if (! is_string($rawLink) || trim($rawLink) === '') {
            return null;
        }

        $url = $this->normalizeImageUrl(trim($rawLink));

        try {
            $bytes = $this->fetcher->fetch($url);
            if ($bytes === null) {
                return null;
            }

            return $this->imageService->storeBytes($bytes);
        } catch (\Throwable) {
            return null;
        }
    }

    private function normalizeImageUrl(string $url): string
    {
        if (preg_match('~^https?://drive\.google\.com/file/d/([^/?#]+)~i', $url, $matches) === 1) {
            return 'https://drive.google.com/uc?export=download&id='.$matches[1];
        }

        if (preg_match('~^https?://drive\.google\.com/(?:open|uc)\?.*id=([^&]+)~i', $url, $matches) === 1) {
            return 'https://drive.google.com/uc?export=download&id='.$matches[1];
        }

        return $url;
    }

    private function resolveCityId(mixed $rawCity): ?int
    {
        if (! is_string($rawCity) || trim($rawCity) === '') {
            return null;
        }

        $clean = trim($rawCity);
        $aliasSlug = self::CITY_ALIASES[$clean] ?? null;

        if ($aliasSlug !== null) {
            $bySlug = RecipeCity::where('slug', $aliasSlug)->first();
            if ($bySlug) {
                return (int) $bySlug->id;
            }
        }

        $folded = ArabicSearch::fold($clean);
        $city = RecipeCity::where('slug', $clean)
            ->orWhere('name', $clean)
            ->orWhere('name_fold', $folded)
            ->first();

        return $city ? (int) $city->id : null;
    }

    private function resolveDifficulty(mixed $rawDifficulty): string
    {
        if (! is_string($rawDifficulty) || trim($rawDifficulty) === '') {
            return 'متوسطة';
        }

        $clean = trim($rawDifficulty);
        if (in_array($clean, Recipe::DIFFICULTIES, true)) {
            return $clean;
        }

        return self::DIFFICULTY_ALIASES[$clean] ?? 'متوسطة';
    }

    /**
     * @param  array<int|string, mixed>  $rawTags
     * @return list<int>
     */
    private function resolveTagIds(array $rawTags): array
    {
        $ids = [];
        foreach ($rawTags as $entry) {
            $label = is_array($entry) ? ($entry['slug'] ?? $entry['name'] ?? null) : $entry;
            if (! is_string($label) || trim($label) === '') {
                continue;
            }

            $clean = trim($label);
            $tag = RecipeTag::where('slug', $clean)
                ->orWhere('name', $clean)
                ->orWhere('name_fold', ArabicSearch::fold($clean))
                ->first();

            if ($tag && ! in_array((int) $tag->id, $ids, true)) {
                $ids[] = (int) $tag->id;
            }
        }

        return $ids;
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name);
        if ($base === '') {
            $base = 'recipe';
        }

        $candidate = $base;
        $counter = 1;
        while (Recipe::where('slug', $candidate)->exists()) {
            $candidate = $base.'-'.$counter++;
        }

        return $candidate;
    }
}
