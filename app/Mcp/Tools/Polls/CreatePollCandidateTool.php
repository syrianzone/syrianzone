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
use Illuminate\Support\Str;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('create-poll-candidate')]
#[Title('Create Poll Candidate')]
#[Description(
    'Add a new active candidate to a poll (e.g. "best-ministers"). Pass candidate_group_id from list-poll-groups. '
    .'External HTTP(S) image_url values are downloaded, centre-cropped to a 200x200 WebP, and stored on R2.'
)]
#[IsDestructive]
class CreatePollCandidateTool extends PollTool
{
    protected array $permissions = [PermissionCatalogue::POLLS_CREATE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'poll' => $schema->string()
                ->description('Poll UUID or slug, e.g. "best-ministers".')
                ->required(),
            'candidate_group_id' => $schema->string()
                ->description('Candidate group UUID from list-poll-groups.'),
            'govt_official_id' => $schema->string()
                ->nullable()
                ->description('Optional UUID of the canonical GovtOfficial record from list-govt-officials.'),
            'name' => $schema->string()
                ->description('Candidate display name (Arabic).')
                ->required(),
            'title' => $schema->string()
                ->description('Role/position title, e.g. "وزير الاقتصاد والتجارة الخارجية".'),
            'x_handle' => $schema->string()
                ->description('Optional X/Twitter handle without @ (e.g. "DrMazharAlwais").'),
            'image_url' => $schema->string()
                ->description('Optional image URL. External HTTP(S) URLs are fetched and stored as 200x200 WebP on R2.'),
            'category' => $schema->string()
                ->description('Optional legacy category string (defaults to the group key or "minister").'),
            'sort' => $schema->integer()
                ->description('Optional sort order integer (defaults to 0).'),
            'term_started_at' => $schema->string()
                ->description('Optional term start date (YYYY-MM-DD).'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PollRules::class)->agentCandidate();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $polls = app(PollDirectory::class);

        $poll = $polls->findByIdOrSlug($validated['poll']);
        if ($poll === null) {
            return Response::error("No poll found for '{$validated['poll']}'. Call list-polls for valid slugs and ids.");
        }

        $group = null;
        if (! empty($validated['candidate_group_id'])) {
            $group = $polls->groupOfPoll($validated['candidate_group_id'], $poll->id);
            if ($group === null) {
                return Response::error('The specified candidate_group_id does not belong to this poll.');
            }
        }

        $id = (string) Str::uuid();
        $resolvedImage = $this->resolveImageUrl($validated['image_url'] ?? null, $id);

        $candidate = app(PollEditor::class)->createCandidate(Actor::fromAgent($context), [
            'id' => $id,
            'poll_id' => $poll->id,
            'candidate_group_id' => $validated['candidate_group_id'] ?? null,
            'govt_official_id' => $validated['govt_official_id'] ?? null,
            'name' => $validated['name'],
            'title' => $validated['title'] ?? null,
            'x_handle' => $validated['x_handle'] ?? null,
            'image_url' => $resolvedImage,
            'category' => $validated['category'] ?? $group?->key ?? 'minister',
            'sort' => $validated['sort'] ?? 0,
            'status' => 'active',
            'term_started_at' => $validated['term_started_at'] ?? null,
        ]);

        return Response::structured([
            'created' => true,
            'candidate' => app(PollPresenter::class)->candidate($candidate),
        ]);
    }
}
