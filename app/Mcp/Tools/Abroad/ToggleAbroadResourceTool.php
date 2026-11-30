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
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('toggle-abroad-resource')]
#[Title('Show or Hide Syrians-Abroad Resource')]
#[Description(
    'Set a Syrians-abroad directory resource active or inactive. Hiding removes it from the public directory '
    .'while keeping its record and history.'
)]
#[IsDestructive]
#[IsIdempotent]
class ToggleAbroadResourceTool extends AbroadTool
{
    protected array $permissions = [PermissionCatalogue::ABROAD_TOGGLE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Slug of the resource to show or hide.')
                ->required(),

            'is_active' => $schema->boolean()
                ->description('True to show it publicly, false to hide it.')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return AbroadRules::mcpToggleResource();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context) {
            $resource = app(AbroadService::class)->setActive(
                Actor::fromAgent($context),
                (string) $validated['slug'],
                (bool) $validated['is_active'],
            );

            return Response::structured([
                'is_active' => $resource->is_active,
                'resource' => app(AbroadPresenter::class)->resource($resource),
            ]);
        });
    }
}
