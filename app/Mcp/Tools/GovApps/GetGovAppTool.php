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

#[Name('get-gov-app')]
#[Title('Get Government App')]
#[Description(
    'Fetch the complete rich Arabic guide and admin metadata for a single government application by id, '
    .'including overview_ar, features, requirements, faqs, verified_at, publisher details, extracted store '
    .'identifiers, order_column, and is_active. Use this before editing with update-gov-app.'
)]
#[IsReadOnly]
#[IsIdempotent]
class GetGovAppTool extends GovAppsTool
{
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
            'id' => $schema->string()
                ->description('Id of the government app to inspect. Call list-gov-apps to see valid ids.')
                ->required(),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'app' => $schema->object([
                'id' => $schema->string(),
                'name' => $schema->string(),
                'name_en' => $schema->string()->nullable(),
                'name_ar' => $schema->string()->nullable(),
                'description' => $schema->string()->nullable(),
                'description_ar' => $schema->string()->nullable(),
                'official_entity_id' => $schema->string()->nullable(),
                'publisher_name' => $schema->string()->nullable(),
                'publisher' => $schema->object([
                    'id' => $schema->string(),
                    'name_ar' => $schema->string()->nullable(),
                    'name' => $schema->string()->nullable(),
                    'image' => $schema->string()->nullable(),
                    'category_id' => $schema->string()->nullable(),
                ])->nullable(),
                'overview_ar' => $schema->string()->nullable(),
                'features' => $schema->array()->items($schema->string()),
                'requirements' => $schema->array()->items($schema->string()),
                'faqs' => $schema->array()->items($schema->object([
                    'q' => $schema->string(),
                    'a' => $schema->string(),
                ])),
                'verified_at' => $schema->string()->nullable(),
                'updated_at' => $schema->string()->nullable(),
                'has_rich_guide' => $schema->boolean(),
                'icon' => $schema->string()->nullable(),
                'images' => $schema->array()->items($schema->string()),
                'links' => $schema->object($this->linkProperties($schema)),
                'store_identifiers' => $schema->object([
                    'android_package' => $schema->string()->nullable(),
                    'android_source' => $schema->string()->nullable(),
                    'is_direct_apk' => $schema->boolean(),
                    'apple_id' => $schema->string()->nullable(),
                    'apple_source' => $schema->string()->nullable(),
                    'official_host' => $schema->string()->nullable(),
                ]),
                'order_column' => $schema->integer(),
                'is_active' => $schema->boolean(),
            ]),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GovAppRules::app();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated) {
            $app = app(GovAppService::class)->find($validated['id']);

            return Response::structured([
                'app' => [
                    ...app(GovAppPresenter::class)->publicDetail($app),
                    'official_entity_id' => $app->official_entity_id,
                    'order_column' => (int) $app->order_column,
                    'is_active' => (bool) $app->is_active,
                ],
            ]);
        });
    }
}
