<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Rules\PublicMcpRules;
use App\Mcp\Tools\PublicTool;
use App\Services\GuideLevelService;
use App\Services\Places\PlaceDirectory;
use App\Services\Places\PlacePresenter;
use App\Services\Places\PlaceRules;
use App\Support\Facts;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('search-places')]
#[Title('Search Approved Syrian Places (Mishwar)')]
#[Description(
    'Search approved community-submitted Syrian places on Mishwar (/mishwar). Filter optionally by '
    .'category, governorate, q, or sort (newest/popular), or pass id for a single approved place\'s '
    .'full details and photos.'
)]
#[IsReadOnly]
#[IsIdempotent]
class SearchPlacesTool extends PublicTool
{
    protected ?int $defaultLimit = 30;

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->min(1)
                ->description('Optional approved place id to fetch full public details and photos.'),

            'category' => $schema->string()
                ->enum(PlaceRules::categories())
                ->description('Optional place category filter.'),

            'q' => $schema->string()
                ->description('Optional Arabic or English search text.'),

            'sort' => $schema->string()
                ->enum(['newest', 'popular'])
                ->description('Optional sort order (newest or popular).'),

            'governorate' => $schema->string()
                ->enum(array_column(Facts::governorates(), 'id'))
                ->description('Optional canonical Syrian governorate slug filter.'),

            'page' => $schema->integer()
                ->min(1)
                ->description('Optional page number (default 1).'),

            'limit' => $this->limitField($schema, 'places'),
            'offset' => $this->offsetField($schema, 'places'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PublicMcpRules::places();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $directory = app(PlaceDirectory::class);
        $presenter = app(PlacePresenter::class);

        if (isset($validated['id']) && $validated['id'] !== null) {
            $id = (int) $validated['id'];

            try {
                $place = $directory->findForDetailOrFail($id);
            } catch (ModelNotFoundException) {
                return Response::error("Place #{$id} was not found.");
            }

            if ($place->status !== 'approved') {
                return Response::error("Place #{$id} was not found.");
            }

            $guide = app(GuideLevelService::class)->forUser($place->user_id);

            return Response::structured([
                'place' => $presenter->publicDetail($place, $guide, false),
            ]);
        }

        $filters = array_filter([
            'category' => $validated['category'] ?? null,
            'q' => $validated['q'] ?? null,
            'sort' => $validated['sort'] ?? null,
            'governorate' => $validated['governorate'] ?? null,
            'page' => $validated['page'] ?? null,
        ], fn ($v) => $v !== null && $v !== '');

        $paginator = $directory->search($filters);
        $items = array_map(fn ($p) => $presenter->publicListItem($p), $paginator->items());
        [$sliced, , $truncated] = $this->sliceBounded($items, $request);

        return Response::structured([
            'total' => $paginator->total(),
            'page' => $paginator->currentPage(),
            'last_page' => $paginator->lastPage(),
            'count' => count($sliced),
            'truncated' => $truncated || $paginator->hasMorePages(),
            'places' => $sliced,
        ]);
    }
}
