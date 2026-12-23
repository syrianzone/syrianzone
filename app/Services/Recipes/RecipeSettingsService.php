<?php

namespace App\Services\Recipes;

use App\Models\SiteSetting;
use App\Services\Edge\CloudflareEdgePurge;
use App\Support\Ai\GeminiClient;
use Illuminate\Support\Facades\Cache;

/**
 * Runtime non-secret configuration for the recipes module stored under
 * `site_settings.key = 'recipes_config'`. Secrets (like `GEMINI_API_KEY`)
 * live strictly in `.env` / `config/services.php`, never in the database.
 */
final class RecipeSettingsService
{
    public const SETTING_KEY = 'recipes_config';

    private const CACHE_KEY = 'recipes_config_v1';

    /**
     * @return array{default_city_id: int|null, gemini_model: string, randomizer_tag_ids: list<int>}
     */
    public function get(): array
    {
        return Cache::flexible(self::CACHE_KEY, [300, 600], function (): array {
            $defaults = $this->defaults();

            try {
                $row = SiteSetting::where('key', self::SETTING_KEY)->first();
                if (! $row || ! is_array($row->value)) {
                    return $defaults;
                }

                $raw = $row->value;

                $model = $defaults['gemini_model'];
                if (isset($raw['gemini_model']) && is_string($raw['gemini_model']) && trim($raw['gemini_model']) !== '') {
                    try {
                        $model = GeminiClient::normalizeModelName($raw['gemini_model']);
                    } catch (\InvalidArgumentException) {
                        $model = $defaults['gemini_model'];
                    }
                }

                return [
                    'default_city_id' => isset($raw['default_city_id']) && is_numeric($raw['default_city_id'])
                        ? (int) $raw['default_city_id']
                        : $defaults['default_city_id'],
                    'gemini_model' => $model,
                    'randomizer_tag_ids' => isset($raw['randomizer_tag_ids']) && is_array($raw['randomizer_tag_ids'])
                        ? array_values(array_unique(array_map('intval', array_filter($raw['randomizer_tag_ids'], 'is_numeric'))))
                        : $defaults['randomizer_tag_ids'],
                ];
            } catch (\Throwable) {
                return $defaults;
            }
        });
    }

    /**
     * @param  array{default_city_id?: int|null, gemini_model?: string|null, randomizer_tag_ids?: list<int>}  $changes
     * @return array{default_city_id: int|null, gemini_model: string, randomizer_tag_ids: list<int>}
     */
    public function update(array $changes, ?int $updatedBy = null): array
    {
        $current = $this->get();
        $next = [
            'default_city_id' => array_key_exists('default_city_id', $changes)
                ? ($changes['default_city_id'] !== null ? (int) $changes['default_city_id'] : null)
                : $current['default_city_id'],
            'gemini_model' => array_key_exists('gemini_model', $changes) && is_string($changes['gemini_model']) && trim($changes['gemini_model']) !== ''
                ? GeminiClient::normalizeModelName($changes['gemini_model'])
                : $current['gemini_model'],
            'randomizer_tag_ids' => array_key_exists('randomizer_tag_ids', $changes) && is_array($changes['randomizer_tag_ids'])
                ? array_values(array_unique(array_map('intval', array_filter($changes['randomizer_tag_ids'], 'is_numeric'))))
                : $current['randomizer_tag_ids'],
        ];

        SiteSetting::updateOrCreate(
            ['key' => self::SETTING_KEY],
            ['value' => $next, 'updated_by' => $updatedBy],
        );

        $this->flushCache();

        return $next;
    }

    public function flushCache(): void
    {
        Cache::forget(self::CACHE_KEY);
        CloudflareEdgePurge::purgePaths(['/recipes']);
    }

    /**
     * @return array{default_city_id: int|null, gemini_model: string, randomizer_tag_ids: list<int>}
     */
    private function defaults(): array
    {
        return [
            'default_city_id' => null,
            'gemini_model' => (string) config('services.gemini.model', 'gemini-2.5-flash'),
            'randomizer_tag_ids' => [],
        ];
    }
}
