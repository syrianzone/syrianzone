<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\Ministries\MinistryDirectoryService;
use App\Services\Ministries\MinistryRules;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-ministries')]
#[Title('List Syrian Ministries & Sovereign Bodies')]
#[Description(
    'List Syrian ministries, historical merged/split portfolios, and sovereign bodies, '
    .'or inspect a single ministry by slug.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListMinistriesTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Optional ministry slug to retrieve full detail for one ministry.'),

            'kind' => $schema->string()
                ->enum(['ministry', 'sovereign'])
                ->description('Optional filter: ministry or sovereign.'),

            'status' => $schema->string()
                ->description('Optional status filter (e.g. current, historical, merged).'),

            'q' => $schema->string()
                ->description('Optional Arabic or English search text.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return MinistryRules::search();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $service = app(MinistryDirectoryService::class);
        $slug = trim((string) ($validated['slug'] ?? ''));

        if ($slug !== '') {
            $detail = $service->showPayload($slug);
            if ($detail === null) {
                return Response::error("Ministry '{$slug}' was not found.");
            }

            return Response::structured($detail);
        }

        $index = $service->filteredIndexPayload(
            kind: trim((string) ($validated['kind'] ?? '')),
            status: trim((string) ($validated['status'] ?? '')),
            query: trim((string) ($validated['q'] ?? '')),
        );
        $list = $index['all_ministries'];

        return Response::structured([
            'count' => count($list),
            'stats' => $index['stats'] ?? [],
            'ministries' => $list,
        ]);
    }
}
