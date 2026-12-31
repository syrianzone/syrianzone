<?php

namespace App\Mcp\Tools\Compass;

use App\Mcp\Tools\AuditedTool;
use App\Services\Compass\CompassEditor;
use App\Services\Compass\CompassRoster;
use App\Services\Compass\CompassRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('toggle-compass-persona')]
#[Title('Enable or Disable Compass Persona')]
#[Description(
    'Set a political compass persona enabled or disabled explicitly. Disabling hides it from new quiz '
    .'matches while preserving its slug for historical statistics.'
)]
#[IsDestructive]
#[IsIdempotent]
class ToggleCompassPersonaTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::COMPASS_PERSONAS];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->min(1)
                ->description('Numeric id of the compass persona.')
                ->required(),

            'enabled' => $schema->boolean()
                ->description('True to enable the persona, false to disable it.')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(CompassRules::class)->personaVisibility();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        try {
            $persona = app(CompassRoster::class)->findPersonaOrFail($validated['id']);
        } catch (ModelNotFoundException) {
            return Response::error("No compass persona exists with id {$validated['id']}.");
        }

        $updated = app(CompassEditor::class)->updatePersona(Actor::fromAgent($context), $persona, [
            'enabled' => (bool) $validated['enabled'],
        ]);

        return Response::structured([
            'enabled' => (bool) $updated->enabled,
            'persona' => $updated->toAdminPayload(),
        ]);
    }
}
