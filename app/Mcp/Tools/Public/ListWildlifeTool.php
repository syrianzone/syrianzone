<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\Wildlife\WildlifeData;
use App\Services\Wildlife\WildlifeRules;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-wildlife')]
#[Title('List Syrian Wildlife Species')]
#[Description(
    'List documented Syrian wildlife species from the public wildlife guide (/wild), '
    .'or retrieve a single species profile by slug.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListWildlifeTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Optional species slug to retrieve full detail for one species.'),

            'q' => $schema->string()
                ->description('Optional Arabic, English, or scientific name search text.'),

            'group' => $schema->string()
                ->description('Optional taxonomic group filter.'),

            'status' => $schema->string()
                ->description('Optional IUCN conservation status filter.'),

            'limit' => $schema->integer()
                ->description('Maximum species to return (1-200, default 50).')
                ->min(1)
                ->max(200)
                ->default(50),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(WildlifeRules::class)->publicFilters();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $service = app(WildlifeData::class);
        $slug = trim((string) ($validated['slug'] ?? ''));

        if ($slug !== '') {
            $detail = $service->forSpecies($slug);
            if ($detail === null) {
                return Response::error("Wildlife species '{$slug}' was not found.");
            }

            return Response::structured($detail);
        }

        $filtered = $service->filteredHub(
            query: trim((string) ($validated['q'] ?? '')),
            group: trim((string) ($validated['group'] ?? '')),
            status: trim((string) ($validated['status'] ?? '')),
        )['species'];
        $sliced = array_slice($filtered, 0, (int) ($validated['limit'] ?? 50));

        return Response::structured([
            'total' => count($filtered),
            'count' => count($sliced),
            'species' => $sliced,
        ]);
    }
}
