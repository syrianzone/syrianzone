<?php

namespace App\Support\ApiDocs;

use App\Http\Responses\Envelope;
use Dedoc\Scramble\Infer\Extensions\Event\StaticMethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\StaticMethodReturnTypeExtension;
use Dedoc\Scramble\Support\Type\ArrayItemType_;
use Dedoc\Scramble\Support\Type\ArrayType;
use Dedoc\Scramble\Support\Type\Generic;
use Dedoc\Scramble\Support\Type\IntegerType;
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
 * shape directly. For make(), `data` is the type of the first argument, and
 * `included` and `meta` (optional, present only when non-empty) the types of
 * theirs. For paginated(), `data` is a list of the paginator's items and
 * `meta.pagination` its position.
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
        return match ($event->getName()) {
            'make' => $this->made($event),
            'paginated' => $this->paginated($event),
            default => null,
        };
    }

    /** Envelope::make(): `data` is the first argument's type. */
    private function made(StaticMethodCallEvent $event): Type
    {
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

    /**
     * Envelope::paginated(): `data` is a list of the paginator's items and
     * `meta.pagination` its position. The paginator's own keys, kept beside
     * `data` for one release, are left out like `legacy`.
     */
    private function paginated(StaticMethodCallEvent $event): Type
    {
        $page = $event->getArg('page', 0, new UnknownType);
        $item = $page instanceof Generic && $page->templateTypes !== []
            ? $page->templateTypes[array_key_last($page->templateTypes)]
            : new UnknownType;

        $meta = [new ArrayItemType_('pagination', new KeyedArrayType([
            new ArrayItemType_('current_page', new IntegerType),
            new ArrayItemType_('last_page', new IntegerType),
            new ArrayItemType_('per_page', new IntegerType),
            new ArrayItemType_('total', new IntegerType),
        ]))];

        $extra = $event->getArg('meta', 2, new KeyedArrayType);
        if ($extra instanceof KeyedArrayType) {
            array_push($meta, ...$extra->items);
        }

        $items = [
            new ArrayItemType_('data', new ArrayType($item)),
            new ArrayItemType_('meta', new KeyedArrayType($meta)),
        ];

        $included = $event->getArg('included', 1, new KeyedArrayType);
        if (! $this->isEmptyArray($included)) {
            $items[] = new ArrayItemType_('included', $included, isOptional: true);
        }

        return new Generic(JsonResponse::class, [new KeyedArrayType($items), new LiteralIntegerType(200), new ArrayType]);
    }

    private function isEmptyArray(Type $type): bool
    {
        return $type instanceof KeyedArrayType && $type->items === [];
    }
}
