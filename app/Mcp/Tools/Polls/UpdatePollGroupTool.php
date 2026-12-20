<?php

namespace App\Mcp\Tools\Polls;

use App\Services\Polls\PollDirectory;
use App\Services\Polls\PollEditor;
use App\Services\Polls\PollPresenter;
use App\Services\Polls\PollRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Arr;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('update-poll-group')]
#[Title('Update Poll Candidate Group')]
#[Description(
    'Rename, reorder, or enable/disable a poll candidate group. Setting is_active=false hides the group '
    .'and its candidates from the public tierlist and leaderboard without deleting data.'
)]
#[IsDestructive]
#[IsIdempotent]
class UpdatePollGroupTool extends PollTool
{
    protected array $permissions = [PermissionCatalogue::POLLS_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Candidate group UUID to update.')
                ->required(),

            'name' => $schema->string()
                ->description('Updated group display name.'),

            'sort_order' => $schema->integer()
                ->description('Updated display sort order.'),

            'is_active' => $schema->boolean()
                ->description('True to show the group publicly, false to hide it.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->agentGroupUpdate();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        try {
            $group = app(PollDirectory::class)->findGroupOrFail($validated['id']);
        } catch (ModelNotFoundException) {
            return Response::error("No candidate group exists with id {$validated['id']}.");
        }

        $changes = Arr::except($validated, ['id']);
        if ($changes === []) {
            return Response::error('No fields to update were provided.');
        }

        $updated = app(PollEditor::class)->updateGroup(Actor::fromAgent($context), $group, $changes);

        return Response::structured([
            'updated' => true,
            'group' => app(PollPresenter::class)->group($updated),
        ]);
    }
}
