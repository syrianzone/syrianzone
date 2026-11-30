<?php

namespace App\Support\ApiDocs;

use App\Services\GuessWho\GuessWhoRooms;
use Dedoc\Scramble\Infer\Extensions\Event\MethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\MethodReturnTypeExtension;
use Dedoc\Scramble\Support\Type\FunctionLikeType;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\Type;

/**
 * Types a service method that runs a callback (in a transaction, against a
 * locked row) as whatever the callback returns, the way Scramble already types
 * `DB::transaction(fn () => ...)`. Without it, a controller that hands its
 * response-building closure to such a method loses every documented answer.
 */
final class CallbackResultExtension implements MethodReturnTypeExtension
{
    /** Class => method => [parameter name, position] of the callback. */
    private const METHODS = [
        GuessWhoRooms::class => ['withLockedRoom' => ['move', 1]],
    ];

    public function shouldHandle(ObjectType $type): bool
    {
        return isset(self::METHODS[$type->name]);
    }

    public function getMethodReturnType(MethodCallEvent $event): ?Type
    {
        $callback = self::METHODS[$event->getInstance()->name][$event->getName()] ?? null;
        if ($callback === null) {
            return null;
        }

        $type = $event->getArg($callback[0], $callback[1]);

        return $type instanceof FunctionLikeType ? $type->getReturnType() : null;
    }
}
