<?php

namespace App\Mcp\Tools\Abroad;

use App\Services\Abroad\AbroadPresenter;
use App\Services\Abroad\AbroadRules;
use App\Services\Abroad\AbroadService;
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

#[Name('update-abroad-resource')]
#[Title('Update Syrians-Abroad Resource')]
#[Description(
    'Update fields on an existing Syrians-abroad directory resource (URL, official_entity_id, channels, description, verification date, etc.) '
    .'and flush the public cache. Omit any field you do not wish to change.'
)]
#[IsDestructive]
class UpdateAbroadResourceTool extends AbroadTool
{
    protected array $permissions = [PermissionCatalogue::ABROAD_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Slug of the resource to update (from list-abroad-resources-admin).')
                ->required(),
            ...$this->resourceEditableProperties($schema, creating: false),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return AbroadRules::mcpUpdateResource();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);
        $slug = (string) $data['slug'];
        unset($data['slug']);

        return $this->attempt(function () use ($slug, $data, $context) {
            $resource = app(AbroadService::class)->updateResource(Actor::fromAgent($context), $slug, $data);

            return Response::structured([
                'updated' => true,
                'resource' => app(AbroadPresenter::class)->resource($resource),
            ]);
        });
    }
}
