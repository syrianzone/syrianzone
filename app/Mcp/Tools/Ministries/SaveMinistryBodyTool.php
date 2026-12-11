<?php

namespace App\Mcp\Tools\Ministries;

use App\Models\MinistrySubordinateBody;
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

#[Name('save-ministry-body')]
#[Title('Save Ministry Subordinate Body')]
#[Description(
    'Create or partially update a ministry subordinate body (`ministry_subordinate_bodies`), such as a '
    .'directorate, agency, authority, commission, company, committee, or institute. Omit body_id to create '
    .'a new body (ministry_slug and name_ar are required; slug auto-generates from name_en or name_ar if '
    .'omitted). Pass body_id (UUID) to partially update an existing body.'
)]
#[IsDestructive]
class SaveMinistryBodyTool extends MinistryTool
{
    protected array $permissions = [PermissionCatalogue::GOVTCVS_SLOTS];

    public function schema(JsonSchema $schema): array
    {
        return [
            'body_id' => $schema->string()
                ->description('Optional UUID of an existing subordinate body to update (from list-ministry-hierarchy). Omit to create a new body.'),

            'ministry_slug' => $schema->string()
                ->description('Parent ministry or sovereign body slug from ministries.json (e.g. "interior", "communications"). Required when creating.')
                ->max(100),

            'slug' => $schema->string()
                ->description('Optional URL slug unique within the parent ministry (lowercase alphanumeric and hyphens, max 160). Auto-generated from name_en or name_ar if omitted.')
                ->max(160),

            'name_ar' => $schema->string()
                ->description('Subordinate body name in Arabic (e.g. "الإدارة العامة للأحوال المدنية"). Required when creating. Max 255 characters.')
                ->max(255),

            'name_en' => $schema->string()
                ->description('Optional subordinate body name in English (omit to keep existing on update; send null to clear). Max 255 characters.')
                ->max(255)
                ->nullable(),

            'kind' => $schema->string()
                ->description('Subordinate body kind. Defaults to "directorate" on creation.')
                ->enum(MinistrySubordinateBody::KINDS),

            'description_ar' => $schema->string()
                ->description('Optional Arabic description of the body\'s mandate (omit to keep existing; send null to clear). Max 5000 characters.')
                ->max(5000)
                ->nullable(),

            'official_entity_id' => $schema->string()
                ->description('Optional OfficialEntity ID from SyOfficial (`official_entities.id`) to link accounts and website (omit to keep existing; send null to clear).')
                ->max(255)
                ->nullable(),

            'head_official_id' => $schema->string()
                ->description('Optional GovtOfficial UUID (`govt_officials.id`) for the current head of this body (omit to keep existing; send null to clear).')
                ->nullable(),

            'head_name_ar' => $schema->string()
                ->description('Optional fallback Arabic name of the head when no GovtOfficial record exists yet (omit to keep existing; send null to clear). Max 255 characters.')
                ->max(255)
                ->nullable(),

            'head_title_ar' => $schema->string()
                ->description('Optional Arabic role title of the head (e.g. "المدير العام"; omit to keep existing; send null to clear). Max 255 characters.')
                ->max(255)
                ->nullable(),

            'source_url' => $schema->string()
                ->description('Optional reference source URL (http or https; omit to keep existing; send null to clear). Max 2048 characters.')
                ->max(2048)
                ->nullable(),

            'first_seen_at' => $schema->string()
                ->description('Optional earliest observed date for this body (YYYY-MM-DD; omit to keep existing; send null to clear).')
                ->nullable(),

            'last_seen_at' => $schema->string()
                ->description('Optional latest observed date for this body (YYYY-MM-DD; omit to keep existing; send null to clear).')
                ->nullable(),

            'sort_order' => $schema->integer()
                ->description('Display sort order (ascending). Defaults to 0.')
                ->min(0)
                ->max(4294967295),

            'is_active' => $schema->boolean()
                ->description('Whether this subordinate body is active and shown publicly. Defaults to true.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return MinistryHierarchyRules::saveBody();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);
        $service = app(MinistryHierarchyService::class);

        return $this->attempt(function () use ($service, $data) {
            $result = $service->saveBody($data);

            return Response::structured([
                $result['is_update'] ? 'updated' : 'created' => true,
                'body' => $service->serializeBody($result['body']),
            ]);
        });
    }
}
