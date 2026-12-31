<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Arbaa\ArbaaGames;
use App\Services\Arbaa\ArbaaPresenter;
use App\Services\Arbaa\ArbaaRequestRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The online «الأربعة تربح» JSON API (/api/v1/arbaa). Every rule lives in
 * App\Services\Arbaa\ArbaaGames; this maps requests onto it and answers the
 * ArbaaGame / ArbaaPlayer shapes of ArbaaPresenter.
 */
class ArbaaController extends Controller
{
    public function __construct(
        private readonly ArbaaGames $games,
        private readonly ArbaaPresenter $presenter,
    ) {}

    /** The signed-in account's handle (null before it picks one) and its waiting and active games. */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user();
        $player = $this->games->playerOf($user);

        return Envelope::make([
            'player' => $player === null ? null : $this->presenter->player($player, $this->games->rankOf($player)),
            'games' => $this->presenter->games($this->games->openGamesOf($user)),
        ]);
    }

    /** Pick or change the public handle the account plays under. */
    public function updateMe(Request $request): JsonResponse
    {
        $data = $request->validate(ArbaaRequestRules::handle(), ArbaaRequestRules::handleMessages());

        $player = $this->games->setHandle($request->user(), $data['handle']);

        return Envelope::make(['player' => $this->presenter->player($player, $this->games->rankOf($player))]);
    }

    /** Open games anyone signed in can join, newest first (at most 30). */
    public function lobby(): JsonResponse
    {
        return Envelope::make($this->presenter->games($this->games->lobby()));
    }

    /** Open a game; the creator moves first. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(ArbaaRequestRules::create());

        return Envelope::make($this->presenter->game($this->games->create($request->user(), $data['pace'])), 201);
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

    /** Drop a disc: `column` 0-6 and `ply`, the number of moves the client saw. */
    public function move(Request $request, string $code): JsonResponse
    {
        $data = $request->validate(ArbaaRequestRules::move());

        $game = $this->games->move($request->user(), $code, (int) $data['column'], (int) $data['ply']);

        return Envelope::make($this->presenter->game($game));
    }

    public function resign(Request $request, string $code): JsonResponse
    {
        return Envelope::make($this->presenter->game($this->games->resign($request->user(), $code)));
    }

    /** Withdraw a game nobody joined yet (its creator only). */
    public function cancel(Request $request, string $code): JsonResponse
    {
        return Envelope::make($this->presenter->game($this->games->cancel($request->user(), $code)));
    }

    /** Rated players, best first, 50 a page. */
    public function leaderboard(Request $request): JsonResponse
    {
        $data = $request->validate(ArbaaRequestRules::leaderboard());
        $page = (int) ($data['page'] ?? 1);

        $board = $this->games->leaderboard($page);
        $perPage = ArbaaGames::LEADERBOARD_PER_PAGE;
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
