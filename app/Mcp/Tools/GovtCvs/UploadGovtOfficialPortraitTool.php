<?php

namespace App\Mcp\Tools\GovtCvs;

use App\Services\GovtCvs\GovtCvPresenter;
use App\Services\GovtCvs\GovtCvRules;
use App\Services\GovtCvs\GovtOfficialEditor;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Images\McpImagePayload;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('upload-govt-official-portrait')]
#[Title('Upload Govt Official Portrait')]
#[Description(
    'Upload and sanitize a portrait image (JPEG, PNG, or WebP, max 5 MB) for a government official, storing it as '
    .'WebP on R2 (or local public disk fallback) and updating portrait_url. Provide exactly one of image_base64 '
    .'(raw base64 or data URI) or image_url (HTTPS URL).'
)]
#[IsDestructive]
class UploadGovtOfficialPortraitTool extends GovtCvsTool
{
    protected array $permissions = [PermissionCatalogue::GOVTCVS_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('UUID or slug of the official to update. Required.')
                ->max(255)
                ->required(),

            'image_base64' => $schema->string()
                ->description('Base64-encoded image bytes (raw base64 or data:image/...;base64,... URI, max 5 MB). Mutually exclusive with image_url.'),

            'image_url' => $schema->string()
                ->description('Remote HTTPS image URL to fetch, sanitize to WebP, and store on R2. Mutually exclusive with image_base64.')
                ->max(2048),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(GovtCvRules::class)->portraitUploadPayload();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);
        $actor = Actor::fromAgent($context);

        return $this->attempt(function () use ($data, $actor) {
            $official = $this->findOfficial((string) $data['id']);
            $binary = app(McpImagePayload::class)->resolve(
                $data['image_base64'] ?? null,
                $data['image_url'] ?? null,
            );

            $updated = app(GovtOfficialEditor::class)->uploadPortraitBytes($actor, $official, $binary);

            return Response::structured([
                'uploaded' => true,
                'portrait_url' => $updated->portrait_url,
                'official' => app(GovtCvPresenter::class)->adminDetail($updated),
            ]);
        });
    }
}
