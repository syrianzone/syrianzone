<?php

namespace App\Support\Cards;

/**
 * A turn-based game for two to four seats as the online table drives it
 * (App\Services\Cards\CardTables): the card games, and the race games in
 * App\Support\Race. The table owns seats, clocks, bots and ratings; a game
 * owns its rules and its state, a plain array.
 *
 * Actions are arrays with a `type`: `bid` (value), `pass`, `trump` (suit),
 * `play` (card), `contract` (contract), `double` (cards, may be none) for
 * cards; `roll` and `move` (piece, index into the thrown values) for the race
 * games, whose dice the game draws itself. A game refuses one its rules do not allow with IllegalAction.
 */
interface CardGame
{
    /**
     * A new game, cards dealt.
     *
     * @param  array{teams?: bool, players?: int}  $options
     * @return array<string, mixed>
     */
    public function start(array $options): array;

    /**
     * The seat whose action the game awaits, or null when it waits for the
     * table to move on (a finished deal, a question to several seats) or is over.
     *
     * @param  array<string, mixed>  $state
     */
    public function turn(array $state): ?int;

    /**
     * The seats still to answer a question the game puts to several at once, or
     * null when it asks none (turn() is null while it does). Being asked tells
     * what a seat holds, so the table gives everyone the same time and shows
     * nobody who was asked or has said; advance() then closes the question.
     *
     * @param  array<string, mixed>  $state
     * @return list<int>|null
     */
    public function asked(array $state): ?array;

    /**
     * @param  array<string, mixed>  $state
     * @param  array{type: string, value?: int, suit?: string, card?: string, contract?: string, cards?: list<string>, piece?: int, index?: int}  $action
     * @return array<string, mixed>
     *
     * @throws IllegalAction
     */
    public function act(array $state, int $seat, array $action): array;

    /**
     * What the computer does for the seat on turn, or one that is asked: the offline opponent's choice.
     *
     * @param  array<string, mixed>  $state
     * @return array{type: string, value?: int, suit?: string, card?: string, contract?: string, cards?: list<string>, piece?: int, index?: int}
     */
    public function bot(array $state, int $seat): array;

    /**
     * Score a finished deal and deal the next one (when the game goes on), or
     * close a question; whoever has not answered it said nothing.
     * Only called when turn() is null and the game is not over.
     *
     * @param  array<string, mixed>  $state
     * @return array<string, mixed>
     */
    public function advance(array $state): array;

    /**
     * @param  array<string, mixed>  $state
     */
    public function isOver(array $state): bool;

    /**
     * Tricks completed in the current deal, and cards doubled once they show,
     * so the table can hold them on screen before a computer leads.
     *
     * @param  array<string, mixed>  $state
     */
    public function tricksPlayed(array $state): int;

    /**
     * The scoring units as seat groups: teams, or every seat alone.
     *
     * @param  array{teams?: bool, players?: int}  $options
     * @return list<list<int>>
     */
    public function units(array $options): array;

    /**
     * Points per unit (units() order) and the winning unit, null on a tie for first.
     *
     * @param  array<string, mixed>  $state
     * @return array{totals: list<int>, winner: int|null}
     */
    public function result(array $state): array;

    /**
     * Cards each seat holds, by seat.
     *
     * @param  array<string, mixed>  $state
     * @return list<string>
     */
    public function hand(array $state, int $seat): array;

    /**
     * What `$seat` may do now: cards, cards it may double, bids, contracts,
     * whether it may pass or must name trump, roll, and the pieces it may
     * move. A game answers only the keys it uses; CardPresenter fills the rest
     * empty. All empty when it is not that seat's turn.
     *
     * @param  array<string, mixed>  $state
     * @return array{cards?: list<string>, doubles?: list<string>, bids?: list<int>, contracts?: list<string>, pass?: bool, trump?: bool, roll?: bool, moves?: list<array{piece: int, index: int, from: int, to: int, value?: int}>}
     */
    public function legal(array $state, int $seat): array;

    /**
     * Everything any viewer may see: no hand but the counts.
     *
     * @param  array<string, mixed>  $state
     * @return array<string, mixed>
     */
    public function view(array $state): array;
}
