<?php

namespace App\Support\ApiDocs;

use Dedoc\Scramble\Infer\Extensions\Event\StaticMethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\StaticMethodReturnTypeExtension;
use Dedoc\Scramble\Support\Type\Type;

/**
 * The static-call twin of DocumentedArrayShapeExtension: a static App\Services
 * or App\Models method that documents a complete shape is trusted the same way.
 * Scramble routes `Foo::bar()` to static extensions only, so without this one a
 * static helper's shape is lost to inference (a cached closure reads as
 * `list<string>`, for example).
 */
final class DocumentedStaticArrayShapeExtension implements StaticMethodReturnTypeExtension
{
    public function shouldHandle(string $name): bool
    {
        return str_starts_with($name, 'App\\Services\\') || str_starts_with($name, 'App\\Models\\');
    }

    public function getStaticMethodReturnType(StaticMethodCallEvent $event): ?Type
    {
        return DocumentedArrayShapeExtension::documentedType($event->getCallee(), $event->getName());
    }
}
