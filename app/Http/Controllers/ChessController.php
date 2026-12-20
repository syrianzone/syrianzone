<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Chess\ChessGames;
use App\Services\Chess\ChessPresenter;
use App\Services\Chess\ChessRequestRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The online «شطرنج» JSON API (/api/v1/chess). Every rule lives in
 * App\Services\Chess\ChessGames; this maps requests onto it and answers the
 * ChessGame / ChessPlayer shapes of ChessPresenter.
 */
class ChessController extends Controller
{
    public function __construct(
        private readonly ChessGames $games,
        private readonly ChessPresenter $presenter,
    ) {}

    /** The signed-in account's chess player (null before it picks a handle) and its waiting and active games. */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        return Envelope::make([
            'player' => $this->games->me($user),
            'games' => $this->presenter->games($this->games->openGamesOf($user)),
        ]);
    }

    /** Pick or change the public handle the account plays under (shared with «الأربعة تربح»). */
    public function updateMe(Request $request): JsonResponse
    {
        $data = $request->validate(ChessRequestRules::handle(), ChessRequestRules::handleMessages());

        return Envelope::make(['player' => $this->games->setHandle($request->user(), $data['handle'])]);
    }

    /** Open games anyone signed in can join, newest first (at most 30). */
    public function lobby(): JsonResponse
    {
        return Envelope::make($this->presenter->games($this->games->lobby()));
    }

    /** Match an opponent at this pace or wait for one for up to 60 seconds. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(ChessRequestRules::create());

        $game = $this->games->create($request->user(), $data['pace'], $data['colour'] ?? 'random');

        return Envelope::make($this->presenter->game($game), 201);
    }

    /** One game, for players and spectators alike. */
    public function show(string $code): JsonResponse
    {
        return Envelope::make($this->presenter->game($this->games->show($code)));
    }

    public function join(Request $request, string $code): JsonResponse
    {
        return Envelope::make($this->presenter->game($this->games->join($request->user(), $code)));
    }

    /** Play a move: `move` in UCI (e2e4, e7e8q) and `ply`, the number of moves the client saw. */
    public function move(Request $request, string $code): JsonResponse
    {
        $data = $request->validate(ChessRequestRules::move());

        $game = $this->games->move($request->user(), $code, (string) $data['move'], (int) $data['ply']);

        return Envelope::make($this->presenter->game($game));
    }

    public function resign(Request $request, string $code): JsonResponse
    {
        return Envelope::make($this->presenter->game($this->games->resign($request->user(), $code)));
    }

    /** Offer, accept or decline a draw (`action`). */
    public function draw(Request $request, string $code): JsonResponse
    {
        $data = $request->validate(ChessRequestRules::draw());

        return Envelope::make($this->presenter->game($this->games->draw($request->user(), $code, $data['action'])));
    }

    /** Withdraw a game nobody joined yet (its creator only). */
    public function cancel(Request $request, string $code): JsonResponse
    {
        return Envelope::make($this->presenter->game($this->games->cancel($request->user(), $code)));
    }

    /** Rated players, best first, 50 a page. */
    public function leaderboard(Request $request): JsonResponse
    {
        $data = $request->validate(ChessRequestRules::leaderboard());
        $page = (int) ($data['page'] ?? 1);

        $board = $this->games->leaderboard($page);
        $perPage = ChessGames::LEADERBOARD_PER_PAGE;
        $total = $board['total'];

        return Envelope::make($board['players'], meta: [
            'pagination' => [
                'current_page' => $page,
                'last_page' => (int) max(1, (int) ceil($total / $perPage)),
                'per_page' => $perPage,
                'total' => $total,
            ],
        ]);
    }

    /** A public profile and the player's last 20 finished games. */
    public function player(string $handle): JsonResponse
    {
        return Envelope::make($this->games->profile($handle));
    }
}
