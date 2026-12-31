<?php

namespace App\Services\Chess;

use App\Exceptions\Chess\ChessActionException;
use App\Models\ChessGame;
use App\Models\User;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

/** Reactions expire in cache, independently of the public board and move history. */
final class ChessReactions
{
    private const LIFETIME_SECONDS = 5;

    private const COOLDOWN_SECONDS = 4;

    private const AFTER_GAME_SECONDS = 30;

    /**
     * @return list<array{id: string, side: 'w'|'b', reaction: 'good_luck'|'nice'|'wow'|'thinking'|'gg'|'thanks', expires_at: string}>
     *
     * @throws ChessActionException<403> banned, notParticipant
     * @throws ChessActionException<404> notFound
     * @throws ChessActionException<409> notActive
     */
    public function current(User $user, string $code): array
    {
        $game = $this->participantGame($user, $code);
        if ($game->status === ChessGame::FINISHED && ! $this->recentFinish($game)) {
            return [];
        }

        $keys = ["chess:reaction:{$game->id}:w", "chess:reaction:{$game->id}:b"];

        return array_values(array_filter(Cache::many($keys)));
    }

    /**
     * @return array{id: string, side: 'w'|'b', reaction: 'good_luck'|'nice'|'wow'|'thinking'|'gg'|'thanks', expires_at: string}
     *
     * @throws ChessActionException<403> banned, notParticipant
     * @throws ChessActionException<404> notFound
     * @throws ChessActionException<409> notActive
     */
    public function send(User $user, string $code, string $reaction): array
    {
        $game = $this->participantGame($user, $code);
        if ($game->status === ChessGame::FINISHED ? ! $this->recentFinish($game) : $game->isOverdue()) {
            throw ChessActionException::notActive();
        }

        // Atomic even if a player submits from two tabs at once.
        if (! Cache::add("chess:reaction:cooldown:{$user->id}", true, self::COOLDOWN_SECONDS)) {
            throw new ThrottleRequestsException('انتظر قليلاً قبل إرسال تفاعل آخر.');
        }

        $side = $game->sideOf($user);
        $event = [
            'id' => (string) Str::uuid(),
            'side' => $side,
            'reaction' => $reaction,
            'expires_at' => now()->addSeconds(self::LIFETIME_SECONDS)->toISOString(),
        ];
        Cache::put("chess:reaction:{$game->id}:{$side}", $event, self::LIFETIME_SECONDS);

        return $event;
    }

    private function participantGame(User $user, string $code): ChessGame
    {
        if ($user->is_banned) {
            throw ChessActionException::banned();
        }
        $game = ChessGame::query()->where('code', $code)->first() ?? throw ChessActionException::notFound();
        if ($game->sideOf($user) === null) {
            throw ChessActionException::notParticipant();
        }
        if (! in_array($game->status, [ChessGame::ACTIVE, ChessGame::FINISHED], true)) {
            throw ChessActionException::notActive();
        }

        return $game;
    }

    private function recentFinish(ChessGame $game): bool
    {
        return $game->finished_at?->gt(now()->subSeconds(self::AFTER_GAME_SECONDS)) ?? false;
    }
}
