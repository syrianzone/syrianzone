<?php

namespace App\Services\Account;

use App\Models\Board;

/**
 * A user's board document, stored as the client sends it.
 */
class Boards
{
    public function forUser(int $userId): ?Board
    {
        return Board::where('user_id', $userId)->first();
    }

    /**
     * Stores the user's document (validated by AccountRules::board()).
     *
     * @param  array<string, mixed>  $document
     */
    public function save(int $userId, array $document): Board
    {
        return Board::updateOrCreate(
            ['user_id' => $userId],
            ['version' => 1, 'document' => $document],
        );
    }
}
