<?php

namespace App\Support\ApiDocs;

use App\Exceptions\DomainActionException;
use Dedoc\Scramble\Extensions\ExceptionToResponseExtension;
use Dedoc\Scramble\Support\Generator\Response;
use Dedoc\Scramble\Support\Generator\Schema;
use Dedoc\Scramble\Support\Generator\Types\ObjectType as OpenApiObject;
use Dedoc\Scramble\Support\Generator\Types\StringType;
use Dedoc\Scramble\Support\Type\Generic;
use Dedoc\Scramble\Support\Type\Literal\LiteralIntegerType;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\Type;

/**
 * Documents a service refusal (a DomainActionException) the way the global
 * handler answers it: its status, and a `{message}` saying why.
 *
 * A refusal's status lives in the exception's `kind`, not its class, so a
 * service states it in the tag: `@throws PromiseActionException<409> when
 * voting has closed`. Scramble carries a service method's `@throws` up to every
 * endpoint that calls it. A bare `@throws PromiseActionException` has no status
 * and is not documented. tests/Feature/Tooling/RefusalDocsTest.php checks that
 * every stated status is one the class can produce.
 */
final class RefusalToResponse extends ExceptionToResponseExtension
{
    public function shouldHandle(Type $type): bool
    {
        return $type instanceof ObjectType && $type->isInstanceOf(DomainActionException::class);
    }

    public function toResponse(Type $type): ?Response
    {
        $status = $type instanceof Generic ? ($type->templateTypes[0] ?? null) : null;
        if (! $status instanceof LiteralIntegerType) {
            return null;
        }

        $message = (new StringType)->setDescription('Why the request was refused. User-facing refusals are in Arabic; refusals that only admin tools and agents meet may be in English.');

        return Response::make($status->value)
            ->setDescription('Refused by a rule of the module')
            ->setContent('application/json', Schema::fromType((new OpenApiObject)->addProperty('message', $message)->setRequired(['message'])));
    }
}
