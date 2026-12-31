<?php

namespace App\Mcp\Tools\Polls;

use App\Services\Polls\PollEditor;
use App\Services\Polls\PollRules;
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

#[Name('reorder-poll-groups')]
#[Title('Reorder Poll Candidate Groups')]
#[Description('Set the display order of candidate groups belonging to a single poll.')]
#[IsDestructive]
#[IsIdempotent]
class ReorderPollGroupsTool extends PollTool
{
    protected array $permissions = [PermissionCatalogue::POLLS_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'groups' => $schema->array()
                ->description('List of candidate groups (all from the same poll) with their new sort_order values.')
                ->items($schema->object([
                    'id' => $schema->string()->description('Candidate group UUID.'),
                    'sort_order' => $schema->integer()->description('Display order integer.'),
                ]))
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->groupOrder();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        app(PollEditor::class)->reorderGroups(Actor::fromAgent($context), $validated['groups']);

        return Response::structured([
            'reordered' => true,
            'groups_updated' => count($validated['groups']),
        ]);
    }
}
