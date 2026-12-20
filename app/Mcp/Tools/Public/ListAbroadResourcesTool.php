<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\Abroad\AbroadDirectory;
use App\Services\Abroad\AbroadRules;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-abroad-resources')]
#[Title('List Resources for Syrians Abroad')]
#[Description(
    'List verified sources for Syrians living abroad, per host country: Syrian missions, host-country '
    .'official bodies, UN and international organisations, legal-aid NGOs, media and data. Each record '
    .'names who runs it, what it is, its languages and the date its link was last checked; it never states '
    .'a rule, fee or deadline. country=global lists the resources that apply in every country.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListAbroadResourcesTool extends PublicTool
{
    protected ?int $defaultLimit = 100;

    public function schema(JsonSchema $schema): array
    {
        return [
            'country' => $schema->string()
                ->description('Host country slug (turkey, germany, netherlands, lebanon, france, united-kingdom, sweden) or global.'),
            'kind' => $schema->string()
                ->enum(AbroadRules::kinds())
                ->description('Optional: mission, syrian_gov, host_gov, international, ngo, media, data.'),
            'topic' => $schema->string()
                ->enum(AbroadRules::topics())
                ->description('Optional topic key, e.g. consular, residence, return, legal_aid, education, missing_persons.'),
            'language' => $schema->string()
                ->enum(AbroadRules::languages())
                ->description('Optional language code a resource must be available in, e.g. ar.'),
            'q' => $schema->string()
                ->description('Optional Arabic or English search text.'),
            'limit' => $this->limitField($schema, 'resources'),
            'offset' => $this->offsetField($schema, 'resources'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return AbroadRules::publicResourceIndex();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $directory = app(AbroadDirectory::class);
        $all = $directory->search($this->validated($request));
        [$resources, $total, $truncated] = $this->sliceBounded($all, $request);

        return Response::structured([
            'countries' => $directory->countries(),
            'total' => $total,
            'count' => count($resources),
            'truncated' => $truncated,
            'resources' => $resources,
        ]);
    }
}
