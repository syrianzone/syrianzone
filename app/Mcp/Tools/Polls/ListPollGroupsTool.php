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

#[Name('list-poll-groups')]
#[Title('List Poll Groups')]
#[Description(
    'List candidate groups (categories/tabs) for a poll by poll UUID or slug (e.g. "best-ministers"), '
    .'including active status, sort order, key, and candidate count.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListPollGroupsTool extends PollTool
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
            'limit' => $this->limitField($schema, 'groups'),
            'offset' => $this->offsetField($schema, 'groups'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->pollRef();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $polls = app(PollDirectory::class);

        $poll = $polls->findByIdOrSlug($validated['poll']);
        if ($poll === null) {
            return Response::error("No poll found for '{$validated['poll']}'. Call list-polls for valid slugs and ids.");
        }

        $groups = $polls->groupsWithCandidateCounts($poll->id);
        $presenter = app(PollPresenter::class);

        $presented = $groups->map(fn ($group) => $presenter->group($group))->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'poll_id' => $poll->id,
            'poll_slug' => $poll->slug,
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'groups' => $sliced,
        ]);
    }
}
