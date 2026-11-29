<?php

namespace App\Support\ApiDocs;

use App\Http\Responses\Envelope;
use Dedoc\Scramble\Infer\Extensions\Event\StaticMethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\StaticMethodReturnTypeExtension;
use Dedoc\Scramble\Support\Type\ArrayItemType_;
use Dedoc\Scramble\Support\Type\ArrayType;
use Dedoc\Scramble\Support\Type\Generic;
use Dedoc\Scramble\Support\Type\KeyedArrayType;
use Dedoc\Scramble\Support\Type\Literal\LiteralIntegerType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\UnknownType;
use Illuminate\Http\JsonResponse;

/**
 * Teaches Scramble the shape Envelope::make() returns.
 *
 * Scramble cannot follow the body Envelope builds at run time, so every
 * enveloped endpoint documented as an untyped object. This gives it the
 * shape directly: `data` is the type of the first argument, and `included`
 * and `meta` (optional, present only when non-empty) the types of theirs.
 *
 * The `legacy` keys are left out on purpose: they are the deprecated shape,
 * kept for one release while clients move, and not part of the contract.
 */
final class EnvelopeTypeExtension implements StaticMethodReturnTypeExtension
{
    public function shouldHandle(string $name): bool
    {
        return $name === Envelope::class;
    }

    public function getStaticMethodReturnType(StaticMethodCallEvent $event): ?Type
    {
        if ($event->getName() !== 'make') {
            return null;
        }

        $items = [new ArrayItemType_('data', $event->getArg('data', 0, new UnknownType))];

        foreach (['included' => 2, 'meta' => 3] as $key => $position) {
            $type = $event->getArg($key, $position, new KeyedArrayType);

            if (! $this->isEmptyArray($type)) {
                $items[] = new ArrayItemType_($key, $type, isOptional: true);
            }
        }

        return new Generic(JsonResponse::class, [
            new KeyedArrayType($items),
            $event->getArg('status', 1, new LiteralIntegerType(200)),
            new ArrayType,
        ]);
    }

    private function isEmptyArray(Type $type): bool
    {
        return $type instanceof KeyedArrayType && $type->items === [];
    }
}
