<?php

namespace App\Mcp\Tools\SyOfficial;

use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Services\SyOfficial\SyOfficialRules;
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

#[Name('delete-syofficial-entity')]
#[Title('Delete SyOfficial Entity')]
#[Description(
    'Permanently delete one official entity. This is a hard delete: the row is gone, there is no '
    .'tombstone, and the id stays taken. To retire an entity while keeping its data, use '
    .'toggle-syofficial-entity instead.'
)]
#[IsDestructive]
class DeleteSyOfficialEntityTool extends SyOfficialTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::SYOFFICIAL_DELETE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Id of the entity to delete permanently.')
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return SyOfficialRules::entity();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context) {
            app(SyOfficialDirectoryService::class)->deleteEntity(Actor::fromAgent($context), $validated['id']);

            return Response::structured([
                'deleted' => true,
                'id' => $validated['id'],
            ]);
        });
    }
}
