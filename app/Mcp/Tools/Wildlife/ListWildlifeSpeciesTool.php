<?php

namespace App\Mcp\Tools\Wildlife;

use App\Models\WildlifeSpecies;
use App\Services\Wildlife\WildlifeDirectory;
use App\Services\Wildlife\WildlifePresenter;
use App\Services\Wildlife\WildlifeRules;
use App\Support\Agents\AgentContext;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-wildlife-species')]
#[Title('List Wildlife Species')]
#[Description(
    'List the species of the wildlife guide (/wild) in display order, drafts and hidden species included, with '
    .'each one\'s state (draft = never published, published, hidden), whether it has a pending draft, and its '
    .'version. The entry point for the module; call get-wildlife-species for a full record.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListWildlifeSpeciesTool extends WildlifeTool
{
    protected ?int $defaultLimit = 100;

    protected array $anyPermissions = self::READ_PERMISSIONS;

    public function schema(JsonSchema $schema): array
    {
        return [
            'state' => $schema->string()->enum(['draft', 'published', 'hidden'])
                ->description('Only species in this state.'),
            'has_draft' => $schema->boolean()->description('When true, only species with an edit waiting to be published.'),
            'group' => $schema->string()->enum(['mammal', 'bird', 'reptile', 'amphibian', 'fish', 'invertebrate']),
            'query' => $schema->string()->description('Matches the slug, Arabic, English or scientific name.'),
            'limit' => $this->limitField($schema, 'species'),
            'offset' => $this->offsetField($schema, 'species'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(WildlifeRules::class)->adminFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $presenter = app(WildlifePresenter::class);
        $all = app(WildlifeDirectory::class)->search(
            state: $validated['state'] ?? null,
            hasDraft: isset($validated['has_draft']) ? (bool) $validated['has_draft'] : null,
            group: $validated['group'] ?? null,
            query: (string) ($validated['query'] ?? ''),
        )->map(fn (WildlifeSpecies $species) => $presenter->summary($species))->values()->all();

        [$species, $total, $truncated] = $this->sliceBounded($all, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($species),
            'truncated' => $truncated,
            'species' => $species,
        ]);
    }
}
