<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\Search\GlobalSearch;
use App\Services\Search\SearchRules;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('global-search')]
#[Title('Cross-Module Global Search')]
#[Description(
    'Search across Syrian Zone public modules (places, phonebook, official accounts, ministries, '
    .'officials, promises, gov apps, wildlife, recipes, sites, etc.) with a single Arabic or English query q. '
    .'Queries shorter than two characters return empty lists.'
)]
#[IsReadOnly]
#[IsIdempotent]
class GlobalSearchTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'q' => $schema->string()
                ->description('Arabic or English search query (at least 2 characters for matches).'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return SearchRules::globalSearch();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $query = trim((string) ($validated['q'] ?? ''));

        return Response::structured([
            'query' => $query,
            'results' => app(GlobalSearch::class)->results($query),
        ]);
    }
}
