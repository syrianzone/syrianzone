<?php

namespace App\Http\Controllers;

use App\Services\Cards\CardPresenter;
use App\Services\Cards\CardTables;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The online «طرنيب» and «تركس» pages: a table, the leaderboard and a
 * player's profile, with the shapes the API answers. A table page carries the
 * signed-in viewer's own hand only. An unknown table or handle is a 404
 * refusal, which bootstrap/app.php renders as the site's 404 page.
 */
class CardPageController extends Controller
{
    public function __construct(
        private readonly CardTables $tables,
        private readonly CardPresenter $presenter,
    ) {}

    public function play(Request $request, string $code): Response
    {
        $game = self::game($request);

        return Inertia::render('Games/Cards/Online', [
            'table' => $this->presenter->table($this->tables->show($game, $code), $request->user()?->id),
        ]);
    }

    public function leaderboard(Request $request): Response
    {
        $game = self::game($request);

        return Inertia::render('Games/Cards/Leaderboard', [
            'game' => $game,
            'players' => $this->tables->leaderboard($game, 1, 100)['players'],
        ]);
    }

    public function player(Request $request, string $handle): Response
    {
        $game = self::game($request);

        return Inertia::render('Games/Cards/Player', ['game' => $game, ...$this->tables->profile($game, $handle)]);
    }

    /** The game is a route default (routes/web.php registers each game's paths). */
    private static function game(Request $request): string
    {
        return (string) $request->route('game');
    }
}
