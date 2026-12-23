<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\Phonebook\PhonebookCache;
use App\Services\Phonebook\PhonebookRules;
use App\Support\Governorates;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('search-phonebook')]
#[Title('Search Syrian Phonebook')]
#[Description(
    'Search active public emergency, civic service, and WhatsApp numbers in the Syrian phonebook directory. '
    .'Filter optionally by category_id, canonical governorate_id, or Arabic/English search query q.'
)]
#[IsReadOnly]
#[IsIdempotent]
class SearchPhonebookTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'q' => $schema->string()
                ->description('Optional Arabic or English search text (matches name, number, or category).'),

            'category_id' => $schema->string()
                ->description('Optional phonebook category id to filter by.'),

            'governorate_id' => $schema->string()
                ->enum(Governorates::slugs())
                ->description('Optional canonical Syrian governorate slug to filter by (e.g. "damascus", "aleppo").'),

            'limit' => $schema->integer()
                ->description('Maximum entries to return (1-200, default 50).')
                ->min(1)
                ->max(200)
                ->default(50),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PhonebookRules::publicSearch();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $categoryId = trim((string) ($validated['category_id'] ?? ''));
        $governorateId = trim((string) ($validated['governorate_id'] ?? ''));
        $query = trim((string) ($validated['q'] ?? ''));
        $limit = (int) ($validated['limit'] ?? 50);

        $categories = PhonebookCache::categories();
        $filtered = PhonebookCache::search($categoryId, $query, $governorateId);

        $total = count($filtered);
        $sliced = array_slice($filtered, 0, $limit);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'categories' => collect($categories)->map(fn ($cat) => [
                'id' => $cat->id,
                'label_ar' => $cat->label_ar,
                'label_en' => $cat->label_en,
            ])->values()->all(),
            'entries' => $sliced,
        ]);
    }
}
