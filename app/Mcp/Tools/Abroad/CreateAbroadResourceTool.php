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

#[Name('create-abroad-resource')]
#[Title('Create Syrians-Abroad Resource')]
#[Description(
    'Create a new verified resource in the Syrians-abroad directory and flush the public cache. '
    .'Pass official_entity_id to link Syrian government entities or diplomatic missions to SyOfficial for live social channel inheritance. '
    .'Descriptions must not contain volatile rules, fees, or deadlines.'
)]
#[IsDestructive]
class CreateAbroadResourceTool extends AbroadTool
{
    protected array $permissions = [PermissionCatalogue::ABROAD_CREATE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Optional unique lowercase slug (a-z, 0-9, dashes). Auto-generated if omitted.'),
            ...$this->resourceEditableProperties($schema, creating: true),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return AbroadRules::storeResource();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);

        return $this->attempt(function () use ($data, $context) {
            $resource = app(AbroadService::class)->createResource(Actor::fromAgent($context), $data);

            return Response::structured([
                'created' => true,
                'resource' => app(AbroadPresenter::class)->resource($resource),
            ]);
        });
    }
}
