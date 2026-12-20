<?php

namespace App\Mcp\Tools\Compass;

use App\Mcp\Tools\AuditedTool;
use App\Models\CompassPersona;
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

#[Name('list-compass-personas')]
#[Title('List Compass Personas')]
#[Description(
    'List political compass personas (spectrums) in display order, with slug, icon, summary, '
    .'center vector, axis ranges, and enabled status.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListCompassPersonasTool extends AuditedTool
{
    protected ?int $defaultLimit = 100;

    protected array $permissions = [PermissionCatalogue::COMPASS_PERSONAS];

    public function schema(JsonSchema $schema): array
    {
        return [
            'only_enabled' => $schema->boolean()
                ->description('When true, return only personas enabled on the public compass.')
                ->default(false),
            'limit' => $this->limitField($schema, 'personas'),
            'offset' => $this->offsetField($schema, 'personas'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'total' => $schema->integer(),
            'count' => $schema->integer(),
            'truncated' => $schema->boolean(),
            'personas' => $schema->array()
                ->items($schema->object([
                    'id' => $schema->integer(),
                    'slug' => $schema->string(),
                    'name' => $schema->string(),
                    'enabled' => $schema->boolean(),
                    'sortOrder' => $schema->integer(),
                ])),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(CompassRules::class)->personaFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $personas = app(CompassRoster::class)->personas(($validated['only_enabled'] ?? false) === true);

        $presented = $personas->map(fn (CompassPersona $p) => $p->toAdminPayload())->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'personas' => $sliced,
        ]);
    }
}
