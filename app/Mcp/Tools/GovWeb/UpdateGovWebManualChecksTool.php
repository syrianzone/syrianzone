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

#[Name('update-gov-web-manual-checks')]
#[Title('Update Government Website Manual Checks')]
#[Description(
    'Record or update human-verified NANS compliance checks (pass, fail, na) on a tracked website and '
    .'immediately recompute its latest overall and axis scores.'
)]
#[IsDestructive]
class UpdateGovWebManualChecksTool extends GovWebTool
{
    protected array $permissions = [PermissionCatalogue::GOVWEB_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Tracked website slug.')
                ->required(),
            'expected_url' => $schema->string()
                ->description('Optional tracked website URL that was manually verified. When provided, the update is rejected if the site URL changed before saving.')
                ->nullable(),
            'checks' => $schema->array()
                ->items($schema->object([
                    'rule_id' => $schema->string()->description('Rule id from resources/data/gov_web_rules.json.')->required(),
                    'status' => $schema->string()->enum(GovWebRules::MANUAL_STATUSES)->description('Verified status: pass, fail, or na.')->required(),
                    'note_ar' => $schema->string()->description('Optional Arabic verification note.')->nullable(),
                ]))
                ->description('List of manual rule verification updates to merge.')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GovWebRules::updateManualChecks();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);
        $service = app(GovWebService::class);
        $site = $service->findBySlugOrId((string) $data['slug']);

        if ($site === null) {
            return Response::error("No GovWebSite exists with slug \"{$data['slug']}\". Call list-gov-web-sites to see valid slugs.");
        }

        return $this->attempt(function () use ($service, $site, $data, $context) {
            $expectedUrl = isset($data['expected_url']) && trim((string) $data['expected_url']) !== ''
                ? trim((string) $data['expected_url'])
                : null;

            $updated = $service->updateManualChecks(
                Actor::fromAgent($context),
                $site,
                $data['checks'],
                $expectedUrl,
            );

            return Response::structured([
                'updated' => true,
                'site' => app(GovWebPresenter::class)->site($updated),
                'manual_checks' => is_array($updated->manual_checks) ? $updated->manual_checks : [],
            ]);
        });
    }
}
