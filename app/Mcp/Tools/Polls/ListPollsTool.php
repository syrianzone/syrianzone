<?php

namespace App\Mcp\Tools\Polls;

use App\Mcp\Tools\AuditedTool;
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

#[Name('list-polls')]
#[Title('List Polls')]
#[Description(
    'List tier-list and community polls managed in the dashboard, including their slug, active status, '
    .'timezone, and candidate count.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListPollsTool extends AuditedTool
{
    protected ?int $defaultLimit = 100;

    public function __construct()
    {
        $this->anyPermissions = PermissionCatalogue::forModule('polls');
    }

    public function schema(JsonSchema $schema): array
    {
        return [
            'only_active' => $schema->boolean()
                ->description('When true, return only currently active polls.')
                ->default(false),
            'limit' => $this->limitField($schema, 'polls'),
            'offset' => $this->offsetField($schema, 'polls'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'total' => $schema->integer(),
            'count' => $schema->integer(),
            'truncated' => $schema->boolean(),
            'polls' => $schema->array()
                ->items($schema->object([
                    'id' => $schema->string(),
                    'slug' => $schema->string(),
                    'title' => $schema->string(),
                    'timezone' => $schema->string(),
                    'is_active' => $schema->boolean(),
                    'candidates_count' => $schema->integer(),
                    'updated_at' => $schema->string()->nullable(),
                ])),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->pollFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $polls = app(PollDirectory::class)->withCandidateCountsNewestFirst(($validated['only_active'] ?? false) === true);
        $presenter = app(PollPresenter::class);

        $presented = $polls->map(fn ($poll) => $presenter->poll($poll))->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'polls' => $sliced,
        ]);
    }
}
