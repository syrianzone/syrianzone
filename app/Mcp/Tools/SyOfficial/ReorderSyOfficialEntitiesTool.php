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
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('reorder-syofficial-entities')]
#[Title('Reorder SyOfficial Entities')]
#[Description(
    'Set the display order of official entities. Ordering is per category, so send the entities of one '
    .'category rather than a mixed list — pass a category_id to reorder just that group. Use '
    .'order_column counting from 1.'
)]
#[IsDestructive]
#[IsIdempotent]
class ReorderSyOfficialEntitiesTool extends SyOfficialTool
{
    protected array $permissions = [PermissionCatalogue::SYOFFICIAL_REORDER];

    public function schema(JsonSchema $schema): array
    {
        return [
            'orders' => $schema->array()
                ->description('The entities and the position each should take. All of these must belong to the same category.')
                ->items($schema->object([
                    'id' => $schema->string()->description('Entity id.'),
                    'order_column' => $schema->integer()->description('Display position within the category, counting from 1.'),
                ]))
                ->required(),

            'category_id' => $schema->string()
                ->description('Optional. Narrows the reorder to one category and fails if any id belongs elsewhere, which catches the common mistake of mixing categories.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return SyOfficialRules::entityOrder();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        // An unknown id is refused by the rules (`exists`), so a bad id is a
        // validation error the agent can fix, not a silent no-op update.
        $validated = $this->validated($request);

        $service = app(SyOfficialDirectoryService::class);

        if (isset($validated['category_id'])) {
            $entities = $service->entities()->keyBy('id');

            $foreign = array_values(array_filter(
                array_column($validated['orders'], 'id'),
                fn (string $id) => $entities[$id]->category_id !== $validated['category_id'],
            ));

            if ($foreign !== []) {
                return Response::error(sprintf(
                    'These entities are not in category "%s": %s. Ordering is per category, so send one category at a time.',
                    $validated['category_id'],
                    implode(', ', $foreign)
                ));
            }
        }

        $written = $service->reorderEntities(Actor::fromAgent($context), $validated['orders']);

        return Response::structured([
            'reordered' => true,
            'entities_updated' => $written,
        ]);
    }
}
