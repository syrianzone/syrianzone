<?php

namespace App\Mcp\Tools\GovWeb;

use App\Services\GovWeb\GovWebPresenter;
use App\Services\GovWeb\GovWebRules;
use App\Services\GovWeb\GovWebService;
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

#[Name('upsert-gov-web-site')]
#[Title('Upsert Government Website')]
#[Description(
    'Create a new tracked website or update an existing one (matched by slug) in the /gov-web observatory. '
    .'Automatically derives canonical_host and is_gov_sy from url, and exposes source_type '
    .'(official_entity, gov_app, syrian_site, or manual). When updating an existing site already linked to an '
    .'upstream directory (official_entity_id, gov_app_id, or syrian_site_id), you may pass just slug plus '
    .'notes_ar, is_active, and/or ministry_slug without overwriting its upstream link.'
)]
#[IsDestructive]
class UpsertGovWebSiteTool extends GovWebTool
{
    protected array $permissions = [PermissionCatalogue::GOVWEB_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Unique lowercase slug (a-z, 0-9, dashes). Matches existing site for update, or auto-generated when omitted.'),
            'name_ar' => $schema->string()
                ->description('Official Arabic name of the government entity or website (required when creating; optional when updating by slug).'),
            'name_en' => $schema->string()
                ->description('Optional English name.')
                ->nullable(),
            'url' => $schema->string()
                ->description('Official website URL (http or https; required when creating; optional when updating by slug).'),
            'category' => $schema->string()
                ->enum(GovWebRules::CATEGORIES)
                ->description('Category: ministry, governorate, authority, university, govapp, media, embassy, or other (required when creating; optional when updating by slug).'),
            'official_entity_id' => $schema->string()
                ->description('Optional linked OfficialEntity id from /syofficial.')
                ->nullable(),
            'gov_app_id' => $schema->string()
                ->description('Optional linked GovApp id from /govapps.')
                ->nullable(),
            'syrian_site_id' => $schema->integer()
                ->description('Optional linked SyrianSite id from /sites.')
                ->nullable(),
            'ministry_slug' => $schema->string()
                ->description('Optional linked ministry slug from /ministries.')
                ->nullable(),
            'is_active' => $schema->boolean()
                ->description('Whether this site is publicly visible and scanned.'),
            'notes_ar' => $schema->string()
                ->description('Optional Arabic editorial notes.')
                ->nullable(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GovWebRules::upsertSite(isExisting: true);
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);

        return $this->attempt(function () use ($data, $context) {
            $service = app(GovWebService::class);
            $existed = isset($data['slug']) && $service->findBySlugOrId((string) $data['slug']) !== null;
            $site = $service->upsertSite(Actor::fromAgent($context), null, $data);

            return Response::structured([
                'created' => ! $existed,
                'source_type' => GovWebPresenter::sourceType($site),
                'site' => app(GovWebPresenter::class)->site($site),
            ]);
        });
    }
}
