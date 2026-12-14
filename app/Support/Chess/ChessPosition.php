<?php

namespace App\Support\Chess;

/**
 * One chess position and the full rules of moving from it: legal moves
 * (castling, en passant and promotion included), check, checkmate, stalemate
 * and insufficient material. Immutable: play() answers a new position.
 *
 * The board is 0x88: square = rank * 16 + file, with a1 = 0 and h8 = 119, so
 * `square & 0x88` is non-zero exactly when a step left the board. A piece is
 * its FEN letter (upper case white).
 *
 * The rules follow chess.js (the client's library) wherever the two could
 * differ, and tests/fixtures/chess-parity.json holds them to it:
 *   - the en passant square is remembered only when an enemy pawn stands
 *     beside the pawn that moved two squares (it counts in repetitions then,
 *     even if that capture would be illegal); fen() prints it only when the
 *     capture is legal;
 *   - insufficient material is K v K, K+minor v K, and bishops only, all on
 *     squares of one colour.
 */
final class ChessPosition
{
    public const WHITE = 'w';

    public const BLACK = 'b';

    public const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    /** A move in UCI: from, to and an optional promotion piece (e2e4, e7e8q). */
    public const UCI_PATTERN = '/^[a-h][1-8][a-h][1-8][qrbn]?$/';

    private const KNIGHT_STEPS = [33, 31, 18, 14, -33, -31, -18, -14];

    private const KING_STEPS = [1, -1, 16, -16, 17, 15, -17, -15];

    private const BISHOP_RAYS = [17, 15, -17, -15];

    private const ROOK_RAYS = [1, -1, 16, -16];

    /** The corner squares and the castling right a rook there carries. */
    private const ROOK_CORNERS = [0 => 'Q', 7 => 'K', 112 => 'q', 119 => 'k'];

    /**
     * @param  array<int, string>  $board  0x88 square => FEN piece letter
     * @param  string  $castling  a subset of "KQkq", in that order ('' for none)
     * @param  int|null  $ep  the square a pawn could capture onto en passant
     */
    private function __construct(
        private readonly array $board,
        public readonly string $turn,
        public readonly string $castling,
        private readonly ?int $ep,
        public readonly int $halfmove,
        public readonly int $fullmove,
    ) {}

    public static function initial(): self
    {
        return self::fromFen(self::INITIAL_FEN) ?? throw new \LogicException('The initial FEN must parse.');
    }

    /**
     * Read a FEN. Null when it is not a well-formed position with one king a
     * side. Castling rights whose king or rook is not in place are dropped,
     * as is an en passant square no pawn could use.
     */
    public static function fromFen(string $fen): ?self
    {
        $fields = preg_split('/\s+/', trim($fen)) ?: [];
        if (count($fields) < 4 || count($fields) > 6) {
            return null;
        }
        [$placement, $turn, $castling, $ep] = $fields;
        $halfmove = $fields[4] ?? '0';
        $fullmove = $fields[5] ?? '1';

        $ranks = explode('/', $placement);
        if (count($ranks) !== 8) {
            return null;
        }
        $board = [];
        $kings = ['K' => 0, 'k' => 0];
        foreach ($ranks as $i => $row) {
            $rank = 7 - $i;
            $file = 0;
            foreach (str_split($row) as $char) {
                if (ctype_digit($char)) {
                    $file += (int) $char;

                    continue;
                }
                if (! str_contains('pnbrqkPNBRQK', $char) || $file > 7) {
                    return null;
                }
                if (isset($kings[$char])) {
                    $kings[$char]++;
                }
                $board[$rank * 16 + $file] = $char;
                $file++;
            }
            if ($file !== 8) {
                return null;
            }
        }
        if ($kings['K'] !== 1 || $kings['k'] !== 1) {
            return null;
        }
        if (! in_array($turn, [self::WHITE, self::BLACK], true)) {
            return null;
        }
        if (! preg_match('/^(-|K?Q?k?q?)$/', $castling) || $castling === '') {
            return null;
        }
        if ($ep !== '-' && ! preg_match('/^[a-h][36]$/', $ep)) {
            return null;
        }
        if (! ctype_digit($halfmove) || ! ctype_digit($fullmove) || (int) $fullmove < 1) {
            return null;
        }

        // Rights need the king and the rook on their starting squares.
        $rights = '';
        foreach (['K' => [4, 7, 'K', 'R'], 'Q' => [4, 0, 'K', 'R'], 'k' => [116, 119, 'k', 'r'], 'q' => [116, 112, 'k', 'r']] as $right => [$king, $rook, $k, $r]) {
            if (str_contains($castling, $right) && ($board[$king] ?? null) === $k && ($board[$rook] ?? null) === $r) {
                $rights .= $right;
            }
        }

        $epSquare = $ep === '-' ? null : self::square($ep);
        $position = new self($board, $turn, $rights, null, (int) $halfmove, (int) $fullmove);

        return $epSquare === null ? $position : $position->withEp($epSquare);
    }

    /** "e4" => 0x88 square. */
    public static function square(string $name): int
    {
        return ((int) $name[1] - 1) * 16 + (ord($name[0]) - 97);
    }

    /** 0x88 square => "e4". */
    public static function name(int $square): string
    {
        return chr(97 + ($square & 7)).(($square >> 4) + 1);
    }

    // --- Reading the position ------------------------------------------------

    /** The piece letter on a square ("e4"), or null. */
    public function pieceAt(string $square): ?string
    {
        return $this->board[self::square($square)] ?? null;
    }

    public function fen(): string
    {
        $rows = [];
        for ($rank = 7; $rank >= 0; $rank--) {
            $row = '';
            $empty = 0;
            for ($file = 0; $file < 8; $file++) {
                $piece = $this->board[$rank * 16 + $file] ?? null;
                if ($piece === null) {
                    $empty++;

                    continue;
                }
                if ($empty > 0) {
                    $row .= $empty;
                    $empty = 0;
                }
                $row .= $piece;
            }
            $rows[] = $empty > 0 ? $row.$empty : $row;
        }

        $ep = $this->ep !== null && $this->epCaptureIsLegal() ? self::name($this->ep) : '-';

        return implode('/', $rows).' '.$this->turn.' '.($this->castling ?: '-').' '.$ep.' '.$this->halfmove.' '.$this->fullmove;
    }

    /**
     * The key two positions repeat by: placement, side to move, castling
     * rights and the remembered en passant square.
     */
    public function repetitionKey(): string
    {
        $parts = explode(' ', $this->fen());

        return $parts[0].' '.$this->turn.' '.($this->castling ?: '-').' '.($this->ep === null ? '-' : self::name($this->ep));
    }

    public function inCheck(): bool
    {
        return $this->kingAttacked($this->turn);
    }

    public function isCheckmate(): bool
    {
        return $this->inCheck() && $this->legalMoves() === [];
    }

    public function isStalemate(): bool
    {
        return ! $this->inCheck() && $this->legalMoves() === [];
    }

    /** Neither side can ever mate (chess.js's rule, see the class comment). */
    public function isInsufficientMaterial(): bool
    {
        $count = 0;
        $minors = ['b' => 0, 'n' => 0];
        $bishopColours = [];
        foreach ($this->board as $square => $piece) {
            $count++;
            $type = strtolower($piece);
            if (isset($minors[$type])) {
                $minors[$type]++;
            }
            if ($type === 'b') {
                $bishopColours[] = (($square >> 4) + ($square & 7)) % 2;
            }
        }

        if ($count === 2) {
            return true;
        }
        if ($count === 3 && ($minors['b'] === 1 || $minors['n'] === 1)) {
            return true;
        }
        if ($count === count($bishopColours) + 2) {
            return count(array_unique($bishopColours)) <= 1;
        }

        return false;
    }

    /**
     * Whether `$colour` still has pieces that could ever mate: anything but a
     * bare king or a king with a single knight or bishop. A side that runs out
     * of time loses only when the opponent passes this test; otherwise the
     * game is drawn.
     */
    public function hasMatingMaterial(string $colour): bool
    {
        $pieces = [];
        foreach ($this->board as $piece) {
            $isWhite = ctype_upper($piece);
            if ($isWhite === ($colour === self::WHITE) && strtolower($piece) !== 'k') {
                $pieces[] = strtolower($piece);
            }
        }

        return ! ($pieces === [] || (count($pieces) === 1 && in_array($pieces[0], ['n', 'b'], true)));
    }

    /**
     * Every legal move, as UCI strings, sorted.
     *
     * @return list<string>
     */
    public function legalMoves(): array
    {
        $moves = [];
        foreach ($this->pseudoMoves() as $move) {
            if ($this->apply($move) !== null) {
                $moves[] = self::uci($move);
            }
        }
        sort($moves);

        return $moves;
    }

    /** The number of leaf positions `$depth` plies ahead (move-generator self test). */
    public function perft(int $depth): int
    {
        if ($depth === 0) {
            return 1;
        }
        $nodes = 0;
        foreach ($this->pseudoMoves() as $move) {
            $next = $this->apply($move);
            if ($next !== null) {
                $nodes += $depth === 1 ? 1 : $next->perft($depth - 1);
            }
        }

        return $nodes;
    }

    /**
     * Play a move given in UCI. Null when the string is malformed or the move
     * is not legal here (a promotion must name its piece).
     */
    public function play(string $uci): ?self
    {
        if (! preg_match(self::UCI_PATTERN, $uci)) {
            return null;
        }
        $from = self::square(substr($uci, 0, 2));
        $to = self::square(substr($uci, 2, 2));
        $promotion = strlen($uci) === 5 ? $uci[4] : null;

        foreach ($this->pseudoMoves() as $move) {
            if ($move['from'] === $from && $move['to'] === $to && $move['promotion'] === $promotion) {
                return $this->apply($move);
            }
        }

        return null;
    }

    /**
     * Whether the move captures or moves a pawn (what resets the fifty-move
     * count). The move must be legal.
     */
    public function isCaptureOrPawnMove(string $uci): bool
    {
        $from = self::square(substr($uci, 0, 2));
        $to = self::square(substr($uci, 2, 2));

        return strtolower($this->board[$from] ?? '') === 'p' || isset($this->board[$to]);
    }

    // --- Move generation -----------------------------------------------------

    /**
     * @param  array{from: int, to: int, promotion: string|null, flag: string}  $move
     */
    private static function uci(array $move): string
    {
        return self::name($move['from']).self::name($move['to']).($move['promotion'] ?? '');
    }

    private static function colourOf(string $piece): string
    {
        return ctype_upper($piece) ? self::WHITE : self::BLACK;
    }

    private static function opponent(string $colour): string
    {
        return $colour === self::WHITE ? self::BLACK : self::WHITE;
    }

    /**
     * Moves that obey how pieces move, before the own-king check.
     *
     * @return list<array{from: int, to: int, promotion: string|null, flag: string}>
     */
    private function pseudoMoves(): array
    {
        $us = $this->turn;
        $them = self::opponent($us);
        $moves = [];

        $add = function (int $from, int $to, string $flag = '') use (&$moves): void {
            $moves[] = ['from' => $from, 'to' => $to, 'promotion' => null, 'flag' => $flag];
        };
        $addPawn = function (int $from, int $to, string $flag = '') use (&$moves, $us): void {
            $lastRank = $us === self::WHITE ? 7 : 0;
            if (($to >> 4) === $lastRank) {
                foreach (['q', 'r', 'b', 'n'] as $piece) {
                    $moves[] = ['from' => $from, 'to' => $to, 'promotion' => $piece, 'flag' => $flag];
                }

                return;
            }
            $moves[] = ['from' => $from, 'to' => $to, 'promotion' => null, 'flag' => $flag];
        };

        foreach ($this->board as $from => $piece) {
            if (self::colourOf($piece) !== $us) {
                continue;
            }
            $type = strtolower($piece);

            if ($type === 'p') {
                $dir = $us === self::WHITE ? 16 : -16;
                $startRank = $us === self::WHITE ? 1 : 6;
                $one = $from + $dir;
                if (! ($one & 0x88) && ! isset($this->board[$one])) {
                    $addPawn($from, $one);
                    $two = $one + $dir;
                    if (($from >> 4) === $startRank && ! isset($this->board[$two])) {
                        $add($from, $two, 'big');
                    }
                }
                foreach ([$dir - 1, $dir + 1] as $step) {
                    $to = $from + $step;
                    if ($to & 0x88) {
                        continue;
                    }
                    if (isset($this->board[$to]) && self::colourOf($this->board[$to]) === $them) {
                        $addPawn($from, $to);
                    } elseif ($to === $this->ep) {
                        $add($from, $to, 'ep');
                    }
                }

                continue;
            }

            if ($type === 'n' || $type === 'k') {
                foreach ($type === 'n' ? self::KNIGHT_STEPS : self::KING_STEPS as $step) {
                    $to = $from + $step;
                    if (! ($to & 0x88) && (! isset($this->board[$to]) || self::colourOf($this->board[$to]) === $them)) {
                        $add($from, $to);
                    }
                }

                continue;
            }

            $rays = match ($type) {
                'b' => self::BISHOP_RAYS,
                'r' => self::ROOK_RAYS,
                default => [...self::BISHOP_RAYS, ...self::ROOK_RAYS],
            };
            foreach ($rays as $step) {
                for ($to = $from + $step; ! ($to & 0x88); $to += $step) {
                    if (isset($this->board[$to])) {
                        if (self::colourOf($this->board[$to]) === $them) {
                            $add($from, $to);
                        }
                        break;
                    }
                    $add($from, $to);
                }
            }
        }

        // Castling: the king and rook unmoved (the rights), the squares
        // between them empty, and the king neither in check nor passing over
        // or landing on an attacked square.
        $home = $us === self::WHITE ? 0 : 112;
        $king = $home + 4;
        [$short, $long] = $us === self::WHITE ? ['K', 'Q'] : ['k', 'q'];
        if (str_contains($this->castling, $short)
            && ! isset($this->board[$home + 5]) && ! isset($this->board[$home + 6])
            && ! $this->attacked($king, $them) && ! $this->attacked($home + 5, $them) && ! $this->attacked($home + 6, $them)) {
            $add($king, $home + 6, 'castle');
        }
        if (str_contains($this->castling, $long)
            && ! isset($this->board[$home + 3]) && ! isset($this->board[$home + 2]) && ! isset($this->board[$home + 1])
            && ! $this->attacked($king, $them) && ! $this->attacked($home + 3, $them) && ! $this->attacked($home + 2, $them)) {
            $add($king, $home + 2, 'castle');
        }

        return $moves;
    }

    /**
     * The position after a pseudo-legal move, or null when it leaves the
     * mover's own king in check.
     *
     * @param  array{from: int, to: int, promotion: string|null, flag: string}  $move
     */
    private function apply(array $move): ?self
    {
        $us = $this->turn;
        $them = self::opponent($us);
        $board = $this->board;
        $from = $move['from'];
        $to = $move['to'];
        $piece = $board[$from];
        $captured = isset($board[$to]);
        unset($board[$from]);

        if ($move['flag'] === 'ep') {
            unset($board[$to + ($us === self::WHITE ? -16 : 16)]);
            $captured = true;
        }
        $board[$to] = $move['promotion'] === null
            ? $piece
            : ($us === self::WHITE ? strtoupper($move['promotion']) : $move['promotion']);

        if ($move['flag'] === 'castle') {
            [$rookFrom, $rookTo] = ($to & 7) === 6 ? [$to + 1, $to - 1] : [$to - 2, $to + 1];
            $board[$rookTo] = $board[$rookFrom];
            unset($board[$rookFrom]);
        }

        $castling = $this->castling;
        if (strtolower($piece) === 'k') {
            $castling = str_replace($us === self::WHITE ? ['K', 'Q'] : ['k', 'q'], '', $castling);
        }
        foreach ([$from, $to] as $square) {
            if (isset(self::ROOK_CORNERS[$square])) {
                $castling = str_replace(self::ROOK_CORNERS[$square], '', $castling);
            }
        }

        $reset = strtolower($piece) === 'p' || $captured;
        $next = new self(
            $board,
            $them,
            $castling,
            null,
            $reset ? 0 : $this->halfmove + 1,
            $us === self::BLACK ? $this->fullmove + 1 : $this->fullmove,
        );

        if ($next->kingAttacked($us)) {
            return null;
        }

        return $move['flag'] === 'big' ? $next->withEp($from + ($us === self::WHITE ? 16 : -16)) : $next;
    }

    /**
     * This position remembering `$ep` as the en passant square, when an enemy
     * pawn stands beside the pawn that just moved two squares.
     */
    private function withEp(int $ep): self
    {
        $mover = self::opponent($this->turn);
        $pawnSquare = $ep + ($mover === self::WHITE ? 16 : -16);
        $startSquare = $ep + ($mover === self::WHITE ? -16 : 16);
        $pawn = $mover === self::WHITE ? 'P' : 'p';
        $capturer = $this->turn === self::WHITE ? 'P' : 'p';

        if (($this->board[$pawnSquare] ?? null) !== $pawn || isset($this->board[$ep]) || isset($this->board[$startSquare])) {
            return $this;
        }
        foreach ([$pawnSquare - 1, $pawnSquare + 1] as $beside) {
            if (! ($beside & 0x88) && ($this->board[$beside] ?? null) === $capturer) {
                return new self($this->board, $this->turn, $this->castling, $ep, $this->halfmove, $this->fullmove);
            }
        }

        return $this;
    }

    private function epCaptureIsLegal(): bool
    {
        foreach ($this->pseudoMoves() as $move) {
            if ($move['flag'] === 'ep' && $this->apply($move) !== null) {
                return true;
            }
        }

        return false;
    }

    private function kingAttacked(string $colour): bool
    {
        $king = $colour === self::WHITE ? 'K' : 'k';
        $square = array_search($king, $this->board, true);

        return $square !== false && $this->attacked((int) $square, self::opponent($colour));
    }

    /** Whether any piece of `$by` attacks `$square`. */
    private function attacked(int $square, string $by): bool
    {
        $white = $by === self::WHITE;
        $is = fn (int $at, string $type): bool => ! ($at & 0x88)
            && ($this->board[$at] ?? null) === ($white ? strtoupper($type) : $type);

        // A white pawn attacks up the board, so it sits below the square.
        foreach ($white ? [-15, -17] : [15, 17] as $step) {
            if ($is($square + $step, 'p')) {
                return true;
            }
        }
        foreach (self::KNIGHT_STEPS as $step) {
            if ($is($square + $step, 'n')) {
                return true;
            }
        }
        foreach (self::KING_STEPS as $step) {
            if ($is($square + $step, 'k')) {
                return true;
            }
        }
        foreach ([[self::BISHOP_RAYS, 'b'], [self::ROOK_RAYS, 'r']] as [$rays, $slider]) {
            foreach ($rays as $step) {
                for ($at = $square + $step; ! ($at & 0x88); $at += $step) {
                    if (! isset($this->board[$at])) {
                        continue;
                    }
                    if ($is($at, $slider) || $is($at, 'q')) {
                        return true;
                    }
                    break;
                }
            }
        }

        return false;
    }
}
