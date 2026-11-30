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

#[Name('delete-syofficial-category')]
#[Title('Delete SyOfficial Category')]
#[Description(
    'Permanently delete a SyOfficial category and every entity inside it. This is a hard delete with no '
    .'recovery and no soft-delete tombstone. To retire a group while keeping its data, use '
    .'toggle-syofficial-category instead. Without confirm=true nothing is deleted and the answer says how '
    .'many entities would go with the category; the response to a confirmed call reports how many went.'
)]
#[IsDestructive]
class DeleteSyOfficialCategoryTool extends SyOfficialTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::SYOFFICIAL_DELETE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Id of the category to delete. Every entity in it is deleted too.')
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return SyOfficialRules::category();
    }

    protected function deletionWarning(array $input): string
    {
        $entities = app(SyOfficialDirectoryService::class)->categoryEntityCount($input['id']);

        return sprintf(
            'Refusing to delete: nothing was deleted. Deleting category "%s" would also permanently delete the %d %s inside it, '
            .'with no recovery. To hide it and keep the data, use toggle-syofficial-category. To delete anyway, call again with confirm=true.',
            $input['id'],
            $entities,
            $entities === 1 ? 'entity' : 'entities',
        );
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context) {
            $deletedEntities = app(SyOfficialDirectoryService::class)->deleteCategory(Actor::fromAgent($context), $validated['id']);

            return Response::structured([
                'deleted' => true,
                'id' => $validated['id'],
                'entities_deleted' => $deletedEntities,
                'warning' => $deletedEntities > 0
                    ? sprintf('%d entities were permanently deleted with this category.', $deletedEntities)
                    : 'The category had no entities.',
            ]);
        });
    }
}
