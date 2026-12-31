<?php

namespace App\Mcp\Tools\Wildlife;

use App\Services\Wildlife\WildlifeEditor;
use App\Services\Wildlife\WildlifePresenter;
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

#[Name('discard-wildlife-draft')]
#[Title('Discard Wildlife Draft')]
#[Description(
    'Throw away a species\' pending draft. A published species keeps its published record; a species that was '
    .'never published is left with no content, so delete it with delete-wildlife-species instead.'
)]
#[IsDestructive]
class DiscardWildlifeDraftTool extends WildlifeTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::WILDLIFE_EDIT];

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
            $species = app(WildlifeEditor::class)->discardDraft(Actor::fromAgent($context), $validated['slug'], (int) $validated['expected_version']);

            return Response::structured(['discarded' => true, 'species' => app(WildlifePresenter::class)->detail($species)]);
        });
    }
}
