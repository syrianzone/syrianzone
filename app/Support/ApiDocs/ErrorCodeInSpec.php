<?php

namespace App\Support\ApiDocs;

use App\Http\Middleware\ApiErrorShape;
use Dedoc\Scramble\Support\Generator\Combined\AnyOf;
use Dedoc\Scramble\Support\Generator\MediaType;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\Response;
use Dedoc\Scramble\Support\Generator\Schema;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;
use Dedoc\Scramble\Support\Generator\Types\StringType;
use Dedoc\Scramble\Support\Generator\Types\Type;

/**
 * Documents the `code` every /api error carries (ApiErrorShape).
 *
 * The middleware adds it after the endpoint has answered, where Scramble
 * cannot see it, so each documented error body gets it here: on the shared
 * error responses and on every operation's own 4xx and 5xx.
 */
final class ErrorCodeInSpec
{
    public function __invoke(OpenApi $openApi): void
    {
        foreach ($openApi->components->responses as $response) {
            if ($response instanceof Response) {
                $this->document($response);
            }
        }

        foreach ($openApi->paths as $path) {
            foreach ($path->operations as $operation) {
                foreach ($operation->responses ?? [] as $response) {
                    if ($response instanceof Response) {
                        $this->document($response);
                    }
                }
            }
        }
    }

    private function document(Response $response): void
    {
        $status = (int) $response->code;
        if ($status < 400) {
            return;
        }

        $content = $response->content['application/json'] ?? null;
        $schema = $content instanceof MediaType ? $content->schema : $content;

        if ($schema instanceof Schema) {
            $this->addCode($schema->type, $status);
        }
    }

    private function addCode(Type $type, int $status): void
    {
        if ($type instanceof AnyOf) {
            foreach ($type->items as $item) {
                if ($item instanceof Type) {
                    $this->addCode($item, $status);
                }
            }

            return;
        }

        if (! $type instanceof ObjectType || ! $type->hasProperty('message') || $type->hasProperty('code')) {
            return;
        }

        $code = (new StringType)->setDescription('The kind of error, by status. Switch on this, not on `message`.');
        if (isset(ApiErrorShape::STATUSES[$status])) {
            $code->enum([ApiErrorShape::STATUSES[$status][0]]);
        }

        $type->addProperty('code', $code);
        $type->addRequired(['code']);
    }
}
