<?php

namespace App\Mcp\Tools\Polls;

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

#[Name('create-poll')]
#[Title('Create Poll')]
#[Description('Create a new poll/tierlist board with a unique slug, title, optional timezone, and active state.')]
#[IsDestructive]
class CreatePollTool extends PollTool
{
    protected array $permissions = [PermissionCatalogue::POLLS_CREATE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'title' => $schema->string()
                ->description('Poll display title.')
                ->required(),

            'slug' => $schema->string()
                ->description('Unique URL slug (alphanumeric, dashes, underscores).')
                ->required(),

            'timezone' => $schema->string()
                ->description('Optional IANA timezone (defaults to Asia/Damascus).'),

            'is_active' => $schema->boolean()
                ->description('Whether the poll is active immediately (default true).'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->poll();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $poll = app(PollEditor::class)->createPoll(Actor::fromAgent($context), $validated);

        return Response::structured([
            'created' => true,
            'poll' => app(PollPresenter::class)->poll($poll),
        ]);
    }
}
