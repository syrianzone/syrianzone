<?php

namespace App\Mcp\Tools\Public;

use App\Exceptions\UpstreamUnavailable;
use App\Mcp\Tools\PublicTool;
use App\Services\Answers\AnswersRules;
use App\Services\Answers\AnswersService;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('get-answers')]
#[Title('Get Newest Community Q&A Questions')]
#[Description(
    'Fetch the newest questions from the Syrian Zone Q&A community (answers.syrian.zone), '
    .'bounded by limit (1-20, default 8).'
)]
#[IsReadOnly]
#[IsIdempotent]
class GetAnswersTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'limit' => $schema->integer()
                ->min(1)
                ->max(AnswersRules::MAX_LIMIT)
                ->default(8)
                ->description('Maximum questions to return (1-20, default 8).'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return AnswersRules::index();
    }

    protected function messages(): array
    {
        return AnswersRules::indexMessages();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $limit = (int) ($validated['limit'] ?? 8);

        try {
            $items = app(AnswersService::class)->newest($limit);
        } catch (UpstreamUnavailable) {
            return Response::error('Community answers service is temporarily unavailable.');
        }

        return Response::structured([
            'count' => count($items),
            'questions' => $items,
        ]);
    }
}
