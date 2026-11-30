<?php

namespace App\Mcp\Tools\Wildlife;

use App\Services\Wildlife\WildlifeEditor;
use App\Services\Wildlife\WildlifeRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('delete-wildlife-species')]
#[Title('Delete Wildlife Species')]
#[Description(
    'Permanently delete a species, its published record and its draft. Its page stops existing. Prefer '
    .'unpublish-wildlife-species, which is reversible, unless the species should never have been in the guide.'
)]
#[IsDestructive]
class DeleteWildlifeSpeciesTool extends WildlifeTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::WILDLIFE_DELETE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $this->slugSchema($schema),
            'expected_version' => $this->versionSchema($schema),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(WildlifeRules::class)->versioned();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context) {
            app(WildlifeEditor::class)->delete(Actor::fromAgent($context), $validated['slug'], (int) $validated['expected_version']);

            return Response::structured(['deleted' => true, 'slug' => $validated['slug']]);
        });
    }
}
