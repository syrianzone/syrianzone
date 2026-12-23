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

#[Name('delete-compass-persona')]
#[Title('Delete Compass Persona')]
#[Description(
    'Permanently delete a political compass persona. Prefer toggle-compass-persona with enabled=false '
    .'so historical compass results keep a label for this persona.'
)]
#[IsDestructive]
class DeleteCompassPersonaTool extends AuditedTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::COMPASS_PERSONAS];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->min(1)
                ->description('Numeric id of the persona to delete permanently.')
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(CompassRules::class)->personaRef();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        try {
            $persona = app(CompassRoster::class)->findPersonaOrFail($validated['id']);
        } catch (ModelNotFoundException) {
            return Response::error("No compass persona exists with id {$validated['id']}.");
        }

        app(CompassEditor::class)->deletePersona(Actor::fromAgent($context), $persona);

        return Response::structured([
            'deleted' => true,
            'id' => $validated['id'],
        ]);
    }
}
