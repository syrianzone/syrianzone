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
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Arr;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('update-compass-persona')]
#[Title('Update Compass Persona')]
#[Description(
    'Update fields on an existing political compass persona. Send only the fields you want to change. '
    .'The persona slug is immutable because stored compass results reference it.'
)]
#[IsDestructive]
#[IsIdempotent]
class UpdateCompassPersonaTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::COMPASS_PERSONAS];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->min(1)
                ->description('Numeric id of the persona to update.')
                ->required(),

            'name' => $schema->string()
                ->description('Updated display name.'),

            'icon' => $schema->string()
                ->description('Updated icon key or emoji.'),

            'short' => $schema->string()
                ->description('Updated short summary.'),

            'factoid' => $schema->string()
                ->description('Updated factoid.'),

            'stances' => $schema->array()
                ->items($schema->string())
                ->description('Updated list of up to 12 stance labels.'),

            'enabled' => $schema->boolean()
                ->description('Whether this persona is enabled on the public compass.'),

            'sort_order' => $schema->integer()
                ->min(0)
                ->description('Updated display sort order.'),

            'center' => $schema->object()
                ->description('Updated center vector keyed by axis id ('.implode(', ', CompassStats::AXIS_IDS).'), values -1 to 1 or null.'),

            'ranges' => $schema->object()
                ->description('Updated axis range bounds keyed by axis id, each {min, max} in -1..1.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(CompassRules::class)->agentPersonaChanges();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        try {
            $persona = app(CompassRoster::class)->findPersonaOrFail($validated['id']);
        } catch (ModelNotFoundException) {
            return Response::error("No compass persona exists with id {$validated['id']}.");
        }

        $changes = Arr::except($validated, ['id']);
        if ($changes === []) {
            return Response::error('No fields to update were provided.');
        }

        if (array_key_exists('center', $changes)) {
            $changes['center'] = CompassEditor::positions($changes['center']);
        }

        $updated = app(CompassEditor::class)->updatePersona(Actor::fromAgent($context), $persona, $changes);

        return Response::structured([
            'updated' => true,
            'persona' => $updated->toAdminPayload(),
        ]);
    }
}
