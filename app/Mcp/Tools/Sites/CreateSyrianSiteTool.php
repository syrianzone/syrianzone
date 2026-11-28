<?php

namespace App\Mcp\Tools\Sites;

use App\Models\SyrianSite;
use App\Support\Agents\AgentContext;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Support\Str;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('create-syrian-site')]
#[Title('Create Syrian Site')]
#[Description(
    'Create a new entry in the Syrian sites directory and flush both the public sites cache and ExternalSheetCache. '
    .'If slug is omitted, one is derived automatically from name and url. Superadmin only.'
)]
#[IsDestructive]
class CreateSyrianSiteTool extends SyrianSitesTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Optional unique lowercase slug (a-z, 0-9, dashes). Auto-generated if omitted.'),

            'name' => $schema->string()
                ->description('Site display name. Required.')
                ->required(),

            'description' => $schema->string()
                ->description('Optional site description.'),

            'url' => $schema->string()
                ->description('Website URL starting with http:// or https://. Required.')
                ->required(),

            'category' => $schema->string()
                ->description('Optional site category label.'),

            'tags' => $schema->array()
                ->items($schema->string()->max(64))
                ->description('Optional list of tags (up to 30).'),

            'icon_url' => $schema->string()
                ->description('Optional icon URL starting with http:// or https://.'),

            'is_active' => $schema->boolean()
                ->description('Whether visible on the public site. Defaults to true.')
                ->default(true),

            'sort_order' => $schema->integer()
                ->description('Display sort order (defaults to appending at the end).')
                ->min(0),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $request->validate($this->rules());

        $slug = trim((string) ($data['slug'] ?? ''));
        if ($slug === '') {
            $base = Str::slug((string) $data['name']) ?: 'site';
            $slug = $base.'-'.substr(sha1($data['name'].'|'.$data['url']), 0, 8);
            if (SyrianSite::where('slug', $slug)->exists()) {
                $slug .= '-'.Str::lower(Str::random(4));
            }
        }

        $site = SyrianSite::create([
            'slug' => $slug,
            'name' => $data['name'],
            'description' => $data['description'] ?? null,
            'url' => $data['url'],
            'category' => $data['category'] ?? null,
            'tags' => $data['tags'] ?? [],
            'icon_url' => $data['icon_url'] ?? null,
            'is_active' => (bool) ($data['is_active'] ?? true),
            'sort_order' => (int) ($data['sort_order'] ?? ((int) SyrianSite::max('sort_order')) + 1),
        ]);

        SyrianSite::forgetPublicCache();

        return Response::structured([
            'created' => true,
            'site' => $this->present($site),
        ]);
    }
}
