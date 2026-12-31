<?php

namespace App\Mcp\Tools\SyOfficial;

use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Services\SyOfficial\SyOfficialPresenter;
use App\Services\SyOfficial\SyOfficialRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Governorates;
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

#[Name('update-syofficial-entity')]
#[Title('Update SyOfficial Entity')]
#[Description(
    'Edit an official entity. Every argument is optional and only what you pass is changed — omitting '
    .'socials leaves the existing links intact rather than clearing them. This tool does not change the '
    .'active flag; use toggle-syofficial-entity. The id cannot be changed.'
)]
#[IsDestructive]
#[IsIdempotent]
class UpdateSyOfficialEntityTool extends SyOfficialTool
{
    protected array $permissions = [PermissionCatalogue::SYOFFICIAL_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Id of the entity to update.')
                ->required(),

            'category_id' => $schema->string()
                ->description('Move the entity to a different category. Optional; the display order is per category, so this changes its position.'),

            'governorate_id' => $schema->string()
                ->enum(Governorates::slugs())
                ->nullable()
                ->description('Optional canonical governorate slug when this entity represents a Syrian governorate. Pass null to clear it.'),

            'name' => $schema->string()->description('New English name.'),

            'name_ar' => $schema->string()->description('New Arabic name.'),

            'description' => $schema->string()->description('New English description. Pass null to clear it.'),

            'description_ar' => $schema->string()->description('New Arabic description. Pass null to clear it.'),

            'image_url' => $schema->string()->description('Optional remote HTTP(S) image URL to download, convert to a 200x200 square WebP, and store on R2.'),

            'socials' => $schema->object($this->socialProperties($schema))
                ->description('Replace the link map. Omit to leave it alone; pass an empty object to clear every link. Keys are the platforms in the schema; a value set to an empty string is dropped. A plain list is refused because it loses the platform.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return SyOfficialRules::entityChanges();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context) {
            $attributes = array_diff_key($validated, ['id' => null, 'socials' => null]);

            $entity = app(SyOfficialDirectoryService::class)->updateEntity(
                Actor::fromAgent($context),
                $validated['id'],
                $attributes,
                // null means "not supplied", which leaves the links alone. Only
                // an explicit array replaces them.
                $validated['socials'] ?? null,
            );

            return Response::structured([
                'updated' => true,
                'entity' => app(SyOfficialPresenter::class)->entity($entity->fresh()),
            ]);
        });
    }
}
