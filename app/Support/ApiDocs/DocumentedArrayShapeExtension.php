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
 * documents some fields with the wrong type. When an App\Services or
 * App\Models method
 * already states its exact shape (`@return array{...}` or
 * `@return list<array{...}>`) with every field typed, that statement is the
 * contract, so it wins. A shape with any loose part (`mixed`, a bare
 * `array`) and looser annotations (`array<string, mixed>`) carry less than
 * the inferred type and are left to inference.
 *
 * tests/Feature/Tooling/ApiContractTest.php checks the result against real
 * responses, so a shape that drifts from the code fails a test.
 */
final class DocumentedArrayShapeExtension implements MethodReturnTypeExtension
{
    public function shouldHandle(ObjectType $type): bool
    {
        return str_starts_with($type->name, 'App\\Services\\') || str_starts_with($type->name, 'App\\Models\\');
    }

    public function getMethodReturnType(MethodCallEvent $event): ?Type
    {
        return self::documentedType($event->methodDefiningClassName ?? $event->getInstance()->name, $event->getName());
    }

    /**
     * The method's documented return type, when it is a complete shape.
     */
    public static function documentedType(string $class, string $method): ?Type
    {
        $node = self::documentedShape($class, $method);

        return $node === null ? null : PhpDocTypeHelper::toType($node);
    }

    private static function documentedShape(string $class, string $method): ?TypeNode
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

        return $type !== null && self::isCompleteShape((string) $type) ? $type : null;
    }

    /**
     * An array shape, or a list or map of typed values (`list<string>`), that
     * types every field down to the leaves. One loose
     * part (`mixed`, a bare `array`, `object`) and the documented shape would
     * carry less than inference does for that part, so the method is left to
     * inference as a whole.
     */
    public static function isCompleteShape(string $type): bool
    {
        $shaped = str_contains($type, 'array{') || preg_match('/^(list|array)</', $type) === 1;

        return $shaped && preg_match('/\b(mixed|object|iterable)\b|\barray\b(?![<{])/', $type) !== 1;
    }
}
