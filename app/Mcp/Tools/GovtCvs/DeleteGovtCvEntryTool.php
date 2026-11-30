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

#[Name('delete-govt-cv-entry')]
#[Title('Delete Govt CV Entry')]
#[Description(
    'Delete a CV entry from a government official and recompute the official\'s cv_completeness.'
)]
#[IsDestructive]
class DeleteGovtCvEntryTool extends GovtCvsTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::GOVTCVS_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'entry_id' => $schema->string()
                ->description('UUID of the CV entry to delete (from get-govt-official). Required.')
                ->required(),

            'official_id' => $schema->string()
                ->description('Optional official UUID or slug to verify the CV entry belongs to this official.'),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(GovtCvRules::class)->cvEntryKey();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $actor = Actor::fromAgent($context);

        return $this->attempt(function () use ($validated, $actor) {
            $official = ! empty($validated['official_id']) ? $this->findOfficial((string) $validated['official_id']) : null;
            $entry = $this->findCvEntry((string) $validated['entry_id'], $official);
            $official ??= $entry->official;

            app(GovtOfficialEditor::class)->deleteCvEntry($actor, $entry);

            return Response::structured([
                'deleted' => true,
                'entry_id' => $entry->id,
                'official' => $official ? app(GovtCvPresenter::class)->adminDetail($official->fresh()) : null,
            ]);
        });
    }
}
