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

#[Name('archive-poll-candidate')]
#[Title('Archive Poll Candidate')]
#[Description(
    'Archive a poll candidate who left their position (moves them from active voting to the "former" '
    .'leaderboard while preserving historical scores up to term_ended_at). If successor_id is provided and '
    .'the successor has no term_started_at, their term_started_at is set to term_ended_at.'
)]
#[IsDestructive]
#[IsIdempotent]
class ArchivePollCandidateTool extends PollTool
{
    protected array $permissions = [PermissionCatalogue::POLLS_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Candidate UUID to archive.')
                ->required(),
            'term_ended_at' => $schema->string()
                ->description('Date the candidate left office (YYYY-MM-DD). Defaults to today.'),
            'archive_reason' => $schema->string()
                ->description('Short Arabic reason for archiving (max 200 chars), e.g. "عُيّن مستشاراً لرئاسة الجمهورية".'),
            'successor_id' => $schema->string()
                ->description('Optional UUID of the successor candidate in the same poll.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->agentCandidateArchive();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $candidate = app(PollDirectory::class)->findCandidate($validated['id']);
        if ($candidate === null) {
            return Response::error("No candidate exists with id {$validated['id']}.");
        }

        $candidate = app(PollEditor::class)->archiveCandidate(
            Actor::fromAgent($context),
            $candidate,
            $validated['term_ended_at'] ?? null,
            $validated['archive_reason'] ?? null,
            $validated['successor_id'] ?? null,
        );

        return Response::structured([
            'archived' => true,
            'candidate' => app(PollPresenter::class)->candidate($candidate),
        ]);
    }
}
