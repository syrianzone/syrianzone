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

#[Name('reject-place-edit-suggestion')]
#[Title('Reject Place Edit Suggestion')]
#[Description(
    'Reject a pending visitor edit suggestion without modifying the published place. '
    .'Already-reviewed suggestions are refused.'
)]
#[IsDestructive]
class RejectPlaceEditSuggestionTool extends PlacesTool
{
    protected array $permissions = [PermissionCatalogue::PLACES_REVIEW];

    public function schema(JsonSchema $schema): array
    {
        return [
            'suggestion_id' => $schema->integer()
                ->description('Id of the pending edit suggestion. Get these from list-place-edit-suggestions.')
                ->min(1)
                ->required(),

            'resolution_note' => $schema->string()
                ->description('Optional reviewer note explaining why the edit was rejected (up to 1000 characters).')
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
            $suggestion = app(PlaceEditSuggestionService::class)->reject(
                $actor,
                (int) $validated['suggestion_id'],
                $validated['resolution_note'] ?? null,
            );

            return Response::structured([
                'rejected' => true,
                'suggestion' => app(PlacePresenter::class)->editSuggestion($suggestion),
            ]);
        });
    }
}
