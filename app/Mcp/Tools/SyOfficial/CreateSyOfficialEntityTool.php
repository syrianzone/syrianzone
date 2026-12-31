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

#[Name('create-syofficial-entity')]
#[Title('Create SyOfficial Entity')]
#[Description(
    'Create an official organization entity — a ministry, governorate, university, or public body — inside a category. '
    .'Do NOT create people (ministers, governors, public_figures) here: manage them via create-govt-official / '
    .'update-govt-official with socials and syofficial_category_id so they project live into /syofficial. '
    .'The id is a permanent slug you choose and cannot be changed later. Entities are appended to the end '
    .'of their own category, so creating one does not disturb other categories. Uploaded images are '
    .'centre-cropped to a 200x200 WebP; with no image the entry gets a placeholder.'
)]
#[IsDestructive]
class CreateSyOfficialEntityTool extends SyOfficialTool
{
    protected array $permissions = [PermissionCatalogue::SYOFFICIAL_CREATE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Permanent slug, lowercase words and dashes only, e.g. "gov-damascus". Cannot be changed later.')
                ->required(),

            'category_id' => $schema->string()
                ->description('Category to put this entity in. Get valid ids from list-syofficial-categories.')
                ->required(),

            'governorate_id' => $schema->string()
                ->enum(Governorates::slugs())
                ->nullable()
                ->description('Optional canonical governorate slug when this entity represents a Syrian governorate (e.g. "damascus", "aleppo").'),

            'name' => $schema->string()->description('English name. Required.')->required(),

            'name_ar' => $schema->string()->description('Arabic name. Required.')->required(),

            'description' => $schema->string()->description('Optional English description.'),

            'description_ar' => $schema->string()->description('Optional Arabic description.'),

            'image_url' => $schema->string()->description('Optional remote HTTP(S) image URL to download, convert to a 200x200 square WebP, and store on R2.'),

            'socials' => $schema->object($this->socialProperties($schema))
                ->description('Optional profile links as an object keyed by platform, e.g. {"facebook": "https://facebook.com/page"}. Only http and https are kept; an empty value drops that platform. A plain list is refused because it loses the platform.'),

            'is_active' => $schema->boolean()
                ->description('Defaults to true. Set false to create it hidden while you prepare it.')
                ->default(true),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return SyOfficialRules::newEntity();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context) {
            $entity = app(SyOfficialDirectoryService::class)->createEntity(
                Actor::fromAgent($context),
                $validated,
                $validated['socials'] ?? [],
            );

            return Response::structured([
                'created' => true,
                'entity' => app(SyOfficialPresenter::class)->entity($entity->fresh()),
            ]);
        });
    }
}
