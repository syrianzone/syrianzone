<?php

namespace App\Support\Cards;

/**
 * A four-seat card game as the online table drives it
 * (App\Services\Cards\CardTables). The table owns seats, clocks, bots and
 * ratings; a game owns its rules and its state, a plain array.
 *
 * Actions are arrays with a `type`: `bid` (value), `pass`, `trump` (suit),
 * `play` (card), `contract` (contract). A game refuses one its rules do not
 * allow with IllegalAction.
 */
interface CardGame
{
    /**
     * A new game, cards dealt.
     *
     * @param  array{teams?: bool}  $options
     * @return array<string, mixed>
     */
    public function start(array $options): array;

    /**
     * The seat whose action the game awaits, or null when it waits for the
     * table to move on (a finished deal) or is over.
     *
     * @param  array<string, mixed>  $state
     */
    public function turn(array $state): ?int;

    /**
     * @param  array<string, mixed>  $state
     * @param  array{type: string, value?: int, suit?: string, card?: string, contract?: string}  $action
     * @return array<string, mixed>
     *
     * @throws IllegalAction
     */
    public function act(array $state, int $seat, array $action): array;

    /**
     * What the computer does for the seat on turn: the offline opponent's choice.
     *
     * @param  array<string, mixed>  $state
     * @return array{type: string, value?: int, suit?: string, card?: string, contract?: string}
     */
    public function bot(array $state, int $seat): array;

    /**
     * Score a finished deal and deal the next one (when the game goes on).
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
     * Tricks completed in the current deal, so the table can hold a finished
     * trick on screen before a computer leads the next.
     *
     * @param  array<string, mixed>  $state
     */
    public function tricksPlayed(array $state): int;

    /**
     * The scoring units as seat groups: teams, or every seat alone.
     *
     * @param  array{teams?: bool}  $options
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
     * What `$seat` may do now: cards, bids, contracts, and whether it may pass
     * or must name trump. All empty when it is not that seat's turn.
     *
     * @param  array<string, mixed>  $state
     * @return array{cards: list<string>, bids: list<int>, contracts: list<string>, pass: bool, trump: bool}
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
