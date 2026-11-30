<?php

namespace App\Http\Controllers;

use App\Models\GuessWhoCategory;
use App\Models\GuessWhoCharacter;
use App\Models\GuessWhoGame;
use App\Events\GuessWhoStateEvent;
use App\Support\GuessWho\RoomChannel;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Inertia;

class GuessWhoController extends Controller
{
    /** Upper bound on a relayed game action payload (ids, counts, flags). */
    private const MAX_ACTION_BYTES = 16384;

    public function index()
    {
        $categories = GuessWhoCategory::where('is_active', true)
            ->withCount(['characters' => function ($query) {
                $query->where('is_active', true);
            }])
            ->get()
            ->filter(function ($category) {
                return $category->characters_count >= 12; // Minimum characters to play
            })
            ->values();

        $totalActiveCharacters = GuessWhoCharacter::where('is_active', true)->count();

        return Inertia::render('GuessWho/Index', [
            'categories' => $categories,
            'total_characters' => $totalActiveCharacters
        ]);
    }

    public function createRoom(Request $request)
    {
        $request->validate([
            'category_id' => 'nullable|string', // Can be numeric category ID or 'random'
            'player_session' => 'required|string'
        ]);

        $roomCode = Str::uuid()->toString();
        $categoryId = null;
        $characterIds = [];

        if ($request->filled('category_id') && $request->category_id !== 'random') {
            $categoryId = (int) $request->category_id;
            $characterIds = GuessWhoCharacter::where('category_id', $categoryId)
                ->where('is_active', true)
                ->inRandomOrder()
                ->take(24)
                ->pluck('id')
                ->toArray();
        } else {
            // Mixed/Random game: Fetch exactly 24 characters randomly across all active categories
            $characterIds = GuessWhoCharacter::where('is_active', true)
                ->inRandomOrder()
                ->take(24)
                ->pluck('id')
                ->toArray();
        }

        if (count($characterIds) < 12) {
            return $this->jsonError('لا توجد شخصيات كافية لبدء اللعبة.', 400);
        }

        $game = GuessWhoGame::create([
            'room_code' => $roomCode,
            'category_id' => $categoryId,
            'character_ids' => $characterIds,
            'player_1_session' => $request->player_session,
            'status' => 'lobby'
        ]);

        return response()->json(['room_code' => $roomCode]);
    }

    public function showRoom($roomCode)
    {
        $game = GuessWhoGame::where('room_code', $roomCode)->firstOrFail();

        $characters = GuessWhoCharacter::whereIn('id', $game->character_ids ?? [])
            ->where('is_active', true)
            ->get();

        $categoryName = $game->category ? $game->category->name_ar : 'عشوائي من كل الفئات';

        $gameData = [
            'room_code' => $game->room_code,
            'category' => [
                'name_ar' => $categoryName,
                'characters' => $characters,
            ]
        ];

        return Inertia::render('GuessWho/Room', [
            'game' => $gameData
        ]);
    }

    // Custom endpoint to authorize WebSocket broadcasting for both authenticated and guest users
    public function authenticateBroadcasting(Request $request)
    {
        $socketId = $request->input('socket_id');
        $channelName = $request->input('channel_name');

        if (!$socketId || !$channelName) {
            return $this->jsonError('البيانات غير صالحة.', 400);
        }

        // Only guesswho room channels may be authorized through this endpoint.
        // Anything else must fall back to Laravel's standard broadcasting auth
        // (which enforces channel definitions) — signing arbitrary private/user
        // channels here would hand guests valid auth for channels they don't own.
        if (!preg_match('/^(?:presence-)?guesswho\.(.+)$/', $channelName, $matches)) {
            return $this->jsonError('القناة غير مسموح بها.', 403);
        }

        $roomCode = $matches[1];
        $game = GuessWhoGame::where('room_code', $roomCode)->first();
        if (!$game) {
            return $this->jsonError('الغرفة غير موجودة.', 404);
        }

        $sessionId = RoomChannel::verifiedSession($game, RoomChannel::sessionId($request));
        if ($sessionId === null) {
            return $this->jsonError('غير مصرح لك بالانضمام لهذه الغرفة.', 403);
        }

        // Presence identity is the public slot name, never the session id:
        // the opponent sees this block.
        $role = RoomChannel::role($game, $sessionId);
        $channelData = (string) json_encode([
            'user_id' => $role,
            'user_info' => RoomChannel::member($role, $request->user()),
        ]);

        $stringToSign = $socketId . ':' . $channelName . ':' . $channelData;
        $appSecret = config('broadcasting.connections.reverb.secret') ?: config('broadcasting.connections.pusher.secret');
        $appKey = config('broadcasting.connections.reverb.key') ?: config('broadcasting.connections.pusher.key');

        if (!$appSecret) {
            return $this->jsonError('لم يتم إعداد Reverb App Secret.', 500);
        }

        $signature = hash_hmac('sha256', $stringToSign, $appSecret);

        return response()->json([
            'auth' => $appKey . ':' . $signature,
            'channel_data' => $channelData,
        ]);
    }

    public function joinRoom(Request $request, $roomCode)
    {
        $request->validate([
            'player_session' => 'required|string'
        ]);

        $game = GuessWhoGame::where('room_code', $roomCode)->firstOrFail();
        $playerSession = $request->player_session;

        // Claim a slot inside a row lock: two concurrent joiners would both
        // observe an empty slot and overwrite each other without it.
        $role = DB::transaction(function () use ($game, $playerSession) {
            $game = GuessWhoGame::where('room_code', $game->room_code)->lockForUpdate()->first();

            if (empty($game->player_1_session)) {
                $game->player_1_session = $playerSession;
                $game->save();
                return 'player_1';
            }

            if ($game->player_1_session === $playerSession) {
                return 'player_1';
            }

            if (empty($game->player_2_session)) {
                $game->player_2_session = $playerSession;
                $game->status = 'selecting';
                $game->save();
                return 'player_2';
            }

            if ($game->player_2_session === $playerSession) {
                return 'player_2';
            }

            // Both slots filled by other sessions
            return null;
        });

        if ($role === null) {
            return $this->jsonError('الغرفة ممتلئة بالكامل ولا يمكنك الانضمام.', 403);
        }

        return response()->json(['status' => 'joined', 'role' => $role]);
    }

    /**
     * The game move endpoint.
     *
     * The client POSTs {action, payload}; the server validates it against the
     * room and the rules it now owns — whose turn it is, each player's secret —
     * and broadcasts the resulting state over Reverb. Private cosmetic updates
     * the server does not track (eliminations) are relayed unchanged.
     */
    public function action(Request $request, $roomCode)
    {
        // Actions are tiny (a character id, a count, a flag); anything larger is abuse.
        $validated = $request->validate([
            'sender_session' => 'required|string',
            'action' => 'required|string|max:40',
            'payload' => 'nullable|array',
        ]);

        $payload = $validated['payload'] ?? [];
        if (strlen(json_encode($payload)) > self::MAX_ACTION_BYTES) {
            return $this->jsonError('حجم البيانات كبير جداً.', 413);
        }

        // The whole move runs against a locked row: two moves sent at once
        // would otherwise both pass the turn check and both apply.
        return DB::transaction(function () use ($roomCode, $validated, $payload) {
            $game = GuessWhoGame::where('room_code', $roomCode)->lockForUpdate()->first();
            if (!$game) {
                return $this->jsonError('الغرفة غير موجودة.', 404);
            }

            $players = array_filter([$game->player_1_session, $game->player_2_session]);
            if (!in_array($validated['sender_session'], $players, true)) {
                return $this->jsonError('غير مصرح لك باللعب في هذه الغرفة.', 403);
            }

            $sender = $validated['sender_session'];
            $opponent = $game->player_1_session === $sender ? $game->player_2_session : $game->player_1_session;

            return match ($validated['action']) {
                'select_ready' => $this->selectReady($game, $sender, $payload),
                'elimination_update' => $this->eliminate($game, $sender, $payload),
                'pass_turn' => $this->passTurn($game, $sender, $opponent),
                'guess' => $this->guess($game, $sender, $opponent, $payload),
                default => $this->jsonError('الحركة غير معروفة.', 422),
            };
        });
    }

    /** The requesting player's own view of the game, for a fresh load or a refresh. */
    public function state(Request $request, $roomCode)
    {
        $validated = $request->validate(['sender_session' => 'required|string']);

        $game = GuessWhoGame::where('room_code', $roomCode)->first();
        if (!$game) {
            return $this->jsonError('الغرفة غير موجودة.', 404);
        }

        $sender = $validated['sender_session'];
        $isP1 = $game->player_1_session === $sender;
        if (!$isP1 && $game->player_2_session !== $sender) {
            return $this->jsonError('غير مصرح لك باللعب في هذه الغرفة.', 403);
        }

        $opponentRole = $isP1 ? 'player_2' : 'player_1';

        return response()->json([
            'self' => $isP1 ? 'player_1' : 'player_2',
            'status' => $game->status,
            'turn' => $game->status === 'playing' ? RoomChannel::role($game, $game->turn_session) : null,
            'winner' => RoomChannel::role($game, $game->winner_session),
            'myCharacterId' => $isP1 ? $game->player_1_character_id : $game->player_2_character_id,
            'myEliminated' => $this->eliminatedBy($game, $isP1),
            'opponentRemaining' => $this->remainingFor($game, $opponentRole),
        ]);
    }

    /** A player locks in a secret; once both have, the game starts and player 1 leads. */
    private function selectReady(GuessWhoGame $game, string $sender, array $payload)
    {
        // The secret is fixed once play starts. Changing it afterwards would
        // let a player move their character away from the opponent's guesses.
        if (!in_array($game->status, ['lobby', 'selecting'], true)) {
            return $this->jsonError('لا يمكن تغيير الشخصية بعد بدء اللعبة.', 409);
        }

        $id = $payload['id'] ?? null;
        if (!is_int($id) || !in_array($id, $game->character_ids ?? [], true)) {
            return $this->jsonError('الشخصية غير صالحة لهذه الغرفة.', 422);
        }

        $column = $game->player_1_session === $sender ? 'player_1_character_id' : 'player_2_character_id';
        $game->{$column} = $id;

        if ($game->player_1_character_id !== null && $game->player_2_character_id !== null) {
            $game->status = 'playing';
            $game->turn_session = $game->player_1_session;
        } else {
            $game->status = 'selecting';
        }
        $game->save();

        return $this->broadcastState($game);
    }

    /** Hand the turn to the opponent. */
    private function passTurn(GuessWhoGame $game, string $sender, ?string $opponent)
    {
        if ($game->status !== 'playing' || $game->turn_session !== $sender) {
            return $this->jsonError('ليس دورك الآن.', 409);
        }

        $game->turn_session = $opponent;
        $game->save();

        return $this->broadcastState($game);
    }

    /** Resolve a guess against the opponent's secret; a wrong guess passes the turn. */
    private function guess(GuessWhoGame $game, string $sender, ?string $opponent, array $payload)
    {
        if ($game->status !== 'playing' || $game->turn_session !== $sender) {
            return $this->jsonError('ليس دورك الآن.', 409);
        }

        $guessId = $payload['character_id'] ?? null;
        if (!is_int($guessId)) {
            return $this->jsonError('التخمين غير صالح.', 422);
        }

        $opponentSecret = $game->player_1_session === $sender
            ? $game->player_2_character_id
            : $game->player_1_character_id;
        if ($opponentSecret === null) {
            return $this->jsonError('الخصم لم يختر شخصيته بعد.', 409);
        }

        $correct = $guessId === $opponentSecret;
        if ($correct) {
            $game->status = 'finished';
            $game->winner_session = $sender;
            $game->turn_session = null;
        } else {
            $game->turn_session = $opponent;
        }
        $game->save();

        return $this->broadcastState($game, [
            'by' => RoomChannel::role($game, $sender),
            'characterId' => $guessId,
            'correct' => $correct,
        ]);
    }

    /** A cosmetic, private update the server does not track — forwarded as-is. */
    private function eliminate(GuessWhoGame $game, string $sender, array $payload)
    {
        $eliminated = $payload['eliminated'] ?? null;
        if (!is_array($eliminated)) {
            return $this->jsonError('قائمة الاستبعاد غير صالحة.', 422);
        }

        $allowed = $game->character_ids ?? [];
        foreach ($eliminated as $id) {
            if (!is_int($id) || !in_array($id, $allowed, true)) {
                return $this->jsonError('الشخصية غير صالحة لهذه الغرفة.', 422);
            }
        }

        $column = $game->player_1_session === $sender ? 'player_1_eliminated' : 'player_2_eliminated';
        $game->{$column} = array_values(array_unique($eliminated));
        $game->save();

        return $this->broadcastState($game);
    }

    /**
     * Each player's remaining count, keyed by slot (`player_1`, `player_2`).
     * A player who has not chosen yet is null; only the count is public,
     * never the eliminated ids, and never the session ids.
     */
    private function remaining(GuessWhoGame $game): array
    {
        $total = count($game->character_ids ?? []);
        $map = [];

        foreach (['player_1' => $game->player_1_session, 'player_2' => $game->player_2_session] as $role => $session) {
            if (!$session) {
                continue;
            }
            $secret = $role === 'player_1' ? $game->player_1_character_id : $game->player_2_character_id;
            $eliminated = ($role === 'player_1' ? $game->player_1_eliminated : $game->player_2_eliminated) ?? [];
            $map[$role] = $secret === null ? null : max(0, $total - count($eliminated));
        }

        return $map;
    }

    /**
     * The character ids a player has eliminated so far.
     *
     * @return list<int>
     */
    private function eliminatedBy(GuessWhoGame $game, bool $isP1): array
    {
        $ids = [];
        foreach (($isP1 ? $game->player_1_eliminated : $game->player_2_eliminated) ?? [] as $id) {
            $ids[] = (int) $id;
        }

        return $ids;
    }

    /** How many characters a player still has standing, or null before they pick a secret. */
    private function remainingFor(GuessWhoGame $game, string $role): ?int
    {
        return $this->remaining($game)[$role] ?? null;
    }

    /** Broadcast the authoritative slice, and answer the actor with it. */
    private function broadcastState(GuessWhoGame $game, ?array $guess = null)
    {
        $turn = $game->status === 'playing' ? RoomChannel::role($game, $game->turn_session) : null;
        $winner = RoomChannel::role($game, $game->winner_session);

        broadcast(new GuessWhoStateEvent(
            $game->room_code,
            $turn,
            $game->status,
            $winner,
            $guess,
            $this->remaining($game)
        ));

        return response()->json([
            'status' => 'ok',
            'state' => ['turn' => $turn, 'status' => $game->status, 'winner' => $winner],
        ]);
    }

    /**
     * Return a standardized JSON error with both `message` (standard) and
     * `error` (legacy alias) so existing and standard consumers agree.
     */
    private function jsonError(string $message, int $status): JsonResponse
    {
        return response()->json([
            'message' => $message,
            'error' => $message,
        ], $status);
    }
}
