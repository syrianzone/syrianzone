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

#[Name('create-wildlife-species')]
#[Title('Create Wildlife Species')]
#[Description(
    'Add a species to the wildlife guide as a draft. It is not on the public site until someone with '
    .'wildlife.publish reviews it against its sources and calls publish-wildlife-species. The record must pass '
    .'the sourcing rules (see get-wildlife-options); every broken rule is listed in the refusal.'
)]
#[IsDestructive(false)]
class CreateWildlifeSpeciesTool extends WildlifeTool
{
    protected array $permissions = [PermissionCatalogue::WILDLIFE_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'record' => $this->recordSchema($schema)->required(),
            'after_slug' => $schema->string()->description('Place it right after this species in the guide (next to related ones). Omit to add it at the end.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(WildlifeRules::class)->newSpecies();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context) {
            $species = app(WildlifeEditor::class)->create(Actor::fromAgent($context), $validated['record'], $validated['after_slug'] ?? null);

            return Response::structured(['created' => true, 'species' => app(WildlifePresenter::class)->detail($species)]);
        });
    }
}
