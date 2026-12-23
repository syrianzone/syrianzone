<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Rules\PublicMcpRules;
use App\Mcp\Tools\PublicTool;
use App\Services\Polls\PollDirectory;
use App\Services\Polls\PollRules;
use App\Services\TierlistLeaderboard;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-polls')]
#[Title('List Public Polls & Tierlist Leaderboards')]
#[Description(
    'List active public polls and tierlists on Syrian Zone (/tierlist, /polls). Pass slug to read '
    .'one active poll\'s published groups, candidate rankings, and optional daily score history. '
    .'Never exposes voter identifiers.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListPollsTool extends PublicTool
{
    protected ?int $defaultLimit = 50;

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Optional active poll slug or UUID to fetch its groups and public leaderboard rankings.'),

            'status' => $schema->string()
                ->enum([...PollRules::STATUSES, PollRules::DB_STATUS_ALIAS])
                ->description('Optional candidate status filter when slug is provided (active, former, all; default active).'),

            'include_scores' => $schema->boolean()
                ->description('When true with slug (default true), include daily score history alongside rankings.'),

            'limit' => $this->limitField($schema, 'polls'),
            'offset' => $this->offsetField($schema, 'polls'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PublicMcpRules::polls();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $polls = app(PollDirectory::class);

        $slug = trim((string) ($validated['slug'] ?? ''));
        if ($slug !== '') {
            try {
                $poll = $polls->findReadableOrFail($slug, includeInactive: false, columns: ['id', 'slug', 'title', 'timezone', 'is_active', 'created_at', 'updated_at']);
            } catch (ModelNotFoundException) {
                return Response::error("Poll '{$slug}' was not found.");
            }

            $status = PollRules::normalizeStatus((string) ($validated['status'] ?? 'active'));
            $payload = app(TierlistLeaderboard::class)->publicPayload($poll, $status);

            if (array_key_exists('include_scores', $validated) && $validated['include_scores'] === false) {
                unset($payload['history']);
            }

            return Response::structured($payload);
        }

        $active = $polls->active(['id', 'slug', 'title', 'timezone', 'is_active', 'created_at', 'updated_at'])
            ->map(fn ($poll): array => [
                'id' => (string) $poll->id,
                'slug' => (string) $poll->slug,
                'title' => (string) $poll->title,
                'timezone' => $poll->timezone,
                'is_active' => (bool) $poll->is_active,
                'created_at' => $poll->created_at?->toIso8601String(),
                'updated_at' => $poll->updated_at?->toIso8601String(),
            ])
            ->values()
            ->all();

        [$sliced, $total, $truncated] = $this->sliceBounded($active, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'polls' => $sliced,
        ]);
    }
}
