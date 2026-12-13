<?php

namespace App\Http\Controllers;

use App\Services\Arbaa\ArbaaGames;
use App\Services\Arbaa\ArbaaPresenter;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The online «الأربعة تربح» pages: a game, the leaderboard and a player's
 * profile. They load with the same shapes the API answers. An unknown game
 * or handle is refused with a 404 refusal, which bootstrap/app.php renders as
 * the site's 404 page.
 */
class ArbaaPageController extends Controller
{
    public function __construct(
        private readonly ArbaaGames $games,
        private readonly ArbaaPresenter $presenter,
    ) {}

    public function play(string $code): Response
    {
        return Inertia::render('Games/Arbaa/Online', [
            'game' => $this->presenter->game($this->games->show($code)),
        ]);
    }

    public function leaderboard(): Response
    {
        return Inertia::render('Games/Arbaa/Leaderboard', [
            'players' => $this->games->leaderboard(1, 100)['players'],
        ]);
    }

    public function player(string $handle): Response
    {
        return Inertia::render('Games/Arbaa/Player', $this->games->profile($handle));
    }
}
