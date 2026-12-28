<?php

namespace App\Http\Controllers;

use App\Support\GameApps;
use Illuminate\Http\JsonResponse;

class GameAppController extends Controller
{
    /** The web app manifest of one game, under the game's own path. */
    public function manifest(string $game): JsonResponse
    {
        $app = GameApps::at("/games/{$game}") ?? abort(404);

        return response()
            ->json(GameApps::manifest($app), options: JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
            ->header('Content-Type', 'application/manifest+json')
            ->header('Cache-Control', 'public, max-age=3600');
    }
}
