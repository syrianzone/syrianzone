<?php

namespace App\Support\ApiDocs;

use App\Support\JsonMap;
use Dedoc\Scramble\Infer\Extensions\Event\StaticMethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\StaticMethodReturnTypeExtension;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\UnknownType;

/**
 * Documents JsonMap::of($map) as the map it wraps: the empty-map case only
 * changes `[]` to `{}`, which is the same JSON type the map already is.
 */
final class JsonMapTypeExtension implements StaticMethodReturnTypeExtension
{
    public function shouldHandle(string $name): bool
    {
        return $name === JsonMap::class;
    }

    public function getStaticMethodReturnType(StaticMethodCallEvent $event): ?Type
    {
        return $event->getName() === 'of' ? $event->getArg('map', 0, new UnknownType) : null;
    }
}
