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
use Illuminate\Support\Arr;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('update-poll')]
#[Title('Update Poll')]
#[Description(
    'Update a poll\'s title, slug, timezone, or active state. Send only the fields you want to change. '
    .'The core tierlist poll slug cannot be renamed.'
)]
#[IsDestructive]
#[IsIdempotent]
class UpdatePollTool extends PollTool
{
    protected array $permissions = [PermissionCatalogue::POLLS_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'poll' => $schema->string()
                ->description('Poll UUID or slug to update.')
                ->required(),

            'title' => $schema->string()
                ->description('Updated poll title.'),

            'slug' => $schema->string()
                ->description('Updated unique URL slug (cannot rename the core tierlist poll).'),

            'timezone' => $schema->string()
                ->description('Updated IANA timezone.'),

            'is_active' => $schema->boolean()
                ->description('True to activate the poll, false to deactivate it.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        $ref = $request->get('poll');

        return app(PollRules::class)->agentPollUpdate(is_string($ref) ? $ref : null);
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $poll = app(PollDirectory::class)->findByIdOrSlug($validated['poll']);

        if ($poll === null) {
            return Response::error("No poll exists matching '{$validated['poll']}'.");
        }

        $changes = Arr::except($validated, ['poll']);
        if ($changes === []) {
            return Response::error('No fields to update were provided.');
        }

        try {
            $updated = app(PollEditor::class)->updatePoll(Actor::fromAgent($context), $poll, $changes);
        } catch (PollActionException $e) {
            return Response::error($e->getMessage());
        }

        return Response::structured([
            'updated' => true,
            'poll' => app(PollPresenter::class)->poll($updated),
        ]);
    }
}
