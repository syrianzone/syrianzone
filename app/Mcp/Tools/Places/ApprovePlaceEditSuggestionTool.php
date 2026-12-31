<?php

namespace App\Mcp\Tools\Places;

use App\Services\Places\PlaceEditSuggestionService;
use App\Services\Places\PlacePresenter;
use App\Services\Places\PlaceRules;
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

#[Name('approve-place-edit-suggestion')]
#[Title('Approve Place Edit Suggestion')]
#[Description(
    'Approve a pending visitor edit suggestion and immediately apply its proposed fields (name, category, '
    .'description, and/or coordinates) to the published place, invalidating the map cache. '
    .'Already-reviewed suggestions are refused.'
)]
#[IsDestructive]
class ApprovePlaceEditSuggestionTool extends PlacesTool
{
    protected array $permissions = [PermissionCatalogue::PLACES_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'suggestion_id' => $schema->integer()
                ->description('Id of the pending edit suggestion. Get these from list-place-edit-suggestions.')
                ->min(1)
                ->required(),

            'resolution_note' => $schema->string()
                ->description('Optional reviewer note explaining the approval (up to 1000 characters).')
                ->max(1000)
                ->nullable(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PlaceRules::class)->mcpReviewEditSuggestion();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $actor = Actor::fromAgent($context);

        return $this->attempt(function () use ($actor, $validated) {
            $suggestion = app(PlaceEditSuggestionService::class)->approve(
                $actor,
                (int) $validated['suggestion_id'],
                $validated['resolution_note'] ?? null,
            );

            return Response::structured([
                'approved' => true,
                'suggestion' => app(PlacePresenter::class)->editSuggestion($suggestion),
            ]);
        });
    }
}
