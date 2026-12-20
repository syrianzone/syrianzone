<?php

namespace App\Mcp\Tools\Polls;

use App\Services\Polls\PollDirectory;
use App\Services\Polls\PollPresenter;
use App\Services\Polls\PollRules;
use App\Support\Agents\AgentContext;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-poll-candidates')]
#[Title('List Poll Candidates')]
#[Description(
    'List candidates in a poll (e.g. "best-ministers"), optionally filtered by status (active, former/archived, all), '
    .'candidate_group_id, group_key (e.g. minister, governor, security), or name/title search.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListPollCandidatesTool extends PollTool
{
    protected ?int $defaultLimit = 100;

    public function __construct()
    {
        $this->anyPermissions = PermissionCatalogue::forModule('polls');
    }

    public function schema(JsonSchema $schema): array
    {
        return [
            'poll' => $schema->string()
                ->description('Poll UUID or slug, e.g. "best-ministers".')
                ->required(),
            'status' => $schema->string()
                ->description('Filter by status: active, former (or archived), or all. Defaults to all.')
                ->enum(['active', 'former', 'archived', 'all']),
            'candidate_group_id' => $schema->string()
                ->description('Optional candidate group UUID to filter by.'),
            'group_key' => $schema->string()
                ->description('Optional group key to filter by (e.g. "minister", "governor", "security").'),
            'search' => $schema->string()
                ->description('Optional substring match on candidate name or title.'),
            'limit' => $this->limitField($schema, 'candidates'),
            'offset' => $this->offsetField($schema, 'candidates'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->candidateFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $polls = app(PollDirectory::class);

        $poll = $polls->findByIdOrSlug($validated['poll']);
        if ($poll === null) {
            return Response::error("No poll found for '{$validated['poll']}'. Call list-polls for valid slugs and ids.");
        }

        $status = PollRules::normalizeStatus($validated['status'] ?? 'all');

        $candidates = $polls->candidatesOf(
            $poll,
            $status,
            $validated['candidate_group_id'] ?? null,
            $validated['group_key'] ?? null,
            $validated['search'] ?? null,
        );

        $presenter = app(PollPresenter::class);

        $presented = $candidates->map(fn ($c) => $presenter->candidate($c))->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'poll_id' => $poll->id,
            'poll_slug' => $poll->slug,
            'status' => $status,
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'candidates' => $sliced,
        ]);
    }
}
