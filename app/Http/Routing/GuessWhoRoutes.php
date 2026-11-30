<?php

namespace App\Http\Routing;

use App\Http\Controllers\GuessWhoController;
use Illuminate\Support\Facades\Route;

/**
 * The Guess Who JSON endpoints: one definition, mounted twice. routes/api.php
 * mounts the canonical tree under /api/v1/guesswho (in the `api` group, owning
 * the route names); routes/web.php mounts the older /guesswho paths the game
 * page still calls. Only the per-room segments differ: the canonical tree says
 * rooms/actions, the legacy one room/action.
 */
final class GuessWhoRoutes
{
    public static function register(string $room, string $action, ?string $namePrefix): void
    {
        $name = fn (string $suffix): ?string => $namePrefix === null ? null : $namePrefix.$suffix;

        Route::post('/rooms', [GuessWhoController::class, 'createRoom'])
            ->middleware('throttle:10,1')
            ->name($name('rooms.store'));
        Route::post("/{$room}/{roomCode}/join", [GuessWhoController::class, 'joinRoom'])
            ->middleware('throttle:30,1')
            ->name($name('rooms.join'));
        // The game's own moves go over Reverb.
        Route::post("/{$room}/{roomCode}/{$action}", [GuessWhoController::class, 'action'])
            ->middleware('throttle:120,1')
            ->name($name('rooms.actions.store'));
        Route::get("/{$room}/{roomCode}/state", [GuessWhoController::class, 'state'])
            ->middleware('throttle:60,1')
            ->name($name('rooms.state'));
        Route::post('/broadcasting/auth', [GuessWhoController::class, 'authenticateBroadcasting'])
            ->middleware('throttle:30,1')
            ->name($name('broadcasting.auth'));
    }
}
