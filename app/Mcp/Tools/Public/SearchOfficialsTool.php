<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\GovtCvs\GovtCvRules;
use App\Services\GovtCvs\GovtOfficialDirectory;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('search-officials')]
#[Title('Search Published Syrian Government Officials')]
#[Description(
    'Search published Syrian government officials, ministers, and governors in the Government CVs directory. '
    .'Returns public biography summaries, current/former offices, and links.'
)]
#[IsReadOnly]
#[IsIdempotent]
class SearchOfficialsTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'q' => $schema->string()
                ->description('Optional Arabic or English search query (name, role, or institution).'),

            'status' => $schema->string()
                ->description('Optional tenure status filter (e.g. current, former).'),

            'tier' => $schema->string()
                ->description('Optional office tier filter.'),

            'institution_id' => $schema->string()
                ->description('Optional institution id filter.'),

            'limit' => $schema->integer()
                ->description('Maximum officials to return (1-100, default 30).')
                ->min(1)
                ->max(100)
                ->default(30),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(GovtCvRules::class)->publicSearch();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $filters = array_filter([
            'q' => $validated['q'] ?? null,
            'status' => $validated['status'] ?? null,
            'tier' => $validated['tier'] ?? null,
            'institution_id' => $validated['institution_id'] ?? null,
        ], fn ($v) => is_string($v) && trim($v) !== '');

        $result = app(GovtOfficialDirectory::class)->index($filters, includeOptions: false, compact: true);
        $officials = is_array($result['officials'] ?? null) ? $result['officials'] : [];
        $limit = (int) ($validated['limit'] ?? 30);
        $sliced = array_slice($officials, 0, $limit);

        return Response::structured([
            'total' => count($officials),
            'count' => count($sliced),
            'stats' => $result['stats'] ?? [],
            'officials' => $sliced,
        ]);
    }
}
