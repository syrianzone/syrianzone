<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\Jobs\JobDirectory;
use App\Services\Jobs\JobRules;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-jobs')]
#[Title('List Open Syrian Jobs')]
#[Description(
    'List open, active job listings in Syria and for Syrians (public sector, international organizations, NGOs, '
    .'and remote roles) from /jobs, ordered soonest deadline first. Filter optionally by governorate (including '
    .'"abroad" and "remote"), field, org_type, employment_type, or Arabic/English search query q.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListJobsTool extends PublicTool
{
    protected ?int $defaultLimit = 100;

    public function schema(JsonSchema $schema): array
    {
        return [
            'governorate' => $schema->string()
                ->enum([...JobRules::governorates(), 'abroad', 'remote'])
                ->description('Optional governorate slug (e.g. "damascus", "aleppo"), "abroad", or "remote".')
                ->nullable(),

            'field' => $schema->string()
                ->enum(JobRules::fields())
                ->description('Optional job field key filter.')
                ->nullable(),

            'org_type' => $schema->string()
                ->enum(JobRules::orgTypes())
                ->description('Optional organization type key filter.')
                ->nullable(),

            'employment_type' => $schema->string()
                ->enum(JobRules::employmentTypes())
                ->description('Optional employment type key filter.')
                ->nullable(),

            'q' => $schema->string()
                ->description('Optional Arabic or English search text.')
                ->nullable(),

            'limit' => $this->limitField($schema, 'jobs'),
            'offset' => $this->offsetField($schema, 'jobs'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return JobRules::publicIndex();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $directory = app(JobDirectory::class);
        $all = $directory->search($this->validated($request));
        [$jobs, $total, $truncated] = $this->sliceBounded($all, $request);

        return Response::structured([
            'checked_at' => $directory->checkedAt(),
            'total' => $total,
            'count' => count($jobs),
            'truncated' => $truncated,
            'jobs' => $jobs,
        ]);
    }
}
