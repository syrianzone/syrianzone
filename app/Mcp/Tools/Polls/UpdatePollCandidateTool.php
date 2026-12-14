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

#[Name('update-poll-candidate')]
#[Title('Update Poll Candidate')]
#[Description(
    'Update metadata on a poll candidate (name, title, x_handle, image_url, candidate_group_id, sort, '
    .'term_started_at, term_ended_at, archive_reason, successor_id). Only supplied fields are changed; '
    .'pass null to clear a nullable field. To archive or restore a candidate, prefer archive-poll-candidate '
    .'or restore-poll-candidate.'
)]
#[IsDestructive]
#[IsIdempotent]
class UpdatePollCandidateTool extends PollTool
{
    protected array $permissions = [PermissionCatalogue::POLLS_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Candidate UUID from list-poll-candidates.')
                ->required(),
            'candidate_group_id' => $schema->string()
                ->description('Move candidate to another group UUID in the same poll.'),
            'govt_official_id' => $schema->string()
                ->nullable()
                ->description('Optional UUID of the canonical GovtOfficial record from list-govt-officials. Pass null to clear.'),
            'name' => $schema->string()->description('Updated candidate name.'),
            'title' => $schema->string()->description('Updated role/position title. Pass null to clear.'),
            'x_handle' => $schema->string()->description('Updated X/Twitter handle without @. Pass null to clear.'),
            'image_url' => $schema->string()->description('Updated image URL. External HTTP(S) URLs are stored as 200x200 WebP on R2.'),
            'category' => $schema->string()->description('Updated legacy category string.'),
            'sort' => $schema->integer()->description('Updated sort order integer.'),
            'term_started_at' => $schema->string()->description('Term start date (YYYY-MM-DD) or null.'),
            'term_ended_at' => $schema->string()->description('Term end date (YYYY-MM-DD) or null.'),
            'archive_reason' => $schema->string()->description('Archive reason text (max 200 chars) or null.'),
            'successor_id' => $schema->string()->description('Successor candidate UUID or null.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->agentCandidateChanges();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $polls = app(PollDirectory::class);

        $candidate = $polls->findCandidate($validated['id']);
        if ($candidate === null) {
            return Response::error("No candidate exists with id {$validated['id']}.");
        }

        if (array_key_exists('candidate_group_id', $validated) && $validated['candidate_group_id'] !== null
            && $polls->groupOfPoll($validated['candidate_group_id'], $candidate->poll_id) === null) {
            return Response::error('The specified candidate_group_id does not belong to this candidate\'s poll.');
        }

        $updates = array_diff_key($validated, ['id' => null]);

        if (array_key_exists('image_url', $updates)) {
            $updates['image_url'] = $this->resolveImageUrl($updates['image_url'], $candidate->id);
        }

        $candidate = app(PollEditor::class)->updateCandidate(Actor::fromAgent($context), $candidate, $updates);

        return Response::structured([
            'updated' => true,
            'candidate' => app(PollPresenter::class)->candidate($candidate->fresh()),
        ]);
    }
}
