<?php

namespace App\Mcp\Tools\GovApps;

use App\Services\GovApps\GovAppPresenter;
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
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('create-gov-app')]
#[Title('Create Government App')]
#[Description(
    'Add a government application to the directory. The id is a permanent slug you choose, in lowercase '
    .'words and dashes, and it cannot be changed later. The app is appended to the end of the display order. '
    .'Its image gallery starts empty and is maintained outside this tool.'
)]
#[IsDestructive]
class CreateGovAppTool extends GovAppsTool
{
    protected array $permissions = [PermissionCatalogue::GOVAPPS_CREATE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Permanent slug, lowercase words and dashes only, e.g. "services". Cannot be changed later.')
                ->required(),

            'name' => $schema->string()
                ->description('English name. Required.')
                ->required(),

            'name_ar' => $schema->string()
                ->description('Arabic name. Required.')
                ->required(),

            'description' => $schema->string()->description('Optional English description.'),

            'description_ar' => $schema->string()->description('Optional Arabic description.'),

            'icon_url' => $schema->string()->description('Optional remote HTTP(S) image URL to download, convert to a square WebP icon, and store on R2.'),

            'links' => $schema->object($this->linkProperties($schema))
                ->description('Optional store or official links as an object keyed by channel: {"official": "...", "android": "...", "apple": "..."}. Only http and https are kept; an empty value drops that key. A plain list is refused.'),

            ...$this->guideProperties($schema),

            'is_active' => $schema->boolean()
                ->description('Defaults to true. Set false to add it hidden while you prepare it.')
                ->default(true),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $request->validate([
            'id' => 'required|string|max:128|alpha_dash',
            'name' => 'required|string|max:255',
            'name_ar' => 'required|string|max:255',
            'description' => 'nullable|string',
            'description_ar' => 'nullable|string',
            'icon_url' => 'sometimes|nullable|url|max:2048',
            'links' => 'nullable|array',
            'links.*' => 'nullable|string|max:2048',
            'official_entity_id' => 'nullable|string|max:128|exists:official_entities,id',
            'overview_ar' => 'nullable|string|max:10000',
            'features' => 'nullable|array|max:20',
            'features.*' => 'nullable|string|max:500',
            'requirements' => 'nullable|array|max:20',
            'requirements.*' => 'nullable|string|max:500',
            'faqs' => 'nullable|array|max:20',
            'faqs.*.q' => 'required_with:faqs|string|max:500',
            'faqs.*.a' => 'required_with:faqs|string|max:2000',
            'notice' => 'sometimes|nullable|array',
            'notice.tone' => 'nullable|string|in:destructive,warning,info',
            'notice.title' => 'nullable|string|max:255',
            'notice.body' => 'nullable|string|max:2000',
            'notice.expires_at' => 'nullable|date',
            'verified_at' => 'nullable|date',
            'is_active' => 'boolean',
        ]);

        return $this->attempt(function () use ($validated) {
            $app = app(GovAppService::class)->create(
                $validated,
                $validated['links'] ?? [],
            );

            return Response::structured([
                'created' => true,
                'app' => app(GovAppPresenter::class)->item($app->fresh()),
            ]);
        });
    }
}
