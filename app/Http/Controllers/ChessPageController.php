<?php

namespace App\Http\Controllers;

use App\Services\Chess\ChessGames;
use App\Services\Chess\ChessPresenter;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The online «شطرنج» pages: a game, the leaderboard and a player's profile.
 * They load with the same shapes the API answers. An unknown game or handle
 * is refused with a 404 refusal, which bootstrap/app.php renders as the
 * site's 404 page.
 */
class ChessPageController extends Controller
{
    public function __construct(
        private readonly ChessGames $games,
        private readonly ChessPresenter $presenter,
    ) {}

    public function play(string $code): Response
    {
        return Inertia::render('Games/Chess/Online', [
            'game' => $this->presenter->game($this->games->show($code)),
        ]);
    }

    public function jolani(Request $request, ?string $code = null): Response
    {
        $game = $code === null ? null : $this->presenter->game($this->games->show($code));
        SeoMeta::override($request, [
            'title' => 'شطرنج الجولاني | Syrian Zone',
            'description' => 'نسخة ساخرة من الشطرنج مع تعليقات فريق القصر على النقلات.',
            'robots' => 'noindex, follow',
        ]);

        return Inertia::render('Games/Chess/Jolani', ['game' => $game]);
    }

    public function leaderboard(): Response
    {
        return Inertia::render('Games/Chess/Leaderboard', [
            'players' => $this->games->leaderboard(1, 100)['players'],
        ]);
    }

    public function player(string $handle): Response
    {
        return Inertia::render('Games/Chess/Player', $this->games->profile($handle));
    }
}
