<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Rules\PublicMcpRules;
use App\Mcp\Tools\PublicTool;
use App\Services\GovtCvs\GovtCvPresenter;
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
    .'Pass slug for one official\'s full biography, tenures, CV entries, evidence, and links, or set movements=true '
    .'for the chronological office movements feed.'
)]
#[IsReadOnly]
#[IsIdempotent]
class SearchOfficialsTool extends PublicTool
{
    protected ?int $defaultLimit = 30;

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Optional published official slug to fetch full profile, tenures, CV entries, and evidence.'),

            'movements' => $schema->boolean()
                ->description('When true, return the chronological office movements feed instead of the officials list.'),

            'q' => $schema->string()
                ->description('Optional Arabic or English search query (name, role, or institution).'),

            'status' => $schema->string()
                ->description('Optional tenure status filter (e.g. current, former).'),

            'tier' => $schema->string()
                ->description('Optional office tier filter.'),

            'institution_id' => $schema->string()
                ->description('Optional institution id filter.'),

            'limit' => $this->limitField($schema, 'officials or movements'),
            'offset' => $this->offsetField($schema, 'officials or movements'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PublicMcpRules::officials();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $directory = app(GovtOfficialDirectory::class);

        $slug = trim((string) ($validated['slug'] ?? ''));
        if ($slug !== '') {
            $official = $directory->publishedBySlug($slug);
            if ($official === null) {
                return Response::error("Official '{$slug}' was not found.");
            }

            return Response::structured([
                'official' => app(GovtCvPresenter::class)->publicDetail($official),
            ]);
        }

        $filters = array_filter([
            'q' => $validated['q'] ?? null,
            'status' => $validated['status'] ?? null,
            'tier' => $validated['tier'] ?? null,
            'institution_id' => $validated['institution_id'] ?? null,
        ], fn ($v) => is_string($v) && trim($v) !== '');

        if ((bool) ($validated['movements'] ?? false)) {
            $result = $directory->movements($filters, includeOptions: false, compact: true);
            $movements = is_array($result['movements'] ?? null) ? $result['movements'] : [];
            [$sliced, $total, $truncated] = $this->sliceBounded($movements, $request);

            return Response::structured([
                'total' => $total,
                'count' => count($sliced),
                'truncated' => $truncated,
                'stats' => $result['stats'] ?? [],
                'movements' => $sliced,
            ]);
        }

        $result = $directory->index($filters, includeOptions: false, compact: true);
        $officials = is_array($result['officials'] ?? null) ? $result['officials'] : [];
        [$sliced, $total, $truncated] = $this->sliceBounded($officials, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'stats' => $result['stats'] ?? [],
            'officials' => $sliced,
        ]);
    }
}
