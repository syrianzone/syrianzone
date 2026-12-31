<?php

namespace App\Mcp\Tools\Polls;

use App\Exceptions\Polls\PollActionException;
use App\Services\Polls\PollDirectory;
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

#[Name('delete-poll')]
#[Title('Delete Poll')]
#[Description(
    'Permanently delete a poll and its associated data. The core tierlist poll cannot be deleted. '
    .'Prefer update-poll with is_active=false to hide a poll non-destructively.'
)]
#[IsDestructive]
class DeletePollTool extends PollTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::POLLS_DELETE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'poll' => $schema->string()
                ->description('Poll UUID or slug to delete permanently.')
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->pollRef();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $poll = app(PollDirectory::class)->findByIdOrSlug($validated['poll']);

        if ($poll === null) {
            return Response::error("No poll exists matching '{$validated['poll']}'.");
        }

        try {
            app(PollEditor::class)->deletePoll(Actor::fromAgent($context), $poll);
        } catch (PollActionException $e) {
            return Response::error($e->getMessage());
        }

        return Response::structured([
            'deleted' => true,
            'id' => $poll->id,
            'slug' => $poll->slug,
        ]);
    }
}
