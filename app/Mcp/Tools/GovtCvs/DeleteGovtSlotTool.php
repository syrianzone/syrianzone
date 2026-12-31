<?php

namespace App\Mcp\Tools\GovtCvs;

use App\Services\GovtCvs\GovtCvRules;
use App\Services\GovtCvs\GovtTenureTracker;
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

#[Name('delete-govt-slot')]
#[Title('Delete Govt Office Slot')]
#[Description(
    'Permanently delete a government office slot (`govt_office_slots`) that has no linked tenures. '
    .'For historical slots that were merged or abolished, prefer save-govt-slot with status="merged" or "abolished".'
)]
#[IsDestructive]
class DeleteGovtSlotTool extends GovtCvsTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::GOVTCVS_SLOTS];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slot_id' => $schema->string()
                ->description('UUID of the government office slot to delete permanently (from list-govt-slots).')
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function notFoundHint(): string
    {
        return 'Call list-govt-slots or get-govtcv-options to find valid office slot ids.';
    }

    protected function inputRules(Request $request): array
    {
        return app(GovtCvRules::class)->slotKey();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $actor = Actor::fromAgent($context);

        return $this->attempt(function () use ($validated, $actor) {
            $slot = $this->findSlot((string) $validated['slot_id']);
            app(GovtTenureTracker::class)->deleteSlot($actor, $slot);

            return Response::structured([
                'deleted' => true,
                'slot_id' => $slot->id,
            ]);
        });
    }
}
