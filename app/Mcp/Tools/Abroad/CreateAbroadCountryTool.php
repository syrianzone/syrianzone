<?php

namespace App\Mcp\Tools\Abroad;

use App\Services\Abroad\AbroadPresenter;
use App\Services\Abroad\AbroadRules;
use App\Services\Abroad\AbroadService;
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

#[Name('create-abroad-country')]
#[Title('Create Syrians-Abroad Country')]
#[Description(
    'Add a new host country (e.g. saudi-arabia, jordan, uae) to the Syrians-abroad directory '
    .'and flush the public cache so resources can be added under it.'
)]
#[IsDestructive]
class CreateAbroadCountryTool extends AbroadTool
{
    protected array $permissions = [PermissionCatalogue::ABROAD_CREATE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Unique lowercase URL slug (a-z, 0-9, dashes; cannot be "global"), e.g. "saudi-arabia".')
                ->required(),
            'iso2' => $schema->string()
                ->description('ISO 3166-1 alpha-2 country code (2 letters, e.g. "SA", "JO", "AE").')
                ->required(),
            'name_ar' => $schema->string()
                ->description('Arabic country name (e.g. "السعودية").')
                ->required(),
            'name_en' => $schema->string()
                ->description('English country name (e.g. "Saudi Arabia").')
                ->required(),
            'sort_order' => $schema->integer()
                ->min(0)
                ->description('Optional display order. Appended to the end when omitted.'),
            'is_active' => $schema->boolean()
                ->description('Whether the country page is visible publicly (defaults to true).'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return AbroadRules::storeCountry();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);

        return $this->attempt(function () use ($data, $context) {
            $country = app(AbroadService::class)->createCountry(Actor::fromAgent($context), $data);

            return Response::structured([
                'created' => true,
                'country' => app(AbroadPresenter::class)->country($country),
            ]);
        });
    }
}
