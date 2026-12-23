<?php

namespace App\Mcp\Tools\GovApps;

use App\Services\GovApps\GovAppPresenter;
use App\Services\GovApps\GovAppRules;
use App\Services\GovApps\GovAppService;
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

/**
 * Reading needs no dedicated capability, so any of the five grants is enough.
 * See ListSyOfficialCategoriesTool for why an any-of gate is the right reading
 * of the current catalogue.
 */
#[Name('list-gov-apps')]
#[Title('List Government Apps')]
#[Description(
    'List the government applications directory in display order, with names, descriptions, icons, links '
    .'and active flags. Soft-deleted apps are not included; to find one that was deleted, use '
    .'restore-gov-app with the id. The entry point for the module.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListGovAppsTool extends GovAppsTool
{
    protected ?int $defaultLimit = 100;

    protected array $anyPermissions = [
        PermissionCatalogue::GOVAPPS_CREATE,
        PermissionCatalogue::GOVAPPS_EDIT,
        PermissionCatalogue::GOVAPPS_TOGGLE,
        PermissionCatalogue::GOVAPPS_DELETE,
        PermissionCatalogue::GOVAPPS_REORDER,
    ];

    public function schema(JsonSchema $schema): array
    {
        return [
            'only_active' => $schema->boolean()
                ->description('When true, return only the apps visible on the public site.')
                ->default(false),
            'limit' => $this->limitField($schema, 'apps'),
            'offset' => $this->offsetField($schema, 'apps'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'total' => $schema->integer(),
            'count' => $schema->integer(),
            'truncated' => $schema->boolean(),
            'apps' => $schema->array()
                ->items($schema->object([
                    'id' => $schema->string(),
                    'name' => $schema->string(),
                    'name_ar' => $schema->string()->nullable(),
                    'description' => $schema->string()->nullable(),
                    'description_ar' => $schema->string()->nullable(),
                    'official_entity_id' => $schema->string()->nullable(),
                    'overview_ar' => $schema->string()->nullable(),
                    'features' => $schema->array()->items($schema->string()),
                    'requirements' => $schema->array()->items($schema->string()),
                    'faqs' => $schema->array()->items($schema->object([
                        'q' => $schema->string(),
                        'a' => $schema->string(),
                    ])),
                    'verified_at' => $schema->string()->nullable(),
                    'has_rich_guide' => $schema->boolean(),
                    'icon' => $schema->string()->nullable(),
                    'images' => $schema->array()->items($schema->string()),
                    'links' => $schema->object($this->linkProperties($schema)),
                    'order_column' => $schema->integer(),
                    'is_active' => $schema->boolean(),
                ])),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GovAppRules::filters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $apps = app(GovAppService::class)->apps()
            ->when(
                ($validated['only_active'] ?? false) === true,
                fn ($q) => $q->where('is_active', true)
            )
            ->values();

        $presented = app(GovAppPresenter::class)->items($apps);
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'apps' => $sliced,
        ]);
    }
}
