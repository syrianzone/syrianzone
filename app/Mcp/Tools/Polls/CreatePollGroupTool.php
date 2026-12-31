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
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('create-poll-group')]
#[Title('Create Poll Candidate Group')]
#[Description('Create a new candidate group (category) inside a poll.')]
#[IsDestructive]
class CreatePollGroupTool extends PollTool
{
    protected array $permissions = [PermissionCatalogue::POLLS_CREATE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'poll' => $schema->string()
                ->description('Poll UUID or slug to create the group under.')
                ->required(),

            'name' => $schema->string()
                ->description('Display name of the candidate group.')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->agentGroup();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $poll = app(PollDirectory::class)->findByIdOrSlug($validated['poll']);

        if ($poll === null) {
            return Response::error("No poll exists matching '{$validated['poll']}'.");
        }

        $group = app(PollEditor::class)->createGroup(Actor::fromAgent($context), [
            'poll_id' => $poll->id,
            'name' => $validated['name'],
        ]);

        return Response::structured([
            'created' => true,
            'group' => app(PollPresenter::class)->group($group),
        ]);
    }
}
