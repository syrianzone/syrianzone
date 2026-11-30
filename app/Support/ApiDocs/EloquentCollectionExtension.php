<?php

namespace App\Support\ApiDocs;

use Dedoc\Scramble\Infer\AutoResolvingArgumentTypeBag;
use Dedoc\Scramble\Infer\Extensions\Event\MethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\MethodReturnTypeExtension;
use Dedoc\Scramble\Infer\Services\ReferenceTypeResolver;
use Dedoc\Scramble\Support\Type\Generic;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\Reference\MethodCallReferenceType;
use Dedoc\Scramble\Support\Type\Type;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Support\Collection;

/**
 * Types a call on an Eloquent collection as the same call on a plain
 * collection of the same models.
 *
 * An Eloquent collection names its item type `TModel`; the plain collection
 * it extends names it `TValue`, and most methods (`all`, `values`, `filter`,
 * `map`'s callback) are declared there. Scramble does not always carry the
 * model type across that rename: which definition it picked depended on the
 * order the controllers were analysed in, and with some orders
 * `->map(...)->all()` came back as a list of an unbound `TValue`, documented
 * as a list of strings (40 operations at once, none of them edited).
 *
 * A plain `Collection<TKey, Model>` has no rename to lose, so the call is
 * handed to Scramble again on that type and resolves the same way every time.
 * For a response the two collections are the same thing: a list.
 */
final class EloquentCollectionExtension implements MethodReturnTypeExtension
{
    /** Methods whose result is a collection, a list or an item of the same models. */
    private const METHODS = [
        'all', 'values', 'map', 'filter', 'reject', 'take', 'skip', 'slice', 'reverse',
        'sortBy', 'sortByDesc', 'unique', 'keyBy', 'first', 'last', 'toBase',
    ];

    public function shouldHandle(ObjectType $type): bool
    {
        return $type->name === EloquentCollection::class;
    }

    public function getMethodReturnType(MethodCallEvent $event): ?Type
    {
        $instance = $event->getInstance();

        if (! in_array($event->getName(), self::METHODS, true) || ! $instance instanceof Generic || count($instance->templateTypes) !== 2) {
            return null;
        }

        $arguments = $event->arguments;

        return ReferenceTypeResolver::getInstance()->resolve($event->scope, new MethodCallReferenceType(
            new Generic(Collection::class, array_values($instance->templateTypes)),
            $event->getName(),
            // Unresolved, so a callback is typed against the item it is called
            // with rather than on its own.
            $arguments instanceof AutoResolvingArgumentTypeBag ? $arguments->allUnresolved() : $arguments->all(),
        ));
    }
}
