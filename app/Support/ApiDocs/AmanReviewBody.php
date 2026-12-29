<?php

namespace App\Support\ApiDocs;

use Dedoc\Scramble\Support\Generator\Combined\AnyOf;
use Dedoc\Scramble\Support\Generator\MediaType;
use Dedoc\Scramble\Support\Generator\Operation;
use Dedoc\Scramble\Support\Generator\RequestBodyObject;
use Dedoc\Scramble\Support\Generator\Schema;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;
use Dedoc\Scramble\Support\RouteInfo;

final class AmanReviewBody
{
    public function __invoke(Operation $operation, RouteInfo $routeInfo): void
    {
        $body = $operation->requestBodyObject;
        if ($routeInfo->route->getName() !== 'api.v1.admin.aman-links.update' || ! $body instanceof RequestBodyObject) {
            return;
        }

        $content = $body->content['application/json'] ?? null;
        $schema = $content instanceof MediaType ? $content->schema : $content;
        if (! $schema instanceof Schema || ! $schema->type instanceof ObjectType) {
            return;
        }

        $published = clone $schema->type;
        $published->properties['status'] = (clone $published->properties['status'])->enum(['published']);
        $published->properties['category'] = (clone $published->properties['category'])->nullable(false);
        $published->properties['public_note'] = (clone $published->properties['public_note'])->nullable(false)->setMin(1);
        $published->addRequired(['category', 'public_note']);

        $dismissed = clone $schema->type;
        $dismissed->properties['status'] = (clone $dismissed->properties['status'])->enum(['dismissed']);

        $schema->type = (new AnyOf)->setItems([$published, $dismissed]);
    }
}
