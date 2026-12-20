<?php

namespace App\Mcp\Tools\GuessWho;

use App\Mcp\Tools\AuditedTool;
use App\Models\GuessWhoCharacter;
use App\Services\GuessWho\GuessWhoCharacterPresenter;
use App\Services\GuessWho\GuessWhoEditor;
use App\Services\GuessWho\GuessWhoRules;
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

#[Name('list-guesswho-characters')]
#[Title('List Guess Who Characters')]
#[Description(
    'List characters in the Guess Who game, optionally filtered by category_id or active status.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListGuessWhoCharactersTool extends AuditedTool
{
    protected ?int $defaultLimit = 100;

    protected array $permissions = [PermissionCatalogue::GUESSWHO_MANAGE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'category_id' => $schema->integer()
                ->description('Restrict to one Guess Who category id (from list-guesswho-categories).')
                ->min(1),

            'only_active' => $schema->boolean()
                ->description('When true, return only active characters.')
                ->default(false),

            'limit' => $this->limitField($schema, 'characters'),
            'offset' => $this->offsetField($schema, 'characters'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'total' => $schema->integer(),
            'count' => $schema->integer(),
            'truncated' => $schema->boolean(),
            'characters' => $schema->array()
                ->items($schema->object([
                    'id' => $schema->integer(),
                    'category_id' => $schema->integer(),
                    'category_name_ar' => $schema->string()->nullable(),
                    'name_ar' => $schema->string(),
                    'name_en' => $schema->string()->nullable(),
                    'image_path' => $schema->string()->nullable(),
                    'is_active' => $schema->boolean(),
                ])),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GuessWhoRules::characterFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $characters = app(GuessWhoEditor::class)->characters(
            isset($validated['category_id']) ? (int) $validated['category_id'] : null,
            ($validated['only_active'] ?? false) === true,
        );
        $presenter = app(GuessWhoCharacterPresenter::class);

        $presented = $characters->map(fn (GuessWhoCharacter $char) => $presenter->forAgent($char, withAttributes: false))->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'characters' => $sliced,
        ]);
    }
}
