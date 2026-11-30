<?php

namespace App\Support\ApiDocs;

use App\Http\Controllers\TransitAdminController;
use App\Services\GuessWho\GuessWhoRooms;
use Dedoc\Scramble\Infer\Extensions\Event\MethodCallEvent;
use Dedoc\Scramble\Infer\Extensions\MethodReturnTypeExtension;
use Dedoc\Scramble\Support\Type\ArrayItemType_;
use Dedoc\Scramble\Support\Type\ArrayType;
use Dedoc\Scramble\Support\Type\FunctionLikeType;
use Dedoc\Scramble\Support\Type\Generic;
use Dedoc\Scramble\Support\Type\KeyedArrayType;
use Dedoc\Scramble\Support\Type\Literal\LiteralIntegerType;
use Dedoc\Scramble\Support\Type\ObjectType;
use Dedoc\Scramble\Support\Type\StringType;
use Dedoc\Scramble\Support\Type\Type;
use Dedoc\Scramble\Support\Type\Union;
use Illuminate\Http\JsonResponse;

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
        // Its `respond()` runs the write, then hands the result to `success`.
        TransitAdminController::class => ['respond' => ['success', 2]],
    ];

    /** Class => method => [status, string keys] of the failure it answers itself. */
    private const FAILURES = [
        TransitAdminController::class => ['respond' => [500, ['message', 'error']]],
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
        if (! $type instanceof FunctionLikeType) {
            return null;
        }

        $failure = self::FAILURES[$event->getInstance()->name][$event->getName()] ?? null;

        return $failure === null
            ? $type->getReturnType()
            : Union::wrap([$type->getReturnType(), $this->failure($failure)]);
    }

    /**
     * The JSON answer of a method that also catches an unexpected failure.
     *
     * @param  array{int, list<string>}  $failure  the status and the body's string keys
     */
    private function failure(array $failure): Type
    {
        return new Generic(JsonResponse::class, [
            new KeyedArrayType(array_map(fn (string $key) => new ArrayItemType_($key, new StringType), $failure[1])),
            new LiteralIntegerType($failure[0]),
            new ArrayType,
        ]);
    }
}
