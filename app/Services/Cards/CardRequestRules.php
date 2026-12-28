<?php

namespace App\Services\Cards;

use App\Services\Arbaa\ArbaaRequestRules;
use App\Support\Cards\Cards;
use App\Support\Cards\Trix;
use Illuminate\Validation\Rule;

/**
 * Validation rules for the online card-table endpoints. Whether an action is
 * legal is the rules engine's to say (App\Support\Cards); these only check
 * its shape.
 */
final class CardRequestRules
{
    /**
     * The games handle (shared with every online game).
     *
     * @return array<string, mixed>
     */
    public static function handle(): array
    {
        return ArbaaRequestRules::handle();
    }

    /**
     * @return array<string, string>
     */
    public static function handleMessages(): array
    {
        return ArbaaRequestRules::handleMessages();
    }

    /**
     * A new table: the creator's seat (0 by default), for Trix partnerships,
     * and for the race games the number of seats (Ludo 2 to 4, Barsis 2 or 4).
     *
     * @return array<string, mixed>
     */
    public static function create(): array
    {
        return [
            'seat' => ['sometimes', 'integer', 'min:0', 'max:3'],
            'teams' => ['sometimes', 'boolean'],
            'players' => ['sometimes', 'integer', 'min:2', 'max:4'],
        ];
    }

    /**
     * A seat to sit in (any empty one when left out).
     *
     * @return array<string, mixed>
     */
    public static function join(): array
    {
        return [
            'seat' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:3'],
        ];
    }

    /**
     * One action and the step the client saw. `bid` takes `value`, `trump`
     * takes `suit`, `play` takes `card`, `contract` takes `contract`, `double`
     * takes `cards` (none to double nothing), `move` takes `piece` (seat * 4 +
     * piece) and, in Barsis, `index` (which thrown value). `roll` takes
     * nothing: the server draws the dice.
     *
     * @return array<string, mixed>
     */
    public static function action(): array
    {
        return [
            'step' => ['required', 'integer', 'min:0', 'max:100000'],
            'type' => ['required', 'string', Rule::in(['bid', 'pass', 'trump', 'play', 'contract', 'double', 'roll', 'move'])],
            'value' => ['required_if:type,bid', 'integer', 'min:7', 'max:13'],
            'suit' => ['required_if:type,trump', 'string', Rule::in(Cards::SUITS)],
            'card' => ['required_if:type,play', 'string', 'regex:'.Cards::CARD_PATTERN],
            'contract' => ['required_if:type,contract', 'string', Rule::in(Trix::CONTRACTS)],
            'cards' => ['present_if:type,double', 'list', 'max:4'],
            'cards.*' => ['string', 'regex:'.Cards::CARD_PATTERN],
            'piece' => ['required_if:type,move', 'integer', 'min:0', 'max:15'],
            'index' => ['sometimes', 'integer', 'min:0', 'max:31'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function leaderboard(): array
    {
        return [
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ];
    }
}
