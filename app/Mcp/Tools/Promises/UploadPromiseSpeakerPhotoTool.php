<?php

namespace App\Mcp\Tools\Promises;

use App\Services\Promises\PromiseRules;
use App\Services\Promises\PromiseSpeakerService;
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

#[Name('upload-promise-speaker-photo')]
#[Title('Upload Promise Speaker Photo')]
#[Description(
    'Upload and sanitize a photo (JPEG, PNG, or WebP, max 5 MB) for a promises tracker speaker, storing it as WebP '
    .'on R2 (or local public disk fallback) and updating the speaker\'s image_url without clearing their other fields. '
    .'Provide exactly one of image_base64 (raw base64 or data URI) or image_url (HTTPS URL).'
)]
#[IsDestructive]
class UploadPromiseSpeakerPhotoTool extends PromisesTool
{
    protected array $permissions = [PermissionCatalogue::PROMISES_SPEAKERS];

    public function schema(JsonSchema $schema): array
    {
        return [
            'speaker_id' => $schema->string()
                ->description('UUID of the speaker (the id in their `speaker:` ref from list-promise-speakers).')
                ->max(64)
                ->required(),

            'image_base64' => $schema->string()
                ->description('Base64-encoded image bytes (raw base64 or data:image/...;base64,... URI, max 5 MB). Mutually exclusive with image_url.'),

            'image_url' => $schema->string()
                ->description('Remote HTTPS image URL to fetch, sanitize to WebP, and store on R2. Mutually exclusive with image_base64.')
                ->max(2048),
        ];
    }

    protected function notFoundHint(): string
    {
        return 'Call list-promise-speakers to find valid ids.';
    }

    protected function inputRules(Request $request): array
    {
        return app(PromiseRules::class)->speakerPhotoUploadPayload();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);
        $actor = Actor::fromAgent($context);

        return $this->attempt(function () use ($data, $actor) {
            $service = app(PromiseSpeakerService::class);
            $speaker = $service->find((string) $data['speaker_id']);
            $binary = app(McpImagePayload::class)->resolve(
                $data['image_base64'] ?? null,
                $data['image_url'] ?? null,
            );

            $updated = $service->uploadPhotoBytes($actor, $speaker, $binary);

            return Response::structured([
                'uploaded' => true,
                'image_url' => $updated->image_url,
                'speaker' => $updated->toAdminPayload(),
            ]);
        });
    }
}
