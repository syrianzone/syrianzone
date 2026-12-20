<?php

namespace App\Support\Ai;

use App\Exceptions\Recipes\RecipeActionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * HTTP client for Google's Gemini Generative Language API.
 *
 * Authenticates exclusively via the `x-goog-api-key` header (never URL query
 * parameters) and enforces the shared `GeminiBudget` ceiling before every
 * generation request.
 */
final class GeminiClient
{
    public const MODEL_NAME_PATTERN = '/^[A-Za-z0-9._-]{1,100}$/';

    private const MODELS_CACHE_KEY = 'gemini_available_models_v1';

    public function __construct(private readonly GeminiBudget $budget) {}

    public function isConfigured(): bool
    {
        $key = config('services.gemini.api_key');

        return is_string($key) && trim($key) !== '';
    }

    /**
     * @return array<string, mixed>
     */
    public function generateJson(string $prompt, ?string $model = null, int $timeoutSeconds = 25): array
    {
        if (! $this->isConfigured()) {
            throw RecipeActionException::aiUnavailable();
        }

        if (! $this->budget->allow()) {
            throw RecipeActionException::aiBudgetExceeded();
        }

        $apiKey = trim((string) config('services.gemini.api_key'));
        $baseUrl = rtrim((string) config('services.gemini.base_url', 'https://generativelanguage.googleapis.com/v1beta'), '/');
        $targetModel = self::normalizeModelName($model);

        try {
            $response = Http::timeout($timeoutSeconds)
                ->withHeaders([
                    'x-goog-api-key' => $apiKey,
                ])
                ->acceptJson()
                ->post("{$baseUrl}/models/{$targetModel}:generateContent", [
                    'contents' => [
                        [
                            'parts' => [
                                ['text' => $prompt],
                            ],
                        ],
                    ],
                    'generationConfig' => [
                        'responseMimeType' => 'application/json',
                    ],
                ]);
        } catch (\Throwable) {
            throw RecipeActionException::aiUnavailable('تعذر الاتصال بخدمة الذكاء الاصطناعي حالياً.');
        }

        if ($response->status() === 429) {
            throw RecipeActionException::aiQuotaExceeded();
        }

        if (! $response->successful()) {
            throw RecipeActionException::aiUnavailable('فشل طلب الذكاء الاصطناعي برمز حالة '.$response->status().'.');
        }

        $text = data_get($response->json(), 'candidates.0.content.parts.0.text');
        if (! is_string($text) || trim($text) === '') {
            throw RecipeActionException::aiUnavailable('لم يُرجع مزوّد الذكاء الاصطناعي استجابة صالحة.');
        }

        $cleaned = $this->stripMarkdownFences($text);
        $decoded = json_decode($cleaned, true);

        if (! is_array($decoded) || json_last_error() !== JSON_ERROR_NONE) {
            throw RecipeActionException::aiUnavailable('استجابة الذكاء الاصطناعي ليست بصيغة JSON صالحة.');
        }

        return $decoded;
    }

    /**
     * @return list<array{value: string, label: string}>
     */
    public function listModels(): array
    {
        if (! $this->isConfigured()) {
            return [];
        }

        $cached = Cache::get(self::MODELS_CACHE_KEY);
        if (is_array($cached)) {
            return $cached;
        }

        $apiKey = trim((string) config('services.gemini.api_key'));
        $baseUrl = rtrim((string) config('services.gemini.base_url', 'https://generativelanguage.googleapis.com/v1beta'), '/');

        try {
            $response = Http::timeout(8)
                ->withHeaders([
                    'x-goog-api-key' => $apiKey,
                ])
                ->acceptJson()
                ->get("{$baseUrl}/models");
        } catch (\Throwable) {
            return [];
        }

        if (! $response->successful()) {
            return [];
        }

        $rawModels = data_get($response->json(), 'models', []);
        if (! is_array($rawModels)) {
            return [];
        }

        $models = [];
        foreach ($rawModels as $entry) {
            if (! is_array($entry)) {
                continue;
            }

            $methods = $entry['supportedGenerationMethods'] ?? [];
            if (! is_array($methods) || ! in_array('generateContent', $methods, true)) {
                continue;
            }

            $rawName = $entry['name'] ?? null;
            if (! is_string($rawName) || trim($rawName) === '') {
                continue;
            }

            $value = preg_replace('/^models\//', '', trim($rawName)) ?: trim($rawName);
            if (! self::isValidModelIdentifier($value)) {
                continue;
            }
            $label = isset($entry['displayName']) && is_string($entry['displayName']) && trim($entry['displayName']) !== ''
                ? trim($entry['displayName'])
                : $value;

            $models[] = [
                'value' => $value,
                'label' => $label,
            ];
        }

        Cache::put(self::MODELS_CACHE_KEY, $models, 3600);

        return $models;
    }

    public static function normalizeModelName(?string $model): string
    {
        $selected = is_string($model) && trim($model) !== ''
            ? trim($model)
            : trim((string) config('services.gemini.model', 'gemini-2.5-flash'));

        if ($selected === '') {
            $selected = 'gemini-2.5-flash';
        }

        $normalized = preg_replace('/^models\//', '', $selected);
        if (! is_string($normalized) || ! self::isValidModelIdentifier($normalized)) {
            throw new \InvalidArgumentException("Invalid Gemini model identifier: {$selected}");
        }

        return $normalized;
    }

    public static function isValidModelIdentifier(string $identifier): bool
    {
        return preg_match(self::MODEL_NAME_PATTERN, $identifier) === 1
            && ! str_contains($identifier, '..');
    }

    private function stripMarkdownFences(string $text): string
    {
        $trimmed = trim($text);

        if (preg_match('/^```(?:json)?\s*(.*?)\s*```$/is', $trimmed, $matches) === 1) {
            return trim($matches[1]);
        }

        return $trimmed;
    }
}
