<?php

namespace App\Support\ApiDocs;

use Dedoc\Scramble\Infer\Extensions\Event\MethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\MethodReturnTypeExtension;
use Dedoc\Scramble\PhpDoc\PhpDocTypeHelper;
use Dedoc\Scramble\Support\PhpDoc;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\Type;
use PHPStan\PhpDocParser\Ast\Type\TypeNode;
use ReflectionMethod;
use Throwable;

/**
 * Trusts a service method's documented array shape over Scramble's guess.
 *
 * Scramble infers what a method returns by reading its body, and loses the
 * thread on loops that patch an array in place or on `+` unions, which
 * documents some fields with the wrong type. When an App\Services method
 * already states its exact shape (`@return array{...}` or
 * `@return list<array{...}>`), that statement is the contract, so it wins.
 * Looser annotations (`array<string, mixed>`) carry less than the inferred
 * type and are left to inference.
 *
 * tests/Feature/Tooling/ApiContractTest.php checks the result against real
 * responses, so a shape that drifts from the code fails a test.
 */
final class DocumentedArrayShapeExtension implements MethodReturnTypeExtension
{
    public function shouldHandle(ObjectType $type): bool
    {
        return str_starts_with($type->name, 'App\\Services\\');
    }

    public function getMethodReturnType(MethodCallEvent $event): ?Type
    {
        $node = $this->documentedShape($event->methodDefiningClassName ?? $event->getInstance()->name, $event->getName());

        return $node === null ? null : PhpDocTypeHelper::toType($node);
    }

    private function documentedShape(string $class, string $method): ?TypeNode
    {
        try {
            $docComment = (new ReflectionMethod($class, $method))->getDocComment();
        } catch (Throwable) {
            return null;
        }

        if ($docComment === false) {
            return null;
        }

        $type = PhpDoc::parse($docComment)->getReturnTagValues()[0]->type ?? null;

        return $type !== null && str_contains((string) $type, 'array{') ? $type : null;
    }
}
