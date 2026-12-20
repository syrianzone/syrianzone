<?php

namespace App\Mcp\Tools\Polls;

use App\Services\Polls\PollDirectory;
use App\Services\Polls\PollEditor;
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

#[Name('delete-poll-group')]
#[Title('Delete Poll Candidate Group')]
#[Description(
    'Permanently delete a poll candidate group. Prefer update-poll-group with is_active=false '
    .'to hide a group while keeping its data intact.'
)]
#[IsDestructive]
class DeletePollGroupTool extends PollTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::POLLS_DELETE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Candidate group UUID to delete permanently.')
                ->required(),

            'confirm' => $this->confirmField($schema),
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

        app(PollEditor::class)->deleteGroup(Actor::fromAgent($context), $group);

        return Response::structured([
            'deleted' => true,
            'id' => $validated['id'],
        ]);
    }
}
