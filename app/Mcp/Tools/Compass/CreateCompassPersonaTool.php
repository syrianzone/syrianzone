<?php

namespace App\Mcp\Tools\Compass;

use App\Mcp\Tools\AuditedTool;
use App\Services\Compass\CompassEditor;
use App\Services\Compass\CompassRoster;
use App\Services\Compass\CompassRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Compass\CompassStats;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('create-compass-persona')]
#[Title('Create Compass Persona')]
#[Description(
    'Create a political compass persona (spectrum) with its name, icon, short summary, factoid, '
    .'stances, center vector, and optional axis ranges.'
)]
#[IsDestructive]
class CreateCompassPersonaTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::COMPASS_PERSONAS];

    public function schema(JsonSchema $schema): array
    {
        return [
            'name' => $schema->string()
                ->description('Display name of the persona.')
                ->required(),

            'icon' => $schema->string()
                ->description('Optional icon key or emoji.'),

            'short' => $schema->string()
                ->description('Optional short summary.'),

            'factoid' => $schema->string()
                ->description('Optional longer description or factoid.'),

            'stances' => $schema->array()
                ->items($schema->string())
                ->description('Optional list of up to 12 key stance labels.'),

            'enabled' => $schema->boolean()
                ->description('Whether this persona is enabled on the public compass.')
                ->default(true),

            'sort_order' => $schema->integer()
                ->min(0)
                ->description('Optional display sort order (defaults to appending at the end).'),

            'center' => $schema->object()
                ->description('Center vector keyed by axis id ('.implode(', ', CompassStats::AXIS_IDS).'), values -1 to 1 or null.')
                ->required(),

            'ranges' => $schema->object()
                ->description('Optional axis range bounds keyed by axis id, each {min, max} in -1..1.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(CompassRules::class)->agentPersona();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $stances = array_values(array_filter(
            array_map(fn ($s) => is_string($s) ? trim($s) : '', (array) ($validated['stances'] ?? [])),
            fn (string $s): bool => $s !== '',
        ));

        $attributes = [
            'name' => $validated['name'],
            'icon' => $validated['icon'] ?? 'Shield',
            'short' => $validated['short'] ?? '',
            'stances' => $stances,
            'factoid' => $validated['factoid'] ?? '',
            'center' => CompassEditor::positions($validated['center']),
            'ranges' => $validated['ranges'] ?? [],
            'enabled' => (bool) ($validated['enabled'] ?? true),
            'sort_order' => (int) ($validated['sort_order'] ?? app(CompassRoster::class)->nextPersonaSortOrder()),
        ];

        $persona = app(CompassEditor::class)->createPersona(Actor::fromAgent($context), $attributes);

        return Response::structured([
            'created' => true,
            'persona' => $persona->toAdminPayload(),
        ]);
    }
}
