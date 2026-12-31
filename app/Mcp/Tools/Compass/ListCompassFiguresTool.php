<?php

namespace App\Mcp\Tools\Compass;

use App\Mcp\Tools\AuditedTool;
use App\Models\CompassFigure;
use App\Services\Compass\CompassRoster;
use App\Services\Compass\CompassRules;
use App\Support\Agents\AgentContext;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-compass-figures')]
#[Title('List Compass Figures')]
#[Description(
    'List political compass reference figures in display order, including category, alignment, '
    .'axis positions, and enabled status.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListCompassFiguresTool extends AuditedTool
{
    protected ?int $defaultLimit = 100;

    protected array $permissions = [PermissionCatalogue::COMPASS_FIGURES];

    public function schema(JsonSchema $schema): array
    {
        return [
            'category' => $schema->string()
                ->enum(CompassFigure::CATEGORIES)
                ->description('Optional category filter.'),

            'only_enabled' => $schema->boolean()
                ->description('When true, return only figures enabled on the public compass.')
                ->default(false),

            'limit' => $this->limitField($schema, 'figures'),
            'offset' => $this->offsetField($schema, 'figures'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'total' => $schema->integer(),
            'count' => $schema->integer(),
            'truncated' => $schema->boolean(),
            'figures' => $schema->array()
                ->items($schema->object([
                    'id' => $schema->integer(),
                    'name' => $schema->string(),
                    'category' => $schema->string(),
                    'align' => $schema->string(),
                    'enabled' => $schema->boolean(),
                    'sortOrder' => $schema->integer(),
                ])),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(CompassRules::class)->figureFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $figures = app(CompassRoster::class)->figures(
            $validated['category'] ?? null,
            ($validated['only_enabled'] ?? false) === true,
        );

        $presented = $figures->map(fn (CompassFigure $f) => $f->toAdminPayload())->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'figures' => $sliced,
        ]);
    }
}
