<?php

namespace App\Mcp\Tools\GovtCvs;

use App\Services\GovtCvs\GovtCvPresenter;
use App\Services\GovtCvs\GovtCvRules;
use App\Services\GovtCvs\GovtOfficialEditor;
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

#[Name('reorder-govt-cv-entries')]
#[Title('Reorder Govt CV Entries')]
#[Description(
    'Set the display order of CV entries belonging to a government official. '
    .'Pass official_id (UUID or slug) and the ordered list of CV entry UUIDs (from get-govt-official).'
)]
#[IsDestructive]
#[IsIdempotent]
class ReorderGovtCvEntriesTool extends GovtCvsTool
{
    protected array $permissions = [PermissionCatalogue::GOVTCVS_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'official_id' => $schema->string()
                ->description('Official UUID or slug whose CV entries are being reordered.')
                ->required(),

            'ids' => $schema->array()
                ->items($schema->string())
                ->description('Ordered list of CV entry UUIDs belonging to this official.')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(GovtCvRules::class)->cvEntryOrderForOfficial();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $actor = Actor::fromAgent($context);

        return $this->attempt(function () use ($validated, $actor) {
            $official = $this->findOfficial((string) $validated['official_id']);
            app(GovtOfficialEditor::class)->reorderCvEntries($actor, $official, $validated['ids']);

            return Response::structured([
                'reordered' => true,
                'entries_updated' => count($validated['ids']),
                'official' => app(GovtCvPresenter::class)->adminDetail($official->fresh()),
            ]);
        });
    }
}
