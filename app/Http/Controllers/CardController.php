<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Cards\CardPresenter;
use App\Services\Cards\CardRequestRules;
use App\Services\Cards\CardTables;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The online tables JSON API (/api/v1/cards/{game}, game: tarneeb, trix, ludo
 * or barsis). Every rule lives in App\Services\Cards\CardTables; this maps
 * requests onto it and answers the shapes of CardPresenter. A table read
 * answers its caller's own hand when the caller sits there, and nobody else's.
 */
class CardController extends Controller
{
    public function __construct(
        private readonly CardTables $tables,
        private readonly CardPresenter $presenter,
    ) {}

    /** The signed-in account's player in this game (null before it picks a handle) and its waiting and active tables. */
    public function me(Request $request, string $game): JsonResponse
    {
        $user = $request->user();

        return Envelope::make([
            'player' => $this->tables->me($user, $game),
            'tables' => $this->presenter->summaries($this->tables->openTablesOf($user, $game)),
        ]);
    }

    /** Pick or change the public handle the account plays under (shared with every online game). */
    public function updateMe(Request $request, string $game): JsonResponse
    {
        $data = $request->validate(CardRequestRules::handle(), CardRequestRules::handleMessages());

        return Envelope::make(['player' => $this->tables->setHandle($request->user(), $game, $data['handle'])]);
    }

    /** Tables waiting for players, newest first (at most 30). */
    public function lobby(string $game): JsonResponse
    {
        return Envelope::make($this->presenter->summaries($this->tables->lobby($game)));
    }

    /** Open a table: the creator's `seat` (0 to 3), for Trix `teams` (partnerships), for Ludo and Barsis `players` (seats). */
    public function store(Request $request, string $game): JsonResponse
    {
        $data = $request->validate(CardRequestRules::create());
        $options = ['teams' => (bool) ($data['teams'] ?? false), 'players' => (int) ($data['players'] ?? 4)];

        $table = $this->tables->create($request->user(), $game, $options, (int) ($data['seat'] ?? 0));

        return Envelope::make($this->presenter->table($table, $request->user()->id), 201);
    }

    /** One table, for its players (each sees its own hand) and spectators alike. */
    public function show(Request $request, string $game, string $code): JsonResponse
    {
        return Envelope::make($this->presenter->table($this->tables->show($game, $code), $request->user()?->id));
    }

    /** Sit at a waiting table, in `seat` or the first empty one; a seated player moves. */
    public function join(Request $request, string $game, string $code): JsonResponse
    {
        $data = $request->validate(CardRequestRules::join());
        $seat = isset($data['seat']) ? (int) $data['seat'] : null;

        return Envelope::make($this->presenter->table($this->tables->join($request->user(), $game, $code, $seat), $request->user()->id));
    }

    /** Give up a seat before the table starts. */
    public function leave(Request $request, string $game, string $code): JsonResponse
    {
        return Envelope::make($this->presenter->table($this->tables->leave($request->user(), $game, $code), $request->user()->id));
    }

    /** Deal (the creator only); the computer takes the empty seats. */
    public function start(Request $request, string $game, string $code): JsonResponse
    {
        return Envelope::make($this->presenter->table($this->tables->start($request->user(), $game, $code), $request->user()->id));
    }

    /** Bid, pass, name trump or a contract, double, play a card, roll, or move a piece, with the `step` the client saw. */
    public function act(Request $request, string $game, string $code): JsonResponse
    {
        $data = $request->validate(CardRequestRules::action());
        $action = array_filter([
            'type' => (string) $data['type'],
            'value' => isset($data['value']) ? (int) $data['value'] : null,
            'suit' => $data['suit'] ?? null,
            'card' => $data['card'] ?? null,
            'contract' => $data['contract'] ?? null,
            'cards' => $data['cards'] ?? null,
            'piece' => isset($data['piece']) ? (int) $data['piece'] : null,
            'index' => isset($data['index']) ? (int) $data['index'] : null,
        ], fn ($value) => $value !== null);

        $table = $this->tables->act($request->user(), $game, $code, (int) $data['step'], $action);

        return Envelope::make($this->presenter->table($table, $request->user()->id));
    }

    /** Take the seat back from the computer after running out of time. */
    public function reclaim(Request $request, string $game, string $code): JsonResponse
    {
        return Envelope::make($this->presenter->table($this->tables->reclaim($request->user(), $game, $code), $request->user()->id));
    }

    /** Withdraw a table that has not started (its creator only). */
    public function cancel(Request $request, string $game, string $code): JsonResponse
    {
        return Envelope::make($this->presenter->table($this->tables->cancel($request->user(), $game, $code), $request->user()->id));
    }

    /** Rated players of this game, best first, 50 a page. */
    public function leaderboard(Request $request, string $game): JsonResponse
    {
        $data = $request->validate(CardRequestRules::leaderboard());
        $page = (int) ($data['page'] ?? 1);

        $board = $this->tables->leaderboard($game, $page);
        $perPage = CardTables::LEADERBOARD_PER_PAGE;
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

    /** A public profile in this game and the player's last 20 finished tables. */
    public function player(string $game, string $handle): JsonResponse
    {
        return Envelope::make($this->tables->profile($game, $handle));
    }
}
