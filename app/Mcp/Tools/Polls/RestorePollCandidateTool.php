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
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('restore-poll-candidate')]
#[Title('Restore Poll Candidate')]
#[Description(
    'Restore an archived poll candidate back to active status, clearing term_ended_at, archive_reason, and successor_id.'
)]
#[IsDestructive]
#[IsIdempotent]
class RestorePollCandidateTool extends PollTool
{
    protected array $permissions = [PermissionCatalogue::POLLS_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Candidate UUID to restore.')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->candidateRef();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $candidate = app(PollDirectory::class)->findCandidate($validated['id']);
        if ($candidate === null) {
            return Response::error("No candidate exists with id {$validated['id']}.");
        }

        $candidate = app(PollEditor::class)->restoreCandidate(Actor::fromAgent($context), $candidate);

        return Response::structured([
            'restored' => true,
            'candidate' => app(PollPresenter::class)->candidate($candidate),
        ]);
    }
}
