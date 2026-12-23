<?php

namespace App\Mcp\Tools\Polls;

use App\Exceptions\Polls\PollActionException;
use App\Services\Polls\PollDirectory;
use App\Services\Polls\PollEditor;
use App\Services\Polls\PollPresenter;
use App\Services\Polls\PollRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('set-default-poll-group')]
#[Title('Set Default Poll Candidate Group')]
#[Description('Mark an active candidate group as the default tab visitors land on for its poll.')]
#[IsDestructive]
#[IsIdempotent]
class SetDefaultPollGroupTool extends PollTool
{
    protected array $permissions = [PermissionCatalogue::POLLS_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Active candidate group UUID to set as default.')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->groupRef();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        try {
            $group = app(PollDirectory::class)->findGroupOrFail($validated['id']);
        } catch (ModelNotFoundException) {
            return Response::error("No candidate group exists with id {$validated['id']}.");
        }

        try {
            $updated = app(PollEditor::class)->setDefaultGroup(Actor::fromAgent($context), $group);
        } catch (PollActionException $e) {
            return Response::error($e->getMessage());
        }

        return Response::structured([
            'default_set' => true,
            'group' => app(PollPresenter::class)->group($updated),
        ]);
    }
}
