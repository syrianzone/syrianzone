<?php

namespace App\Mcp\Tools\Ministries;

use App\Services\Ministries\MinistryHierarchyRules;
use App\Services\Ministries\MinistryHierarchyService;
use App\Support\Agents\AgentContext;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('delete-ministry-body')]
#[Title('Delete Ministry Subordinate Body')]
#[Description(
    'Permanently delete a ministry subordinate body (`ministry_subordinate_bodies`). Without confirm=true, '
    .'returns a dry-run preview of the target body without deleting anything. To hide a body reversibly, '
    .'use save-ministry-body with is_active=false instead.'
)]
#[IsDestructive]
class DeleteMinistryBodyTool extends MinistryTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::GOVTCVS_SLOTS];

    public function schema(JsonSchema $schema): array
    {
        return [
            'body_id' => $schema->string()
                ->description('UUID of the ministry subordinate body to delete. Required.')
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return MinistryHierarchyRules::deleteBody();
    }

    protected function deletionWarning(array $input): string
    {
        $body = app(MinistryHierarchyService::class)->findBody((string) $input['body_id']);

        if ($body === null) {
            return sprintf(
                'Not found: no ministry subordinate body exists with id "%s". Call list-ministry-hierarchy to find valid body ids.',
                (string) $input['body_id'],
            );
        }

        return sprintf(
            'Dry-run preview (nothing was deleted): would permanently delete subordinate body "%s" (slug: "%s", kind: "%s", ministry: "%s", id: %s). '
            .'To hide it reversibly instead, call save-ministry-body with is_active=false. To delete permanently, call again with confirm=true.',
            $body->name_ar,
            $body->slug,
            $body->kind,
            $body->ministry_slug,
            $body->id,
        );
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $service = app(MinistryHierarchyService::class);

        return $this->attempt(function () use ($service, $validated) {
            $snapshot = $service->deleteBody((string) $validated['body_id']);

            return Response::structured([
                'deleted' => true,
                'body_id' => $snapshot['id'],
                'body' => $snapshot,
            ]);
        });
    }
}
